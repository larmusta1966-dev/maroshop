import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import {
	getAdminDashboardStats,
	getAdminUserDetail,
	getAdminUserSummary,
	listAdminUsers,
	setAdminUserActive,
	updateAdminUserName,
} from "#/lib/admin-users.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

const listInput = z.object({
	page: z.number().int().min(1).default(1),
	query: z.string().trim().max(100).default(""),
	status: z.enum(["active", "deactivated", "all"]).default("all"),
});

const targetInput = z.object({ userId: z.string().min(1).max(128) });

export const getAdminUserSummaryFn = createServerFn({ method: "GET" }).handler(
	async () => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return getAdminUserSummary();
	},
);

export const getAdminDashboardStatsFn = createServerFn({
	method: "GET",
}).handler(async () => {
	await requireStoreOwnerFromHeaders(getRequestHeaders());
	return getAdminDashboardStats();
});

export const listAdminUsersFn = createServerFn({ method: "GET" })
	.validator(listInput)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listAdminUsers(data);
	});

export const getAdminUserDetailFn = createServerFn({ method: "GET" })
	.validator(targetInput)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return getAdminUserDetail(data.userId);
	});

export const updateAdminUserNameFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			userId: z.string().min(1).max(128),
			name: z.string().trim().min(2).max(100),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		return updateAdminUserName({
			actorUserId: owner.id,
			targetUserId: data.userId,
			name: data.name,
		});
	});

export const setAdminUserActiveFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			userId: z.string().min(1).max(128),
			active: z.boolean(),
			reason: z.string().trim().max(500).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		return setAdminUserActive({
			actorUserId: owner.id,
			targetUserId: data.userId,
			active: data.active,
			reason: data.reason,
		});
	});
