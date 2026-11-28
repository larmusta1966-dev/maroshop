import { and, asc, eq, inArray, lte } from "drizzle-orm";

import { db } from "#/db";
import {
	inventoryReservations,
	orderEvents,
	orders,
	paymentAttempts,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";
import {
	expireInventoryReservationInTransaction,
	InventoryOrderNotReservableError,
	InventoryReservationNotExpiredError,
	InventoryReservationNotFoundError,
	InventoryReservationStateError,
} from "#/lib/inventory.server";

const DEFAULT_BATCH_SIZE = 100;

export type ExpireUnpaidReservationsResult = {
	scanned: number;
	expired: number;
	skipped: number;
	failed: number;
};

export type ExpireUnpaidReservationsOptions = {
	now?: Date;
	limit?: number;
};

/**
 * Releases reservations whose TTL has elapsed on orders that are still unpaid.
 * Each reservation is expired together with its order state change in its own
 * transaction, so a payment that lands mid-sweep wins and the order is skipped.
 */
export async function expireUnpaidReservations(
	options: ExpireUnpaidReservationsOptions = {},
): Promise<ExpireUnpaidReservationsResult> {
	const now = options.now ?? new Date();
	const limit = options.limit ?? DEFAULT_BATCH_SIZE;

	const candidates = await db
		.select({
			id: inventoryReservations.id,
			orderId: inventoryReservations.orderId,
		})
		.from(inventoryReservations)
		.innerJoin(orders, eq(orders.id, inventoryReservations.orderId))
		.where(
			and(
				eq(inventoryReservations.status, "active"),
				lte(inventoryReservations.expiresAt, now),
				eq(orders.paymentStatus, "unpaid"),
				eq(orders.status, "pending_payment"),
			),
		)
		.orderBy(asc(inventoryReservations.expiresAt))
		.limit(limit);

	let expired = 0;
	let skipped = 0;
	let failed = 0;

	for (const candidate of candidates) {
		try {
			await db.transaction(async (tx) => {
				await expireInventoryReservationInTransaction(tx, candidate.id);

				await tx
					.update(orders)
					.set({ status: "cancelled", paymentStatus: "failed", updatedAt: now })
					.where(eq(orders.id, candidate.orderId));

				await tx
					.update(paymentAttempts)
					.set({ status: "failed", updatedAt: now })
					.where(
						and(
							eq(paymentAttempts.orderId, candidate.orderId),
							inArray(paymentAttempts.status, ["created", "processing"]),
						),
					);

				await tx.insert(orderEvents).values({
					orderId: candidate.orderId,
					eventType: "reservation_expired",
					fromStatus: "pending_payment",
					toStatus: "cancelled",
					note: "Réservation expirée — stock libéré et commande annulée",
					metadata: { reservationId: candidate.id },
				});
			});
			expired += 1;
		} catch (error) {
			// Another worker released the hold, the TTL was extended, or a payment
			// completed between the scan and this transaction. That is a no-op.
			if (
				error instanceof InventoryReservationStateError ||
				error instanceof InventoryReservationNotFoundError ||
				error instanceof InventoryReservationNotExpiredError ||
				error instanceof InventoryOrderNotReservableError
			) {
				skipped += 1;
				continue;
			}
			failed += 1;
			console.error(
				`⚠️ Échec de l'expiration de la réservation ${candidate.id} :`,
				error,
			);
		}
	}

	if (failed > 0) {
		console.error(
			"[reservation-expiry] alert: sweep reported failed reservations",
			{
				scanned: candidates.length,
				expired,
				skipped,
				failed,
			},
		);
	}

	if (expired > 0) {
		await invalidateCatalogCache();
	}

	return { scanned: candidates.length, expired, skipped, failed };
}
