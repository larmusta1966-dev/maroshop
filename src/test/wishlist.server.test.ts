import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, insertMock, deleteMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
	insertMock: vi.fn(),
	deleteMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		insert: insertMock,
		delete: deleteMock,
	},
}));

import {
	addToWishlist,
	isInWishlist,
	moveToCart,
	removeFromWishlist,
} from "#/lib/wishlist.server";

function mockLimitChain(result: unknown) {
	return {
		from: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		limit: vi.fn().mockResolvedValue(result),
	};
}

describe("wishlist.server", () => {
	beforeEach(() => {
		selectMock.mockReset();
		insertMock.mockReset();
		deleteMock.mockReset();
	});

	describe("addToWishlist", () => {
		it("returns the existing wishlist item without inserting a duplicate", async () => {
			const existing = {
				id: "wish-1",
				userId: "user-1",
				productId: "prod-1",
				variantId: "var-1",
				createdAt: new Date("2026-11-29T10:00:00.000Z"),
			};
			selectMock.mockReturnValueOnce(mockLimitChain([existing]));

			const result = await addToWishlist({
				userId: "user-1",
				productId: "prod-1",
				variantId: "var-1",
			});

			expect(result).toEqual(existing);
			expect(insertMock).not.toHaveBeenCalled();
		});

		it("inserts and returns a new wishlist item when not already present", async () => {
			const inserted = {
				id: "wish-2",
				userId: "user-1",
				productId: "prod-2",
				variantId: null,
				createdAt: new Date("2026-11-29T10:00:00.000Z"),
			};
			selectMock.mockReturnValueOnce(mockLimitChain([]));
			const returningMock = vi.fn().mockResolvedValue([inserted]);
			const valuesMock = vi.fn().mockReturnValue({ returning: returningMock });
			insertMock.mockReturnValueOnce({ values: valuesMock });

			const result = await addToWishlist({
				userId: "user-1",
				productId: "prod-2",
			});

			expect(result).toEqual(inserted);
			expect(valuesMock).toHaveBeenCalledWith({
				userId: "user-1",
				productId: "prod-2",
				variantId: null,
			});
		});
	});

	describe("removeFromWishlist", () => {
		it("deletes the wishlist item", async () => {
			const whereMock = vi.fn().mockResolvedValue(undefined);
			deleteMock.mockReturnValueOnce({ where: whereMock });

			await removeFromWishlist({ userId: "user-1", itemId: "wish-1" });

			expect(deleteMock).toHaveBeenCalledTimes(1);
			expect(whereMock).toHaveBeenCalledTimes(1);
		});
	});

	describe("isInWishlist", () => {
		it("returns true when the item exists and false otherwise", async () => {
			selectMock
				.mockReturnValueOnce(mockLimitChain([{ id: "wish-1" }]))
				.mockReturnValueOnce(mockLimitChain([]));

			expect(
				await isInWishlist({ userId: "user-1", productId: "prod-1" }),
			).toBe(true);
			expect(
				await isInWishlist({ userId: "user-1", productId: "prod-2" }),
			).toBe(false);
		});
	});

	describe("moveToCart", () => {
		it("returns null when the wishlist item does not exist", async () => {
			selectMock.mockReturnValueOnce(mockLimitChain([]));

			const result = await moveToCart({ userId: "user-1", itemId: "missing" });

			expect(result).toBeNull();
			expect(deleteMock).not.toHaveBeenCalled();
		});

		it("deletes the item and returns productId and variantId when found", async () => {
			selectMock.mockReturnValueOnce(
				mockLimitChain([
					{
						id: "wish-1",
						userId: "user-1",
						productId: "prod-1",
						variantId: "var-1",
						createdAt: new Date(),
					},
				]),
			);
			const whereMock = vi.fn().mockResolvedValue(undefined);
			deleteMock.mockReturnValueOnce({ where: whereMock });

			const result = await moveToCart({ userId: "user-1", itemId: "wish-1" });

			expect(result).toEqual({ productId: "prod-1", variantId: "var-1" });
			expect(deleteMock).toHaveBeenCalledTimes(1);
		});
	});
});
