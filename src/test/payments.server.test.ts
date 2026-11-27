import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	selectRows: new Map<unknown, unknown[][]>(),
	insertRows: new Map<unknown, unknown[]>(),
	updateRows: new Map<unknown, unknown[]>(),
	insertCalls: [] as { table: unknown; values: unknown }[],
	updateCalls: [] as { table: unknown; values: unknown }[],
	stripeCreateSession: vi.fn(),
	stripeRetrieveSession: vi.fn(),
	stripeRefund: vi.fn(),
	commitReservation: vi.fn(),
	releaseReservation: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: vi.fn(() => queryBuilder()),
		insert: vi.fn((table: unknown) => insertBuilder(table)),
		update: vi.fn((table: unknown) => updateBuilder(table)),
		transaction: vi.fn(async (callback) => callback(transaction)),
	},
}));

vi.mock("#/lib/stripe", () => ({
	getStripe: () => ({
		checkout: {
			sessions: {
				create: mocks.stripeCreateSession,
				retrieve: mocks.stripeRetrieveSession,
			},
		},
		refunds: { create: mocks.stripeRefund },
	}),
}));

vi.mock("#/lib/inventory.server", () => ({
	commitInventoryReservationInTransaction: mocks.commitReservation,
	releaseInventoryReservationInTransaction: mocks.releaseReservation,
}));

import type Stripe from "stripe";
import {
	inventoryReservations,
	orderEvents,
	orders,
	paymentAttempts,
	paymentWebhookEvents,
} from "#/db/schema";
import {
	createPaymentAttempt,
	handlePaymentWebhookEvent,
	PaymentAttemptExistsError,
	PaymentAttemptNotReadyError,
} from "#/lib/payments.server";

function chainable(rows: unknown[]) {
	return Object.assign(Promise.resolve(rows), {
		from: (table: unknown) => {
			const queue = mocks.selectRows.get(table) ?? [];
			const nextRows = queue.shift() ?? [];
			mocks.selectRows.set(table, queue);
			return chainable(nextRows);
		},
		where: () => chainable(rows),
		for: () => chainable(rows),
		limit: () => chainable(rows),
		orderBy: () => chainable(rows),
	});
}

function queryBuilder() {
	return chainable([]);
}

function insertBuilder(table: unknown) {
	const build = (rows: unknown[]) =>
		Object.assign(Promise.resolve(rows), {
			values: (values: unknown) => {
				mocks.insertCalls.push({ table, values });
				return build(rows);
			},
			onConflictDoNothing: () => build(rows),
			returning: () => build(mocks.insertRows.get(table) ?? []),
		});
	return build([]);
}

function updateBuilder(table: unknown) {
	const build = (rows: unknown[]) =>
		Object.assign(Promise.resolve(rows), {
			set: (values: unknown) => {
				mocks.updateCalls.push({ table, values });
				return build(rows);
			},
			where: () => build(rows),
			returning: () => build(mocks.updateRows.get(table) ?? []),
		});
	return build([]);
}

const transaction = {
	select: () => queryBuilder(),
	insert: (table: unknown) => insertBuilder(table),
	update: (table: unknown) => updateBuilder(table),
};

function queueSelect(table: unknown, ...rows: unknown[][]) {
	mocks.selectRows.set(table, rows);
}

const order = {
	id: "order-1",
	orderNumber: "MO-1",
	totalAmount: 2500,
	currency: "JPY",
	customerEmail: "customer@example.jp",
	paymentStatus: "unpaid",
	status: "pending_payment",
};

function makeEvent(
	data: Record<string, unknown>,
	type = "checkout.session.completed",
): Stripe.Event {
	return {
		id: "evt-1",
		type,
		data: { object: data },
	} as unknown as Stripe.Event;
}

function checkoutSession(overrides: Record<string, unknown> = {}) {
	return {
		id: "cs-1",
		payment_status: "paid",
		amount_total: 2500,
		currency: "jpy",
		payment_intent: "pi-1",
		metadata: { orderId: order.id },
		...overrides,
	};
}

