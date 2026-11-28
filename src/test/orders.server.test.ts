import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
	},
}));

import {
	getLatestCustomerShippingAddress,
	listCustomerOrders,
} from "#/lib/orders.server";

function mockQueryChain(result: unknown) {
	const chain = {
		from: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi.fn().mockResolvedValue(result),
	};
	return chain;
}

describe("listCustomerOrders", () => {
	beforeEach(() => {
		selectMock.mockReset();
	});

	it("returns an empty array without querying items or addresses when the user has no orders", async () => {
		selectMock.mockReturnValueOnce(mockQueryChain([]));

		const result = await listCustomerOrders("user-1");

		expect(result).toEqual([]);
		expect(selectMock).toHaveBeenCalledTimes(1);
	});

	it("returns orders with grouped items, shipping address, and tracking events", async () => {
		const createdAt = new Date("2026-11-27T10:00:00.000Z");

		const ordersChain = mockQueryChain([
			{
				id: "order-1",
				orderNumber: "MS-1001",
				status: "confirmed",
				paymentStatus: "paid",
				currency: "JPY",
				subtotalAmount: 2400,
				discountAmount: 0,
				shippingAmount: 0,
				taxAmount: 0,
				totalAmount: 2400,
				createdAt,
				placedAt: createdAt,
			},
		]);

		const itemsChain = {
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			orderBy: vi.fn().mockResolvedValue([
				{
					id: "item-1",
					orderId: "order-1",
					productId: "prod-1",
					lineNumber: 1,
					productNameSnapshot: "Huile d'argan",
					variantLabelSnapshot: "250 ml",
					skuSnapshot: "ARG-250",
					quantity: 2,
					unitPriceAmount: 1200,
					lineTotalAmount: 2400,
				},
			]),
		};

		const addressesChain = {
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockResolvedValue([
				{
					orderId: "order-1",
					type: "shipping",
					recipientName: "Amina Benali",
					addressLine1: "12 Rue des Lilas",
					addressLine2: null,
					locality: "Lyon",
					region: null,
					postalCode: "69001",
					countryCode: "FR",
				},
				{
					orderId: "order-1",
					type: "billing",
					recipientName: "Other",
					addressLine1: "99 Billing",
					addressLine2: null,
					locality: "Paris",
					region: null,
					postalCode: "75001",
					countryCode: "FR",
				},
			]),
		};

		const eventsChain = {
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			orderBy: vi.fn().mockResolvedValue([
				{
					id: "event-1",
					orderId: "order-1",
					eventType: "status_changed",
					toStatus: "shipped",
					note: "Colissimo #9V123456789FR",
					createdAt,
				},
			]),
		};

		selectMock
			.mockReturnValueOnce(ordersChain)
			.mockReturnValueOnce(itemsChain)
			.mockReturnValueOnce(addressesChain)
			.mockReturnValueOnce(eventsChain);

		const result = await listCustomerOrders("user-1");

		expect(result).toEqual([
			{
				id: "order-1",
				orderNumber: "MS-1001",
				status: "confirmed",
				paymentStatus: "paid",
				currency: "JPY",
				subtotalAmount: 2400,
				discountAmount: 0,
				shippingAmount: 0,
				taxAmount: 0,
				totalAmount: 2400,
				createdAt: createdAt.toISOString(),
				placedAt: createdAt.toISOString(),
				items: [
					{
						id: "item-1",
						lineNumber: 1,
						productId: "prod-1",
						productName: "Huile d'argan",
						variantLabel: "250 ml",
						sku: "ARG-250",
						quantity: 2,
						unitPriceAmount: 1200,
						lineTotalAmount: 2400,
					},
				],
				shippingAddress: {
					recipientName: "Amina Benali",
					addressLine1: "12 Rue des Lilas",
					addressLine2: null,
					locality: "Lyon",
					region: null,
					postalCode: "69001",
					countryCode: "FR",
				},
				events: [
					{
						id: "event-1",
						eventType: "status_changed",
						toStatus: "shipped",
						note: "Colissimo #9V123456789FR",
						createdAt: createdAt.toISOString(),
					},
				],
			},
		]);
	});
});

describe("getLatestCustomerShippingAddress", () => {
	beforeEach(() => {
		selectMock.mockReset();
	});

	it("returns null when the customer has no previous shipping address", async () => {
		selectMock.mockReturnValueOnce({
			from: vi.fn().mockReturnThis(),
			innerJoin: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			orderBy: vi.fn().mockReturnThis(),
			limit: vi.fn().mockResolvedValue([]),
		});

		const result = await getLatestCustomerShippingAddress("user-1");

		expect(result).toBeNull();
	});

	it("returns the most recent shipping address when present", async () => {
		const saved = {
			recipientName: "Amina Benali",
			phone: "+81 90 1234 5678",
			addressLine1: "1-2-3 Shibuya",
			addressLine2: null,
			locality: "Tokyo",
			region: "Tokyo",
			postalCode: "150-0002",
			countryCode: "JP",
		};
		selectMock.mockReturnValueOnce({
			from: vi.fn().mockReturnThis(),
			innerJoin: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			orderBy: vi.fn().mockReturnThis(),
			limit: vi.fn().mockResolvedValue([saved]),
		});

		const result = await getLatestCustomerShippingAddress("user-1");

		expect(result).toEqual(saved);
	});
});
