import { and, eq } from "drizzle-orm";

import type Stripe from "stripe";

import { db } from "#/db";
import {
	inventoryReservations,
	orderEvents,
	orders,
	paymentAttempts,
	paymentWebhookEvents,
} from "#/db/schema";
import { OrderNotFoundError } from "#/lib/checkout.server";
import {
	commitInventoryReservationInTransaction,
	type InventoryTransaction,
	releaseInventoryReservationInTransaction,
} from "#/lib/inventory.server";
import { getStripe } from "#/lib/stripe";

const STRIPE_SESSION_IDEMPOTENCY_PREFIX = "checkout_session:";
const DEFAULT_BASE_URL = "http://localhost:3000";

export class PaymentAttemptExistsError extends Error {
	constructor() {
		super("Une tentative de paiement existe déjà pour cette commande");
		this.name = "PaymentAttemptExistsError";
	}
}

export type CreatePaymentAttemptInput = {
	orderId: string;
	idempotencyKey: string;
};

export type CreatePaymentAttemptResult = {
	attempt: typeof paymentAttempts.$inferSelect;
	checkoutUrl: string | null;
};

async function getCheckoutUrl(sessionId: string | null) {
	if (!sessionId) return null;
	try {
		const session = await getStripe().checkout.sessions.retrieve(sessionId);
		return session.url ?? null;
	} catch {
		return null;
	}
}

export async function createPaymentAttempt(
	input: CreatePaymentAttemptInput,
): Promise<CreatePaymentAttemptResult> {
	const [existing] = await db
		.select()
		.from(paymentAttempts)
		.where(eq(paymentAttempts.idempotencyKey, input.idempotencyKey))
		.limit(1);
	if (existing) {
		return {
			attempt: existing,
			checkoutUrl: await getCheckoutUrl(existing.stripeCheckoutSessionId),
		};
	}

	const [order] = await db
		.select({
			id: orders.id,
			orderNumber: orders.orderNumber,
			totalAmount: orders.totalAmount,
			currency: orders.currency,
			customerEmail: orders.customerEmail,
			paymentStatus: orders.paymentStatus,
		})
		.from(orders)
		.where(eq(orders.id, input.orderId))
		.limit(1);
	if (!order) throw new OrderNotFoundError();
	if (order.paymentStatus !== "unpaid") throw new PaymentAttemptExistsError();

	const baseUrl = process.env.BETTER_AUTH_URL ?? DEFAULT_BASE_URL;
	const session = await getStripe().checkout.sessions.create(
		{
			mode: "payment",
			line_items: [
				{
					price_data: {
						currency: order.currency.toLowerCase(),
						unit_amount: order.totalAmount,
						product_data: {
							name: `Commande ${order.orderNumber}`,
							metadata: { orderId: order.id },
						},
					},
					quantity: 1,
				},
			],
			customer_email: order.customerEmail,
			metadata: { orderId: order.id },
			success_url: `${baseUrl}/account?payment=success`,
			cancel_url: `${baseUrl}/account?payment=cancelled`,
		},
		{
			idempotencyKey: `${STRIPE_SESSION_IDEMPOTENCY_PREFIX}${input.idempotencyKey}`,
		},
	);

	try {
		const [attempt] = await db
			.insert(paymentAttempts)
			.values({
				orderId: order.id,
				provider: "stripe",
				status: "created",
				amount: order.totalAmount,
				currency: order.currency,
				idempotencyKey: input.idempotencyKey,
				stripeCheckoutSessionId: session.id,
			})
			.returning();
		return { attempt, checkoutUrl: session.url ?? null };
	} catch (error) {
		// A concurrent checkout with the same idempotency key won the unique
		// constraint. Stripe returns the same session for the same key, so the
		// existing attempt is the right payment attempt for this checkout.
		const [winner] = await db
			.select()
			.from(paymentAttempts)
			.where(eq(paymentAttempts.idempotencyKey, input.idempotencyKey))
			.limit(1);
		if (winner) return { attempt: winner, checkoutUrl: session.url ?? null };
		throw error;
	}
}

export type WebhookOutcome =
	| { skipped: true }
	| { fulfilled: true }
	| { released: true };

export async function handlePaymentWebhookEvent(
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	try {
		return await db.transaction(async (tx) => {
			const claimed = await claimWebhookEvent(tx, event);
			if (!claimed) return { skipped: true as const };

			const outcome = await dispatchEvent(tx, event);

			await tx
				.update(paymentWebhookEvents)
				.set({ status: "processed", processedAt: new Date(), lastError: null })
				.where(eq(paymentWebhookEvents.providerEventId, event.id));

			return outcome;
		});
	} catch (error) {
		// The transaction rolled back; record the failure separately so Stripe's
		// retry can be traced and the event can be retried.
		await db
			.update(paymentWebhookEvents)
			.set({
				status: "failed",
				lastError: error instanceof Error ? error.message : String(error),
			})
			.where(eq(paymentWebhookEvents.providerEventId, event.id));
		throw error;
	}
}

