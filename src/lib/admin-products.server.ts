import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";

import { db } from "#/db";
import {
	category,
	productImages,
	products,
	productTranslations,
	productVariants,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";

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

export type AdminProductImage = {
	id: string;
	productId: string;
	objectKey: string;
	altText: string;
	mimeType: string;
	width: number;
	height: number;
	position: number;
	isPrimary: boolean;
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
	images: AdminProductImage[];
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

export class AdminProductImageNotFoundError extends Error {
	constructor(imageId: string) {
		super(`Product image ${imageId} not found`);
		this.name = "AdminProductImageNotFoundError";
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
	const [variantRows, imageRows] = await Promise.all([
		db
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
			.orderBy(asc(productVariants.sortOrder), asc(productVariants.createdAt)),
		db
			.select({
				id: productImages.id,
				productId: productImages.productId,
				objectKey: productImages.objectKey,
				altText: productImages.altText,
				mimeType: productImages.mimeType,
				width: productImages.width,
				height: productImages.height,
				position: productImages.position,
				isPrimary: productImages.isPrimary,
			})
			.from(productImages)
			.where(inArray(productImages.productId, productIds))
			.orderBy(desc(productImages.isPrimary), asc(productImages.position)),
	]);

	const variantsByProduct = new Map<string, AdminVariant[]>();
	for (const variant of variantRows) {
		const list = variantsByProduct.get(variant.productId) ?? [];
		list.push(variant);
		variantsByProduct.set(variant.productId, list);
	}

	const imagesByProduct = new Map<string, AdminProductImage[]>();
	for (const image of imageRows) {
		const list = imagesByProduct.get(image.productId) ?? [];
		list.push(image);
		imagesByProduct.set(image.productId, list);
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
			images: imagesByProduct.get(row.id) ?? [],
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

	const result = await db.transaction(async (tx) => {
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

	await invalidateCatalogCache();
	return result;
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

	const result = await db.transaction(async (tx) => {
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

	await invalidateCatalogCache();
	return result;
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

	await invalidateCatalogCache();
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

	await invalidateCatalogCache();
	return updated;
}

export async function addAdminProductImage(input: {
	productId: string;
	objectKey: string;
	altText: string;
	mimeType?: string;
	width?: number;
	height?: number;
	isPrimary?: boolean;
}) {
	const created = await db.transaction(async (tx) => {
		const [product] = await tx
			.select({ id: products.id })
			.from(products)
			.where(eq(products.id, input.productId))
			.limit(1);

		if (!product) {
			throw new AdminProductNotFoundError(input.productId);
		}

		const existing = await tx
			.select({
				id: productImages.id,
				position: productImages.position,
			})
			.from(productImages)
			.where(eq(productImages.productId, input.productId))
			.orderBy(asc(productImages.position));

		const shouldBePrimary = Boolean(input.isPrimary) || existing.length === 0;
		if (shouldBePrimary && existing.length > 0) {
			await tx
				.update(productImages)
				.set({ isPrimary: false })
				.where(eq(productImages.productId, input.productId));
		}

		const nextPosition =
			existing.length > 0
				? (existing[existing.length - 1]?.position ?? 0) + 1
				: 0;

		const [created] = await tx
			.insert(productImages)
			.values({
				productId: input.productId,
				objectKey: input.objectKey.trim().replace(/^\/+/, ""),
				altText: input.altText.trim(),
				mimeType: input.mimeType?.trim() || "image/png",
				width: input.width ?? 800,
				height: input.height ?? 800,
				position: nextPosition,
				isPrimary: shouldBePrimary,
			})
			.returning({
				id: productImages.id,
				objectKey: productImages.objectKey,
				isPrimary: productImages.isPrimary,
			});

		return created;
	});

	await invalidateCatalogCache();
	return created;
}

export async function setAdminProductPrimaryImage(input: {
	productId: string;
	imageId: string;
}) {
	const updated = await db.transaction(async (tx) => {
		const [existing] = await tx
			.select({ id: productImages.id })
			.from(productImages)
			.where(
				and(
					eq(productImages.id, input.imageId),
					eq(productImages.productId, input.productId),
				),
			)
			.limit(1);

		if (!existing) {
			throw new AdminProductImageNotFoundError(input.imageId);
		}

		await tx
			.update(productImages)
			.set({ isPrimary: false })
			.where(eq(productImages.productId, input.productId));

		const [updated] = await tx
			.update(productImages)
			.set({ isPrimary: true })
			.where(eq(productImages.id, input.imageId))
			.returning({
				id: productImages.id,
				isPrimary: productImages.isPrimary,
			});

		return updated;
	});

	await invalidateCatalogCache();
	return updated;
}

export async function deleteAdminProductImage(input: {
	productId: string;
	imageId: string;
}) {
	const result = await db.transaction(async (tx) => {
		const [deleted] = await tx
			.delete(productImages)
			.where(
				and(
					eq(productImages.id, input.imageId),
					eq(productImages.productId, input.productId),
				),
			)
			.returning({
				id: productImages.id,
				isPrimary: productImages.isPrimary,
			});

		if (!deleted) {
			throw new AdminProductImageNotFoundError(input.imageId);
		}

		if (deleted.isPrimary) {
			const [nextImage] = await tx
				.select({ id: productImages.id })
				.from(productImages)
				.where(eq(productImages.productId, input.productId))
				.orderBy(asc(productImages.position))
				.limit(1);

			if (nextImage) {
				await tx
					.update(productImages)
					.set({ isPrimary: true })
					.where(eq(productImages.id, nextImage.id));
			}
		}

		return { id: deleted.id };
	});

	await invalidateCatalogCache();
	return result;
}