describe("payment lifecycle", () => {
	beforeEach(() => {
		mocks.selectRows.clear();
		mocks.insertRows.clear();
		mocks.updateRows.clear();
		mocks.insertCalls.length = 0;
		mocks.updateCalls.length = 0;
		mocks.stripeCreateSession.mockReset();
		mocks.stripeRetrieveSession.mockReset();
		mocks.stripeRefund.mockReset().mockResolvedValue({ id: "re-1" });
		mocks.commitReservation.mockReset().mockResolvedValue({});
		mocks.releaseReservation.mockReset().mockResolvedValue({});
	});

	it("blocks a second active payment attempt for the same order", async () => {
		queueSelect(orders, [order]);
		queueSelect(
			paymentAttempts,
			[],
			[{ id: "attempt-existing", status: "created" }],
		);

		await expect(
			createPaymentAttempt({ orderId: order.id, idempotencyKey: "key-2" }),
		).rejects.toBeInstanceOf(PaymentAttemptExistsError);
		expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
	});

	it("persists an order-scoped attempt before creating its Stripe session", async () => {
		const attempt = {
			id: "attempt-1",
			orderId: order.id,
			idempotencyKey: `${order.id}:key-1`,
			status: "created",
			stripeCheckoutSessionId: null,
		};
		queueSelect(orders, [order], [order]);
		queueSelect(paymentAttempts, [], []);
		mocks.insertRows.set(paymentAttempts, [attempt]);
		mocks.updateRows.set(paymentAttempts, [
			{ ...attempt, stripeCheckoutSessionId: "cs-new" },
		]);
		mocks.stripeCreateSession.mockResolvedValue({
			id: "cs-new",
			url: "https://stripe.test/cs-new",
		});

		const result = await createPaymentAttempt({
			orderId: order.id,
			idempotencyKey: "key-1",
		});

		expect(mocks.insertCalls).toContainEqual({
			table: paymentAttempts,
			values: expect.objectContaining({
				orderId: order.id,
				idempotencyKey: `${order.id}:key-1`,
			}),
		});
		expect(mocks.stripeCreateSession).toHaveBeenCalledWith(
			expect.objectContaining({ metadata: { orderId: order.id } }),
			{ idempotencyKey: `checkout_session:${order.id}:key-1` },
		);
		expect(result.attempt.stripeCheckoutSessionId).toBe("cs-new");
	});

	it("reuses a payment attempt by an order-scoped idempotency key", async () => {
		const existing = {
			id: "attempt-1",
			orderId: order.id,
			idempotencyKey: `${order.id}:key-1`,
			stripeCheckoutSessionId: "cs-1",
			status: "created",
		};
		queueSelect(orders, [order]);
		queueSelect(paymentAttempts, [existing]);
		mocks.stripeRetrieveSession.mockResolvedValue({
			url: "https://stripe.test/cs-1",
		});

		const result = await createPaymentAttempt({
			orderId: order.id,
			idempotencyKey: "key-1",
		});

		expect(result.attempt).toBe(existing);
		expect(result.checkoutUrl).toBe("https://stripe.test/cs-1");
		expect(mocks.stripeCreateSession).not.toHaveBeenCalled();
	});

	it("stores failed webhook receipts durably for retry", async () => {
		const event = makeEvent(checkoutSession({ amount_total: 100 }));
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, [
			{ id: "attempt-1", orderId: order.id, amount: 2500, currency: "JPY" },
		]);

		await expect(handlePaymentWebhookEvent(event)).rejects.toThrow(
			"montant ou la devise",
		);
		expect(mocks.insertCalls[0]).toMatchObject({
			table: paymentWebhookEvents,
			values: { providerEventId: event.id, status: "received" },
		});
		expect(mocks.updateCalls).toContainEqual({
			table: paymentWebhookEvents,
			values: expect.objectContaining({ status: "failed" }),
		});
	});

	it("keeps a paid webhook retryable while its payment attempt is not persisted", async () => {
		const event = makeEvent(checkoutSession());
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, []);
		queueSelect(orders, [order]);

		await expect(handlePaymentWebhookEvent(event)).rejects.toBeInstanceOf(
			PaymentAttemptNotReadyError,
		);
		expect(mocks.updateCalls).toContainEqual({
			table: paymentWebhookEvents,
			values: expect.objectContaining({ status: "failed" }),
		});
		expect(
			mocks.updateCalls.some(
				({ table, values }) =>
					table === paymentWebhookEvents &&
					(values as Record<string, unknown>).status === "processed",
			),
		).toBe(false);
	});

	it("marks unrelated sessions as processed when no attempt exists", async () => {
		const event = makeEvent(checkoutSession({ metadata: {} }));
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, []);

		await expect(handlePaymentWebhookEvent(event)).resolves.toEqual({
			skipped: true,
		});
		expect(mocks.updateCalls).toContainEqual({
			table: paymentWebhookEvents,
			values: expect.objectContaining({ status: "processed" }),
		});
	});

	it("ignores orphaned sessions whose order no longer exists", async () => {
		const event = makeEvent(
			checkoutSession({ metadata: { orderId: "missing-order" } }),
		);
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, []);
		queueSelect(orders, []);

		await expect(handlePaymentWebhookEvent(event)).resolves.toEqual({
			skipped: true,
		});
	});

	it("refunds late paid sessions without confirming the cancelled order", async () => {
		const event = makeEvent(checkoutSession());
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, [
			{
				id: "attempt-1",
				orderId: order.id,
				status: "failed",
				amount: 2500,
				currency: "JPY",
			},
		]);
		queueSelect(orders, [
			{ ...order, status: "cancelled", paymentStatus: "failed" },
		]);
		queueSelect(inventoryReservations, []);

		const outcome = await handlePaymentWebhookEvent(event);

		expect(outcome).toEqual({ refunded: "late" });
		expect(mocks.stripeRefund).toHaveBeenCalledWith(
			{ payment_intent: "pi-1" },
			{ idempotencyKey: "checkout_recovery_refund:pi-1" },
		);
		expect(
			mocks.updateCalls.some(
				({ table, values }) =>
					table === orders &&
					(values as Record<string, unknown>).paymentStatus === "paid",
			),
		).toBe(false);
		expect(mocks.updateCalls).toContainEqual({
			table: paymentAttempts,
			values: expect.objectContaining({
				status: "refunded",
				stripePaymentIntentId: "pi-1",
			}),
		});
		expect(
			mocks.insertCalls.some(
				({ table, values }) =>
					table === orderEvents &&
					(values as Record<string, unknown>).eventType ===
						"payment_late_refunded",
			),
		).toBe(true);
	});

	it("releases an elapsed active reservation before refunding late payment", async () => {
		const event = makeEvent(checkoutSession());
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, [
			{
				id: "attempt-1",
				orderId: order.id,
				status: "created",
				amount: 2500,
				currency: "JPY",
			},
		]);
		queueSelect(orders, [order]);
		queueSelect(inventoryReservations, [
			{ id: "reservation-1", expiresAt: new Date(Date.now() - 1000) },
		]);

		const outcome = await handlePaymentWebhookEvent(event);

		expect(outcome).toEqual({ refunded: "late" });
		expect(mocks.releaseReservation).toHaveBeenCalledWith(
			transaction,
			"reservation-1",
			{ reason: "released" },
		);
		expect(mocks.stripeRefund).toHaveBeenCalledTimes(1);
		expect(mocks.updateCalls).toContainEqual({
			table: orders,
			values: expect.objectContaining({
				status: "cancelled",
				paymentStatus: "failed",
			}),
		});
	});

	it("refunds a second successful payment for an already-paid order", async () => {
		const event = makeEvent(
			checkoutSession({ id: "cs-2", payment_intent: "pi-2" }),
		);
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-2", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, [
			{
				id: "attempt-2",
				orderId: order.id,
				status: "created",
				amount: 2500,
				currency: "JPY",
			},
		]);
		queueSelect(orders, [
			{ ...order, paymentStatus: "paid", status: "confirmed" },
		]);

		const outcome = await handlePaymentWebhookEvent(event);

		expect(outcome).toEqual({ refunded: "duplicate" });
		expect(mocks.stripeRefund).toHaveBeenCalledWith(
			{ payment_intent: "pi-2" },
			{ idempotencyKey: "checkout_recovery_refund:pi-2" },
		);
	});

	it("commits a valid reservation when a paid webhook arrives", async () => {
		const event = makeEvent(checkoutSession());
		queueSelect(paymentWebhookEvents, [
			{ id: "webhook-1", status: "received", attemptCount: 0 },
		]);
		queueSelect(paymentAttempts, [
			{
				id: "attempt-1",
				orderId: order.id,
				status: "created",
				amount: 2500,
				currency: "JPY",
			},
		]);
		queueSelect(orders, [order]);
		queueSelect(inventoryReservations, [
			{
				id: "reservation-1",
				status: "active",
				expiresAt: new Date(Date.now() + 60_000),
			},
		]);

		const outcome = await handlePaymentWebhookEvent(event);

		expect(outcome).toEqual({ fulfilled: true });
		expect(mocks.commitReservation).toHaveBeenCalledWith(
			transaction,
			"reservation-1",
		);
		expect(mocks.updateCalls).toContainEqual({
			table: orders,
			values: expect.objectContaining({
				status: "confirmed",
				paymentStatus: "paid",
			}),
		});
	});
});
