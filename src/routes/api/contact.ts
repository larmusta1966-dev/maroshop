import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { consumeRateLimit, type RateLimitResult } from "#/lib/auth-rate-limit";
import { sendContactEmail } from "#/lib/email";
import { verifyTurnstileToken } from "#/lib/turnstile.server";

const contactSchema = z.object({
	name: z
		.string()
		.trim()
		.min(2, "Le nom doit contenir au moins 2 caractères")
		.max(100),
	email: z.email("Adresse email invalide").max(254),
	message: z
		.string()
		.trim()
		.min(10, "Le message doit contenir au moins 10 caractères")
		.max(5000),
	company: z.string().max(200).optional(),
	turnstileToken: z.string().trim().min(1).max(2048),
});

function getClientAddress(request: Request) {
	const forwardedAddress =
		request.headers.get("cf-connecting-ip") ||
		request.headers.get("x-real-ip") ||
		request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
	const address = forwardedAddress?.trim();
	return address && isIP(address) ? address : "unknown";
}

function getRateLimitKey(address: string) {
	const digest = createHash("sha256").update(address).digest("hex");
	return `maroshop:contact:rate-limit:${digest}`;
}

export const Route = createFileRoute("/api/contact")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				let rateLimit: RateLimitResult;
				try {
					rateLimit = await consumeRateLimit(
						getRateLimitKey(getClientAddress(request)),
						{
							window: 15 * 60,
							max: 5,
						},
					);
				} catch (error) {
					console.error("Contact rate limit error:", error);
					return Response.json(
						{
							message:
								"Le formulaire est temporairement indisponible. Veuillez réessayer.",
						},
						{ status: 503 },
					);
				}

				if (!rateLimit.allowed) {
					return Response.json(
						{
							message:
								"Trop de messages envoyés. Veuillez réessayer plus tard.",
						},
						{
							status: 429,
							headers: { "Retry-After": String(rateLimit.retryAfter ?? 900) },
						},
					);
				}

				const clientAddress = getClientAddress(request);

				try {
					const body = await request.json();
					const result = contactSchema.safeParse(body);

					if (!result.success) {
						return Response.json(
							{
								message: "Données invalides",
								errors: result.error.flatten().fieldErrors,
							},
							{ status: 400 },
						);
					}

					const { name, email, message, company, turnstileToken } = result.data;
					if (company?.trim()) return Response.json({ success: true });

					const verification = await verifyTurnstileToken({
						token: turnstileToken,
						expectedAction: "contact",
						remoteIp: clientAddress === "unknown" ? undefined : clientAddress,
					});
					if (!verification.ok) {
						return Response.json(
							{
								message:
									"La vérification anti-robot a échoué. Veuillez réessayer.",
							},
							{ status: 400 },
						);
					}

					const data = await sendContactEmail({ name, email, message });

					return Response.json({ success: true, id: data?.id });
				} catch (error) {
					console.error("Contact email error:", error);
					return Response.json(
						{
							message: "Erreur lors de l’envoi du message. Veuillez réessayer.",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
