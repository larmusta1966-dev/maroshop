import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import { EmptyCartError, startCheckout } from "#/lib/checkout.server";
import { InsufficientInventoryError } from "#/lib/inventory.server";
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

export const checkoutCartFn = createServerFn({ method: "POST" })
	.validator(checkoutInputSchema)
	.handler(async ({ data }) => {
		const member = await requireMemberFromHeaders(getRequestHeaders());

		let order: Awaited<ReturnType<typeof startCheckout>>["order"];
		try {
			({ order } = await startCheckout({
				customerUserId: member.id,
				customerEmail: member.email,
				idempotencyKey: data.idempotencyKey,
				address: data.address,
				items: data.items,
			}));
		} catch (error) {
			if (error instanceof EmptyCartError) {
				throw new Response(error.message, { status: 400 });
			}
			if (error instanceof InsufficientInventoryError) {
				throw new Response(error.message, { status: 409 });
			}
			throw error;
		}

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
	});
