import { and, avg, count, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "#/db";
import {
	orderItems,
	orders,
	products,
	productTranslations,
	productVariants,
	reviews,
	user,
} from "#/db/schema";

export type ServerReview = {
	id: string;
	userId: string;
	productId: string;
	productName?: string;
	variantId: string | null;
	orderId: string | null;
	rating: number;
	title: string;
	body: string;
	status: "pending" | "approved" | "rejected";
	createdAt: Date;
	updatedAt: Date;
	user: {
		id: string;
		name: string;
	};
	variant: {
		id: string;
		packLabel: string;
		sku: string;
	} | null;
};

export type ServerReviewSummary = {
	averageRating: number;
	totalReviews: number;
	ratingDistribution: Record<number, number>;
};

export async function getReviewsByProduct(
	productId: string,
	options: {
		status?: "pending" | "approved" | "rejected";
		limit?: number;
		offset?: number;
	} = {},
): Promise<{ reviews: ServerReview[]; total: number }> {
	const status = options.status ?? "approved";
	const limit = options.limit ?? 20;
	const offset = options.offset ?? 0;

	const reviewQuery = db
		.select({
			id: reviews.id,
			userId: reviews.userId,
			productId: reviews.productId,
			variantId: reviews.variantId,
			orderId: reviews.orderId,
			rating: reviews.rating,
			title: reviews.title,
			body: reviews.body,
			status: reviews.status,
			createdAt: reviews.createdAt,
			updatedAt: reviews.updatedAt,
			userName: user.name,
			variantPackLabel: productVariants.packLabel,
			variantSku: productVariants.sku,
		})
		.from(reviews)
		.innerJoin(user, eq(user.id, reviews.userId))
		.leftJoin(productVariants, eq(productVariants.id, reviews.variantId))
		.where(and(eq(reviews.productId, productId), eq(reviews.status, status)))
		.orderBy(desc(reviews.createdAt))
		.limit(limit)
		.offset(offset);

	const countQuery = db
		.select({ count: count() })
		.from(reviews)
		.where(and(eq(reviews.productId, productId), eq(reviews.status, status)));

	const [reviewResults, countResults] = await Promise.all([
		reviewQuery,
		countQuery,
	]);

	const reviewList: ServerReview[] = reviewResults.map((r) => ({
		id: r.id,
		userId: r.userId,
		productId: r.productId,
		variantId: r.variantId,
		orderId: r.orderId,
		rating: r.rating,
		title: r.title,
		body: r.body,
		status: r.status,
		createdAt: r.createdAt,
		updatedAt: r.updatedAt,
		user: {
			id: r.userId,
			name: r.userName,
		},
		variant:
			r.variantPackLabel && r.variantId && r.variantSku
				? {
						id: r.variantId,
						packLabel: r.variantPackLabel,
						sku: r.variantSku,
					}
				: null,
	}));

	return {
		reviews: reviewList,
		total: countResults[0]?.count ?? 0,
	};
}

export async function getReviewSummary(
	productId: string,
): Promise<ServerReviewSummary> {
	const [avgResult, countResult, distributionResults] = await Promise.all([
		db
			.select({ avg: avg(reviews.rating) })
			.from(reviews)
			.where(
				and(eq(reviews.productId, productId), eq(reviews.status, "approved")),
			),
		db
			.select({ count: count() })
			.from(reviews)
			.where(
				and(eq(reviews.productId, productId), eq(reviews.status, "approved")),
			),
		db
			.select({
				rating: reviews.rating,
				count: count(),
			})
			.from(reviews)
			.where(
				and(eq(reviews.productId, productId), eq(reviews.status, "approved")),
			)
			.groupBy(reviews.rating),
	]);

	const ratingDistribution: Record<number, number> = {
		1: 0,
		2: 0,
		3: 0,
		4: 0,
		5: 0,
	};
	for (const row of distributionResults) {
		ratingDistribution[row.rating] = row.count;
	}

	return {
		averageRating: Math.round(Number(avgResult[0]?.avg ?? 0) * 10) / 10,
		totalReviews: countResult[0]?.count ?? 0,
		ratingDistribution,
	};
}

export async function createReview(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
	orderId?: string | null;
	rating: number;
	title: string;
	body: string;
}): Promise<ServerReview> {
	const [review] = await db
		.insert(reviews)
		.values({
			userId: input.userId,
			productId: input.productId,
			variantId: input.variantId ?? null,
			orderId: input.orderId ?? null,
			rating: input.rating,
			title: input.title.trim(),
			body: input.body.trim(),
			status: "pending",
		})
		.returning();

	const userInfo = await db
		.select({ name: user.name })
		.from(user)
		.where(eq(user.id, input.userId))
		.limit(1);

	let variantInfo: Array<{ packLabel: string; sku: string }> | null = null;
	if (input.variantId) {
		variantInfo = await db
			.select({
				packLabel: productVariants.packLabel,
				sku: productVariants.sku,
			})
			.from(productVariants)
			.where(eq(productVariants.id, input.variantId))
			.limit(1);
	}

	return {
		id: review.id,
		userId: review.userId,
		productId: review.productId,
		variantId: review.variantId,
		orderId: review.orderId,
		rating: review.rating,
		title: review.title,
		body: review.body,
		status: review.status,
		createdAt: review.createdAt,
		updatedAt: review.updatedAt,
		user: {
			id: review.userId,
			name: userInfo[0]?.name ?? "Utilisateur",
		},
		variant:
			variantInfo && variantInfo.length > 0
				? {
						id: input.variantId as string,
						packLabel: variantInfo[0].packLabel,
						sku: variantInfo[0].sku,
					}
				: null,
	};
}

