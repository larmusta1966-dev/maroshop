import type { ExtractTablesWithRelations } from "drizzle-orm";
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type { NodePgTransaction } from "drizzle-orm/node-postgres";

import { db } from "#/db";
import type * as schema from "#/db/schema";
import {
	inventoryLots,
	inventoryMovements,
	inventoryReservationItems,
	inventoryReservations,
	orderItems,
	orders,
} from "#/db/schema";

export type InventoryTransaction = NodePgTransaction<
	typeof schema,
	ExtractTablesWithRelations<typeof schema>
>;

export type InventoryReservationStatus =
	(typeof schema.inventoryReservationStatusEnum.enumValues)[number];

export type InventoryReservationAllocation = {
	lotId: string;
	variantId: string;
	quantity: number;
};

export type InventoryReservationResult = {
	reservationId: string;
	orderId: string;
	status: InventoryReservationStatus;
	expiresAt: Date;
	allocations: InventoryReservationAllocation[];
	changed: boolean;
};

export type ReserveOrderInventoryOptions = {
	expiresInMs?: number;
};

export type ReleaseInventoryReservationOptions = {
	reason?: "released" | "expired";
	actorUserId?: string;
};

const DEFAULT_RESERVATION_TTL_MS = 15 * 60 * 1000;
const MAX_RESERVATION_TTL_MS = 24 * 60 * 60 * 1000;
const STORE_TIME_ZONE = "Asia/Tokyo";

type ReservationRow = typeof inventoryReservations.$inferSelect;
type OrderStockRow = Pick<
	typeof orders.$inferSelect,
	"id" | "status" | "paymentStatus"
>;

export class InventoryOrderNotFoundError extends Error {
	constructor(orderId: string) {
		super(`Order not found: ${orderId}`);
		this.name = "InventoryOrderNotFoundError";
	}
}

export class InventoryOrderNotReservableError extends Error {
	constructor(orderId: string, message = "Order is not awaiting payment") {
		super(`${message}: ${orderId}`);
		this.name = "InventoryOrderNotReservableError";
	}
}

export class InventoryOrderHasNoItemsError extends Error {
	constructor(orderId: string) {
		super(`Order has no reservable line items: ${orderId}`);
		this.name = "InventoryOrderHasNoItemsError";
	}
}

export class InventoryOrderLineUnavailableError extends Error {
	constructor(orderId: string, variantId: string | null) {
		super(
			`Order ${orderId} has a line without an active variant (${variantId ?? "missing"})`,
		);
		this.name = "InventoryOrderLineUnavailableError";
	}
}

export class InsufficientInventoryError extends Error {
	readonly available: number;
	readonly requested: number;
	readonly variantId: string;

	constructor(variantId: string, requested: number, available: number) {
		super(
			`Insufficient available inventory for variant ${variantId}: requested ${requested}, available ${available}`,
		);
		this.name = "InsufficientInventoryError";
		this.variantId = variantId;
		this.requested = requested;
		this.available = available;
	}
}

export class InventoryReservationNotFoundError extends Error {
	constructor(reservationId: string) {
		super(`Inventory reservation not found: ${reservationId}`);
		this.name = "InventoryReservationNotFoundError";
	}
}

export class InventoryReservationStateError extends Error {
	constructor(reservationId: string, status: string, action: string) {
		super(
			`Cannot ${action} reservation ${reservationId} while it is ${status}`,
		);
		this.name = "InventoryReservationStateError";
	}
}

export class InventoryReservationExpiredError extends Error {
	constructor(reservationId: string) {
		super(`Inventory reservation has expired: ${reservationId}`);
		this.name = "InventoryReservationExpiredError";
	}
}

export class InventoryReservationNotExpiredError extends Error {
	constructor(reservationId: string) {
		super(`Inventory reservation is not yet expired: ${reservationId}`);
		this.name = "InventoryReservationNotExpiredError";
	}
}

export class InventoryBalanceInvariantError extends Error {
	constructor(lotId: string) {
		super(`Inventory balance changed unexpectedly for lot ${lotId}`);
		this.name = "InventoryBalanceInvariantError";
	}
}

function validateReservationTtl(expiresInMs: number) {
	if (
		!Number.isSafeInteger(expiresInMs) ||
		expiresInMs < 1_000 ||
		expiresInMs > MAX_RESERVATION_TTL_MS
	) {
		throw new RangeError(
			`Reservation TTL must be between 1 second and ${MAX_RESERVATION_TTL_MS} milliseconds`,
		);
	}
}

