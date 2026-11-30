import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import { startCheckout } from "#/lib/checkout.server";
import { getLatestCustomerShippingAddress } from "#/lib/orders.server";
import { createPaymentAttempt } from "#/lib/payments.server";

export const addressSchema = z.object({
	recipientName: z.string().trim().min(2).max(100),
	phone: z.string().trim().max(30).optional(),
	addressLine1: z.string().trim().min(3).max(120),
	addressLine2: z.string().trim().max(120).optional(),
	locality: z.string().trim().min(2).max(100),
	region: z.string().trim().max(100).optional(),
	postalCode: z.string().trim().min(3).max(20),
	countryCode: z
		.string()
		.trim()
		.regex(/^[A-Za-z]{2}$/),
});

export const checkoutInputSchema = z.object({
	idempotencyKey: z.string().trim().min(1).max(128),
	address: addressSchema,
	promoCode: z.string().trim().max(40).optional(),
	items: z
		.array(
			z.object({
				variantId: z.string().uuid(),
				quantity: z.number().int().min(1).max(99),
			}),
		)
		.min(1)
		.max(50),
});

export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

// Keyed by error name so this stays importable from client bundles without
// pulling in server-only error classes.
const CHECKOUT_ERROR_STATUS: Record<string, number> = {
	EmptyCartError: 400,
	MixedCurrencyError: 400,
	PromoCodeInvalidError: 400,
	OrderNotFoundError: 404,
	InventoryOrderNotFoundError: 404,
	InventoryReservationNotFoundError: 404,
	VariantUnavailableError: 409,
	InsufficientInventoryError: 409,
	PaymentAttemptExistsError: 409,
	InventoryOrderNotReservableError: 409,
	InventoryOrderHasNoItemsError: 409,
	InventoryOrderLineUnavailableError: 409,
	InventoryReservationExpiredError: 409,
	InventoryReservationNotExpiredError: 409,
	InventoryReservationStateError: 409,
	InventoryBalanceInvariantError: 409,
};

export function checkoutErrorResponse(error: unknown): Response | null {
	if (!(error instanceof Error)) return null;
	const status = CHECKOUT_ERROR_STATUS[error.name];
	if (!status) return null;
	return new Response(error.message, { status, statusText: error.message });
}

export const getSavedShippingAddressFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const member = await requireMemberFromHeaders(getRequestHeaders());
	return getLatestCustomerShippingAddress(member.id);
});

export const checkoutCartFn = createServerFn({ method: "POST" })
	.validator(checkoutInputSchema)
	.handler(async ({ data }) => {
		const member = await requireMemberFromHeaders(getRequestHeaders());

		try {
			const { order } = await startCheckout({
				customerUserId: member.id,
				customerEmail: member.email,
				idempotencyKey: data.idempotencyKey,
				address: data.address,
				items: data.items,
				promoCode: data.promoCode,
			});
			const { attempt, checkoutUrl } = await createPaymentAttempt({
				orderId: order.id,
				idempotencyKey: data.idempotencyKey,
			});

			return {
				orderId: order.id,
				orderNumber: order.orderNumber,
				paymentAttemptId: attempt.id,
				checkoutUrl,
			};
		} catch (error) {
			const response = checkoutErrorResponse(error);
			if (response) throw response;
			throw error;
		}
	});