export async function getUserReviewForProduct(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
}): Promise<ServerReview | null> {
	const [review] = await db
		.select({
			id: reviews.id,
			userId: reviews.userId,
			productId: reviews.productId,
			variantId: reviews.variantId,
			orderId: reviews.orderId,
			rating: reviews.rating,
			title: reviews.title,
			body: reviews.body,
			status: reviews.status,
			createdAt: reviews.createdAt,
			updatedAt: reviews.updatedAt,
			userName: user.name,
			variantPackLabel: productVariants.packLabel,
			variantSku: productVariants.sku,
		})
		.from(reviews)
		.innerJoin(user, eq(user.id, reviews.userId))
		.leftJoin(productVariants, eq(productVariants.id, reviews.variantId))
		.where(
			and(
				eq(reviews.userId, input.userId),
				eq(reviews.productId, input.productId),
				input.variantId
					? eq(reviews.variantId, input.variantId)
					: sql`${reviews.variantId} is null`,
			),
		)
		.limit(1);

	if (!review) return null;

	return {
		id: review.id,
		userId: review.userId,
		productId: review.productId,
		variantId: review.variantId,
		orderId: review.orderId,
		rating: review.rating,
		title: review.title,
		body: review.body,
		status: review.status,
		createdAt: review.createdAt,
		updatedAt: review.updatedAt,
		user: {
			id: review.userId,
			name: review.userName,
		},
		variant:
			review.variantPackLabel && review.variantId && review.variantSku
				? {
						id: review.variantId,
						packLabel: review.variantPackLabel,
						sku: review.variantSku,
					}
				: null,
	};
}

export async function canUserReview(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
}): Promise<{ canReview: boolean; reason?: string }> {
	// Check if user already reviewed this product/variant
	const existing = await getUserReviewForProduct({
		userId: input.userId,
		productId: input.productId,
		variantId: input.variantId,
	});
	if (existing) {
		return { canReview: false, reason: "Vous avez déjà évalué ce produit." };
	}

	// Check if user has purchased this product (delivered order)
	const deliveredOrderItems = await db
		.select({ id: orderItems.id })
		.from(orderItems)
		.innerJoin(orders, eq(orders.id, orderItems.orderId))
		.where(
			and(
				eq(orders.customerUserId, input.userId),
				eq(orders.status, "delivered"),
				eq(orderItems.productId, input.productId),
				input.variantId
					? eq(orderItems.variantId, input.variantId)
					: sql`${orderItems.variantId} is null`,
			),
		)
		.limit(1);

	if (deliveredOrderItems.length === 0) {
		return {
			canReview: false,
			reason:
				"Seuls les clients ayant reçu ce produit peuvent laisser un avis.",
		};
	}

	return { canReview: true };
}

