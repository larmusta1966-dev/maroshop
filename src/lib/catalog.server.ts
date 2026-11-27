import { and, eq } from "drizzle-orm";

import { db } from "#/db";
import { products, productTranslations, productVariants } from "#/db/schema";

export type StorefrontVariant = {
	id: string;
	sku: string;
	packLabel: string;
	packCount: number;
	priceAmount: number;
	currency: string;
};

export type StorefrontProduct = {
	id: string;
	slug: string;
	name: string;
	shortDescription: string | null;
	variants: StorefrontVariant[];
};

export async function listStorefrontProducts(): Promise<StorefrontProduct[]> {
	const translationRows = await db
		.select({
			productId: productTranslations.productId,
			locale: productTranslations.locale,
			slug: productTranslations.slug,
			name: productTranslations.name,
			shortDescription: productTranslations.shortDescription,
		})
		.from(productTranslations)
		.innerJoin(products, eq(products.id, productTranslations.productId))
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
		productsById.set(productId, {
			id: productId,
			slug: translation.slug,
			name: translation.name,
			shortDescription: translation.shortDescription,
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
		});
	}

	return Array.from(productsById.values()).filter(
		(product) => product.variants.length > 0,
	);
}