function assertPositiveQuantity(value: number, label: string) {
	if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) {
		throw new RangeError(`${label} must be a positive PostgreSQL integer`);
	}
}

async function lockOrder(
	tx: InventoryTransaction,
	orderId: string,
): Promise<OrderStockRow> {
	const [order] = await tx
		.select({
			id: orders.id,
			status: orders.status,
			paymentStatus: orders.paymentStatus,
		})
		.from(orders)
		.where(eq(orders.id, orderId))
		.for("update")
		.limit(1);

	if (!order) throw new InventoryOrderNotFoundError(orderId);
	return order;
}

async function getReservationSnapshot(
	tx: InventoryTransaction,
	reservation: ReservationRow,
	changed: boolean,
): Promise<InventoryReservationResult> {
	const allocations = await tx
		.select({
			lotId: inventoryReservationItems.lotId,
			variantId: inventoryLots.variantId,
			quantity: inventoryReservationItems.quantity,
		})
		.from(inventoryReservationItems)
		.innerJoin(
			inventoryLots,
			eq(inventoryReservationItems.lotId, inventoryLots.id),
		)
		.where(eq(inventoryReservationItems.reservationId, reservation.id))
		.orderBy(asc(inventoryLots.variantId), asc(inventoryLots.id));

	return {
		reservationId: reservation.id,
		orderId: reservation.orderId,
		status: reservation.status,
		expiresAt: reservation.expiresAt,
		allocations,
		changed,
	};
}

async function getReservationLines(
	tx: InventoryTransaction,
	reservationId: string,
) {
	return tx
		.select({
			lotId: inventoryReservationItems.lotId,
			quantity: inventoryReservationItems.quantity,
		})
		.from(inventoryReservationItems)
		.where(eq(inventoryReservationItems.reservationId, reservationId))
		.orderBy(asc(inventoryReservationItems.lotId));
}

async function lockReservationAndOrder(
	tx: InventoryTransaction,
	reservationId: string,
) {
	const [unlockedReservation] = await tx
		.select({ orderId: inventoryReservations.orderId })
		.from(inventoryReservations)
		.where(eq(inventoryReservations.id, reservationId))
		.limit(1);

	if (!unlockedReservation)
		throw new InventoryReservationNotFoundError(reservationId);

	const order = await lockOrder(tx, unlockedReservation.orderId);

	const [reservation] = await tx
		.select()
		.from(inventoryReservations)
		.where(eq(inventoryReservations.id, reservationId))
		.for("update")
		.limit(1);

	if (!reservation) throw new InventoryReservationNotFoundError(reservationId);

	return { reservation, order };
}

async function releaseLockedReservation(
	tx: InventoryTransaction,
	reservation: ReservationRow,
	{
		reason,
		actorUserId,
		now,
	}: {
		reason: "released" | "expired";
		actorUserId?: string;
		now: Date;
	},
) {
	if (reservation.status === "released" || reservation.status === "expired") {
		return false;
	}

	if (reason === "expired") {
		if (reservation.status !== "active") {
			throw new InventoryReservationStateError(
				reservation.id,
				reservation.status,
				"expire",
			);
		}
		if (reservation.expiresAt.getTime() > now.getTime()) {
			throw new InventoryReservationNotExpiredError(reservation.id);
		}
	}

	const lines = await getReservationLines(tx, reservation.id);
	if (lines.length === 0) {
		throw new InventoryReservationStateError(
			reservation.id,
			"empty",
			"release",
		);
	}

	const lotIds = lines.map((line) => line.lotId);
	const lockedLots = await tx
		.select({ id: inventoryLots.id })
		.from(inventoryLots)
		.where(inArray(inventoryLots.id, lotIds))
		.orderBy(asc(inventoryLots.id))
		.for("update");
	if (lockedLots.length !== lotIds.length) {
		throw new InventoryBalanceInvariantError(
			lotIds.find((lotId) => !lockedLots.some((lot) => lot.id === lotId)) ??
				lotIds[0],
		);
	}

	const releasesAllocatedStock = reservation.status === "allocated";
	const movementType = releasesAllocatedStock
		? "allocation_released"
		: "reservation_released";
	for (const line of lines) {
		const updated = await tx
			.update(inventoryLots)
			.set(
				releasesAllocatedStock
					? {
							allocatedQuantity: sql`${inventoryLots.allocatedQuantity} - ${line.quantity}`,
							updatedAt: now,
						}
					: {
							reservedQuantity: sql`${inventoryLots.reservedQuantity} - ${line.quantity}`,
							updatedAt: now,
						},
			)
			.where(
				and(
					eq(inventoryLots.id, line.lotId),
					releasesAllocatedStock
						? gte(inventoryLots.allocatedQuantity, line.quantity)
						: gte(inventoryLots.reservedQuantity, line.quantity),
				),
			)
			.returning({ id: inventoryLots.id });

		if (updated.length !== 1)
			throw new InventoryBalanceInvariantError(line.lotId);

		await tx.insert(inventoryMovements).values({
			lotId: line.lotId,
			orderId: reservation.orderId,
			reservationId: reservation.id,
			actorUserId: actorUserId ?? null,
			type: movementType,
			reservedDelta: releasesAllocatedStock ? 0 : -line.quantity,
			allocatedDelta: releasesAllocatedStock ? -line.quantity : 0,
			note: reason === "expired" ? "Checkout reservation expired" : null,
		});
	}

	await tx
		.update(inventoryReservations)
		.set({
			status: reason,
			releasedAt: now,
			updatedAt: now,
		})
		.where(eq(inventoryReservations.id, reservation.id));

	return true;
}

