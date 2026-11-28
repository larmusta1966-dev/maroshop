import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	selectMock,
	transactionMock,
	allocateMock,
	releaseMock,
	refundsCreateMock,
	sendFulfillmentEmailMock,
	sendCancellationEmailMock,
} = vi.hoisted(() => ({
	selectMock: vi.fn(),
	transactionMock: vi.fn(),
	allocateMock: vi.fn(),
	releaseMock: vi.fn(),
	refundsCreateMock: vi.fn(),
	sendFulfillmentEmailMock: vi.fn(),
	sendCancellationEmailMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		transaction: transactionMock,
	},
}));

vi.mock("#/lib/inventory.server", () => ({
	allocateInventoryReservationInTransaction: allocateMock,
	releaseInventoryReservationInTransaction: releaseMock,
}));

vi.mock("#/lib/stripe", () => ({
	getStripe: () => ({
		refunds: { create: refundsCreateMock },
	}),
}));

vi.mock("#/lib/order-email", () => ({
	sendOrderFulfillmentEmail: sendFulfillmentEmailMock,
	sendOrderCancellationEmail: sendCancellationEmailMock,
}));

import {
	AdminOrderNotFoundError,
	advanceAdminOrderStatus,
	cancelAdminOrder,
	InvalidOrderTransitionError,
	listAdminOrders,
} from "#/lib/admin-orders.server";
import { getNextFulfillmentAction } from "#/lib/order-display";

describe("listAdminOrders", () => {
	beforeEach(() => {
		selectMock.mockReset();
		transactionMock.mockReset();
		allocateMock.mockReset();
	});

	it("returns an empty result when total count is 0", async () => {
		selectMock.mockReturnValueOnce({
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockResolvedValue([{ total: 0 }]),
		});

		const result = await listAdminOrders();

		expect(result).toEqual({
			orders: [],
			total: 0,
			page: 1,
			pageSize: 20,
		});
		expect(selectMock).toHaveBeenCalledTimes(1);
	});
});

describe("advanceAdminOrderStatus", () => {
	beforeEach(() => {
		selectMock.mockReset();
		transactionMock.mockReset();
		allocateMock.mockReset();
	});

	it("throws AdminOrderNotFoundError when the order does not exist", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi.fn().mockResolvedValue([]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			advanceAdminOrderStatus({
				orderId: "missing-id",
				toStatus: "picking",
				actorUserId: "admin-1",
			}),
		).rejects.toBeInstanceOf(AdminOrderNotFoundError);
	});

	it("throws InvalidOrderTransitionError for disallowed status transitions", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi.fn().mockResolvedValue([
					{
						id: "order-1",
						orderNumber: "MS-1001",
						status: "pending_payment",
						paymentStatus: "unpaid",
					},
				]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			advanceAdminOrderStatus({
				orderId: "order-1",
				toStatus: "picking",
				actorUserId: "admin-1",
			}),
		).rejects.toBeInstanceOf(InvalidOrderTransitionError);
	});

	it("allocates committed reservation and records order event when advancing confirmed -> picking", async () => {
		const updatedOrder = {
			id: "order-1",
			orderNumber: "MS-1001",
			status: "picking",
			paymentStatus: "paid",
			updatedAt: new Date("2026-11-27T12:00:00.000Z"),
		};
		const insertValues = vi.fn().mockResolvedValue(undefined);
		const tx = {
			select: vi
				.fn()
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					for: vi.fn().mockResolvedValue([
						{
							id: "order-1",
							orderNumber: "MS-1001",
							status: "confirmed",
							paymentStatus: "paid",
						},
					]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					orderBy: vi.fn().mockReturnThis(),
					limit: vi
						.fn()
						.mockResolvedValue([{ id: "res-1", status: "committed" }]),
				}),
			update: vi.fn().mockReturnValueOnce({
				set: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				returning: vi.fn().mockResolvedValue([updatedOrder]),
			}),
			insert: vi.fn().mockReturnValueOnce({
				values: insertValues,
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const result = await advanceAdminOrderStatus({
			orderId: "order-1",
			toStatus: "picking",
			actorUserId: "admin-1",
		});

		expect(allocateMock).toHaveBeenCalledWith(tx, "res-1", "admin-1");
		expect(insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				orderId: "order-1",
				actorUserId: "admin-1",
				eventType: "status_changed",
				fromStatus: "confirmed",
				toStatus: "picking",
			}),
		);
		expect(result).toEqual(updatedOrder);
		expect(sendFulfillmentEmailMock).not.toHaveBeenCalled();
	});

	it("sends fulfillment email on shipped transition and ignores email errors", async () => {
		const updatedOrder = {
			id: "order-2",
			orderNumber: "MS-1002",
			status: "shipped",
			paymentStatus: "paid",
			updatedAt: new Date("2026-11-28T12:00:00.000Z"),
		};
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi.fn().mockResolvedValue([
					{
						id: "order-2",
						orderNumber: "MS-1002",
						customerEmail: "buyer@example.com",
						status: "packed",
						paymentStatus: "paid",
					},
				]),
			}),
			update: vi.fn().mockReturnValueOnce({
				set: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				returning: vi.fn().mockResolvedValue([updatedOrder]),
			}),
			insert: vi.fn().mockReturnValueOnce({
				values: vi.fn().mockResolvedValue(undefined),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);
		sendFulfillmentEmailMock.mockRejectedValueOnce(new Error("SMTP down"));
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const result = await advanceAdminOrderStatus({
			orderId: "order-2",
			toStatus: "shipped",
			actorUserId: "admin-1",
			note: "Tracking: YT-999",
		});

		expect(result).toEqual(updatedOrder);
		expect(sendFulfillmentEmailMock).toHaveBeenCalledWith({
			email: "buyer@example.com",
			orderNumber: "MS-1002",
			status: "shipped",
			note: "Tracking: YT-999",
		});
		consoleSpy.mockRestore();
	});
});

