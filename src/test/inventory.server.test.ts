import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	selectRows: new Map<unknown, unknown[][]>(),
	insertRows: new Map<unknown, unknown[][]>(),
	updateRows: new Map<unknown, unknown[][]>(),
	insertCalls: [] as { table: unknown; values: unknown }[],
	updateCalls: [] as { table: unknown; values: unknown }[],
}));

vi.mock("#/db", () => ({
	db: { transaction: vi.fn() },
}));

function chainable(rows: unknown[]) {
	return Object.assign(Promise.resolve(rows), {
		from: (table: unknown) => {
			const queue = mocks.selectRows.get(table) ?? [];
			const nextRows = queue.shift() ?? [];
			mocks.selectRows.set(table, queue);
			return chainable(nextRows);
		},
		where: () => chainable(rows),
		for: () => chainable(rows),
		limit: () => chainable(rows),
		orderBy: () => chainable(rows),
		innerJoin: () => chainable(rows),
	});
}

function queryBuilder() {
	return chainable([]);
}

function insertBuilder(table: unknown) {
	const build = (rows: unknown[]) =>
		Object.assign(Promise.resolve(rows), {
			values: (values: unknown) => {
				mocks.insertCalls.push({ table, values });
				return build(rows);
			},
			returning: () => {
				const queue = mocks.insertRows.get(table) ?? [];
				const nextRows = queue.shift() ?? [];
				mocks.insertRows.set(table, queue);
				return build(nextRows);
			},
		});
	return build([]);
}

function updateBuilder(table: unknown) {
	const build = (rows: unknown[]) =>
		Object.assign(Promise.resolve(rows), {
			set: (values: unknown) => {
				mocks.updateCalls.push({ table, values });
				return build(rows);
			},
			where: () => build(rows),
			returning: () => {
				const queue = mocks.updateRows.get(table) ?? [];
				const nextRows = queue.shift() ?? [];
				mocks.updateRows.set(table, queue);
				return build(nextRows);
			},
		});
	return build([]);
}

const tx = {
	select: () => queryBuilder(),
	insert: (table: unknown) => insertBuilder(table),
	update: (table: unknown) => updateBuilder(table),
} as unknown as InventoryTransaction;

function queueSelect(table: unknown, ...rows: unknown[][]) {
	const queue = mocks.selectRows.get(table) ?? [];
	queue.push(...rows);
	mocks.selectRows.set(table, queue);
}

function queueReturning(
	store: Map<unknown, unknown[][]>,
	table: unknown,
	...rows: unknown[][]
) {
	const queue = store.get(table) ?? [];
	queue.push(...rows);
	store.set(table, queue);
}

import {
	inventoryLots,
	inventoryMovements,
	inventoryReservationItems,
	inventoryReservations,
	orderItems,
	orders,
} from "#/db/schema";
import {
	commitInventoryReservationInTransaction,
	InventoryReservationNotExpiredError,
	type InventoryTransaction,
	releaseInventoryReservationInTransaction,
	reserveOrderInventoryInTransaction,
} from "#/lib/inventory.server";

const pendingOrder = {
	id: "order-1",
	status: "pending_payment",
	paymentStatus: "unpaid",
};

function lot(overrides: Record<string, unknown>) {
	return {
		id: "lot-a",
		variantId: "v1",
		bestBeforeAt: "2026-12-15",
		receivedAt: new Date("2026-11-01T00:00:00Z"),
		onHandQuantity: 5,
		reservedQuantity: 0,
		allocatedQuantity: 0,
		...overrides,
	};
}

function activeReservation(overrides: Record<string, unknown> = {}) {
	return {
		id: "r1",
		orderId: "order-1",
		status: "active",
		expiresAt: new Date(Date.now() + 60_000),
		...overrides,
	};
}

