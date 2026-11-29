import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, transactionMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
	transactionMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		transaction: transactionMock,
	},
}));

import {
	CartNotFoundError,
	CartVariantUnavailableError,
	getCartById,
	getOrCreateCart,
	upsertCartLines,
} from "#/lib/cart.server";

describe("cart.server", () => {
	beforeEach(() => {
		selectMock.mockReset();
		transactionMock.mockReset();
	});

	describe("getOrCreateCart", () => {
		it("throws when neither customerUserId nor guestToken is provided", async () => {
			await expect(getOrCreateCart({})).rejects.toThrow(
				"Either customerUserId or guestToken must be provided",
			);
		});
	});

	describe("getCartById", () => {
		it("returns null when the cart does not exist", async () => {
			selectMock.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([]),
			});

			const result = await getCartById("missing-cart");
			expect(result).toBeNull();
		});
	});

	describe("upsertCartLines", () => {
		it("throws CartNotFoundError when the cart does not exist", async () => {
			transactionMock.mockImplementationOnce(
				async (cb: (tx: unknown) => Promise<unknown>) => {
					const tx = {
						select: vi.fn().mockReturnValueOnce({
							from: vi.fn().mockReturnThis(),
							where: vi.fn().mockReturnThis(),
							for: vi.fn().mockReturnThis(),
							limit: vi.fn().mockResolvedValue([]),
						}),
					};
					return cb(tx);
				},
			);

			await expect(
				upsertCartLines({
					cartId: "cart-missing",
					lines: [{ variantId: "var-1", quantity: 1 }],
				}),
			).rejects.toBeInstanceOf(CartNotFoundError);
		});

		it("throws CartVariantUnavailableError when a variant is inactive", async () => {
			const cartRow = {
				id: "cart-1",
				customerUserId: "user-1",
				guestTokenHash: null,
				status: "open" as const,
				currency: "JPY",
				expiresAt: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			transactionMock.mockImplementationOnce(
				async (cb: (tx: unknown) => Promise<unknown>) => {
					const tx = {
						select: vi
							.fn()
							.mockReturnValueOnce({
								from: vi.fn().mockReturnThis(),
								where: vi.fn().mockReturnThis(),
								for: vi.fn().mockReturnThis(),
								limit: vi.fn().mockResolvedValue([cartRow]),
							})
							.mockReturnValueOnce({
								from: vi.fn().mockReturnThis(),
								innerJoin: vi.fn().mockReturnThis(),
								leftJoin: vi.fn().mockReturnThis(),
								where: vi.fn().mockResolvedValue([
									{
										id: "var-1",
										productId: "prod-1",
										sku: "SKU-1",
										packLabel: "250 g",
										priceAmount: 1500,
										currency: "JPY",
										productName: "Amlou",
										isActive: false,
										productStatus: "active",
									},
								]),
							}),
					};
					return cb(tx);
				},
			);

			await expect(
				upsertCartLines({
					cartId: "cart-1",
					lines: [{ variantId: "var-1", quantity: 2 }],
				}),
			).rejects.toBeInstanceOf(CartVariantUnavailableError);
		});

		it("replaces cart items and returns updated cart lines when valid", async () => {
			const now = new Date("2026-11-29T10:00:00.000Z");
			const cartRow = {
				id: "cart-1",
				customerUserId: "user-1",
				guestTokenHash: null,
				status: "open" as const,
				currency: "JPY",
				expiresAt: null,
				createdAt: now,
				updatedAt: now,
			};

			const deleteWhereMock = vi.fn().mockResolvedValue(undefined);
			const insertValuesMock = vi.fn().mockResolvedValue(undefined);
			const updateWhereMock = vi.fn().mockResolvedValue(undefined);

			transactionMock.mockImplementationOnce(
				async (cb: (tx: unknown) => Promise<unknown>) => {
					const tx = {
						select: vi
							.fn()
							.mockReturnValueOnce({
								from: vi.fn().mockReturnThis(),
								where: vi.fn().mockReturnThis(),
								for: vi.fn().mockReturnThis(),
								limit: vi.fn().mockResolvedValue([cartRow]),
							})
							.mockReturnValueOnce({
								from: vi.fn().mockReturnThis(),
								innerJoin: vi.fn().mockReturnThis(),
								leftJoin: vi.fn().mockReturnThis(),
								where: vi.fn().mockResolvedValue([
									{
										id: "var-1",
										productId: "prod-1",
										sku: "SKU-1",
										packLabel: "250 g",
										priceAmount: 1500,
										currency: "JPY",
										productName: "Amlou",
										isActive: true,
										productStatus: "active",
									},
								]),
							})
							.mockReturnValueOnce({
								from: vi.fn().mockReturnThis(),
								innerJoin: vi.fn().mockReturnThis(),
								leftJoin: vi.fn().mockReturnThis(),
								where: vi.fn().mockReturnThis(),
								orderBy: vi.fn().mockResolvedValue([
									{
										variantId: "var-1",
										productId: "prod-1",
										productName: "Amlou",
										packLabel: "250 g",
										sku: "SKU-1",
										priceAmount: 1500,
										currency: "JPY",
										quantity: 2,
									},
								]),
							}),
						delete: vi.fn().mockReturnValue({ where: deleteWhereMock }),
						insert: vi.fn().mockReturnValue({ values: insertValuesMock }),
						update: vi.fn().mockReturnValue({
							set: vi.fn().mockReturnValue({ where: updateWhereMock }),
						}),
					};
					return cb(tx);
				},
			);

			const result = await upsertCartLines({
				cartId: "cart-1",
				lines: [{ variantId: "var-1", quantity: 2 }],
			});

			expect(deleteWhereMock).toHaveBeenCalledTimes(1);
			expect(insertValuesMock).toHaveBeenCalledWith([
				{ cartId: "cart-1", variantId: "var-1", quantity: 2 },
			]);
			expect(result.lines).toEqual([
				{
					variantId: "var-1",
					productId: "prod-1",
					productName: "Amlou",
					packLabel: "250 g",
					sku: "SKU-1",
					priceAmount: 1500,
					currency: "JPY",
					quantity: 2,
				},
			]);
		});
	});
});
