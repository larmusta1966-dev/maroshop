import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { db } from "#/db";
import { orderAddresses, orderEvents, orderItems, orders } from "#/db/schema";

export type CustomerOrderItem = {
	id: string;
	lineNumber: number;
	productId: string | null;
	productName: string;
	variantLabel: string;
	sku: string;
	quantity: number;
	unitPriceAmount: number;
	lineTotalAmount: number;
};

export type CustomerOrderAddress = {
	recipientName: string;
	addressLine1: string;
	addressLine2: string | null;
	locality: string;
	region: string | null;
	postalCode: string;
	countryCode: string;
};

export type SavedShippingAddress = CustomerOrderAddress & {
	phone: string | null;
};

export type CustomerOrderEvent = {
	id: string;
	eventType: string;
	toStatus: string | null;
	note: string | null;
	createdAt: string;
};

export type CustomerOrder = {
	id: string;
	orderNumber: string;
	status:
		| "pending_payment"
		| "confirmed"
		| "picking"
		| "packed"
		| "shipped"
		| "delivered"
		| "cancelled";
	paymentStatus:
		| "unpaid"
		| "processing"
		| "paid"
		| "failed"
		| "partially_refunded"
		| "refunded";
	currency: string;
	subtotalAmount: number;
	discountAmount: number;
	shippingAmount: number;
	taxAmount: number;
	totalAmount: number;
	createdAt: string;
	placedAt: string | null;
	items: CustomerOrderItem[];
	shippingAddress: CustomerOrderAddress | null;
	events: CustomerOrderEvent[];
};

export async function listCustomerOrders(
	customerUserId: string,
): Promise<CustomerOrder[]> {
	const orderRows = await db
		.select({
			id: orders.id,
			orderNumber: orders.orderNumber,
			status: orders.status,
			paymentStatus: orders.paymentStatus,
			currency: orders.currency,
			subtotalAmount: orders.subtotalAmount,
			discountAmount: orders.discountAmount,
			shippingAmount: orders.shippingAmount,
			taxAmount: orders.taxAmount,
			totalAmount: orders.totalAmount,
			createdAt: orders.createdAt,
			placedAt: orders.placedAt,
		})
		.from(orders)
		.where(eq(orders.customerUserId, customerUserId))
		.orderBy(desc(orders.createdAt))
		.limit(50);

	if (orderRows.length === 0) {
		return [];
	}

	const orderIds = orderRows.map((row) => row.id);

	const [itemRows, addressRows, eventRows] = await Promise.all([
		db
			.select({
				id: orderItems.id,
				orderId: orderItems.orderId,
				productId: orderItems.productId,
				lineNumber: orderItems.lineNumber,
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
				id: orderEvents.id,
				orderId: orderEvents.orderId,
				eventType: orderEvents.eventType,
				toStatus: orderEvents.toStatus,
				note: orderEvents.note,
				createdAt: orderEvents.createdAt,
			})
			.from(orderEvents)
			.where(inArray(orderEvents.orderId, orderIds))
			.orderBy(asc(orderEvents.createdAt)),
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

	const eventsByOrder = new Map<string, CustomerOrderEvent[]>();
	for (const event of eventRows) {
		const list = eventsByOrder.get(event.orderId) ?? [];
		list.push({
			id: event.id,
			eventType: event.eventType,
			toStatus: event.toStatus,
			note: event.note,
			createdAt: event.createdAt.toISOString(),
		});
		eventsByOrder.set(event.orderId, list);
	}

	return orderRows.map((order) => ({
		id: order.id,
		orderNumber: order.orderNumber,
		status: order.status,
		paymentStatus: order.paymentStatus,
		currency: order.currency,
		subtotalAmount: order.subtotalAmount,
		discountAmount: order.discountAmount,
		shippingAmount: order.shippingAmount,
		taxAmount: order.taxAmount,
		totalAmount: order.totalAmount,
		createdAt: order.createdAt.toISOString(),
		placedAt: order.placedAt ? order.placedAt.toISOString() : null,
		items: itemsByOrder.get(order.id) ?? [],
		shippingAddress: addressByOrder.get(order.id) ?? null,
		events: eventsByOrder.get(order.id) ?? [],
	}));
}

export async function getLatestCustomerShippingAddress(
	customerUserId: string,
): Promise<SavedShippingAddress | null> {
	const [row] = await db
		.select({
			recipientName: orderAddresses.recipientName,
			phone: orderAddresses.phone,
			addressLine1: orderAddresses.addressLine1,
			addressLine2: orderAddresses.addressLine2,
			locality: orderAddresses.locality,
			region: orderAddresses.region,
			postalCode: orderAddresses.postalCode,
			countryCode: orderAddresses.countryCode,
		})
		.from(orderAddresses)
		.innerJoin(orders, eq(orderAddresses.orderId, orders.id))
		.where(
			and(
				eq(orders.customerUserId, customerUserId),
				eq(orderAddresses.type, "shipping"),
			),
		)
		.orderBy(desc(orders.createdAt))
		.limit(1);

	return row ?? null;
}
