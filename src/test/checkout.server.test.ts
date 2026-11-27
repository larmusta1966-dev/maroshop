import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	transaction: vi.fn(),
	select: vi.fn(),
	insert: vi.fn(),
	reserveOrderInventoryInTransaction: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		transaction: mocks.transaction,
	},
}));

vi.mock("#/lib/inventory.server", () => ({
	reserveOrderInventoryInTransaction: mocks.reserveOrderInventoryInTransaction,
}));

function makeChainable(rows: unknown[]) {
	const thenable = Object.assign(Promise.resolve(rows), {
		select: () => thenable,
		from: () => thenable,
		innerJoin: () => thenable,
		where: () => thenable,
		for: () => thenable,
		orderBy: () => thenable,
		limit: () => thenable,
		set: () => thenable,
		values: () => thenable,
		returning: () => thenable,
		onConflictDoNothing: () => thenable,
	});
	return thenable;
}

import { orderAddresses, orderEvents, orderItems, orders } from "#/db/schema";
import {
	EmptyCartError,
	MixedCurrencyError,
	startCheckout,
	VariantUnavailableError,
} from "#/lib/checkout.server";

const tx = { select: mocks.select, insert: mocks.insert };
const insertResults = new Map<unknown, unknown[]>();
const insertInputs: { table: unknown; values: unknown }[] = [];
const selectQueue: unknown[][] = [];

const address = {
	recipientName: "Test User",
	addressLine1: "1 Rue Principale",
	locality: "Paris",
	postalCode: "75001",
	countryCode: "FR",
};

const variants = [
	{
		id: "v1",
		productId: "p1",
		sku: "SKU-1",
		productName: "Confiture de fraises",
		packLabel: "Paquet 1 kg",
		priceAmount: 1500,
		currency: "JPY",
	},
];

const orderRow = { id: "o1", orderNumber: "MO-123", status: "pending_payment" };
const lineItemRow = { id: "oi1", orderId: "o1", lineNumber: 1 };

