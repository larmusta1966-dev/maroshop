import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";

import { db } from "#/db";
import {
	category,
	inventoryLots,
	productImages,
	products,
	productTranslations,
	productVariants,
} from "#/db/schema";

const STORE_TIME_ZONE = "Asia/Tokyo";

export type StorefrontVariant = {
	id: string;
	sku: string;
	packLabel: string;
	packCount: number;
	priceAmount: number;
	currency: string;
	availableStock: number;
};

export type StorefrontProduct = {
	id: string;
	slug: string;
	name: string;
	shortDescription: string | null;
	category: {
		id: number;
		name: string;
		slug: string;
	} | null;
	primaryImage: {
		objectKey: string;
		altText: string;
	} | null;
	variants: StorefrontVariant[];
};

export type StorefrontImage = {
	id: string;
	objectKey: string;
	altText: string;
	isPrimary: boolean;
	position: number;
	variantId: string | null;
};

export type StorefrontDetailVariant = {
	id: string;
	sku: string;
	barcode: string | null;
	packLabel: string;
	packCount: number;
	netWeightGrams: number | null;
	shippingWeightGrams: number | null;
	priceAmount: number;
	currency: string;
	availableStock: number;
};

export type StorefrontProductDetail = {
	id: string;
	slug: string;
	name: string;
	shortDescription: string | null;
	description: string | null;
	ingredients: string | null;
	allergens: string | null;
	storageInstructions: string | null;
	countryOfOrigin: string | null;
	originRegion: string | null;
	category: {
		id: number;
		name: string;
		slug: string;
	} | null;
	images: StorefrontImage[];
	variants: StorefrontDetailVariant[];
};

export async function listStorefrontProducts(): Promise<StorefrontProduct[]> {
	const translationRows = await db
		.select({
			productId: productTranslations.productId,
			locale: productTranslations.locale,
			slug: productTranslations.slug,
			name: productTranslations.name,
			shortDescription: productTranslations.shortDescription,
			categoryId: products.categoryId,
			categoryName: category.name,
			categorySlug: category.slug,
		})
		.from(productTranslations)
		.innerJoin(products, eq(products.id, productTranslations.productId))
		.leftJoin(
			category,
			and(eq(category.id, products.categoryId), eq(category.isActive, true)),
		)
		.where(eq(products.status, "active"));

	const variantRows = await db
		.select({
			id: productVariants.id,
			productId: productVariants.productId,
			sku: productVariants.sku,
			packLabel: productVariants.packLabel,
			packCount: productVariants.packCount,
			priceAmount: productVariants.priceAmount,
			currency: productVariants.currency,
		})
		.from(productVariants)
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(
			and(eq(products.status, "active"), eq(productVariants.isActive, true)),
		)
		.orderBy(productVariants.sortOrder, productVariants.packLabel);

	// Fetch primary images
	const imageRows = await db
		.select({
			productId: productImages.productId,
			objectKey: productImages.objectKey,
			altText: productImages.altText,
			isPrimary: productImages.isPrimary,
		})
		.from(productImages)
		.orderBy(desc(productImages.isPrimary), asc(productImages.position));

	const primaryImageByProduct = new Map<
		string,
		{ objectKey: string; altText: string }
	>();
	for (const img of imageRows) {
		if (!primaryImageByProduct.has(img.productId)) {
			primaryImageByProduct.set(img.productId, {
				objectKey: img.objectKey,
				altText: img.altText,
			});
		}
	}

	// Fetch stock for variants
	const variantIds = variantRows.map((v) => v.id);
	const stockByVariant = new Map<string, number>();

	if (variantIds.length > 0) {
		const stockRows = await db
			.select({
				variantId: inventoryLots.variantId,
				availableQuantity: sql<number>`coalesce(sum(greatest(0, ${inventoryLots.onHandQuantity} - ${inventoryLots.reservedQuantity} - ${inventoryLots.allocatedQuantity})), 0)::int`,
			})
			.from(inventoryLots)
			.where(
				and(
					inArray(inventoryLots.variantId, variantIds),
					eq(inventoryLots.isQuarantined, false),
					or(
						isNull(inventoryLots.bestBeforeAt),
						gte(
							inventoryLots.bestBeforeAt,
							sql`(now() at time zone ${STORE_TIME_ZONE})::date`,
						),
					),
				),
			)
			.groupBy(inventoryLots.variantId);

		for (const row of stockRows) {
			stockByVariant.set(row.variantId, Number(row.availableQuantity));
		}
	}

	// Prefer the French translation, otherwise fall back to whatever exists.
	const translationByProduct = new Map<
		string,
		(typeof translationRows)[number]
	>();
	for (const row of translationRows) {
		const current = translationByProduct.get(row.productId);
		if (!current || (current.locale !== "fr" && row.locale === "fr")) {
			translationByProduct.set(row.productId, row);
		}
	}

	const productsById = new Map<string, StorefrontProduct>();
	for (const [productId, translation] of translationByProduct) {
		let categoryInfo: { id: number; name: string; slug: string } | null = null;
		if (
			translation.categoryId !== null &&
			translation.categoryName !== null &&
			translation.categorySlug !== null
		) {
			categoryInfo = {
				id: translation.categoryId,
				name: translation.categoryName,
				slug: translation.categorySlug,
			};
		}

		productsById.set(productId, {
			id: productId,
			slug: translation.slug,
			name: translation.name,
			shortDescription: translation.shortDescription,
			category: categoryInfo,
			primaryImage: primaryImageByProduct.get(productId) ?? null,
			variants: [],
		});
	}

	for (const variant of variantRows) {
		const product = productsById.get(variant.productId);
		if (!product) continue;
		product.variants.push({
			id: variant.id,
			sku: variant.sku,
			packLabel: variant.packLabel,
			packCount: variant.packCount,
			priceAmount: variant.priceAmount,
			currency: variant.currency,
			availableStock: stockByVariant.get(variant.id) ?? 0,
		});
	}

	return Array.from(productsById.values()).filter(
		(product) => product.variants.length > 0,
	);
}

