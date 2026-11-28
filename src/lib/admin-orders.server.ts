import {
	and,
	asc,
	count,
	desc,
	eq,
	ilike,
	inArray,
	or,
	type SQL,
} from "drizzle-orm";

import { db } from "#/db";
import {
	inventoryReservations,
	orderAddresses,
	orderEvents,
	orderItems,
	orders,
	paymentAttempts,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";
import {
	allocateInventoryReservationInTransaction,
	releaseInventoryReservationInTransaction,
} from "#/lib/inventory.server";
import type {
	FulfillmentTargetStatus,
	OrderStatus,
	PaymentStatus,
	ReservationStatus,
} from "#/lib/order-display";
import {
	sendOrderCancellationEmail,
	sendOrderFulfillmentEmail,
} from "#/lib/order-email";
import type {
	CustomerOrderAddress,
	CustomerOrderItem,
} from "#/lib/orders.server";
import { getStripe } from "#/lib/stripe";

export type AdminOrderStatusFilter = "all" | OrderStatus;

export type AdminOrder = {
	id: string;
	orderNumber: string;
	customerEmail: string;
	status: OrderStatus;
	paymentStatus: PaymentStatus;
	reservationStatus: ReservationStatus | null;
	currency: string;
	totalAmount: number;
	createdAt: string;
	placedAt: string | null;
	items: CustomerOrderItem[];
	shippingAddress: CustomerOrderAddress | null;
};

export type AdminOrderListResult = {
	orders: AdminOrder[];
	total: number;
	page: number;
	pageSize: number;
};

export class AdminOrderNotFoundError extends Error {
	constructor(orderId: string) {
		super(`Order ${orderId} not found`);
		this.name = "AdminOrderNotFoundError";
	}
}

export class InvalidOrderTransitionError extends Error {
	constructor(fromStatus: string, toStatus: string, reason?: string) {
		super(
			reason ?? `Cannot transition order from ${fromStatus} to ${toStatus}`,
		);
		this.name = "InvalidOrderTransitionError";
	}
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, FulfillmentTargetStatus[]> = {
	pending_payment: [],
	confirmed: ["picking"],
	picking: ["packed"],
	packed: ["shipped"],
	shipped: ["delivered"],
	delivered: [],
	cancelled: [],
};

export async function listAdminOrders({
	query = "",
	status = "all",
	page = 1,
	pageSize = 20,
}: {
	query?: string;
	status?: AdminOrderStatusFilter;
	page?: number;
	pageSize?: number;
} = {}): Promise<AdminOrderListResult> {
	const conditions: SQL[] = [];
	const trimmedQuery = query.trim();

	if (trimmedQuery.length > 0) {
		const pattern = `%${trimmedQuery}%`;
		const searchCondition = or(
			ilike(orders.orderNumber, pattern),
			ilike(orders.customerEmail, pattern),
		);
		if (searchCondition) conditions.push(searchCondition);
	}

	if (status !== "all") {
		conditions.push(eq(orders.status, status));
	}

	const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
	const safePage = Math.max(1, page);
	const offset = (safePage - 1) * pageSize;

	const [{ total }] = await db
		.select({ total: count() })
		.from(orders)
		.where(whereClause);

	if (total === 0) {
		return { orders: [], total: 0, page: safePage, pageSize };
	}

	const orderRows = await db
		.select({
			id: orders.id,
			orderNumber: orders.orderNumber,
			customerEmail: orders.customerEmail,
			status: orders.status,
			paymentStatus: orders.paymentStatus,
			currency: orders.currency,
			totalAmount: orders.totalAmount,
			createdAt: orders.createdAt,
			placedAt: orders.placedAt,
		})
		.from(orders)
		.where(whereClause)
		.orderBy(desc(orders.createdAt))
		.limit(pageSize)
		.offset(offset);

	if (orderRows.length === 0) {
		return { orders: [], total, page: safePage, pageSize };
	}

	const orderIds = orderRows.map((row) => row.id);

	const [itemRows, addressRows, reservationRows] = await Promise.all([
		db
			.select({
				id: orderItems.id,
				orderId: orderItems.orderId,
				lineNumber: orderItems.lineNumber,
				productId: orderItems.productId,
				productNameSnapshot: orderItems.productNameSnapshot,
				variantLabelSnapshot: orderItems.variantLabelSnapshot,
				skuSnapshot: orderItems.skuSnapshot,
				quantity: orderItems.quantity,
				unitPriceAmount: orderItems.unitPriceAmount,
				lineTotalAmount: orderItems.lineTotalAmount,
			})
			.from(orderItems)
			.where(inArray(orderItems.orderId, orderIds))
			.orderBy(asc(orderItems.lineNumber)),
		db
			.select({
				orderId: orderAddresses.orderId,
				type: orderAddresses.type,
				recipientName: orderAddresses.recipientName,
				addressLine1: orderAddresses.addressLine1,
				addressLine2: orderAddresses.addressLine2,
				locality: orderAddresses.locality,
				region: orderAddresses.region,
				postalCode: orderAddresses.postalCode,
				countryCode: orderAddresses.countryCode,
			})
			.from(orderAddresses)
			.where(inArray(orderAddresses.orderId, orderIds)),
		db
			.select({
				orderId: inventoryReservations.orderId,
				status: inventoryReservations.status,
				createdAt: inventoryReservations.createdAt,
			})
			.from(inventoryReservations)
			.where(inArray(inventoryReservations.orderId, orderIds))
			.orderBy(desc(inventoryReservations.createdAt)),
	]);

	const itemsByOrder = new Map<string, CustomerOrderItem[]>();
	for (const item of itemRows) {
		const list = itemsByOrder.get(item.orderId) ?? [];
		list.push({
			id: item.id,
			lineNumber: item.lineNumber,
			productId: item.productId,
			productName: item.productNameSnapshot,
			variantLabel: item.variantLabelSnapshot,
			sku: item.skuSnapshot,
			quantity: item.quantity,
			unitPriceAmount: item.unitPriceAmount,
			lineTotalAmount: item.lineTotalAmount,
		});
		itemsByOrder.set(item.orderId, list);
	}

	const addressByOrder = new Map<string, CustomerOrderAddress>();
	for (const addr of addressRows) {
		if (addr.type !== "shipping") continue;
		addressByOrder.set(addr.orderId, {
			recipientName: addr.recipientName,
			addressLine1: addr.addressLine1,
			addressLine2: addr.addressLine2,
			locality: addr.locality,
			region: addr.region,
			postalCode: addr.postalCode,
			countryCode: addr.countryCode,
		});
	}

	const reservationByOrder = new Map<string, ReservationStatus>();
	for (const res of reservationRows) {
		if (!reservationByOrder.has(res.orderId)) {
			reservationByOrder.set(res.orderId, res.status);
		}
	}

	return {
		orders: orderRows.map((order) => ({
			id: order.id,
			orderNumber: order.orderNumber,
			customerEmail: order.customerEmail,
			status: order.status,
			paymentStatus: order.paymentStatus,
			reservationStatus: reservationByOrder.get(order.id) ?? null,
			currency: order.currency,
			totalAmount: order.totalAmount,
			createdAt: order.createdAt.toISOString(),
			placedAt: order.placedAt ? order.placedAt.toISOString() : null,
			items: itemsByOrder.get(order.id) ?? [],
			shippingAddress: addressByOrder.get(order.id) ?? null,
		})),
		total,
		page: safePage,
		pageSize,
	};
}

export async function advanceAdminOrderStatus({
	orderId,
	toStatus,
	actorUserId,
	note,
}: {
	orderId: string;
	toStatus: FulfillmentTargetStatus;
	actorUserId: string;
	note?: string;
}) {
	const result = await db.transaction(async (tx) => {
		const [order] = await tx
			.select({
				id: orders.id,
				orderNumber: orders.orderNumber,
				customerEmail: orders.customerEmail,
				status: orders.status,
				paymentStatus: orders.paymentStatus,
			})
			.from(orders)
			.where(eq(orders.id, orderId))
			.for("update");

		if (!order) {
			throw new AdminOrderNotFoundError(orderId);
		}

		const allowed = ALLOWED_TRANSITIONS[order.status] ?? [];
		if (!allowed.includes(toStatus)) {
			throw new InvalidOrderTransitionError(order.status, toStatus);
		}

		if (toStatus === "picking") {
			if (order.paymentStatus !== "paid") {
				throw new InvalidOrderTransitionError(
					order.status,
					toStatus,
					"Only paid orders can begin picking",
				);
			}

			const [reservation] = await tx
				.select({
					id: inventoryReservations.id,
					status: inventoryReservations.status,
				})
				.from(inventoryReservations)
				.where(eq(inventoryReservations.orderId, order.id))
				.orderBy(desc(inventoryReservations.createdAt))
				.limit(1);

			if (reservation && reservation.status !== "allocated") {
				await allocateInventoryReservationInTransaction(
					tx,
					reservation.id,
					actorUserId,
				);
			}
		}

		const now = new Date();
		const [updated] = await tx
			.update(orders)
			.set({
				status: toStatus,
				updatedAt: now,
			})
			.where(eq(orders.id, order.id))
			.returning({
				id: orders.id,
				orderNumber: orders.orderNumber,
				status: orders.status,
				paymentStatus: orders.paymentStatus,
				updatedAt: orders.updatedAt,
			});

		await tx.insert(orderEvents).values({
			orderId: order.id,
			actorUserId,
			eventType: "status_changed",
			fromStatus: order.status,
			toStatus,
			note: note?.trim() ? note.trim() : null,
			metadata: {},
		});

		return {
			updated,
			customerEmail: order.customerEmail,
			trimmedNote: note?.trim() ? note.trim() : null,
		};
	});

	if (
		(toStatus === "shipped" || toStatus === "delivered") &&
		result.customerEmail
	) {
		try {
			await sendOrderFulfillmentEmail({
				email: result.customerEmail,
				orderNumber: result.updated.orderNumber,
				status: toStatus,
				note: result.trimmedNote,
			});
		} catch (emailError) {
			console.error("Order fulfillment email error:", emailError);
		}
	}

	return result.updated;
}

const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
	"pending_payment",
	"confirmed",
	"picking",
	"packed",
]);

