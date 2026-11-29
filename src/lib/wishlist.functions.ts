import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import {
	addToWishlist,
	clearWishlist,
	getWishlist,
	getWishlistCount,
	isInWishlist,
	moveToCart,
	removeFromWishlist,
	removeFromWishlistByProduct,
	type ServerWishlist,
	type ServerWishlistItem,
} from "#/lib/wishlist.server";

export type { ServerWishlist, ServerWishlistItem };

const addToWishlistSchema = z.object({
	productId: z.string().uuid(),
	variantId: z.string().uuid().optional().nullable(),
});

const removeFromWishlistSchema = z.object({
	itemId: z.string().uuid(),
});

const removeByProductSchema = z.object({
	productId: z.string().uuid(),
	variantId: z.string().uuid().optional().nullable(),
});

const checkWishlistSchema = z.object({
	productId: z.string().uuid(),
	variantId: z.string().uuid().optional().nullable(),
});

const moveToCartSchema = z.object({
	itemId: z.string().uuid(),
});

export const getWishlistFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<ServerWishlist> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return getWishlist(member.id);
	},
);

export const getWishlistCountFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<number> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return getWishlistCount(member.id);
	},
);

export const addToWishlistFn = createServerFn({ method: "POST" })
	.validator(addToWishlistSchema)
	.handler(
		async ({
			data,
		}): Promise<typeof import("#/db/schema").wishlistItems.$inferSelect> => {
			const member = await requireMemberFromHeaders(getRequestHeaders());
			return addToWishlist({
				userId: member.id,
				productId: data.productId,
				variantId: data.variantId ?? null,
			});
		},
	);

export const removeFromWishlistFn = createServerFn({ method: "POST" })
	.validator(removeFromWishlistSchema)
	.handler(async ({ data }): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return removeFromWishlist({
			userId: member.id,
			itemId: data.itemId,
		});
	});

export const removeFromWishlistByProductFn = createServerFn({ method: "POST" })
	.validator(removeByProductSchema)
	.handler(async ({ data }): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return removeFromWishlistByProduct({
			userId: member.id,
			productId: data.productId,
			variantId: data.variantId ?? null,
		});
	});

export const isInWishlistFn = createServerFn({ method: "POST" })
	.validator(checkWishlistSchema)
	.handler(async ({ data }): Promise<boolean> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return isInWishlist({
			userId: member.id,
			productId: data.productId,
			variantId: data.variantId ?? null,
		});
	});

export const moveToCartFn = createServerFn({ method: "POST" })
	.validator(moveToCartSchema)
	.handler(
		async ({
			data,
		}): Promise<{ productId: string; variantId: string | null } | null> => {
			const member = await requireMemberFromHeaders(getRequestHeaders());
			return moveToCart({
				userId: member.id,
				itemId: data.itemId,
			});
		},
	);

export const clearWishlistFn = createServerFn({ method: "POST" }).handler(
	async (): Promise<void> => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return clearWishlist(member.id);
	},
);

export type ClientWishlistItem = ServerWishlistItem;

export function mapServerWishlistToClient(
	wishlist: ServerWishlist,
): ClientWishlistItem[] {
	return wishlist;
}