export async function updateReviewStatus(
	reviewId: string,
	status: "approved" | "rejected",
): Promise<void> {
	await db
		.update(reviews)
		.set({ status, updatedAt: new Date() })
		.where(eq(reviews.id, reviewId));
}

export async function deleteReview(
	reviewId: string,
	userId: string,
): Promise<void> {
	await db
		.delete(reviews)
		.where(and(eq(reviews.id, reviewId), eq(reviews.userId, userId)));
}

export async function getPendingReviews(
	options: { limit?: number; offset?: number } = {},
): Promise<{ reviews: ServerReview[]; total: number }> {
	const limit = options.limit ?? 50;
	const offset = options.offset ?? 0;

	const reviewQuery = db
		.select({
			id: reviews.id,
			userId: reviews.userId,
			productId: reviews.productId,
			variantId: reviews.variantId,
			orderId: reviews.orderId,
			rating: reviews.rating,
			title: reviews.title,
			body: reviews.body,
			status: reviews.status,
			createdAt: reviews.createdAt,
			updatedAt: reviews.updatedAt,
			userName: user.name,
			productName: sql<string>`coalesce(
				(select ${productTranslations.name} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
						and ${productTranslations.locale} = 'fr'
					limit 1),
				(select ${productTranslations.name} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
					limit 1)
			)`,
			variantPackLabel: productVariants.packLabel,
			variantSku: productVariants.sku,
		})
		.from(reviews)
		.innerJoin(user, eq(user.id, reviews.userId))
		.innerJoin(products, eq(products.id, reviews.productId))
		.leftJoin(productVariants, eq(productVariants.id, reviews.variantId))
		.leftJoin(
			productTranslations,
			and(
				eq(productTranslations.productId, products.id),
				eq(productTranslations.locale, "fr"),
			),
		)
		.where(eq(reviews.status, "pending"))
		.orderBy(reviews.createdAt)
		.limit(limit)
		.offset(offset);

	const countQuery = db
		.select({ count: count() })
		.from(reviews)
		.where(eq(reviews.status, "pending"));

	const [reviewResults, countResults] = await Promise.all([
		reviewQuery,
		countQuery,
	]);

	const reviewList: ServerReview[] = reviewResults.map((r) => ({
		id: r.id,
		userId: r.userId,
		productId: r.productId,
		productName: r.productName,
		variantId: r.variantId,
		orderId: r.orderId,
		rating: r.rating,
		title: r.title,
		body: r.body,
		status: r.status,
		createdAt: r.createdAt,
		updatedAt: r.updatedAt,
		user: {
			id: r.userId,
			name: r.userName,
		},
		variant:
			r.variantPackLabel && r.variantId && r.variantSku
				? {
						id: r.variantId,
						packLabel: r.variantPackLabel,
						sku: r.variantSku,
					}
				: null,
	}));

	return {
		reviews: reviewList,
		total: countResults[0]?.count ?? 0,
	};
}
export async function getReviewSummariesForProducts(
	productIds: string[],
): Promise<Map<string, ServerReviewSummary>> {
	if (productIds.length === 0) return new Map();

	const results = await db
		.select({
			productId: reviews.productId,
			averageRating: avg(reviews.rating),
			totalReviews: count(),
			rating1: sql<number>`count(case when ${reviews.rating} = 1 then 1 end)`,
			rating2: sql<number>`count(case when ${reviews.rating} = 2 then 1 end)`,
			rating3: sql<number>`count(case when ${reviews.rating} = 3 then 1 end)`,
			rating4: sql<number>`count(case when ${reviews.rating} = 4 then 1 end)`,
			rating5: sql<number>`count(case when ${reviews.rating} = 5 then 1 end)`,
		})
		.from(reviews)
		.where(
			and(
				inArray(reviews.productId, productIds),
				eq(reviews.status, "approved"),
			),
		)
		.groupBy(reviews.productId);

	const map = new Map<string, ServerReviewSummary>();
	for (const row of results) {
		map.set(row.productId, {
			averageRating: Math.round(Number(row.averageRating ?? 0) * 10) / 10,
			totalReviews: row.totalReviews,
			ratingDistribution: {
				1: row.rating1,
				2: row.rating2,
				3: row.rating3,
				4: row.rating4,
				5: row.rating5,
			},
		});
	}

	return map;
}
