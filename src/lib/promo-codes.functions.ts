import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	requireMemberFromHeaders,
	requireStoreOwnerFromHeaders,
} from "#/lib/auth.server";
import {
	createPromoCode,
	deletePromoCode,
	listPromoCodes,
	togglePromoCode,
	validatePromoCode,
} from "#/lib/promo-codes.server";

export const validatePromoCodeFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			code: z.string().trim().min(1).max(40),
			subtotalAmount: z.number().int().min(0),
		}),
	)
	.handler(async ({ data }) => {
		await requireMemberFromHeaders(getRequestHeaders());
		return validatePromoCode({
			code: data.code,
			subtotalAmount: data.subtotalAmount,
		});
	});

export const listAdminPromoCodesFn = createServerFn({ method: "GET" }).handler(
	async () => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listPromoCodes();
	},
);

export const createAdminPromoCodeFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			code: z.string().trim().min(2).max(40),
			description: z.string().trim().max(200).optional(),
			discountType: z.enum(["percentage", "fixed_amount"]),
			discountValue: z.number().int().min(1),
			minSubtotalAmount: z.number().int().min(0).optional(),
			maxRedemptions: z.number().int().min(1).nullable().optional(),
			expiresAt: z.string().datetime().nullable().optional(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return createPromoCode({
			code: data.code,
			description: data.description,
			discountType: data.discountType,
			discountValue: data.discountValue,
			minSubtotalAmount: data.minSubtotalAmount,
			maxRedemptions: data.maxRedemptions,
			expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
		});
	});

export const toggleAdminPromoCodeFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			id: z.string().uuid(),
			isActive: z.boolean(),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return togglePromoCode(data.id, data.isActive);
	});

export const deleteAdminPromoCodeFn = createServerFn({ method: "POST" })
	.validator(z.object({ id: z.string().uuid() }))
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return deletePromoCode(data.id);
	});
