import { createHash } from "node:crypto";
import {
	and,
	type ExtractTablesWithRelations,
	eq,
	inArray,
	sql,
} from "drizzle-orm";
import type { NodePgTransaction } from "drizzle-orm/node-postgres";

import { db } from "#/db";
import type * as schema from "#/db/schema";
import {
	cartItems,
	carts,
	products,
	productTranslations,
	productVariants,
} from "#/db/schema";

export type ServerCartLine = {
	variantId: string;
	productId: string;
	productName: string;
	packLabel: string;
	sku: string;
	priceAmount: number;
	currency: string;
	quantity: number;
};

export type ServerCart = {
	id: string;
	customerUserId: string | null;
	guestTokenHash: string | null;
	status: "open" | "converted" | "expired";
	currency: string;
	expiresAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
	lines: ServerCartLine[];
};

export class CartNotFoundError extends Error {
	constructor(cartId: string) {
		super(`Cart not found: ${cartId}`);
		this.name = "CartNotFoundError";
	}
}

export class CartVariantUnavailableError extends Error {
	constructor(variantId: string) {
		super(`Variant unavailable: ${variantId}`);
		this.name = "CartVariantUnavailableError";
	}
}

const CART_TTL_DAYS = 30;
const GUEST_CART_TTL_DAYS = 7;

type CartDatabase =
	| NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>
	| typeof db;

function getCartExpiry(isGuest: boolean): Date {
	const days = isGuest ? GUEST_CART_TTL_DAYS : CART_TTL_DAYS;
	const expiry = new Date();
	expiry.setDate(expiry.getDate() + days);
	return expiry;
}

function hashGuestToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

export async function getOrCreateCart(input: {
	customerUserId?: string | null;
	guestToken?: string | null;
}): Promise<ServerCart> {
	if (!input.customerUserId && !input.guestToken) {
		throw new Error("Either customerUserId or guestToken must be provided");
	}

	const isGuest = !input.customerUserId;

	return db.transaction(async (tx) => {
		let cart: typeof carts.$inferSelect | undefined;

		if (input.customerUserId) {
			[cart] = await tx
				.select()
				.from(carts)
				.where(
					and(
						eq(carts.customerUserId, input.customerUserId),
						eq(carts.status, "open"),
					),
				)
				.limit(1);
		} else if (input.guestToken) {
			const guestTokenHash = hashGuestToken(input.guestToken);
			[cart] = await tx
				.select()
				.from(carts)
				.where(
					and(
						eq(carts.guestTokenHash, guestTokenHash),
						eq(carts.status, "open"),
					),
				)
				.limit(1);
		}

		if (!cart) {
			const expiresAt = getCartExpiry(isGuest);
			[cart] = await tx
				.insert(carts)
				.values({
					customerUserId: input.customerUserId ?? null,
					guestTokenHash: input.guestToken
						? hashGuestToken(input.guestToken)
						: null,
					status: "open",
					currency: "JPY",
					expiresAt,
				})
				.returning();
		}

		const lines = await loadCartLines(tx, cart.id);

		return {
			...cart,
			lines,
		};
	});
}

async function loadCartLines(
	tx: CartDatabase,
	cartId: string,
): Promise<ServerCartLine[]> {
	const productName = sql<string>`coalesce(
		(select ${productTranslations.name} from ${productTranslations}
			where ${productTranslations.productId} = ${products.id}
				and ${productTranslations.locale} = 'fr'
			limit 1),
		(select ${productTranslations.name} from ${productTranslations}
			where ${productTranslations.productId} = ${products.id}
			limit 1),
		${productVariants.packLabel}
	)`;

	const lines = await tx
		.select({
			id: cartItems.id,
			variantId: cartItems.variantId,
			quantity: cartItems.quantity,
			productId: productVariants.productId,
			sku: productVariants.sku,
			packLabel: productVariants.packLabel,
			priceAmount: productVariants.priceAmount,
			currency: productVariants.currency,
			productName,
		})
		.from(cartItems)
		.innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
		.innerJoin(products, eq(products.id, productVariants.productId))
		.leftJoin(
			productTranslations,
			and(
				eq(productTranslations.productId, products.id),
				eq(productTranslations.locale, "fr"),
			),
		)
		.where(eq(cartItems.cartId, cartId))
		.orderBy(cartItems.createdAt);

	return lines.map((line) => ({
		variantId: line.variantId,
		productId: line.productId,
		productName: line.productName,
		packLabel: line.packLabel,
		sku: line.sku,
		priceAmount: line.priceAmount,
		currency: line.currency,
		quantity: line.quantity,
	}));
}

export async function getCartById(cartId: string): Promise<ServerCart | null> {
	const [cart] = await db
		.select()
		.from(carts)
		.where(eq(carts.id, cartId))
		.limit(1);

	if (!cart) return null;

	const lines = await loadCartLines(db, cartId);

	return {
		...cart,
		lines,
	};
}

