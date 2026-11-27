import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";

import { db } from "#/db";
import {
	category,
	products,
	productTranslations,
	productVariants,
} from "#/db/schema";

export type ProductStatus = "draft" | "active" | "archived";
export type AdminProductStatusFilter = "all" | ProductStatus;

export type AdminVariant = {
	id: string;
	productId: string;
	sku: string;
	packLabel: string;
	packCount: number;
	priceAmount: number;
	currency: string;
	isActive: boolean;
	sortOrder: number;
};

export type AdminProduct = {
	id: string;
	categoryId: number | null;
	categoryName: string | null;
	status: ProductStatus;
	countryOfOrigin: string | null;
	originRegion: string | null;
	slug: string;
	name: string;
	shortDescription: string | null;
	description: string | null;
	createdAt: string;
	variants: AdminVariant[];
};

export type AdminProductCategoryOption = {
	id: number;
	name: string;
};

export class AdminProductNotFoundError extends Error {
	constructor(productId: string) {
		super(`Product ${productId} not found`);
		this.name = "AdminProductNotFoundError";
	}
}

export class AdminVariantNotFoundError extends Error {
	constructor(variantId: string) {
		super(`Variant ${variantId} not found`);
		this.name = "AdminVariantNotFoundError";
	}
}

export function slugifyProductName(name: string) {
	const slug = name
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug || "produit";
}

export async function listAdminProducts({
	query = "",
	status = "all",
}: {
	query?: string;
	status?: AdminProductStatusFilter;
} = {}): Promise<{
	products: AdminProduct[];
	categories: AdminProductCategoryOption[];
}> {
	const conditions: SQL[] = [eq(productTranslations.locale, "fr")];

	if (status !== "all") {
		conditions.push(eq(products.status, status));
	}

	const trimmedQuery = query.trim();
	if (trimmedQuery.length > 0) {
		const pattern = `%${trimmedQuery}%`;
		const searchCondition = or(
			ilike(productTranslations.name, pattern),
			ilike(productTranslations.slug, pattern),
		);
		if (searchCondition) conditions.push(searchCondition);
	}

	const [productRows, categoryRows] = await Promise.all([
		db
			.select({
				id: products.id,
				categoryId: products.categoryId,
				categoryName: category.name,
				status: products.status,
				countryOfOrigin: products.countryOfOrigin,
				originRegion: products.originRegion,
				slug: productTranslations.slug,
				name: productTranslations.name,
				shortDescription: productTranslations.shortDescription,
				description: productTranslations.description,
				createdAt: products.createdAt,
			})
			.from(products)
			.innerJoin(
				productTranslations,
				eq(productTranslations.productId, products.id),
			)
			.leftJoin(category, eq(category.id, products.categoryId))
			.where(and(...conditions))
			.orderBy(desc(products.createdAt)),
		db
			.select({
				id: category.id,
				name: category.name,
			})
			.from(category)
			.where(eq(category.isActive, true))
			.orderBy(asc(category.name)),
	]);

	if (productRows.length === 0) {
		return { products: [], categories: categoryRows };
	}

	const productIds = productRows.map((row) => row.id);
	const variantRows = await db
		.select({
			id: productVariants.id,
			productId: productVariants.productId,
			sku: productVariants.sku,
			packLabel: productVariants.packLabel,
			packCount: productVariants.packCount,
			priceAmount: productVariants.priceAmount,
			currency: productVariants.currency,
			isActive: productVariants.isActive,
			sortOrder: productVariants.sortOrder,
		})
		.from(productVariants)
		.where(inArray(productVariants.productId, productIds))
		.orderBy(asc(productVariants.sortOrder), asc(productVariants.createdAt));

	const variantsByProduct = new Map<string, AdminVariant[]>();
	for (const variant of variantRows) {
		const list = variantsByProduct.get(variant.productId) ?? [];
		list.push(variant);
		variantsByProduct.set(variant.productId, list);
	}

	return {
		products: productRows.map((row) => ({
			id: row.id,
			categoryId: row.categoryId,
			categoryName: row.categoryName,
			status: row.status,
			countryOfOrigin: row.countryOfOrigin,
			originRegion: row.originRegion,
			slug: row.slug,
			name: row.name,
			shortDescription: row.shortDescription,
			description: row.description,
			createdAt: row.createdAt.toISOString(),
			variants: variantsByProduct.get(row.id) ?? [],
		})),
		categories: categoryRows,
	};
}

