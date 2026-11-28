import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	addAdminProductImage,
	createAdminProduct,
	createAdminVariant,
	deleteAdminProductImage,
	listAdminProducts,
	setAdminProductPrimaryImage,
	updateAdminProduct,
	updateAdminVariant,
} from "#/lib/admin-products.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

const productStatusSchema = z.enum(["draft", "active", "archived"]);

const productInputSchema = z.object({
	name: z.string().trim().min(1).max(160),
	slug: z.string().trim().max(160).optional(),
	shortDescription: z.string().trim().max(300).optional(),
	description: z.string().trim().max(2000).optional(),
	categoryId: z.number().int().positive().nullable().optional(),
	status: productStatusSchema.default("draft"),
	countryOfOrigin: z.string().trim().max(100).optional(),
	originRegion: z.string().trim().max(100).optional(),
});

const variantFieldsSchema = z.object({
	sku: z.string().trim().min(1).max(80),
	packLabel: z.string().trim().min(1).max(80),
	packCount: z.number().int().min(1).max(999).default(1),
	priceAmount: z.number().int().min(0),
	currency: z
		.string()
		.trim()
		.regex(/^[A-Za-z]{3}$/)
		.default("JPY"),
	isActive: z.boolean().default(true),
	sortOrder: z.number().int().min(0).max(999).default(0),
});

function mapAdminProductError(error: unknown): Response | null {
	if (!(error instanceof Error)) return null;
	if (
		error.name === "AdminProductNotFoundError" ||
		error.name === "AdminVariantNotFoundError" ||
		error.name === "AdminProductImageNotFoundError"
	) {
		return new Response(error.message, {
			status: 404,
			statusText: error.message,
		});
	}
	const pgCode =
		"code" in error && typeof error.code === "string" ? error.code : null;
	if (pgCode === "23505") {
		return new Response("Duplicate slug, SKU, or image key", {
			status: 409,
			statusText:
				"Un produit avec ce slug, ce SKU ou cette clé d'image existe déjà.",
		});
	}
	return null;
}

export const listAdminProductsFn = createServerFn({ method: "GET" })
	.validator(
		z.object({
			query: z.string().trim().max(100).default(""),
			status: z.enum(["all", "draft", "active", "archived"]).default("all"),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listAdminProducts(data);
	});

export const createAdminProductFn = createServerFn({ method: "POST" })
	.validator(productInputSchema)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await createAdminProduct(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const updateAdminProductFn = createServerFn({ method: "POST" })
	.validator(
		productInputSchema.extend({
			id: z.string().uuid(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await updateAdminProduct(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const createAdminVariantFn = createServerFn({ method: "POST" })
	.validator(
		variantFieldsSchema.extend({
			productId: z.string().uuid(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await createAdminVariant(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const updateAdminVariantFn = createServerFn({ method: "POST" })
	.validator(
		variantFieldsSchema.extend({
			id: z.string().uuid(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await updateAdminVariant(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const addAdminProductImageFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			productId: z.string().uuid(),
			objectKey: z
				.string()
				.trim()
				.min(1)
				.max(255)
				.refine((value) => !value.includes(".."), "Chemin invalide"),
			altText: z.string().trim().min(1).max(200),
			mimeType: z.string().trim().min(3).max(80).default("image/png"),
			width: z.number().int().positive().max(10000).default(800),
			height: z.number().int().positive().max(10000).default(800),
			isPrimary: z.boolean().default(false),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await addAdminProductImage(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const setAdminProductPrimaryImageFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			productId: z.string().uuid(),
			imageId: z.string().uuid(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await setAdminProductPrimaryImage(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const deleteAdminProductImageFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			productId: z.string().uuid(),
			imageId: z.string().uuid(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await deleteAdminProductImage(data);
		} catch (error) {
			const mapped = mapAdminProductError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});