export async function cancelAdminOrder({
	orderId,
	actorUserId,
	note,
}: {
	orderId: string;
	actorUserId: string;
	note?: string;
}) {
	const result = await db.transaction(async (tx) => {
		const [order] = await tx
			.select({
				id: orders.id,
				orderNumber: orders.orderNumber,
				customerEmail: orders.customerEmail,
				status: orders.status,
				paymentStatus: orders.paymentStatus,
			})
			.from(orders)
			.where(eq(orders.id, orderId))
			.for("update");

		if (!order) {
			throw new AdminOrderNotFoundError(orderId);
		}

		if (!CANCELLABLE_STATUSES.has(order.status)) {
			throw new InvalidOrderTransitionError(order.status, "cancelled");
		}

		const [reservation] = await tx
			.select({
				id: inventoryReservations.id,
				status: inventoryReservations.status,
			})
			.from(inventoryReservations)
			.where(eq(inventoryReservations.orderId, order.id))
			.orderBy(desc(inventoryReservations.createdAt))
			.limit(1);

		if (
			reservation &&
			reservation.status !== "released" &&
			reservation.status !== "expired"
		) {
			await releaseInventoryReservationInTransaction(tx, reservation.id, {
				reason: "released",
				actorUserId,
			});
		}

		const now = new Date();
		let refunded = false;

		if (order.paymentStatus === "paid") {
			const [succeededAttempt] = await tx
				.select({
					id: paymentAttempts.id,
					stripePaymentIntentId: paymentAttempts.stripePaymentIntentId,
				})
				.from(paymentAttempts)
				.where(
					and(
						eq(paymentAttempts.orderId, order.id),
						eq(paymentAttempts.status, "succeeded"),
					),
				)
				.orderBy(desc(paymentAttempts.createdAt))
				.limit(1);

			if (succeededAttempt?.stripePaymentIntentId) {
				await getStripe().refunds.create(
					{
						payment_intent: succeededAttempt.stripePaymentIntentId,
						metadata: { orderId: order.id, reason: "admin_cancelled" },
					},
					{ idempotencyKey: `admin_cancel_refund:${order.id}` },
				);
				await tx
					.update(paymentAttempts)
					.set({ status: "refunded", updatedAt: now })
					.where(eq(paymentAttempts.id, succeededAttempt.id));
				refunded = true;
			}
		}

		const trimmedNote = note?.trim() ? note.trim() : null;

		const [updated] = await tx
			.update(orders)
			.set({
				status: "cancelled",
				paymentStatus: refunded ? "refunded" : order.paymentStatus,
				updatedAt: now,
			})
			.where(eq(orders.id, order.id))
			.returning({
				id: orders.id,
				orderNumber: orders.orderNumber,
				status: orders.status,
				paymentStatus: orders.paymentStatus,
				updatedAt: orders.updatedAt,
			});

		await tx.insert(orderEvents).values({
			orderId: order.id,
			actorUserId,
			eventType: "status_changed",
			fromStatus: order.status,
			toStatus: "cancelled",
			note: trimmedNote,
			metadata: { refunded },
		});

		return {
			updated,
			customerEmail: order.customerEmail,
			refunded,
			trimmedNote,
		};
	});

	if (result.customerEmail) {
		try {
			await sendOrderCancellationEmail({
				email: result.customerEmail,
				orderNumber: result.updated.orderNumber,
				refunded: result.refunded,
				note: result.trimmedNote,
			});
		} catch (emailError) {
			console.error("Order cancellation email error:", emailError);
		}
	}

	await invalidateCatalogCache();

	return result.updated;
}
