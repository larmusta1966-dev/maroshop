import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import {
	clearCart,
	getOrCreateCart,
	mergeGuestCart,
	type ServerCart,
	type ServerCartLine,
	upsertCartLines,
} from "#/lib/cart.server";

const cartLineSchema = z.object({
	variantId: z.string().uuid(),
	quantity: z.number().int().min(1).max(99),
});

const upsertCartInputSchema = z.object({
	lines: z.array(cartLineSchema).max(50),
});

const mergeGuestCartInputSchema = z.object({
	guestToken: z.string().min(1),
});

const CART_ERROR_STATUS: Record<string, number> = {
	CartNotFoundError: 404,
	CartVariantUnavailableError: 409,
};

function cartErrorResponse(error: unknown): Response | null {
	if (!(error instanceof Error)) return null;
	const status = CART_ERROR_STATUS[error.name];
	if (!status) return null;
	return new Response(error.message, { status, statusText: error.message });
}

export const getCartFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<ServerCart> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return getOrCreateCart({ customerUserId: member.id });
	},
);

export const upsertCartFn = createServerFn({ method: "POST" })
	.validator(upsertCartInputSchema)
	.handler(async ({ data }): Promise<ServerCart> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		const cart = await getOrCreateCart({ customerUserId: member.id });

		try {
			return await upsertCartLines({ cartId: cart.id, lines: data.lines });
		} catch (error) {
			const response = cartErrorResponse(error);
			if (response) throw response;
			throw error;
		}
	});

export const clearCartFn = createServerFn({ method: "POST" }).handler(
	async (): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		const cart = await getOrCreateCart({ customerUserId: member.id });
		await clearCart(cart.id);
	},
);

export const mergeGuestCartFn = createServerFn({ method: "POST" })
	.validator(mergeGuestCartInputSchema)
	.handler(async ({ data }): Promise<ServerCart> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return mergeGuestCart({
			guestToken: data.guestToken,
			customerUserId: member.id,
		});
	});

export type ClientCartLine = ServerCartLine;

export function mapServerCartToClient(cart: ServerCart): ClientCartLine[] {
	return cart.lines;
}
