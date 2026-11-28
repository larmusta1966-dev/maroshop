import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import {
	advanceAdminOrderStatus,
	cancelAdminOrder,
	listAdminOrders,
} from "#/lib/admin-orders.server";
import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

const orderStatusFilterSchema = z.enum([
	"all",
	"pending_payment",
	"confirmed",
	"picking",
	"packed",
	"shipped",
	"delivered",
	"cancelled",
]);

const ADMIN_ORDER_ERROR_STATUS: Record<string, number> = {
	AdminOrderNotFoundError: 404,
	InvalidOrderTransitionError: 409,
	InventoryOrderNotFoundError: 404,
	InventoryReservationNotFoundError: 404,
	InventoryOrderNotReservableError: 409,
	InventoryReservationStateError: 409,
	InventoryBalanceInvariantError: 409,
};

export function adminOrderErrorResponse(error: unknown): Response | null {
	if (!(error instanceof Error)) return null;
	const status = ADMIN_ORDER_ERROR_STATUS[error.name];
	if (!status) return null;
	return new Response(error.message, { status, statusText: error.message });
}

export const listAdminOrdersFn = createServerFn({ method: "GET" })
	.validator(
		z.object({
			query: z.string().trim().max(100).default(""),
			status: orderStatusFilterSchema.default("all"),
			page: z.number().int().min(1).default(1),
		}),
	)
	.handler(async ({ data }) => {
		await requireStoreOwnerFromHeaders(getRequestHeaders());
		return listAdminOrders(data);
	});

export const advanceAdminOrderStatusFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			orderId: z.string().uuid(),
			toStatus: z.enum(["picking", "packed", "shipped", "delivered"]),
			note: z.string().trim().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await advanceAdminOrderStatus({
				orderId: data.orderId,
				toStatus: data.toStatus,
				actorUserId: owner.id,
				note: data.note,
			});
		} catch (error) {
			const response = adminOrderErrorResponse(error);
			if (response) throw response;
			throw error;
		}
	});

export const cancelAdminOrderFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			orderId: z.string().uuid(),
			note: z.string().trim().max(300).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const owner = await requireStoreOwnerFromHeaders(getRequestHeaders());
		try {
			return await cancelAdminOrder({
				orderId: data.orderId,
				actorUserId: owner.id,
				note: data.note,
			});
		} catch (error) {
			const response = adminOrderErrorResponse(error);
			if (response) throw response;
			throw error;
		}
	});