describe("checkout server", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		insertResults.clear();
		insertInputs.length = 0;
		selectQueue.length = 0;

		mocks.transaction.mockImplementation(async (callback) => callback(tx));
		mocks.select.mockImplementation(() =>
			makeChainable(selectQueue.shift() ?? []),
		);
		mocks.insert.mockImplementation((table) => ({
			values: (values: unknown) => {
				insertInputs.push({ table, values });
				return makeChainable(insertResults.get(table) ?? []);
			},
		}));
		mocks.reserveOrderInventoryInTransaction.mockResolvedValue({
			reservationId: "r1",
			orderId: "o1",
			status: "active",
			expiresAt: new Date(),
			allocations: [],
			changed: true,
		});

		insertResults.set(orders, [orderRow]);
		insertResults.set(orderItems, [lineItemRow]);
	});

	it("créer une commande et réserve le stock dans la même transaction", async () => {
		selectQueue.push([], variants);

		const result = await startCheckout({
			customerUserId: "u1",
			customerEmail: "test@example.com",
			idempotencyKey: "key-1",
			address,
			items: [{ variantId: "v1", quantity: 2 }],
		});

		expect(result.order.id).toBe("o1");
		expect(result.items).toEqual([lineItemRow]);
		expect(result.reservationId).toBe("r1");
		expect(result.replayed).toBe(false);
		expect(
			insertInputs.find((entry) => entry.table === orders)?.values,
		).toMatchObject({
			checkoutIdempotencyKey: "u1:key-1",
		});
		expect(mocks.insert).toHaveBeenCalledWith(orders);
		expect(mocks.insert).toHaveBeenCalledWith(orderItems);
		expect(mocks.insert).toHaveBeenCalledWith(orderAddresses);
		expect(mocks.insert).toHaveBeenCalledWith(orderEvents);
		expect(mocks.reserveOrderInventoryInTransaction).toHaveBeenCalledWith(
			tx,
			"o1",
			{ expiresInMs: 15 * 60 * 1000 },
		);
	});

	it("enregistre le nom du produit traduit et le libellé du conditionnement", async () => {
		selectQueue.push([], variants);

		await startCheckout({
			customerUserId: "u1",
			customerEmail: "test@example.com",
			idempotencyKey: "key-name",
			address,
			items: [{ variantId: "v1", quantity: 1 }],
		});

		const lineValues = insertInputs.find((entry) => entry.table === orderItems)
			?.values as Array<Record<string, unknown>>;
		expect(lineValues[0]).toMatchObject({
			productNameSnapshot: "Confiture de fraises",
			variantLabelSnapshot: "Paquet 1 kg",
		});
	});

	it("rejette un panier dont les variantes n'ont pas la même devise", async () => {
		selectQueue.push(
			[],
			[
				variants[0],
				{
					id: "v2",
					productId: "p2",
					sku: "SKU-2",
					productName: "Huile d'olive",
					packLabel: "Bouteille 500 ml",
					priceAmount: 1200,
					currency: "EUR",
				},
			],
		);

		await expect(
			startCheckout({
				customerUserId: "u1",
				customerEmail: "test@example.com",
				idempotencyKey: "key-currency",
				address,
				items: [
					{ variantId: "v1", quantity: 1 },
					{ variantId: "v2", quantity: 1 },
				],
			}),
		).rejects.toBeInstanceOf(MixedCurrencyError);
		expect(mocks.insert).not.toHaveBeenCalledWith(orders);
	});

	it("rejette un panier vide", async () => {
		await expect(
			startCheckout({
				customerUserId: "u1",
				customerEmail: "test@example.com",
				idempotencyKey: "key-2",
				address,
				items: [],
			}),
		).rejects.toBeInstanceOf(EmptyCartError);
		expect(mocks.transaction).not.toHaveBeenCalled();
	});

	it("rejette une variante inactive ou introuvable", async () => {
		selectQueue.push([], []);

		await expect(
			startCheckout({
				customerUserId: "u1",
				customerEmail: "test@example.com",
				idempotencyKey: "key-3",
				address,
				items: [{ variantId: "v1", quantity: 1 }],
			}),
		).rejects.toBeInstanceOf(VariantUnavailableError);
		expect(mocks.insert).not.toHaveBeenCalledWith(orders);
	});

	it("propage un stock insuffisant sans créer la commande", async () => {
		selectQueue.push([], variants);
		mocks.reserveOrderInventoryInTransaction.mockRejectedValue(
			new Error("Stock insuffisant"),
		);

		await expect(
			startCheckout({
				customerUserId: "u1",
				customerEmail: "test@example.com",
				idempotencyKey: "key-4",
				address,
				items: [{ variantId: "v1", quantity: 5 }],
			}),
		).rejects.toThrow("Stock insuffisant");
	});

	it("reprend une commande existante via la clé d'idempotence", async () => {
		const existingItems = [{ id: "oi1", orderId: "o1", lineNumber: 1 }];
		selectQueue.push([orderRow], existingItems, [{ id: "r1" }]);

		const result = await startCheckout({
			customerUserId: "u1",
			customerEmail: "test@example.com",
			idempotencyKey: "key-replay",
			address,
			items: [{ variantId: "v1", quantity: 1 }],
		});

		expect(result.replayed).toBe(true);
		expect(result.order.id).toBe("o1");
		expect(result.items).toEqual(existingItems);
		expect(result.reservationId).toBe("r1");
		expect(mocks.insert).not.toHaveBeenCalledWith(orders);
		expect(mocks.reserveOrderInventoryInTransaction).not.toHaveBeenCalled();
	});

	it("scopes the checkout idempotency key to the signed-in member", async () => {
		selectQueue.push([], variants);

		const result = await startCheckout({
			customerUserId: "u2",
			customerEmail: "other@example.com",
			idempotencyKey: "shared-client-key",
			address,
			items: [{ variantId: "v1", quantity: 1 }],
		});

		expect(result.replayed).toBe(false);
		expect(
			insertInputs.find((entry) => entry.table === orders)?.values,
		).toMatchObject({
			customerUserId: "u2",
			checkoutIdempotencyKey: "u2:shared-client-key",
		});
	});
});
