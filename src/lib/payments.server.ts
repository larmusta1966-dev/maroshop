import { and, desc, eq, inArray, ne } from "drizzle-orm";

import type Stripe from "stripe";

import { db } from "#/db";
import {
	inventoryReservations,
	orderEvents,
	orders,
	paymentAttempts,
	paymentWebhookEvents,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";
import { OrderNotFoundError } from "#/lib/checkout.server";
import {
	commitInventoryReservationInTransaction,
	type InventoryTransaction,
	releaseInventoryReservationInTransaction,
} from "#/lib/inventory.server";
import { sendOrderConfirmationEmail } from "#/lib/order-email";
import { getStripe } from "#/lib/stripe";

const STRIPE_SESSION_IDEMPOTENCY_PREFIX = "checkout_session:";
const STRIPE_REFUND_IDEMPOTENCY_PREFIX = "checkout_recovery_refund:";
const DEFAULT_BASE_URL = "http://localhost:3000";

export class PaymentAttemptExistsError extends Error {
	constructor(orderId: string) {
		super(
			`Une tentative de paiement active existe déjà pour la commande ${orderId}`,
		);
		this.name = "PaymentAttemptExistsError";
	}
}

export class PaymentAttemptNotReadyError extends Error {
	constructor(orderId: string) {
		super(`La tentative de paiement n’est pas encore enregistrée: ${orderId}`);
		this.name = "PaymentAttemptNotReadyError";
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

function paymentIdempotencyKey(orderId: string, key: string) {
	return `${orderId}:${key}`;
}

export async function createPaymentAttempt(
	input: CreatePaymentAttemptInput,
): Promise<CreatePaymentAttemptResult> {
	const scopedKey = paymentIdempotencyKey(input.orderId, input.idempotencyKey);
	const attempt = await db.transaction(async (tx) => {
		const [order] = await tx
			.select({
				id: orders.id,
				orderNumber: orders.orderNumber,
				totalAmount: orders.totalAmount,
				currency: orders.currency,
				customerEmail: orders.customerEmail,
				paymentStatus: orders.paymentStatus,
				status: orders.status,
			})
			.from(orders)
			.where(eq(orders.id, input.orderId))
			.for("update")
			.limit(1);
		if (!order) throw new OrderNotFoundError();

		const [existing] = await tx
			.select()
			.from(paymentAttempts)
			.where(eq(paymentAttempts.idempotencyKey, scopedKey))
			.limit(1);
		if (existing) return existing;

		if (
			order.status !== "pending_payment" ||
			order.paymentStatus !== "unpaid"
		) {
			throw new PaymentAttemptExistsError(order.id);
		}

		const [active] = await tx
			.select()
			.from(paymentAttempts)
			.where(
				and(
					eq(paymentAttempts.orderId, order.id),
					inArray(paymentAttempts.status, ["created", "processing"]),
				),
			)
			.orderBy(desc(paymentAttempts.createdAt))
			.limit(1);
		if (active) throw new PaymentAttemptExistsError(order.id);

		const [created] = await tx
			.insert(paymentAttempts)
			.values({
				orderId: order.id,
				provider: "stripe",
				status: "created",
				amount: order.totalAmount,
				currency: order.currency,
				idempotencyKey: scopedKey,
			})
			.returning();
		return created;
	});

	if (attempt.stripeCheckoutSessionId) {
		return {
			attempt,
			checkoutUrl:
				attempt.status === "created" || attempt.status === "processing"
					? await getCheckoutUrl(attempt.stripeCheckoutSessionId)
					: null,
		};
	}

	const [order] = await db
		.select({
			id: orders.id,
			orderNumber: orders.orderNumber,
			totalAmount: orders.totalAmount,
			currency: orders.currency,
			customerEmail: orders.customerEmail,
		})
		.from(orders)
		.where(eq(orders.id, input.orderId))
		.limit(1);
	if (!order) throw new OrderNotFoundError();

	// The attempt is persisted before the Stripe call. If the call times out or
	// saving the returned session fails, retrying this key resumes the same
	// attempt and Stripe's idempotency key returns the same Checkout Session.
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
			success_url: `${process.env.BETTER_AUTH_URL ?? DEFAULT_BASE_URL}/account?payment=success`,
			cancel_url: `${process.env.BETTER_AUTH_URL ?? DEFAULT_BASE_URL}/account?payment=cancelled`,
		},
		{
			idempotencyKey: `${STRIPE_SESSION_IDEMPOTENCY_PREFIX}${scopedKey}`,
		},
	);

	const [savedAttempt] = await db
		.update(paymentAttempts)
		.set({
			stripeCheckoutSessionId: session.id,
			updatedAt: new Date(),
		})
		.where(eq(paymentAttempts.id, attempt.id))
		.returning();
	if (!savedAttempt) {
		throw new Error(
			`Payment attempt disappeared while saving Stripe session: ${attempt.id}`,
		);
	}
	return { attempt: savedAttempt, checkoutUrl: session.url ?? null };
}

export type WebhookOutcome =
	| { skipped: true }
	| { fulfilled: true }
	| { released: true }
	| { refunded: "late" | "duplicate" };

function safeWebhookPayload(event: Stripe.Event): Record<string, unknown> {
	const object = event.data.object as { id?: string; object?: string };
	if (object.object !== "checkout.session") {
		return {
			id: event.id,
			type: event.type,
			created: event.created,
			livemode: event.livemode,
			data: {
				object: { id: object.id ?? null, object: object.object ?? null },
			},
		};
	}

	const session = object as Stripe.Checkout.Session;
	return {
		id: event.id,
		type: event.type,
		created: event.created,
		livemode: event.livemode,
		data: {
			object: {
				id: session.id,
				object: session.object,
				mode: session.mode,
				payment_status: session.payment_status,
				amount_total: session.amount_total,
				currency: session.currency,
				payment_intent: paymentIntentId(session),
				metadata: { orderId: session.metadata?.orderId ?? null },
			},
		},
	};
}

export async function handlePaymentWebhookEvent(
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	// Persist receipt independently from event processing. If fulfillment fails,
	// the processing transaction rolls back but this inbox row remains retryable.
	await db
		.insert(paymentWebhookEvents)
		.values({
			providerEventId: event.id,
			eventType: event.type,
			status: "received",
			payload: safeWebhookPayload(event),
			attemptCount: 0,
		})
		.onConflictDoNothing({ target: paymentWebhookEvents.providerEventId });

	let confirmedOrder: {
		email: string;
		orderNumber: string;
		totalAmount: number;
		currency: string;
	} | null = null;

	try {
		const outcome = await db.transaction(async (tx) => {
			const [existing] = await tx
				.select()
				.from(paymentWebhookEvents)
				.where(eq(paymentWebhookEvents.providerEventId, event.id))
				.for("update")
				.limit(1);
			if (!existing || existing.status === "processed") {
				return { skipped: true as const };
			}

			await tx
				.update(paymentWebhookEvents)
				.set({
					status: "processing",
					attemptCount: existing.attemptCount + 1,
					lastError: null,
				})
				.where(eq(paymentWebhookEvents.providerEventId, event.id));

			const outcome = await dispatchEvent(tx, event, (order) => {
				confirmedOrder = {
					email: order.customerEmail,
					orderNumber: order.orderNumber,
					totalAmount: order.totalAmount,
					currency: order.currency,
				};
			});

			await tx
				.update(paymentWebhookEvents)
				.set({ status: "processed", processedAt: new Date(), lastError: null })
				.where(eq(paymentWebhookEvents.providerEventId, event.id));

			return outcome;
		});

		if (confirmedOrder) {
			try {
				await sendOrderConfirmationEmail(confirmedOrder);
			} catch (emailError) {
				console.error("Order confirmation email error:", emailError);
			}
		}

		if ("released" in outcome && outcome.released) {
			await invalidateCatalogCache();
		}

		return outcome;
	} catch (error) {
		// The transaction rolled back; record the failure separately so Stripe's
		// retry can be traced and the event can be retried.
		await db
			.update(paymentWebhookEvents)
			.set({
				status: "failed",
				lastError: error instanceof Error ? error.message : String(error),
			})
			.where(
				and(
					eq(paymentWebhookEvents.providerEventId, event.id),
					ne(paymentWebhookEvents.status, "processed"),
				),
			);
		throw error;
	}
}

async function dispatchEvent(
	tx: InventoryTransaction,
	event: Stripe.Event,
	onOrderConfirmed?: (order: typeof orders.$inferSelect) => void,
): Promise<WebhookOutcome> {
	switch (event.type) {
		case "checkout.session.completed":
		case "checkout.session.async_payment_succeeded":
			return fulfillCheckoutSession(tx, event, onOrderConfirmed);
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

// A webhook can arrive before the Stripe session id is saved on the attempt.
// When the session belongs to an order still awaiting payment, fail the
// delivery so Stripe retries instead of marking the event permanently handled.
async function findPaymentAttemptOrDefer(
	tx: InventoryTransaction,
	session: Stripe.Checkout.Session,
) {
	const attempt = await findPaymentAttempt(tx, session.id);
	if (attempt) return attempt;

	const orderId = session.metadata?.orderId;
	if (orderId) {
		const order = await lockOrder(tx, orderId);
		if (
			order?.status === "pending_payment" &&
			order.paymentStatus === "unpaid"
		) {
			throw new PaymentAttemptNotReadyError(orderId);
		}
	}
	return undefined;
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

async function refundRecoveredPayment(
	tx: InventoryTransaction,
	{
		event,
		order,
		attempt,
		session,
		reason,
	}: {
		event: Stripe.Event;
		order: typeof orders.$inferSelect;
		attempt: typeof paymentAttempts.$inferSelect;
		session: Stripe.Checkout.Session;
		reason: "late" | "duplicate";
	},
): Promise<WebhookOutcome> {
	const intentId = paymentIntentId(session);
	if (!intentId) {
		throw new Error("Une session payée ne contient pas de PaymentIntent.");
	}

	// Stripe's idempotency key makes a webhook retry safe if the refund succeeds
	// but the surrounding database transaction fails before it can be recorded.
	await getStripe().refunds.create(
		{ payment_intent: intentId },
		{
			idempotencyKey: `${STRIPE_REFUND_IDEMPOTENCY_PREFIX}${intentId}`,
		},
	);

	const now = new Date();
	await tx
		.update(paymentAttempts)
		.set({
			status: "refunded",
			stripePaymentIntentId: intentId,
			updatedAt: now,
		})
		.where(eq(paymentAttempts.id, attempt.id));
	await tx.insert(orderEvents).values({
		orderId: order.id,
		eventType:
			reason === "late"
				? "payment_late_refunded"
				: "payment_duplicate_refunded",
		fromStatus: order.status,
		toStatus: order.status,
		note:
			reason === "late"
				? "Paiement reçu après l’expiration de la commande — remboursement demandé"
				: "Paiement supplémentaire reçu — remboursement demandé",
		metadata: {
			stripeEventId: event.id,
			paymentAttemptId: attempt.id,
			stripePaymentIntentId: intentId,
		},
	});
	return { refunded: reason };
}

async function fulfillCheckoutSession(
	tx: InventoryTransaction,
	event: Stripe.Event,
	onOrderConfirmed?: (order: typeof orders.$inferSelect) => void,
): Promise<WebhookOutcome> {
	const session = event.data.object as Stripe.Checkout.Session;
	if (session.payment_status !== "paid") return { skipped: true };

	const attempt = await findPaymentAttemptOrDefer(tx, session);
	if (!attempt) return { skipped: true };
	if (
		session.amount_total == null ||
		Number(session.amount_total) !== Number(attempt.amount) ||
		session.currency?.toUpperCase() !== attempt.currency
	) {
		throw new Error(
			"Le montant ou la devise de la session Stripe ne correspond pas à la commande.",
		);
	}
	if (
		session.metadata?.orderId &&
		session.metadata.orderId !== attempt.orderId
	) {
		throw new Error("La commande de la session Stripe ne correspond pas.");
	}

	const order = await lockOrder(tx, attempt.orderId);
	if (!order) return { skipped: true };
	if (order.paymentStatus === "paid") {
		if (
			attempt.status === "succeeded" &&
			attempt.stripePaymentIntentId === paymentIntentId(session)
		) {
			return { skipped: true };
		}
		return refundRecoveredPayment(tx, {
			event,
			order,
			attempt,
			session,
			reason: "duplicate",
		});
	}

	const reservation = await findActiveReservation(tx, order.id);
	const now = new Date();
	if (
		order.status === "cancelled" ||
		order.paymentStatus === "failed" ||
		!reservation ||
		reservation.expiresAt.getTime() <= now.getTime()
	) {
		const reservationExpired =
			reservation !== undefined &&
			reservation.expiresAt.getTime() <= now.getTime();
		if (reservation) {
			await releaseInventoryReservationInTransaction(tx, reservation.id, {
				reason: "released",
			});
		}
		if (reservationExpired) {
			await tx
				.update(orders)
				.set({ status: "cancelled", paymentStatus: "failed", updatedAt: now })
				.where(eq(orders.id, order.id));
			await tx.insert(orderEvents).values({
				orderId: order.id,
				eventType: "reservation_expired",
				fromStatus: order.status,
				toStatus: "cancelled",
				note: "Paiement reçu après l’expiration de la réservation — stock libéré",
				metadata: { reservationId: reservation.id, stripeEventId: event.id },
			});
		}
		return refundRecoveredPayment(tx, {
			event,
			order: reservationExpired ? { ...order, status: "cancelled" } : order,
			attempt,
			session,
			reason: "late",
		});
	}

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

	onOrderConfirmed?.(order);

	return { fulfilled: true };
}

async function releaseCheckoutSession(
	tx: InventoryTransaction,
	event: Stripe.Event,
): Promise<WebhookOutcome> {
	const session = event.data.object as Stripe.Checkout.Session;
	const attempt = await findPaymentAttemptOrDefer(tx, session);
	if (!attempt) return { skipped: true };

	const order = await lockOrder(tx, attempt.orderId);
	if (!order) return { skipped: true };
	if (
		order.paymentStatus === "paid" ||
		order.status !== "pending_payment" ||
		(order.paymentStatus !== "unpaid" && order.paymentStatus !== "processing")
	) {
		return { skipped: true };
	}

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