async function claimWebhookEvent(
	tx: InventoryTransaction,
	event: Stripe.Event,
) {
	const inserted = await tx
		.insert(paymentWebhookEvents)
		.values({
			providerEventId: event.id,
			eventType: event.type,
			status: "processing",
			payload: event as unknown as Record<string, unknown>,
			attemptCount: 1,
		})
		.onConflictDoNothing({ target: paymentWebhookEvents.providerEventId })
		.returning({ id: paymentWebhookEvents.id });
	if (inserted.length === 1) return true;

	const [existing] = await tx
		.select()
		.from(paymentWebhookEvents)
		.where(eq(paymentWebhookEvents.providerEventId, event.id))
		.for("update")
		.limit(1);
	if (!existing || existing.status === "processed") return false;

	await tx
		.update(paymentWebhookEvents)
		.set({ status: "processing", attemptCount: existing.attemptCount + 1 })
		.where(eq(paymentWebhookEvents.providerEventId, event.id));
	return true;
}

async function dispatchEvent(
	tx: InventoryTransaction,
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	switch (event.type) {
		case "checkout.session.completed":
		case "checkout.session.async_payment_succeeded":
			return fulfillCheckoutSession(tx, event);
		case "checkout.session.expired":
		case "checkout.session.async_payment_failed":
			return releaseCheckoutSession(tx, event);
		default:
			return { skipped: true };
	}
}

async function findPaymentAttempt(tx: InventoryTransaction, sessionId: string) {
	const [attempt] = await tx
		.select()
		.from(paymentAttempts)
		.where(eq(paymentAttempts.stripeCheckoutSessionId, sessionId))
		.limit(1);
	return attempt;
}

async function lockOrder(tx: InventoryTransaction, orderId: string) {
	const [order] = await tx
		.select()
		.from(orders)
		.where(eq(orders.id, orderId))
		.for("update")
		.limit(1);
	return order;
}

async function findActiveReservation(
	tx: InventoryTransaction,
	orderId: string,
) {
	const [reservation] = await tx
		.select()
		.from(inventoryReservations)
		.where(
			and(
				eq(inventoryReservations.orderId, orderId),
				eq(inventoryReservations.status, "active"),
			),
		)
		.for("update")
		.limit(1);
	return reservation;
}

function paymentIntentId(session: Stripe.Checkout.Session) {
	return typeof session.payment_intent === "string"
		? session.payment_intent
		: (session.payment_intent?.id ?? null);
}

async function fulfillCheckoutSession(
	tx: InventoryTransaction,
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	const session = event.data.object as Stripe.Checkout.Session;
	if (session.payment_status !== "paid") return { skipped: true };

	const attempt = await findPaymentAttempt(tx, session.id);
	if (!attempt) return { skipped: true };
	if (
		session.amount_total != null &&
		Number(session.amount_total) !== Number(attempt.amount)
	) {
		throw new Error(
			"Le montant de la session Stripe ne correspond pas à la commande.",
		);
	}

	const order = await lockOrder(tx, attempt.orderId);
	if (!order) return { skipped: true };
	if (order.paymentStatus === "paid") return { skipped: true };

	const now = new Date();
	await tx
		.update(orders)
		.set({
			status: "confirmed",
			paymentStatus: "paid",
			placedAt: order.placedAt ?? now,
			updatedAt: now,
		})
		.where(eq(orders.id, order.id));

	await tx
		.update(paymentAttempts)
		.set({
			status: "succeeded",
			stripePaymentIntentId: paymentIntentId(session),
			updatedAt: now,
		})
		.where(eq(paymentAttempts.id, attempt.id));

	const reservation = await findActiveReservation(tx, order.id);
	if (!reservation) {
		throw new Error(
			`Aucune réservation active à confirmer pour la commande ${order.id}`,
		);
	}

	// Commits the stock hold in the same transaction that marks the order paid.
	await commitInventoryReservationInTransaction(tx, reservation.id);

	await tx.insert(orderEvents).values({
		orderId: order.id,
		eventType: "payment_succeeded",
		fromStatus: order.status,
		toStatus: "confirmed",
		note: "Paiement confirmé et réservation de stock engagée",
		metadata: { stripeEventId: event.id, paymentAttemptId: attempt.id },
	});

	return { fulfilled: true };
}

async function releaseCheckoutSession(
	tx: InventoryTransaction,
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	const session = event.data.object as Stripe.Checkout.Session;
	const attempt = await findPaymentAttempt(tx, session.id);
	if (!attempt) return { skipped: true };

	const order = await lockOrder(tx, attempt.orderId);
	if (!order) return { skipped: true };
	if (order.paymentStatus === "paid") return { skipped: true };

	const reservation = await findActiveReservation(tx, order.id);
	if (reservation) {
		await releaseInventoryReservationInTransaction(tx, reservation.id, {
			reason: "released",
		});
	}

	const now = new Date();
	await tx
		.update(orders)
		.set({ status: "cancelled", paymentStatus: "failed", updatedAt: now })
		.where(eq(orders.id, order.id));

	await tx
		.update(paymentAttempts)
		.set({ status: "failed", updatedAt: now })
		.where(eq(paymentAttempts.id, attempt.id));

	await tx.insert(orderEvents).values({
		orderId: order.id,
		eventType: "payment_failed",
		fromStatus: order.status,
		toStatus: "cancelled",
		note: "Paiement échoué — commande annulée et stock libéré",
		metadata: { stripeEventId: event.id, paymentAttemptId: attempt.id },
	});

	return { released: true };
}
