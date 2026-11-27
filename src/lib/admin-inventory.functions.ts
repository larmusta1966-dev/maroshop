import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	adjustInventoryLot,
	createInventoryLocation,
	listAdminInventory,
	receiveInventoryLot,
	setInventoryLotQuarantine,
} from "#/lib/admin-inventory.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

const ADMIN_INVENTORY_ERROR_STATUS: Record<string, number> = {
	AdminInventoryLotNotFoundError: 404,
	AdminInventoryVariantNotFoundError: 404,
	AdminInventoryLocationNotFoundError: 404,
	InvalidInventoryAdjustmentError: 409,
};

function mapAdminInventoryError(error: unknown): Response | null {
	if (!(error instanceof Error)) return null;
	const status = ADMIN_INVENTORY_ERROR_STATUS[error.name];
	if (status) {
		return new Response(error.message, {
			status,
			statusText: error.message,
		});
	}
	const pgCode =
		"code" in error && typeof error.code === "string" ? error.code : null;
	if (pgCode === "23505") {
		return new Response("Duplicate code", {
			status: 409,
			statusText: "Un emplacement ou un lot avec ce code existe déjà.",
		});
	}
	return null;
}

export const listAdminInventoryFn = createServerFn({ method: "GET" })
	.validator(
		z.object({
			query: z.string().trim().max(100).default(""),
			quarantine: z.enum(["all", "active", "quarantined"]).default("all"),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listAdminInventory(data);
	});

export const createInventoryLocationFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			code: z.string().trim().min(1).max(40),
			name: z.string().trim().min(1).max(100),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await createInventoryLocation(data);
		} catch (error) {
			const mapped = mapAdminInventoryError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const receiveInventoryLotFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			variantId: z.string().uuid(),
			locationId: z.string().uuid(),
			lotCode: z.string().trim().min(1).max(80),
			supplierLotCode: z.string().trim().max(80).optional(),
			bestBeforeAt: z
				.string()
				.trim()
				.regex(/^\d{4}-\d{2}-\d{2}$/)
				.optional(),
			quantity: z.number().int().min(1).max(100000),
			note: z.string().trim().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await receiveInventoryLot({
				...data,
				actorUserId: owner.id,
			});
		} catch (error) {
			const mapped = mapAdminInventoryError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const adjustInventoryLotFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			lotId: z.string().uuid(),
			delta: z
				.number()
				.int()
				.refine((value) => value !== 0, "Adjustment delta cannot be 0"),
			note: z.string().trim().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await adjustInventoryLot({
				...data,
				actorUserId: owner.id,
			});
		} catch (error) {
			const mapped = mapAdminInventoryError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});

export const setInventoryLotQuarantineFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			lotId: z.string().uuid(),
			isQuarantined: z.boolean(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await setInventoryLotQuarantine(data);
		} catch (error) {
			const mapped = mapAdminInventoryError(error);
			if (mapped) throw mapped;
			throw error;
		}
	});