describe("getNextFulfillmentAction", () => {
	it("returns picking only for confirmed + paid orders", () => {
		expect(getNextFulfillmentAction("confirmed", "paid")).toEqual({
			toStatus: "picking",
			label: "Allouer et préparer",
		});
		expect(getNextFulfillmentAction("confirmed", "unpaid")).toBeNull();
	});

	it("returns sequential fulfillment steps through delivered", () => {
		expect(getNextFulfillmentAction("picking", "paid")?.toStatus).toBe(
			"packed",
		);
		expect(getNextFulfillmentAction("packed", "paid")?.toStatus).toBe(
			"shipped",
		);
		expect(getNextFulfillmentAction("shipped", "paid")?.toStatus).toBe(
			"delivered",
		);
		expect(getNextFulfillmentAction("delivered", "paid")).toBeNull();
	});
});

describe("cancelAdminOrder", () => {
	beforeEach(() => {
		selectMock.mockReset();
		transactionMock.mockReset();
		allocateMock.mockReset();
		releaseMock.mockReset();
		refundsCreateMock.mockReset();
	});

	it("rejects cancellation for shipped orders", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi
					.fn()
					.mockResolvedValue([
						{ id: "o1", status: "shipped", paymentStatus: "paid" },
					]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			cancelAdminOrder({ orderId: "o1", actorUserId: "admin-1" }),
		).rejects.toBeInstanceOf(InvalidOrderTransitionError);
	});

	it("releases inventory and issues a Stripe refund for paid orders", async () => {
		const updatedOrder = {
			id: "o1",
			orderNumber: "MS-1003",
			status: "cancelled",
			paymentStatus: "refunded",
			updatedAt: new Date(),
		};

		const tx = {
			select: vi
				.fn()
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					for: vi.fn().mockResolvedValue([
						{
							id: "o1",
							orderNumber: "MS-1003",
							customerEmail: "buyer@example.com",
							status: "confirmed",
							paymentStatus: "paid",
						},
					]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					orderBy: vi.fn().mockReturnThis(),
					limit: vi
						.fn()
						.mockResolvedValue([{ id: "res-1", status: "committed" }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					orderBy: vi.fn().mockReturnThis(),
					limit: vi
						.fn()
						.mockResolvedValue([
							{ id: "pa-1", stripePaymentIntentId: "pi_123" },
						]),
				}),
			update: vi
				.fn()
				.mockReturnValueOnce({
					set: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([]),
				})
				.mockReturnValueOnce({
					set: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					returning: vi.fn().mockResolvedValue([updatedOrder]),
				}),
			insert: vi.fn().mockReturnValueOnce({
				values: vi.fn().mockResolvedValue([]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const result = await cancelAdminOrder({
			orderId: "o1",
			actorUserId: "admin-1",
			note: "Client request",
		});

		expect(releaseMock).toHaveBeenCalledWith(tx, "res-1", {
			reason: "released",
			actorUserId: "admin-1",
		});
		expect(refundsCreateMock).toHaveBeenCalledWith(
			{
				payment_intent: "pi_123",
				metadata: { orderId: "o1", reason: "admin_cancelled" },
			},
			{ idempotencyKey: "admin_cancel_refund:o1" },
		);
		expect(sendCancellationEmailMock).toHaveBeenCalledWith({
			email: "buyer@example.com",
			orderNumber: "MS-1003",
			refunded: true,
			note: "Client request",
		});
		expect(result).toEqual(updatedOrder);
	});
});
