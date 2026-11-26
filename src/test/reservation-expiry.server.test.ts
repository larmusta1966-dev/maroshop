import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	dbSelect: vi.fn(),
	dbTransaction: vi.fn(),
	expire: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: mocks.dbSelect,
		transaction: mocks.dbTransaction,
	},
}));

vi.mock("#/lib/inventory.server", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("#/lib/inventory.server")>();
	return {
		...actual,
		expireInventoryReservationInTransaction: mocks.expire,
	};
});

function makeChainable(rows: unknown[]) {
	const thenable = Object.assign(Promise.resolve(rows), {
		select: () => thenable,
		from: () => thenable,
		innerJoin: () => thenable,
		where: () => thenable,
		orderBy: () => thenable,
		limit: () => thenable,
		set: () => thenable,
		values: () => thenable,
	});
	return thenable;
}

import { orderEvents, orders, paymentAttempts } from "#/db/schema";
import { InventoryReservationStateError } from "#/lib/inventory.server";
import { expireUnpaidReservations } from "#/lib/reservation-expiry.server";

const updateTables: unknown[] = [];
const updateValues: unknown[] = [];
const insertTables: unknown[] = [];

const tx = {
	update(table: unknown) {
		updateTables.push(table);
		return {
			set: (values: unknown) => {
				updateValues.push(values);
				return { where: () => Promise.resolve() };
			},
		};
	},
	insert(table: unknown) {
		insertTables.push(table);
		return { values: () => Promise.resolve() };
	},
};

describe("expireUnpaidReservations", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		updateTables.length = 0;
		updateValues.length = 0;
		insertTables.length = 0;

		mocks.dbTransaction.mockImplementation(async (callback) => callback(tx));
		mocks.expire.mockResolvedValue({ changed: true });
	});

	it("expire chaque réservation et annule sa commande", async () => {
		mocks.dbSelect.mockReturnValue(
			makeChainable([
				{ id: "r1", orderId: "o1" },
				{ id: "r2", orderId: "o2" },
			]),
		);

		const result = await expireUnpaidReservations();

		expect(result).toEqual({ scanned: 2, expired: 2, skipped: 0, failed: 0 });
		expect(mocks.expire).toHaveBeenCalledTimes(2);
		expect(mocks.expire).toHaveBeenCalledWith(tx, "r1");
		expect(updateTables).toEqual([
			orders,
			paymentAttempts,
			orders,
			paymentAttempts,
		]);
		expect(updateValues[0]).toMatchObject({
			status: "cancelled",
			paymentStatus: "failed",
		});
		expect(updateValues[1]).toMatchObject({ status: "failed" });
		expect(insertTables).toEqual([orderEvents, orderEvents]);
	});

	it("ignore une réservation qu'une autre transaction a déjà traitée", async () => {
		mocks.dbSelect.mockReturnValue(
			makeChainable([{ id: "r1", orderId: "o1" }]),
		);
		mocks.expire.mockRejectedValue(
			new InventoryReservationStateError("r1", "committed", "expire"),
		);

		const result = await expireUnpaidReservations();

		expect(result).toEqual({ scanned: 1, expired: 0, skipped: 1, failed: 0 });
		expect(updateTables).toHaveLength(0);
		expect(insertTables).toHaveLength(0);
	});

	it("ne fait rien quand aucune réservation n'est expirée", async () => {
		mocks.dbSelect.mockReturnValue(makeChainable([]));

		const result = await expireUnpaidReservations();

		expect(result).toEqual({ scanned: 0, expired: 0, skipped: 0, failed: 0 });
		expect(mocks.dbTransaction).not.toHaveBeenCalled();
	});
});