export async function getProductDetailBySlug(
	slug: string,
): Promise<StorefrontProductDetail | null> {
	const translationRows = await db
		.select({
			productId: productTranslations.productId,
			locale: productTranslations.locale,
			slug: productTranslations.slug,
			name: productTranslations.name,
			shortDescription: productTranslations.shortDescription,
			description: productTranslations.description,
			ingredients: productTranslations.ingredients,
			allergens: productTranslations.allergens,
			storageInstructions: productTranslations.storageInstructions,
			countryOfOrigin: products.countryOfOrigin,
			originRegion: products.originRegion,
			categoryId: products.categoryId,
		})
		.from(productTranslations)
		.innerJoin(products, eq(products.id, productTranslations.productId))
		.where(
			and(eq(productTranslations.slug, slug), eq(products.status, "active")),
		);

	if (translationRows.length === 0) {
		return null;
	}

	// Prefer French translation if multiple locales share or match the slug
	const translation =
		translationRows.find((t) => t.locale === "fr") ?? translationRows[0];
	const productId = translation.productId;

	let categoryInfo: { id: number; name: string; slug: string } | null = null;
	if (translation.categoryId !== null) {
		const [catRow] = await db
			.select({
				id: category.id,
				name: category.name,
				slug: category.slug,
			})
			.from(category)
			.where(
				and(
					eq(category.id, translation.categoryId),
					eq(category.isActive, true),
				),
			);
		if (catRow) {
			categoryInfo = catRow;
		}
	}

	const variantRows = await db
		.select({
			id: productVariants.id,
			sku: productVariants.sku,
			barcode: productVariants.barcode,
			packLabel: productVariants.packLabel,
			packCount: productVariants.packCount,
			netWeightGrams: productVariants.netWeightGrams,
			shippingWeightGrams: productVariants.shippingWeightGrams,
			priceAmount: productVariants.priceAmount,
			currency: productVariants.currency,
		})
		.from(productVariants)
		.where(
			and(
				eq(productVariants.productId, productId),
				eq(productVariants.isActive, true),
			),
		)
		.orderBy(asc(productVariants.sortOrder), asc(productVariants.packLabel));

	const variantIds = variantRows.map((v) => v.id);
	const stockByVariant = new Map<string, number>();

	if (variantIds.length > 0) {
		const stockRows = await db
			.select({
				variantId: inventoryLots.variantId,
				availableQuantity: sql<number>`coalesce(sum(greatest(0, ${inventoryLots.onHandQuantity} - ${inventoryLots.reservedQuantity} - ${inventoryLots.allocatedQuantity})), 0)::int`,
			})
			.from(inventoryLots)
			.where(
				and(
					inArray(inventoryLots.variantId, variantIds),
					eq(inventoryLots.isQuarantined, false),
					or(
						isNull(inventoryLots.bestBeforeAt),
						gte(
							inventoryLots.bestBeforeAt,
							sql`(now() at time zone ${STORE_TIME_ZONE})::date`,
						),
					),
				),
			)
			.groupBy(inventoryLots.variantId);

		for (const row of stockRows) {
			stockByVariant.set(row.variantId, Number(row.availableQuantity));
		}
	}

	const imageRows = await db
		.select({
			id: productImages.id,
			objectKey: productImages.objectKey,
			altText: productImages.altText,
			isPrimary: productImages.isPrimary,
			position: productImages.position,
			variantId: productImages.variantId,
		})
		.from(productImages)
		.where(eq(productImages.productId, productId))
		.orderBy(desc(productImages.isPrimary), asc(productImages.position));

	return {
		id: productId,
		slug: translation.slug,
		name: translation.name,
		shortDescription: translation.shortDescription,
		description: translation.description,
		ingredients: translation.ingredients,
		allergens: translation.allergens,
		storageInstructions: translation.storageInstructions,
		countryOfOrigin: translation.countryOfOrigin,
		originRegion: translation.originRegion,
		category: categoryInfo,
		images: imageRows,
		variants: variantRows.map((v) => ({
			id: v.id,
			sku: v.sku,
			barcode: v.barcode,
			packLabel: v.packLabel,
			packCount: v.packCount,
			netWeightGrams: v.netWeightGrams,
			shippingWeightGrams: v.shippingWeightGrams,
			priceAmount: v.priceAmount,
			currency: v.currency,
			availableStock: stockByVariant.get(v.id) ?? 0,
		})),
	};
}
