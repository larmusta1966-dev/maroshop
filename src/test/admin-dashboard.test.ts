import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
	},
}));

import { getAdminDashboardStats } from "#/lib/admin-users.server";

// Chain where .from() returns a promise (for queries with no .where).
function makeDirectChain(rows: unknown[]) {
	return { from: vi.fn().mockResolvedValue(rows) };
}

// Chain where .from().where() returns a promise.
function makeWhereChain(rows: unknown[]) {
	const inner = { where: vi.fn().mockResolvedValue(rows) };
	return { from: vi.fn().mockReturnValue(inner) };
}

function setupMocks({
	userRows,
	orderRows,
	productRows,
	inventoryRows,
}: {
	userRows: unknown[];
	orderRows: unknown[];
	productRows: unknown[];
	inventoryRows: unknown[];
}) {
	let callIndex = 0;
	const chains = [
		makeWhereChain(userRows), // .from().where()
		makeWhereChain(orderRows), // .from().where()
		makeWhereChain(productRows), // .from().where()
		makeDirectChain(inventoryRows), // .from() only
	];
	selectMock.mockImplementation(() => chains[callIndex++]);
}

process.env.STORE_ADMIN_USER_ID = "owner-id";

describe("getAdminDashboardStats", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("returns correct stats from db results", async () => {
		setupMocks({
			userRows: [{ active: 10, deactivated: 2 }],
			orderRows: [
				{ pendingPayment: 3, toFulfil: 5, shipped: 12, revenueCents: "150000" },
			],
			productRows: [{ active: 8 }],
			inventoryRows: [{ onHand: 300, quarantined: 1 }],
		});

		const result = await getAdminDashboardStats();

		expect(result.users).toEqual({ active: 10, deactivated: 2 });
		expect(result.orders.pendingPayment).toBe(3);
		expect(result.orders.toFulfil).toBe(5);
		expect(result.orders.shipped).toBe(12);
		expect(result.orders.revenueCents).toBe(150000);
		expect(result.products.active).toBe(8);
		expect(result.inventory.onHand).toBe(300);
		expect(result.inventory.quarantined).toBe(1);
	});

	it("returns zeroed stats when db returns empty rows", async () => {
		setupMocks({
			userRows: [{}],
			orderRows: [{}],
			productRows: [{}],
			inventoryRows: [{}],
		});

		const result = await getAdminDashboardStats();

		expect(result.users).toEqual({ active: 0, deactivated: 0 });
		expect(result.orders.pendingPayment).toBe(0);
		expect(result.orders.toFulfil).toBe(0);
		expect(result.orders.shipped).toBe(0);
		expect(result.orders.revenueCents).toBe(0);
		expect(result.products.active).toBe(0);
		expect(result.inventory.onHand).toBe(0);
		expect(result.inventory.quarantined).toBe(0);
	});
});