export async function createAdminProduct(input: {
	name: string;
	slug?: string;
	shortDescription?: string;
	description?: string;
	categoryId?: number | null;
	status: ProductStatus;
	countryOfOrigin?: string;
	originRegion?: string;
}) {
	const name = input.name.trim();
	const slug = input.slug?.trim()
		? slugifyProductName(input.slug)
		: slugifyProductName(name);

	return db.transaction(async (tx) => {
		const [created] = await tx
			.insert(products)
			.values({
				categoryId: input.categoryId ?? null,
				status: input.status,
				countryOfOrigin: input.countryOfOrigin?.trim() || null,
				originRegion: input.originRegion?.trim() || null,
			})
			.returning({ id: products.id, status: products.status });

		await tx.insert(productTranslations).values({
			productId: created.id,
			locale: "fr",
			slug,
			name,
			shortDescription: input.shortDescription?.trim() || null,
			description: input.description?.trim() || null,
		});

		return { id: created.id, slug, status: created.status };
	});
}

export async function updateAdminProduct(input: {
	id: string;
	name: string;
	slug?: string;
	shortDescription?: string;
	description?: string;
	categoryId?: number | null;
	status: ProductStatus;
	countryOfOrigin?: string;
	originRegion?: string;
}) {
	const name = input.name.trim();
	const slug = input.slug?.trim()
		? slugifyProductName(input.slug)
		: slugifyProductName(name);

	return db.transaction(async (tx) => {
		const now = new Date();
		const [updated] = await tx
			.update(products)
			.set({
				categoryId: input.categoryId ?? null,
				status: input.status,
				countryOfOrigin: input.countryOfOrigin?.trim() || null,
				originRegion: input.originRegion?.trim() || null,
				updatedAt: now,
			})
			.where(eq(products.id, input.id))
			.returning({ id: products.id, status: products.status });

		if (!updated) {
			throw new AdminProductNotFoundError(input.id);
		}

		const [existingTranslation] = await tx
			.select({ id: productTranslations.id })
			.from(productTranslations)
			.where(
				and(
					eq(productTranslations.productId, input.id),
					eq(productTranslations.locale, "fr"),
				),
			)
			.limit(1);

		if (existingTranslation) {
			await tx
				.update(productTranslations)
				.set({
					slug,
					name,
					shortDescription: input.shortDescription?.trim() || null,
					description: input.description?.trim() || null,
					updatedAt: now,
				})
				.where(eq(productTranslations.id, existingTranslation.id));
		} else {
			await tx.insert(productTranslations).values({
				productId: input.id,
				locale: "fr",
				slug,
				name,
				shortDescription: input.shortDescription?.trim() || null,
				description: input.description?.trim() || null,
			});
		}

		return { id: updated.id, slug, status: updated.status };
	});
}

export async function createAdminVariant(input: {
	productId: string;
	sku: string;
	packLabel: string;
	packCount: number;
	priceAmount: number;
	currency: string;
	isActive: boolean;
	sortOrder?: number;
}) {
	const [product] = await db
		.select({ id: products.id })
		.from(products)
		.where(eq(products.id, input.productId))
		.limit(1);

	if (!product) {
		throw new AdminProductNotFoundError(input.productId);
	}

	const [created] = await db
		.insert(productVariants)
		.values({
			productId: input.productId,
			sku: input.sku.trim(),
			packLabel: input.packLabel.trim(),
			packCount: input.packCount,
			priceAmount: input.priceAmount,
			currency: input.currency.trim().toUpperCase(),
			isActive: input.isActive,
			sortOrder: input.sortOrder ?? 0,
		})
		.returning({
			id: productVariants.id,
			sku: productVariants.sku,
		});

	return created;
}

export async function updateAdminVariant(input: {
	id: string;
	sku: string;
	packLabel: string;
	packCount: number;
	priceAmount: number;
	currency: string;
	isActive: boolean;
	sortOrder?: number;
}) {
	const [updated] = await db
		.update(productVariants)
		.set({
			sku: input.sku.trim(),
			packLabel: input.packLabel.trim(),
			packCount: input.packCount,
			priceAmount: input.priceAmount,
			currency: input.currency.trim().toUpperCase(),
			isActive: input.isActive,
			sortOrder: input.sortOrder ?? 0,
			updatedAt: new Date(),
		})
		.where(eq(productVariants.id, input.id))
		.returning({
			id: productVariants.id,
			sku: productVariants.sku,
		});

	if (!updated) {
		throw new AdminVariantNotFoundError(input.id);
	}

	return updated;
}
