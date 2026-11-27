import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, updateMock, transactionMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
	updateMock: vi.fn(),
	transactionMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		update: updateMock,
		transaction: transactionMock,
	},
}));

import {
	AdminInventoryLotNotFoundError,
	AdminInventoryVariantNotFoundError,
	adjustInventoryLot,
	InvalidInventoryAdjustmentError,
	listAdminInventory,
	receiveInventoryLot,
	setInventoryLotQuarantine,
} from "#/lib/admin-inventory.server";

describe("listAdminInventory", () => {
	beforeEach(() => {
		selectMock.mockReset();
	});

	it("computes availableQuantity for each lot", async () => {
		const receivedAt = new Date("2026-11-27T09:00:00.000Z");

		selectMock
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				innerJoin: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([
					{
						id: "lot-1",
						variantId: "var-1",
						sku: "ARG-250",
						packLabel: "250 ml",
						productName: "Huile d'argan",
						locationId: "loc-1",
						locationCode: "TYO-1",
						locationName: "Tokyo",
						lotCode: "LOT-2026-11",
						supplierLotCode: null,
						bestBeforeAt: "2027-06-01",
						receivedAt,
						isQuarantined: false,
						onHandQuantity: 20,
						reservedQuantity: 3,
						allocatedQuantity: 2,
					},
				]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi
					.fn()
					.mockResolvedValue([{ id: "loc-1", code: "TYO-1", name: "Tokyo" }]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				innerJoin: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([]),
			});

		const result = await listAdminInventory();

		expect(result.lots).toHaveLength(1);
		expect(result.lots[0]?.availableQuantity).toBe(15);
		expect(result.lots[0]?.receivedAt).toBe(receivedAt.toISOString());
	});
});

describe("receiveInventoryLot", () => {
	beforeEach(() => {
		transactionMock.mockReset();
	});

	it("throws AdminInventoryVariantNotFoundError when variant is missing", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			receiveInventoryLot({
				variantId: "missing-var",
				locationId: "loc-1",
				lotCode: "LOT-1",
				quantity: 10,
				actorUserId: "admin-1",
			}),
		).rejects.toBeInstanceOf(AdminInventoryVariantNotFoundError);
	});

	it("creates the lot and records a receipt movement", async () => {
		const movementValues = vi.fn().mockResolvedValue(undefined);
		const tx = {
			select: vi
				.fn()
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					limit: vi.fn().mockResolvedValue([{ id: "var-1" }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					limit: vi.fn().mockResolvedValue([{ id: "loc-1" }]),
				}),
			insert: vi
				.fn()
				.mockReturnValueOnce({
					values: vi.fn().mockReturnThis(),
					returning: vi
						.fn()
						.mockResolvedValue([
							{ id: "lot-1", lotCode: "LOT-1", onHandQuantity: 25 },
						]),
				})
				.mockReturnValueOnce({
					values: movementValues,
				}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const created = await receiveInventoryLot({
			variantId: "var-1",
			locationId: "loc-1",
			lotCode: "LOT-1",
			quantity: 25,
			actorUserId: "admin-1",
		});

		expect(created).toEqual({
			id: "lot-1",
			lotCode: "LOT-1",
			onHandQuantity: 25,
		});
		expect(movementValues).toHaveBeenCalledWith(
			expect.objectContaining({
				lotId: "lot-1",
				type: "receipt",
				onHandDelta: 25,
				actorUserId: "admin-1",
			}),
		);
	});
});

describe("adjustInventoryLot & setInventoryLotQuarantine", () => {
	beforeEach(() => {
		transactionMock.mockReset();
		updateMock.mockReset();
	});

	it("rejects zero-delta adjustments", async () => {
		await expect(
			adjustInventoryLot({
				lotId: "lot-1",
				delta: 0,
				actorUserId: "admin-1",
			}),
		).rejects.toBeInstanceOf(InvalidInventoryAdjustmentError);
	});

	it("rejects reducing on-hand stock below reserved + allocated", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi.fn().mockResolvedValue([
					{
						id: "lot-1",
						onHandQuantity: 10,
						reservedQuantity: 4,
						allocatedQuantity: 3,
					},
				]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			adjustInventoryLot({
				lotId: "lot-1",
				delta: -4,
				actorUserId: "admin-1",
			}),
		).rejects.toBeInstanceOf(InvalidInventoryAdjustmentError);
	});

	it("updates on-hand stock and inserts an adjustment movement", async () => {
		const movementValues = vi.fn().mockResolvedValue(undefined);
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				for: vi.fn().mockResolvedValue([
					{
						id: "lot-1",
						onHandQuantity: 10,
						reservedQuantity: 2,
						allocatedQuantity: 0,
					},
				]),
			}),
			update: vi.fn().mockReturnValueOnce({
				set: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				returning: vi
					.fn()
					.mockResolvedValue([{ id: "lot-1", onHandQuantity: 7 }]),
			}),
			insert: vi.fn().mockReturnValueOnce({
				values: movementValues,
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const updated = await adjustInventoryLot({
			lotId: "lot-1",
			delta: -3,
			note: "Casse",
			actorUserId: "admin-1",
		});

		expect(updated).toEqual({ id: "lot-1", onHandQuantity: 7 });
		expect(movementValues).toHaveBeenCalledWith(
			expect.objectContaining({
				lotId: "lot-1",
				type: "adjustment",
				onHandDelta: -3,
				note: "Casse",
			}),
		);
	});

	it("throws AdminInventoryLotNotFoundError when toggling quarantine on missing lot", async () => {
		updateMock.mockReturnValueOnce({
			set: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			returning: vi.fn().mockResolvedValue([]),
		});

		await expect(
			setInventoryLotQuarantine({ lotId: "missing-lot", isQuarantined: true }),
		).rejects.toBeInstanceOf(AdminInventoryLotNotFoundError);
	});
});