export async function reserveOrderInventory(
	orderId: string,
	options: ReserveOrderInventoryOptions = {},
) {
	return db.transaction((tx) =>
		reserveOrderInventoryInTransaction(tx, orderId, options),
	);
}

export async function reserveOrderInventoryInTransaction(
	tx: InventoryTransaction,
	orderId: string,
	options: ReserveOrderInventoryOptions = {},
) {
	const expiresInMs = options.expiresInMs ?? DEFAULT_RESERVATION_TTL_MS;
	validateReservationTtl(expiresInMs);

	const order = await lockOrder(tx, orderId);
	if (order.status !== "pending_payment") {
		throw new InventoryOrderNotReservableError(orderId);
	}

	const now = new Date();
	const [existing] = await tx
		.select()
		.from(inventoryReservations)
		.where(eq(inventoryReservations.orderId, orderId))
		.orderBy(desc(inventoryReservations.createdAt))
		.limit(1)
		.for("update");

	if (existing?.status === "active") {
		if (existing.expiresAt.getTime() > now.getTime()) {
			return getReservationSnapshot(tx, existing, false);
		}
		if (order.paymentStatus !== "unpaid") {
			throw new InventoryReservationExpiredError(existing.id);
		}
		await releaseLockedReservation(tx, existing, {
			reason: "expired",
			now,
		});
	}

	if (existing?.status === "committed" || existing?.status === "allocated") {
		return getReservationSnapshot(tx, existing, false);
	}
	if (order.paymentStatus !== "unpaid") {
		throw new InventoryOrderNotReservableError(
			orderId,
			"Order already has a payment in progress",
		);
	}

	const orderLines = await tx
		.select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
		.from(orderItems)
		.where(eq(orderItems.orderId, orderId))
		.orderBy(asc(orderItems.variantId), asc(orderItems.lineNumber));

	if (orderLines.length === 0) throw new InventoryOrderHasNoItemsError(orderId);

	const quantitiesByVariant = new Map<string, number>();
	for (const line of orderLines) {
		if (!line.variantId) {
			throw new InventoryOrderLineUnavailableError(orderId, line.variantId);
		}
		assertPositiveQuantity(line.quantity, "Order line quantity");
		const next = (quantitiesByVariant.get(line.variantId) ?? 0) + line.quantity;
		assertPositiveQuantity(next, "Combined variant quantity");
		quantitiesByVariant.set(line.variantId, next);
	}

	const variantIds = [...quantitiesByVariant.keys()].sort((a, b) =>
		a.localeCompare(b),
	);
	// All inventory operations lock lots by primary key. FEFO is applied after
	// locking, so two orders spanning different variants cannot invert lock order.
	const lockedLots = await tx
		.select()
		.from(inventoryLots)
		.where(
			and(
				inArray(inventoryLots.variantId, variantIds),
				eq(inventoryLots.isQuarantined, false),
				or(
					isNull(inventoryLots.bestBeforeAt),
					gte(
						inventoryLots.bestBeforeAt,
						sql`(now() at time zone ${STORE_TIME_ZONE})::date`,
					),
				),
			),
		)
		.orderBy(asc(inventoryLots.id))
		.for("update");
	const lotsByVariant = new Map<string, (typeof lockedLots)[number][]>();
	for (const lot of lockedLots) {
		const lots = lotsByVariant.get(lot.variantId) ?? [];
		lots.push(lot);
		lotsByVariant.set(lot.variantId, lots);
	}

	const plannedAllocations: InventoryReservationAllocation[] = [];
	for (const [variantId, requested] of [...quantitiesByVariant].sort(
		([a], [b]) => a.localeCompare(b),
	)) {
		const lots = (lotsByVariant.get(variantId) ?? []).sort((a, b) => {
			if (a.bestBeforeAt === null && b.bestBeforeAt !== null) return 1;
			if (a.bestBeforeAt !== null && b.bestBeforeAt === null) return -1;
			if (a.bestBeforeAt !== b.bestBeforeAt) {
				return (a.bestBeforeAt ?? "").localeCompare(b.bestBeforeAt ?? "");
			}
			return (
				a.receivedAt.getTime() - b.receivedAt.getTime() ||
				a.id.localeCompare(b.id)
			);
		});
		let remaining = requested;
		let available = 0;
		for (const lot of lots) {
			const lotAvailable =
				lot.onHandQuantity - lot.reservedQuantity - lot.allocatedQuantity;
			available += lotAvailable;
			if (remaining === 0 || lotAvailable <= 0) continue;

			const quantity = Math.min(remaining, lotAvailable);
			plannedAllocations.push({ lotId: lot.id, variantId, quantity });
			remaining -= quantity;
		}

		if (remaining > 0) {
			throw new InsufficientInventoryError(
				variantId,
				requested,
				Math.max(0, available),
			);
		}
	}

	const expiresAt = new Date(now.getTime() + expiresInMs);
	const [reservation] = await tx
		.insert(inventoryReservations)
		.values({ orderId, expiresAt })
		.returning();
	if (!reservation) throw new Error("Inventory reservation was not created");

	for (const allocation of plannedAllocations) {
		const updated = await tx
			.update(inventoryLots)
			.set({
				reservedQuantity: sql`${inventoryLots.reservedQuantity} + ${allocation.quantity}`,
				updatedAt: now,
			})
			.where(
				and(
					eq(inventoryLots.id, allocation.lotId),
					sql`${inventoryLots.onHandQuantity} - ${inventoryLots.reservedQuantity} - ${inventoryLots.allocatedQuantity} >= ${allocation.quantity}`,
				),
			)
			.returning({ id: inventoryLots.id });

		if (updated.length !== 1)
			throw new InventoryBalanceInvariantError(allocation.lotId);

		await tx.insert(inventoryReservationItems).values({
			reservationId: reservation.id,
			lotId: allocation.lotId,
			quantity: allocation.quantity,
		});
		await tx.insert(inventoryMovements).values({
			lotId: allocation.lotId,
			orderId,
			reservationId: reservation.id,
			type: "reserved",
			reservedDelta: allocation.quantity,
		});
	}

	return getReservationSnapshot(tx, reservation, true);
}

