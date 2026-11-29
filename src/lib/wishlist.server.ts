import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "#/db";
import {
	category,
	productImages,
	products,
	productTranslations,
	productVariants,
	wishlistItems,
} from "#/db/schema";

export type ServerWishlistItem = {
	id: string;
	userId: string;
	productId: string;
	variantId: string | null;
	createdAt: Date;
	product: {
		id: string;
		name: string;
		slug: string;
		category: { id: number; name: string; slug: string } | null;
		primaryImage: { objectKey: string; altText: string } | null;
		variants: Array<{
			id: string;
			sku: string;
			packLabel: string;
			priceAmount: number;
			currency: string;
			isActive: boolean;
			availableStock: number;
		}>;
	};
};

export type ServerWishlist = ServerWishlistItem[];

export async function getWishlist(userId: string): Promise<ServerWishlist> {
	const items = await db
		.select({
			id: wishlistItems.id,
			userId: wishlistItems.userId,
			productId: wishlistItems.productId,
			variantId: wishlistItems.variantId,
			createdAt: wishlistItems.createdAt,
			productName: sql<string>`coalesce(
				(select ${productTranslations.name} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
						and ${productTranslations.locale} = 'fr'
					limit 1),
				(select ${productTranslations.name} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
					limit 1)
			)`,
			productSlug: sql<string>`coalesce(
				(select ${productTranslations.slug} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
						and ${productTranslations.locale} = 'fr'
					limit 1),
				(select ${productTranslations.slug} from ${productTranslations}
					where ${productTranslations.productId} = ${products.id}
					limit 1)
			)`,
			productCategoryId: products.categoryId,
			productCategoryName: sql<string>`coalesce(
				(select ${category.name} from ${category}
					where ${category.id} = ${products.categoryId}
					limit 1)
			)`,
			productCategorySlug: sql<string>`coalesce(
				(select ${category.slug} from ${category}
					where ${category.id} = ${products.categoryId}
					limit 1)
			)`,
			primaryImageObjectKey: sql<string>`(
				select ${productImages.objectKey} from ${productImages}
				where ${productImages.productId} = ${products.id}
				order by ${productImages.position} asc
				limit 1
			)`,
			primaryImageAltText: sql<string>`(
				select ${productImages.altText} from ${productImages}
				where ${productImages.productId} = ${products.id}
				order by ${productImages.position} asc
				limit 1
			)`,
		})
		.from(wishlistItems)
		.innerJoin(products, eq(products.id, wishlistItems.productId))
		.leftJoin(
			productTranslations,
			and(
				eq(productTranslations.productId, products.id),
				eq(productTranslations.locale, "fr"),
			),
		)
		.where(eq(wishlistItems.userId, userId))
		.orderBy(wishlistItems.createdAt);

	if (items.length === 0) return [];

	const productIds = items.map((i) => i.productId);

	const variants = await db
		.select({
			id: productVariants.id,
			productId: productVariants.productId,
			sku: productVariants.sku,
			packLabel: productVariants.packLabel,
			priceAmount: productVariants.priceAmount,
			currency: productVariants.currency,
			isActive: productVariants.isActive,
			availableStock: sql<number>`coalesce(
				(select sum(${sql`inventory_lots.on_hand_quantity`} - ${sql`inventory_lots.reserved_quantity`} - ${sql`inventory_lots.allocated_quantity`})
					from ${sql`inventory_lots`}
					where ${sql`inventory_lots.variant_id`} = ${productVariants.id}
						and ${sql`inventory_lots.is_quarantined`} = false
						and (${sql`inventory_lots.best_before_at`} is null or ${sql`inventory_lots.best_before_at`} >= now())
				), 0
			)`,
		})
		.from(productVariants)
		.where(inArray(productVariants.productId, productIds));

	const variantsByProduct = new Map<string, typeof variants>();
	for (const v of variants) {
		const list = variantsByProduct.get(v.productId) ?? [];
		list.push(v);
		variantsByProduct.set(v.productId, list);
	}

	return items.map((item) => ({
		id: item.id,
		userId: item.userId,
		productId: item.productId,
		variantId: item.variantId,
		createdAt: item.createdAt,
		product: {
			id: item.productId,
			name: item.productName,
			slug: item.productSlug,
			category: item.productCategoryId
				? {
						id: item.productCategoryId,
						name: item.productCategoryName,
						slug: item.productCategorySlug,
					}
				: null,
			primaryImage: item.primaryImageObjectKey
				? {
						objectKey: item.primaryImageObjectKey,
						altText: item.primaryImageAltText ?? item.productName,
					}
				: null,
			variants: (variantsByProduct.get(item.productId) ?? []).map((v) => ({
				id: v.id,
				sku: v.sku,
				packLabel: v.packLabel,
				priceAmount: v.priceAmount,
				currency: v.currency,
				isActive: v.isActive,
				availableStock: v.availableStock,
			})),
		},
	}));
}

