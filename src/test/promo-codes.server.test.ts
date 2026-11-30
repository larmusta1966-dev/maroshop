import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, insertMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
	insertMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		insert: insertMock,
	},
}));

import {
	applyPromoCodeInTransaction,
	calculatePromoDiscount,
	createPromoCode,
	PromoCodeConflictError,
	PromoCodeInvalidError,
	validatePromoCode,
} from "#/lib/promo-codes.server";

function mockLimitChain(result: unknown) {
	return {
		from: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		limit: vi.fn().mockResolvedValue(result),
	};
}

const basePromo = {
	id: "promo-1",
	code: "MAROC10",
	description: "10% de remise",
	discountType: "percentage" as const,
	discountValue: 10,
	minSubtotalAmount: 2000,
	maxRedemptions: 100,
	redemptionCount: 5,
	isActive: true,
	startsAt: null,
	expiresAt: null,
	createdAt: new Date("2026-11-29T00:00:00.000Z"),
	updatedAt: new Date("2026-11-29T00:00:00.000Z"),
};

describe("promo-codes.server", () => {
	beforeEach(() => {
		selectMock.mockReset();
		insertMock.mockReset();
	});

	describe("calculatePromoDiscount", () => {
		it("computes percentage discount floored to integer", () => {
			expect(
				calculatePromoDiscount(
					{ discountType: "percentage", discountValue: 15 },
					2555,
				),
			).toBe(383);
		});

		it("clamps fixed_amount discount to subtotalAmount", () => {
			expect(
				calculatePromoDiscount(
					{ discountType: "fixed_amount", discountValue: 1500 },
					1000,
				),
			).toBe(1000);
		});
	});

	describe("validatePromoCode", () => {
		it("normalizes code to uppercase and returns discount details", async () => {
			selectMock.mockReturnValueOnce(mockLimitChain([basePromo]));

			const result = await validatePromoCode({
				code: " maroc10 ",
				subtotalAmount: 3000,
				now: new Date("2026-11-29T12:00:00.000Z"),
			});

			expect(result).toEqual({
				id: "promo-1",
				code: "MAROC10",
				description: "10% de remise",
				discountType: "percentage",
				discountValue: 10,
				discountAmount: 300,
			});
		});

		it("rejects missing, inactive, expired, exhausted, and below-minimum codes", async () => {
			selectMock.mockReturnValueOnce(mockLimitChain([]));
			await expect(
				validatePromoCode({ code: "NOPE", subtotalAmount: 5000 }),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);

			selectMock.mockReturnValueOnce(
				mockLimitChain([{ ...basePromo, isActive: false }]),
			);
			await expect(
				validatePromoCode({ code: "MAROC10", subtotalAmount: 5000 }),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);

			selectMock.mockReturnValueOnce(
				mockLimitChain([
					{ ...basePromo, expiresAt: new Date("2026-11-28T00:00:00.000Z") },
				]),
			);
			await expect(
				validatePromoCode({
					code: "MAROC10",
					subtotalAmount: 5000,
					now: new Date("2026-11-29T00:00:00.000Z"),
				}),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);

			selectMock.mockReturnValueOnce(
				mockLimitChain([{ ...basePromo, redemptionCount: 100 }]),
			);
			await expect(
				validatePromoCode({ code: "MAROC10", subtotalAmount: 5000 }),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);

			selectMock.mockReturnValueOnce(mockLimitChain([basePromo]));
			await expect(
				validatePromoCode({ code: "MAROC10", subtotalAmount: 1500 }),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);
		});
	});

	describe("applyPromoCodeInTransaction", () => {
		it("locks the promo row, increments redemptionCount, and returns applied discount", async () => {
			const updateWhereMock = vi.fn().mockResolvedValue(undefined);
			const tx = {
				select: vi.fn().mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					for: vi.fn().mockReturnThis(),
					limit: vi.fn().mockResolvedValue([basePromo]),
				}),
				update: vi.fn().mockReturnValueOnce({
					set: vi.fn().mockReturnValue({ where: updateWhereMock }),
				}),
			};

			const applied = await applyPromoCodeInTransaction(tx as never, {
				code: "maroc10",
				subtotalAmount: 4000,
			});

			expect(applied).toEqual({
				promoCodeId: "promo-1",
				promoCodeSnapshot: "MAROC10",
				discountAmount: 400,
			});
			expect(updateWhereMock).toHaveBeenCalledTimes(1);
		});
	});

	describe("createPromoCode", () => {
		it("rejects percentage > 100 and duplicate codes", async () => {
			await expect(
				createPromoCode({
					code: "BAD150",
					discountType: "percentage",
					discountValue: 150,
				}),
			).rejects.toBeInstanceOf(PromoCodeInvalidError);

			selectMock.mockReturnValueOnce(mockLimitChain([{ id: "promo-1" }]));
			await expect(
				createPromoCode({
					code: "MAROC10",
					discountType: "percentage",
					discountValue: 10,
				}),
			).rejects.toBeInstanceOf(PromoCodeConflictError);
		});
	});
});