export async function commitInventoryReservation(reservationId: string) {
	return db.transaction((tx) =>
		commitInventoryReservationInTransaction(tx, reservationId),
	);
}

export async function commitInventoryReservationInTransaction(
	tx: InventoryTransaction,
	reservationId: string,
) {
	const { reservation, order } = await lockReservationAndOrder(
		tx,
		reservationId,
	);
	if (order.status === "cancelled") {
		throw new InventoryOrderNotReservableError(
			order.id,
			"Cancelled orders cannot commit inventory",
		);
	}
	if (
		reservation.status === "committed" ||
		reservation.status === "allocated"
	) {
		return getReservationSnapshot(tx, reservation, false);
	}
	if (reservation.status !== "active") {
		throw new InventoryReservationStateError(
			reservation.id,
			reservation.status,
			"commit",
		);
	}
	if (order.paymentStatus !== "paid") {
		throw new InventoryOrderNotReservableError(
			order.id,
			"Only paid orders can commit inventory",
		);
	}

	// The expiresAt deadline only releases reservations for orders that are still
	// unpaid. A payment captured while the hold was in flight (or after its TTL)
	// must still commit, so no expiry check is applied here.
	const now = new Date();
	const [updated] = await tx
		.update(inventoryReservations)
		.set({ status: "committed", committedAt: now, updatedAt: now })
		.where(
			and(
				eq(inventoryReservations.id, reservation.id),
				eq(inventoryReservations.status, "active"),
			),
		)
		.returning();
	if (!updated) {
		throw new InventoryReservationStateError(
			reservation.id,
			reservation.status,
			"commit",
		);
	}

	return getReservationSnapshot(tx, updated, true);
}

export async function allocateInventoryReservation(
	reservationId: string,
	actorUserId?: string,
) {
	return db.transaction((tx) =>
		allocateInventoryReservationInTransaction(tx, reservationId, actorUserId),
	);
}