describe("inventory reservation lifecycle", () => {
	beforeEach(() => {
		mocks.selectRows.clear();
		mocks.insertRows.clear();
		mocks.updateRows.clear();
		mocks.insertCalls.length = 0;
		mocks.updateCalls.length = 0;
	});

	it("reserves FEFO lots and records one movement per allocation", async () => {
		queueSelect(orders, [pendingOrder]);
		queueSelect(inventoryReservations, []);
		queueSelect(orderItems, [{ variantId: "v1", quantity: 3 }]);
		queueSelect(inventoryLots, [
			lot({ id: "lot-b", bestBeforeAt: "2026-12-15" }),
			lot({
				id: "lot-a",
				bestBeforeAt: "2026-11-28",
				onHandQuantity: 2,
				receivedAt: new Date("2026-11-20T00:00:00Z"),
			}),
		]);
		queueSelect(inventoryReservationItems, [
			{ lotId: "lot-a", variantId: "v1", quantity: 2 },
			{ lotId: "lot-b", variantId: "v1", quantity: 1 },
		]);
		queueReturning(mocks.insertRows, inventoryReservations, [
			activeReservation(),
		]);
		queueReturning(
			mocks.updateRows,
			inventoryLots,
			[{ id: "lot-a" }],
			[{ id: "lot-b" }],
		);

		const result = await reserveOrderInventoryInTransaction(tx, "order-1", {
			expiresInMs: 900_000,
		});

		expect(result).toMatchObject({
			reservationId: "r1",
			orderId: "order-1",
			status: "active",
			changed: true,
			allocations: [
				{ lotId: "lot-a", variantId: "v1", quantity: 2 },
				{ lotId: "lot-b", variantId: "v1", quantity: 1 },
			],
		});
		expect(
			mocks.insertCalls
				.filter((call) => call.table === inventoryMovements)
				.map((call) => call.values),
		).toEqual([
			{
				lotId: "lot-a",
				orderId: "order-1",
				reservationId: "r1",
				type: "reserved",
				reservedDelta: 2,
			},
			{
				lotId: "lot-b",
				orderId: "order-1",
				reservationId: "r1",
				type: "reserved",
				reservedDelta: 1,
			},
		]);
	});

	it("commits an active reservation when the order is paid", async () => {
		queueSelect(inventoryReservations, [{ orderId: "order-1" }]);
		queueSelect(orders, [
			{ ...pendingOrder, status: "confirmed", paymentStatus: "paid" },
		]);
		queueSelect(inventoryReservations, [
			activeReservation({ expiresAt: new Date(Date.now() - 1000) }),
		]);
		queueSelect(inventoryReservationItems, []);
		queueReturning(mocks.updateRows, inventoryReservations, [
			activeReservation({ status: "committed" }),
		]);

		const result = await commitInventoryReservationInTransaction(tx, "r1");

		expect(result).toMatchObject({
			reservationId: "r1",
			status: "committed",
			changed: true,
		});
		expect(
			mocks.updateCalls.find((call) => call.table === inventoryReservations)
				?.values,
		).toMatchObject({ status: "committed" });
		expect(mocks.insertCalls).toEqual([]);
	});

	it("releases reserved stock and records a negative movement", async () => {
		queueSelect(inventoryReservations, [{ orderId: "order-1" }]);
		queueSelect(orders, [pendingOrder]);
		queueSelect(inventoryReservations, [activeReservation()]);
		queueSelect(inventoryReservationItems, [{ lotId: "lot-a", quantity: 3 }]);
		queueSelect(inventoryLots, [{ id: "lot-a" }]);
		queueSelect(inventoryReservations, [
			activeReservation({ status: "released" }),
		]);
		queueSelect(inventoryReservationItems, [
			{ lotId: "lot-a", variantId: "v1", quantity: 3 },
		]);
		queueReturning(mocks.updateRows, inventoryLots, [[{ id: "lot-a" }]]);

		const result = await releaseInventoryReservationInTransaction(tx, "r1", {
			reason: "released",
		});

		expect(result).toMatchObject({ status: "released", changed: true });
		expect(
			mocks.insertCalls.find((call) => call.table === inventoryMovements)
				?.values,
		).toMatchObject({
			type: "reservation_released",
			reservedDelta: -3,
			note: null,
		});
		expect(
			mocks.updateCalls.find((call) => call.table === inventoryReservations)
				?.values,
		).toMatchObject({ status: "released" });
	});

	it("expires an elapsed reservation with an explanatory movement note", async () => {
		queueSelect(inventoryReservations, [{ orderId: "order-1" }]);
		queueSelect(orders, [pendingOrder]);
		queueSelect(inventoryReservations, [
			activeReservation({ expiresAt: new Date(Date.now() - 1000) }),
		]);
		queueSelect(inventoryReservationItems, [{ lotId: "lot-a", quantity: 3 }]);
		queueSelect(inventoryLots, [{ id: "lot-a" }]);
		queueSelect(inventoryReservations, [
			activeReservation({ status: "expired" }),
		]);
		queueSelect(inventoryReservationItems, [
			{ lotId: "lot-a", variantId: "v1", quantity: 3 },
		]);
		queueReturning(mocks.updateRows, inventoryLots, [[{ id: "lot-a" }]]);

		const result = await releaseInventoryReservationInTransaction(tx, "r1", {
			reason: "expired",
		});

		expect(result).toMatchObject({ status: "expired", changed: true });
		expect(
			mocks.insertCalls.find((call) => call.table === inventoryMovements)
				?.values,
		).toMatchObject({
			type: "reservation_released",
			reservedDelta: -3,
			note: "Checkout reservation expired",
		});
	});

	it("refuses to expire a reservation before its deadline", async () => {
		queueSelect(inventoryReservations, [{ orderId: "order-1" }]);
		queueSelect(orders, [pendingOrder]);
		queueSelect(inventoryReservations, [activeReservation()]);

		await expect(
			releaseInventoryReservationInTransaction(tx, "r1", { reason: "expired" }),
		).rejects.toBeInstanceOf(InventoryReservationNotExpiredError);
		expect(mocks.updateCalls).toEqual([]);
	});
});
