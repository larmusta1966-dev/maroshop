import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "#/db";
import {
	inventoryReservations,
	orderAddresses,
	orderEvents,
	orderItems,
	orders,
	products,
	productTranslations,
	productVariants,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";
import { reserveOrderInventoryInTransaction } from "#/lib/inventory.server";
import { applyPromoCodeInTransaction } from "#/lib/promo-codes.server";
import { calculateShippingAmount } from "#/lib/shipping";

const RESERVATION_TTL_MS = 15 * 60 * 1000;

export class EmptyCartError extends Error {
	constructor() {
		super("Le panier est vide");
		this.name = "EmptyCartError";
	}
}

export class VariantUnavailableError extends Error {
	constructor(variantIds: string[]) {
		super(`Variantes introuvables ou inactives: ${variantIds.join(", ")}`);
		this.name = "VariantUnavailableError";
	}
}

export class MixedCurrencyError extends Error {
	constructor() {
		super("Tous les articles du panier doivent utiliser la même devise");
		this.name = "MixedCurrencyError";
	}
}

export class OrderNotFoundError extends Error {
	constructor() {
		super("Commande introuvable");
		this.name = "OrderNotFoundError";
	}
}

function scopeCheckoutIdempotencyKey(customerUserId: string, key: string) {
	return `${customerUserId}:${key}`;
}

export type CheckoutItem = {
	variantId: string;
	quantity: number;
};

export type CheckoutAddress = {
	recipientName: string;
	phone?: string | null;
	addressLine1: string;
	addressLine2?: string | null;
	locality: string;
	region?: string | null;
	postalCode: string;
	countryCode: string;
};

export type StartCheckoutInput = {
	customerUserId: string;
	customerEmail: string;
	idempotencyKey: string;
	address: CheckoutAddress;
	items: CheckoutItem[];
	promoCode?: string | null;
};

export type StartCheckoutResult = {
	order: typeof orders.$inferSelect;
	items: (typeof orderItems.$inferSelect)[];
	reservationId: string;
	replayed: boolean;
};

function newOrderNumber() {
	return `MO-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

export async function startCheckout(
	input: StartCheckoutInput,
): Promise<StartCheckoutResult> {
	const { items, address, idempotencyKey } = input;
	if (!items || items.length === 0) throw new EmptyCartError();

	const variantIds = Array.from(new Set(items.map((item) => item.variantId)));
	const scopedIdempotencyKey = scopeCheckoutIdempotencyKey(
		input.customerUserId,
		idempotencyKey,
	);

	const result = await db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(orders)
			.where(eq(orders.checkoutIdempotencyKey, scopedIdempotencyKey))
			.limit(1);

		if (existing) {
			const existingItems = await tx
				.select()
				.from(orderItems)
				.where(eq(orderItems.orderId, existing.id));
			const [reservation] = await tx
				.select({ id: inventoryReservations.id })
				.from(inventoryReservations)
				.where(eq(inventoryReservations.orderId, existing.id))
				.limit(1);
			return {
				order: existing,
				items: existingItems,
				reservationId: reservation?.id ?? "",
				replayed: true,
			};
		}

		// snapshot: prefer the French translation, then any available locale.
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
				productName,
				packLabel: productVariants.packLabel,
				priceAmount: productVariants.priceAmount,
				currency: productVariants.currency,
			})
			.from(productVariants)
			.innerJoin(products, eq(products.id, productVariants.productId))
			.where(
				and(
					inArray(productVariants.id, variantIds),
					eq(productVariants.isActive, true),
					eq(products.status, "active"),
				),
			);

		if (variants.length !== variantIds.length) {
			const missing = variantIds.filter(
				(id) => !variants.some((variant) => variant.id === id),
			);
			throw new VariantUnavailableError(missing);
		}

		const variantById = new Map(
			variants.map((variant) => [variant.id, variant]),
		);
		const currency = variants[0].currency;
		if (variants.some((variant) => variant.currency !== currency)) {
			throw new MixedCurrencyError();
		}
		const subtotalAmount = items.reduce((sum, item) => {
			const variant = variantById.get(item.variantId);
			if (!variant) throw new VariantUnavailableError([item.variantId]);
			return sum + variant.priceAmount * item.quantity;
		}, 0);
		const shippingAmount = calculateShippingAmount(
			subtotalAmount,
			input.address.countryCode,
		);
		const appliedPromo = input.promoCode?.trim()
			? await applyPromoCodeInTransaction(tx, {
					code: input.promoCode,
					subtotalAmount,
				})
			: null;
		const discountAmount = appliedPromo?.discountAmount ?? 0;
		const totalAmount = subtotalAmount - discountAmount + shippingAmount;

		const [order] = await tx
			.insert(orders)
			.values({
				orderNumber: newOrderNumber(),
				customerUserId: input.customerUserId,
				customerEmail: input.customerEmail,
				status: "pending_payment",
				paymentStatus: "unpaid",
				currency,
				subtotalAmount,
				discountAmount,
				shippingAmount,
				taxAmount: 0,
				totalAmount,
				promoCodeId: appliedPromo?.promoCodeId ?? null,
				promoCodeSnapshot: appliedPromo?.promoCodeSnapshot ?? null,
				checkoutIdempotencyKey: scopedIdempotencyKey,
				placedAt: null,
			})
			.returning();

		const lineItems = await tx
			.insert(orderItems)
			.values(
				items.map((item, index) => {
					const variant = variantById.get(item.variantId);
					if (!variant) throw new VariantUnavailableError([item.variantId]);
					return {
						orderId: order.id,
						productId: variant.productId,
						variantId: variant.id,
						lineNumber: index + 1,
						productNameSnapshot: variant.productName,
						variantLabelSnapshot: variant.packLabel,
						skuSnapshot: variant.sku,
						quantity: item.quantity,
						unitPriceAmount: variant.priceAmount,
						lineTotalAmount: variant.priceAmount * item.quantity,
					};
				}),
			)
			.returning();

		await tx.insert(orderAddresses).values({
			orderId: order.id,
			type: "shipping",
			recipientName: address.recipientName,
			phone: address.phone ?? null,
			addressLine1: address.addressLine1,
			addressLine2: address.addressLine2 ?? null,
			locality: address.locality,
			region: address.region ?? null,
			postalCode: address.postalCode,
			countryCode: address.countryCode.toUpperCase(),
		});

		// Reserves lots (FEFO, locked by lot id) using the same transaction, so
		// the order and its stock hold commit or roll back together.
		const reservation = await reserveOrderInventoryInTransaction(tx, order.id, {
			expiresInMs: RESERVATION_TTL_MS,
		});

		await tx.insert(orderEvents).values({
			orderId: order.id,
			eventType: "created",
			fromStatus: null,
			toStatus: "pending_payment",
			note: "Commande créée, réservation activée (expire dans 15 min)",
			metadata: {},
		});

		return {
			order,
			items: lineItems,
			reservationId: reservation.reservationId,
			replayed: false,
		};
	});

	if (!result.replayed) {
		await invalidateCatalogCache();
	}

	return result;
}
