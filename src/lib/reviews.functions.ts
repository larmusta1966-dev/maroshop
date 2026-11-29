import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import {
	canUserReview,
	createReview,
	deleteReview,
	getPendingReviews,
	getReviewSummariesForProducts,
	getReviewSummary,
	getReviewsByProduct,
	getUserReviewForProduct,
	type ServerReview,
	type ServerReviewSummary,
	updateReviewStatus,
} from "#/lib/reviews.server";

const createReviewSchema = z.object({
	productId: z.string().uuid(),
	variantId: z.string().uuid().optional().nullable(),
	rating: z.number().int().min(1).max(5),
	title: z.string().min(1).max(100),
	body: z.string().min(10).max(5000),
});

const getReviewsSchema = z.object({
	productId: z.string().uuid(),
	status: z.enum(["pending", "approved", "rejected"]).optional(),
	limit: z.number().int().min(1).max(100).optional(),
	offset: z.number().int().min(0).optional(),
});

const getReviewSummarySchema = z.object({
	productId: z.string().uuid(),
});

const checkCanReviewSchema = z.object({
	productId: z.string().uuid(),
	variantId: z.string().uuid().optional().nullable(),
});

const updateReviewStatusSchema = z.object({
	reviewId: z.string().uuid(),
	status: z.enum(["approved", "rejected"]),
});

const deleteReviewSchema = z.object({
	reviewId: z.string().uuid(),
});

const getPendingReviewsSchema = z.object({
	limit: z.number().int().min(1).max(100).optional(),
	offset: z.number().int().min(0).optional(),
});

export const getReviewsByProductFn = createServerFn({ method: "POST" })
	.validator(getReviewsSchema)
	.handler(
		async ({ data }): Promise<{ reviews: ServerReview[]; total: number }> => {
			return getReviewsByProduct(data.productId, {
				status: data.status,
				limit: data.limit,
				offset: data.offset,
			});
		},
	);

export const getReviewSummaryFn = createServerFn({ method: "POST" })
	.validator(getReviewSummarySchema)
	.handler(async ({ data }): Promise<ServerReviewSummary> => {
		return getReviewSummary(data.productId);
	});

export const getUserReviewForProductFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			productId: z.string().uuid(),
			variantId: z.string().uuid().optional().nullable(),
		}),
	)
	.handler(async ({ data }): Promise<ServerReview | null> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return getUserReviewForProduct({
			userId: member.id,
			productId: data.productId,
			variantId: data.variantId,
		});
	});

export const canUserReviewFn = createServerFn({ method: "POST" })
	.validator(checkCanReviewSchema)
	.handler(
		async ({ data }): Promise<{ canReview: boolean; reason?: string }> => {
			const member = await requireMemberFromHeaders(getRequestHeaders());
			return canUserReview({
				userId: member.id,
				productId: data.productId,
				variantId: data.variantId,
			});
		},
	);

export const createReviewFn = createServerFn({ method: "POST" })
	.validator(createReviewSchema)
	.handler(async ({ data }): Promise<ServerReview> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return createReview({
			userId: member.id,
			productId: data.productId,
			variantId: data.variantId ?? null,
			rating: data.rating,
			title: data.title,
			body: data.body,
		});
	});

export const updateReviewStatusFn = createServerFn({ method: "POST" })
	.validator(updateReviewStatusSchema)
	.handler(async ({ data }): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		const ownerId = process.env.STORE_ADMIN_USER_ID?.trim();
		if (!ownerId || member.id !== ownerId) {
			throw new Error("Accès non autorisé");
		}
		return updateReviewStatus(data.reviewId, data.status);
	});

export const deleteReviewFn = createServerFn({ method: "POST" })
	.validator(deleteReviewSchema)
	.handler(async ({ data }): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return deleteReview(data.reviewId, member.id);
	});

export const getPendingReviewsFn = createServerFn({ method: "POST" })
	.validator(getPendingReviewsSchema)
	.handler(
		async ({ data }): Promise<{ reviews: ServerReview[]; total: number }> => {
			const member = await requireMemberFromHeaders(getRequestHeaders());
			const ownerId = process.env.STORE_ADMIN_USER_ID?.trim();
			if (!ownerId || member.id !== ownerId) {
				throw new Error("Accès non autorisé");
			}
			return getPendingReviews({
				limit: data.limit,
				offset: data.offset,
			});
		},
	);

const getReviewSummariesSchema = z.object({
	productIds: z.array(z.string().uuid()).max(100),
});

export const getReviewSummariesFn = createServerFn({ method: "POST" })
	.validator(getReviewSummariesSchema)
	.handler(async ({ data }): Promise<Record<string, ServerReviewSummary>> => {
		const map = await getReviewSummariesForProducts(data.productIds);
		const result: Record<string, ServerReviewSummary> = {};
		for (const [key, value] of map.entries()) {
			result[key] = value;
		}
		return result;
	});

export type ClientReview = ServerReview;
export type ClientReviewSummary = ServerReviewSummary;