export async function allocateInventoryReservationInTransaction(
	tx: InventoryTransaction,
	reservationId: string,
	actorUserId?: string,
) {
	const { reservation, order } = await lockReservationAndOrder(
		tx,
		reservationId,
	);
	if (order.status === "cancelled") {
		throw new InventoryOrderNotReservableError(
			order.id,
			"Cancelled orders cannot allocate inventory",
		);
	}
	if (order.paymentStatus !== "paid") {
		throw new InventoryOrderNotReservableError(
			order.id,
			"Only paid orders can allocate inventory",
		);
	}
	if (reservation.status === "allocated") {
		return getReservationSnapshot(tx, reservation, false);
	}
	if (reservation.status !== "committed") {
		throw new InventoryReservationStateError(
			reservation.id,
			reservation.status,
			"allocate",
		);
	}

	const lines = await getReservationLines(tx, reservation.id);
	if (lines.length === 0) {
		throw new InventoryReservationStateError(
			reservation.id,
			"empty",
			"allocate",
		);
	}

	const lotIds = lines.map((line) => line.lotId);
	const lockedLots = await tx
		.select({ id: inventoryLots.id })
		.from(inventoryLots)
		.where(inArray(inventoryLots.id, lotIds))
		.orderBy(asc(inventoryLots.id))
		.for("update");
	if (lockedLots.length !== lotIds.length) {
		throw new InventoryBalanceInvariantError(
			lotIds.find((lotId) => !lockedLots.some((lot) => lot.id === lotId)) ??
				lotIds[0],
		);
	}

	const now = new Date();
	for (const line of lines) {
		const updated = await tx
			.update(inventoryLots)
			.set({
				reservedQuantity: sql`${inventoryLots.reservedQuantity} - ${line.quantity}`,
				allocatedQuantity: sql`${inventoryLots.allocatedQuantity} + ${line.quantity}`,
				updatedAt: now,
			})
			.where(
				and(
					eq(inventoryLots.id, line.lotId),
					gte(inventoryLots.reservedQuantity, line.quantity),
				),
			)
			.returning({ id: inventoryLots.id });

		if (updated.length !== 1)
			throw new InventoryBalanceInvariantError(line.lotId);

		await tx.insert(inventoryMovements).values({
			lotId: line.lotId,
			orderId: reservation.orderId,
			reservationId: reservation.id,
			actorUserId: actorUserId ?? null,
			type: "allocated",
			reservedDelta: -line.quantity,
			allocatedDelta: line.quantity,
		});
	}

	const [updatedReservation] = await tx
		.update(inventoryReservations)
		.set({ status: "allocated", updatedAt: now })
		.where(
			and(
				eq(inventoryReservations.id, reservation.id),
				eq(inventoryReservations.status, "committed"),
			),
		)
		.returning();
	if (!updatedReservation) {
		throw new InventoryReservationStateError(
			reservation.id,
			reservation.status,
			"allocate",
		);
	}

	return getReservationSnapshot(tx, updatedReservation, true);
}

export async function releaseInventoryReservation(
	reservationId: string,
	options: ReleaseInventoryReservationOptions = {},
) {
	return db.transaction((tx) =>
		releaseInventoryReservationInTransaction(tx, reservationId, options),
	);
}

export async function releaseInventoryReservationInTransaction(
	tx: InventoryTransaction,
	reservationId: string,
	options: ReleaseInventoryReservationOptions = {},
) {
	const { reservation, order } = await lockReservationAndOrder(
		tx,
		reservationId,
	);
	if (
		options.reason === "expired" &&
		(order.paymentStatus !== "unpaid" || order.status !== "pending_payment")
	) {
		throw new InventoryReservationStateError(
			reservation.id,
			`${order.status}/${order.paymentStatus}`,
			"expire while payment is active",
		);
	}
	const changed = await releaseLockedReservation(tx, reservation, {
		reason: options.reason ?? "released",
		actorUserId: options.actorUserId,
		now: new Date(),
	});
	const [updated] = await tx
		.select()
		.from(inventoryReservations)
		.where(eq(inventoryReservations.id, reservation.id))
		.limit(1);
	if (!updated) throw new InventoryReservationNotFoundError(reservationId);
	return getReservationSnapshot(tx, updated, changed);
}

export async function expireInventoryReservation(reservationId: string) {
	return releaseInventoryReservation(reservationId, { reason: "expired" });
}

export async function expireInventoryReservationInTransaction(
	tx: InventoryTransaction,
	reservationId: string,
) {
	return releaseInventoryReservationInTransaction(tx, reservationId, {
		reason: "expired",
	});
}
