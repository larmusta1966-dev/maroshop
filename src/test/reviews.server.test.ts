import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, updateMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
	updateMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		update: updateMock,
	},
}));

import {
	canUserReview,
	getPendingReviews,
	getReviewSummary,
	updateReviewStatus,
} from "#/lib/reviews.server";

function mockLimitChain(result: unknown) {
	return {
		from: vi.fn().mockReturnThis(),
		innerJoin: vi.fn().mockReturnThis(),
		leftJoin: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi.fn().mockResolvedValue(result),
	};
}

function mockOffsetChain(result: unknown) {
	return {
		from: vi.fn().mockReturnThis(),
		innerJoin: vi.fn().mockReturnThis(),
		leftJoin: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi.fn().mockReturnThis(),
		offset: vi.fn().mockResolvedValue(result),
	};
}

describe("reviews.server", () => {
	beforeEach(() => {
		selectMock.mockReset();
		updateMock.mockReset();
	});

	describe("canUserReview", () => {
		it("returns false when the user already reviewed the product", async () => {
			selectMock.mockReturnValueOnce(
				mockLimitChain([
					{
						id: "rev-1",
						userId: "user-1",
						productId: "prod-1",
						variantId: null,
						orderId: "ord-1",
						rating: 5,
						title: "Excellent",
						body: "Très bonne huile d'argan",
						status: "approved",
						createdAt: new Date(),
						updatedAt: new Date(),
						userName: "Amina",
						variantPackLabel: null,
						variantSku: null,
					},
				]),
			);

			const result = await canUserReview({
				userId: "user-1",
				productId: "prod-1",
			});

			expect(result).toEqual({
				canReview: false,
				reason: "Vous avez déjà évalué ce produit.",
			});
			expect(selectMock).toHaveBeenCalledTimes(1);
		});

		it("returns false when the user has no delivered order for the product", async () => {
			selectMock
				.mockReturnValueOnce(mockLimitChain([]))
				.mockReturnValueOnce(mockLimitChain([]));

			const result = await canUserReview({
				userId: "user-1",
				productId: "prod-1",
			});

			expect(result).toEqual({
				canReview: false,
				reason:
					"Seuls les clients ayant reçu ce produit peuvent laisser un avis.",
			});
			expect(selectMock).toHaveBeenCalledTimes(2);
		});

		it("returns true when the user has a delivered order and no prior review", async () => {
			selectMock
				.mockReturnValueOnce(mockLimitChain([]))
				.mockReturnValueOnce(mockLimitChain([{ id: "oi-1" }]));

			const result = await canUserReview({
				userId: "user-1",
				productId: "prod-1",
			});

			expect(result).toEqual({ canReview: true });
		});
	});

	describe("updateReviewStatus", () => {
		it("updates the review status in the database", async () => {
			const whereMock = vi.fn().mockResolvedValue(undefined);
			const setMock = vi.fn().mockReturnValue({ where: whereMock });
			updateMock.mockReturnValueOnce({ set: setMock });

			await updateReviewStatus("rev-1", "approved");

			expect(updateMock).toHaveBeenCalledTimes(1);
			expect(setMock).toHaveBeenCalledWith(
				expect.objectContaining({ status: "approved" }),
			);
			expect(whereMock).toHaveBeenCalledTimes(1);
		});
	});

	describe("getPendingReviews", () => {
		it("returns pending reviews with productName, user, and variant details", async () => {
			const createdAt = new Date("2026-11-29T10:00:00.000Z");

			selectMock
				.mockReturnValueOnce(
					mockOffsetChain([
						{
							id: "rev-1",
							userId: "user-1",
							productId: "prod-1",
							variantId: "var-1",
							orderId: "ord-1",
							rating: 5,
							title: "Parfait",
							body: "Produit authentique et très parfumé.",
							status: "pending",
							createdAt,
							updatedAt: createdAt,
							userName: "Youssef",
							productName: "Huile d'Argan Bio",
							variantPackLabel: "250 ml",
							variantSku: "ARG-250",
						},
					]),
				)
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([{ count: 1 }]),
				});

			const result = await getPendingReviews({ limit: 20, offset: 0 });

			expect(result.total).toBe(1);
			expect(result.reviews).toHaveLength(1);
			expect(result.reviews[0]).toMatchObject({
				id: "rev-1",
				productName: "Huile d'Argan Bio",
				user: { id: "user-1", name: "Youssef" },
				variant: { id: "var-1", packLabel: "250 ml", sku: "ARG-250" },
			});
		});
	});

	describe("getReviewSummary", () => {
		it("returns zeroed summary when there are no approved reviews", async () => {
			selectMock
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([{ avg: null }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([{ count: 0 }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					groupBy: vi.fn().mockResolvedValue([]),
				});

			const summary = await getReviewSummary("prod-1");

			expect(summary).toEqual({
				averageRating: 0,
				totalReviews: 0,
				ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
			});
		});

		it("calculates rounded average rating and rating distribution", async () => {
			selectMock
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([{ avg: "4.666" }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockResolvedValue([{ count: 3 }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					groupBy: vi.fn().mockResolvedValue([
						{ rating: 5, count: 2 },
						{ rating: 4, count: 1 },
					]),
				});

			const summary = await getReviewSummary("prod-1");

			expect(summary).toEqual({
				averageRating: 4.7,
				totalReviews: 3,
				ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
			});
		});
	});
});
