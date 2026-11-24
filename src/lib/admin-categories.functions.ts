import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	createAdminCategory,
	deleteAdminCategory,
	listAdminCategories,
	updateAdminCategory,
} from "#/lib/admin-categories.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

const categoryId = z.number().int().positive();
const categoryName = z.string().trim().min(1).max(80);

export const listAdminCategoriesFn = createServerFn({ method: "GET" })
	.validator(
		z.object({
			query: z.string().trim().max(100).default(""),
			status: z.enum(["all", "active", "inactive"]).default("all"),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listAdminCategories(data);
	});

export const createAdminCategoryFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			name: categoryName,
			parentId: categoryId.optional(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return createAdminCategory(data);
	});

export const updateAdminCategoryFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: categoryId,
			name: categoryName,
			parentId: categoryId.optional(),
			isActive: z.boolean().optional(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return updateAdminCategory(data);
	});

export const deleteAdminCategoryFn = createServerFn({ method: "POST" })
	.validator(z.object({ id: categoryId }))
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return deleteAdminCategory(data.id);
	});