export async function upsertCartLines(input: {
	cartId: string;
	lines: Array<{ variantId: string; quantity: number }>;
}): Promise<ServerCart> {
	return db.transaction(async (tx) => {
		const [cart] = await tx
			.select()
			.from(carts)
			.where(eq(carts.id, input.cartId))
			.for("update")
			.limit(1);

		if (!cart) throw new CartNotFoundError(input.cartId);
		if (cart.status !== "open") throw new Error("Cart is not open");

		const variantIds = input.lines.map((l) => l.variantId);
		const uniqueVariantIds = [...new Set(variantIds)];

		const productName = sql<string>`coalesce(
			(select ${productTranslations.name} from ${productTranslations}
				where ${productTranslations.productId} = ${products.id}
					and ${productTranslations.locale} = 'fr'
				limit 1),
			(select ${productTranslations.name} from ${productTranslations}
				where ${productTranslations.productId} = ${products.id}
				limit 1),
			${productVariants.packLabel}
		)`;

		const variants = await tx
			.select({
				id: productVariants.id,
				productId: productVariants.productId,
				sku: productVariants.sku,
				packLabel: productVariants.packLabel,
				priceAmount: productVariants.priceAmount,
				currency: productVariants.currency,
				productName,
				isActive: productVariants.isActive,
				productStatus: products.status,
			})
			.from(productVariants)
			.innerJoin(products, eq(products.id, productVariants.productId))
			.leftJoin(
				productTranslations,
				and(
					eq(productTranslations.productId, products.id),
					eq(productTranslations.locale, "fr"),
				),
			)
			.where(inArray(productVariants.id, uniqueVariantIds));

		if (variants.length !== uniqueVariantIds.length) {
			const missing = uniqueVariantIds.filter(
				(id) => !variants.some((v) => v.id === id),
			);
			throw new CartVariantUnavailableError(missing[0]);
		}

		for (const variant of variants) {
			if (!variant.isActive || variant.productStatus !== "active") {
				throw new CartVariantUnavailableError(variant.id);
			}
		}

		const currency = variants[0]?.currency ?? "JPY";

		if (variants.some((v) => v.currency !== currency)) {
			throw new Error("Mixed currency in cart");
		}

		await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));

		if (input.lines.length > 0) {
			await tx.insert(cartItems).values(
				input.lines.map((line) => ({
					cartId: cart.id,
					variantId: line.variantId,
					quantity: line.quantity,
				})),
			);
		}

		await tx
			.update(carts)
			.set({ updatedAt: new Date(), currency })
			.where(eq(carts.id, cart.id));

		const lines = await loadCartLines(tx, cart.id);

		return {
			...cart,
			currency,
			lines,
		};
	});
}

export async function mergeGuestCart(input: {
	guestToken: string;
	customerUserId: string;
}): Promise<ServerCart> {
	const guestTokenHash = hashGuestToken(input.guestToken);

	return db.transaction(async (tx) => {
		const [guestCart] = await tx
			.select()
			.from(carts)
			.where(
				and(eq(carts.guestTokenHash, guestTokenHash), eq(carts.status, "open")),
			)
			.limit(1);

		if (!guestCart) {
			return getOrCreateCart({ customerUserId: input.customerUserId });
		}

		const guestLines = await loadCartLines(tx, guestCart.id);

		if (guestLines.length === 0) {
			return getOrCreateCart({ customerUserId: input.customerUserId });
		}

		const [userCart] = await tx
			.select()
			.from(carts)
			.where(
				and(
					eq(carts.customerUserId, input.customerUserId),
					eq(carts.status, "open"),
				),
			)
			.limit(1);

		if (userCart) {
			const userLines = await loadCartLines(tx, userCart.id);

			const mergedLines = new Map<string, number>();

			for (const line of userLines) {
				mergedLines.set(line.variantId, line.quantity);
			}

			for (const line of guestLines) {
				const existing = mergedLines.get(line.variantId) ?? 0;
				mergedLines.set(line.variantId, Math.min(99, existing + line.quantity));
			}

			await tx.delete(cartItems).where(eq(cartItems.cartId, userCart.id));

			if (mergedLines.size > 0) {
				await tx.insert(cartItems).values(
					Array.from(mergedLines.entries()).map(([variantId, quantity]) => ({
						cartId: userCart.id,
						variantId,
						quantity,
					})),
				);
			}

			await tx
				.update(carts)
				.set({ status: "converted", updatedAt: new Date() })
				.where(eq(carts.id, guestCart.id));

			const lines = await loadCartLines(tx, userCart.id);

			return {
				...userCart,
				lines,
			};
		} else {
			await tx
				.update(carts)
				.set({
					customerUserId: input.customerUserId,
					guestTokenHash: null,
					updatedAt: new Date(),
				})
				.where(eq(carts.id, guestCart.id));

			return {
				...guestCart,
				customerUserId: input.customerUserId,
				guestTokenHash: null,
				lines: guestLines,
			};
		}
	});
}

export async function clearCart(cartId: string): Promise<void> {
	await db.transaction(async (tx) => {
		await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
		await tx
			.update(carts)
			.set({ updatedAt: new Date() })
			.where(eq(carts.id, cartId));
	});
}

export async function getCartLines(cartId: string): Promise<ServerCartLine[]> {
	return loadCartLines(db, cartId);
}
