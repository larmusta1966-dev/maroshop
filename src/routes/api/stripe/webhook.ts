import { createFileRoute } from "@tanstack/react-router";
import Stripe from "stripe";

import { handlePaymentWebhookEvent } from "#/lib/payments.server";

export const Route = createFileRoute("/api/stripe/webhook")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const secret = process.env.STRIPE_WEBHOOK_SECRET;
				if (!secret) {
					return Response.json(
						{ message: "Stripe webhook is not configured" },
						{ status: 503 },
					);
				}

				const signature = request.headers.get("stripe-signature");
				if (!signature) {
					return new Response("Missing stripe-signature header", {
						status: 400,
					});
				}

				const rawBody = await request.text();

				let event: Stripe.Event;
				try {
					event = Stripe.webhooks.constructEvent(rawBody, signature, secret);
				} catch (error) {
					console.error(
						"⚠️ Erreur de signature webhook :",
						error instanceof Error ? error.message : error,
					);
					return new Response("Signature invalide", { status: 400 });
				}

				try {
					await handlePaymentWebhookEvent(event);
				} catch (error) {
					console.error("⚠️ Erreur lors du traitement du webhook :", error);
					return new Response("Erreur interne du webhook", { status: 500 });
				}

				return Response.json({ received: true });
			},
		},
	},
});