export async function addToWishlist(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
}): Promise<typeof wishlistItems.$inferSelect> {
	// Check if already exists first
	const [existing] = await db
		.select()
		.from(wishlistItems)
		.where(
			and(
				eq(wishlistItems.userId, input.userId),
				eq(wishlistItems.productId, input.productId),
				input.variantId
					? eq(wishlistItems.variantId, input.variantId)
					: sql`${wishlistItems.variantId} is null`,
			),
		)
		.limit(1);

	if (existing) return existing;

	const [item] = await db
		.insert(wishlistItems)
		.values({
			userId: input.userId,
			productId: input.productId,
			variantId: input.variantId ?? null,
		})
		.returning();

	if (!item) {
		throw new Error("Failed to add to wishlist");
	}

	return item;
}

export async function removeFromWishlist(input: {
	userId: string;
	itemId: string;
}): Promise<void> {
	await db
		.delete(wishlistItems)
		.where(
			and(
				eq(wishlistItems.id, input.itemId),
				eq(wishlistItems.userId, input.userId),
			),
		);
}

export async function removeFromWishlistByProduct(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
}): Promise<void> {
	await db
		.delete(wishlistItems)
		.where(
			and(
				eq(wishlistItems.userId, input.userId),
				eq(wishlistItems.productId, input.productId),
				input.variantId
					? eq(wishlistItems.variantId, input.variantId)
					: sql`${wishlistItems.variantId} is null`,
			),
		);
}

export async function isInWishlist(input: {
	userId: string;
	productId: string;
	variantId?: string | null;
}): Promise<boolean> {
	const [item] = await db
		.select({ id: wishlistItems.id })
		.from(wishlistItems)
		.where(
			and(
				eq(wishlistItems.userId, input.userId),
				eq(wishlistItems.productId, input.productId),
				input.variantId
					? eq(wishlistItems.variantId, input.variantId)
					: sql`${wishlistItems.variantId} is null`,
			),
		)
		.limit(1);
	return !!item;
}

export async function getWishlistCount(userId: string): Promise<number> {
	const [result] = await db
		.select({ count: sql<number>`count(*)` })
		.from(wishlistItems)
		.where(eq(wishlistItems.userId, userId));
	return result?.count ?? 0;
}

export async function clearWishlist(userId: string): Promise<void> {
	await db.delete(wishlistItems).where(eq(wishlistItems.userId, userId));
}

export async function moveToCart(input: {
	userId: string;
	itemId: string;
}): Promise<{ productId: string; variantId: string | null } | null> {
	const [item] = await db
		.select()
		.from(wishlistItems)
		.where(
			and(
				eq(wishlistItems.id, input.itemId),
				eq(wishlistItems.userId, input.userId),
			),
		)
		.limit(1);

	if (!item) return null;

	await db.delete(wishlistItems).where(eq(wishlistItems.id, input.itemId));

	return {
		productId: item.productId,
		variantId: item.variantId,
	};
}
