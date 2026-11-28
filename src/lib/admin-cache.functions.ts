import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	deleteAdminCacheKey,
	flushAdminCache,
	getAdminCacheOverview,
	invalidateAdminCatalogCache,
} from "#/lib/admin-cache.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

export const getAdminCacheOverviewFn = createServerFn({
	method: "GET",
}).handler(async () => {
	await requireStoreOwnerFromHeaders(getRequestHeaders());
	return getAdminCacheOverview();
});

export const invalidateAdminCatalogCacheFn = createServerFn({
	method: "POST",
}).handler(async () => {
	await requireStoreOwnerFromHeaders(getRequestHeaders());
	return invalidateAdminCatalogCache();
});

export const deleteAdminCacheKeyFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			key: z.string().min(1).max(300),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return deleteAdminCacheKey(data.key);
	});

export const flushAdminCacheFn = createServerFn({ method: "POST" }).handler(
	async () => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return flushAdminCache();
	},
);
