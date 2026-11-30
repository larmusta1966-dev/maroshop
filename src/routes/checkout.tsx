import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { getAuthContext } from "#/lib/auth.functions";
import { formatPrice, useCart } from "#/lib/cart";
import {
	checkoutCartFn,
	getSavedShippingAddressFn,
} from "#/lib/checkout.functions";
import { validatePromoCodeFn } from "#/lib/promo-codes.functions";
import type { ValidatedPromoCode } from "#/lib/promo-codes.server";
import {
	calculateShippingAmount,
	getAmountToFreeShipping,
} from "#/lib/shipping";

export const Route = createFileRoute("/checkout")({
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/checkout" } });
		}
		return authContext;
	},
	loader: () => getSavedShippingAddressFn(),
	component: CheckoutPage,
});

export function describeCheckoutError(error: unknown) {
	const response = error instanceof Response ? error : null;
	const status =
		response?.status ??
		(typeof error === "object" &&
		error !== null &&
		"status" in error &&
		typeof (error as { status?: unknown }).status === "number"
			? (error as { status: number }).status
			: null);

	const mappedMessage = response?.statusText;
	if (mappedMessage && (status === 400 || status === 404 || status === 409)) {
		return mappedMessage;
	}
	if (status === 400) return "Votre panier est vide.";
	if (status === 401) return "Votre session a expiré. Reconnectez-vous.";
	if (status === 404) return "Commande introuvable.";
	if (status === 409)
		return "Certains articles ne sont plus disponibles en quantité suffisante.";
	return "Le paiement n’a pas pu être démarré. Veuillez réessayer.";
}

function CheckoutPage() {
	const savedAddress = Route.useLoaderData();
	const cart = useCart();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [promoInput, setPromoInput] = useState("");
	const [promoBusy, setPromoBusy] = useState(false);
	const [promoError, setPromoError] = useState("");
	const [appliedPromo, setAppliedPromo] = useState<ValidatedPromoCode | null>(
		null,
	);
	const checkoutAttempt = useRef<{ fingerprint: string; key: string } | null>(
		null,
	);

	const currency = cart.lines[0]?.currency ?? "JPY";
	const discountAmount = appliedPromo?.discountAmount ?? 0;
	const shippingAmount = calculateShippingAmount(cart.total);
	const finalTotal = Math.max(0, cart.total - discountAmount + shippingAmount);

	async function handleApplyPromo() {
		const code = promoInput.trim();
		if (!code || promoBusy) return;
		setPromoBusy(true);
		setPromoError("");
		try {
			const validated = await validatePromoCodeFn({
				data: { code, subtotalAmount: cart.total },
			});
			setAppliedPromo(validated);
			setPromoInput(validated.code);
		} catch (caught) {
			setAppliedPromo(null);
			setPromoError(
				caught instanceof Error
					? caught.message
					: "Code promo invalide ou expiré.",
			);
		} finally {
			setPromoBusy(false);
		}
	}

	function handleRemovePromo() {
		setAppliedPromo(null);
		setPromoInput("");
		setPromoError("");
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || cart.lines.length === 0) return;

		const data = new FormData(event.currentTarget);
		const value = (name: string) => String(data.get(name) ?? "").trim();
		const optional = (name: string) => {
			const trimmed = value(name);
			return trimmed.length > 0 ? trimmed : undefined;
		};
		const address = {
			recipientName: value("recipientName"),
			phone: optional("phone"),
			addressLine1: value("addressLine1"),
			addressLine2: optional("addressLine2"),
			locality: value("locality"),
			region: optional("region"),
			postalCode: value("postalCode"),
			countryCode: value("countryCode").toUpperCase(),
		};
		const items = cart.lines.map((line) => ({
			variantId: line.variantId,
			quantity: line.quantity,
		}));
		const promoCode = appliedPromo?.code;
		const fingerprint = JSON.stringify({ address, items, promoCode });
		if (checkoutAttempt.current?.fingerprint !== fingerprint) {
			checkoutAttempt.current = { fingerprint, key: crypto.randomUUID() };
		}

		setBusy(true);
		setError("");

		try {
			const result = await checkoutCartFn({
				data: {
					idempotencyKey: checkoutAttempt.current.key,
					address,
					items,
					promoCode,
				},
			});

			if (result.checkoutUrl) {
				cart.clear();
				window.location.assign(result.checkoutUrl);
				return;
			}

			setError(
				`La commande ${result.orderNumber} a été créée, mais le lien de paiement est indisponible. Contactez-nous.`,
			);
		} catch (caught) {
			setError(describeCheckoutError(caught));
		} finally {
			setBusy(false);
		}
	}

	if (!cart.ready) {
		return (
			<main className="mx-auto max-w-3xl px-4 py-12">
				<p className="text-muted-foreground">Chargement du panier…</p>
			</main>
		);
	}

	if (cart.lines.length === 0) {
		return (
			<main className="mx-auto max-w-3xl px-4 py-12">
				<section className="rounded-xl border bg-card p-8 text-center shadow-sm">
					<h1 className="text-2xl font-bold">Votre panier est vide</h1>
					<p className="mt-2 text-muted-foreground">
						Ajoutez des produits avant de passer au paiement.
					</p>
					<Link
						className="mt-6 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
						to="/shop"
					>
						Voir la boutique
					</Link>
				</section>
			</main>
		);
	}

	return (
		<main className="mx-auto max-w-3xl px-4 py-12">
			<h1 className="text-3xl font-bold tracking-tight">Paiement</h1>
			<p className="mt-2 text-muted-foreground">
				Vérifiez votre panier, renseignez l’adresse de livraison, puis continuez
				vers le paiement sécurisé.
			</p>

			<section className="mt-8 rounded-xl border bg-card shadow-sm">
				<ul className="divide-y">
					{cart.lines.map((line) => (
						<li
							className="flex flex-wrap items-center justify-between gap-3 p-4"
							key={line.variantId}
						>
							<div className="min-w-0">
								<p className="font-medium">{line.productName}</p>
								<p className="text-sm text-muted-foreground">
									{line.variantLabel} ·{" "}
									{formatPrice(line.unitPriceAmount, line.currency)}
								</p>
							</div>
							<div className="flex items-center gap-3">
								<div className="flex items-center gap-1">
									<Button
										aria-label="Diminuer la quantité"
										disabled={busy}
										onClick={() =>
											cart.setQuantity(line.variantId, line.quantity - 1)
										}
										size="sm"
										type="button"
										variant="outline"
									>
										−
									</Button>
									<span className="w-8 text-center text-sm tabular-nums">
										{line.quantity}
									</span>
									<Button
										aria-label="Augmenter la quantité"
										disabled={busy}
										onClick={() =>
											cart.setQuantity(line.variantId, line.quantity + 1)
										}
										size="sm"
										type="button"
										variant="outline"
									>
										+
									</Button>
								</div>
								<Button
									disabled={busy}
									onClick={() => cart.remove(line.variantId)}
									size="sm"
									type="button"
									variant="ghost"
								>
									Retirer
								</Button>
							</div>
						</li>
					))}
				</ul>
				<div className="space-y-2 border-t p-4 text-sm">
					<div className="flex items-center justify-between text-muted-foreground">
						<span>Sous-total</span>
						<span className="tabular-nums">
							{formatPrice(cart.total, currency)}
						</span>
					</div>
					<div className="flex items-center justify-between text-muted-foreground">
						<span>Livraison</span>
						<span className="tabular-nums">
							{shippingAmount === 0
								? "Gratuite"
								: formatPrice(shippingAmount, currency)}
						</span>
					</div>
					{appliedPromo ? (
						<div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
							<span>Code promo ({appliedPromo.code})</span>
							<span className="tabular-nums font-medium">
								- {formatPrice(discountAmount, currency)}
							</span>
						</div>
					) : null}
					{getAmountToFreeShipping(cart.total) > 0 ? (
						<p className="text-xs text-muted-foreground">
							Plus que{" "}
							{formatPrice(getAmountToFreeShipping(cart.total), currency)} pour
							bénéficier de la livraison gratuite.
						</p>
					) : null}
					<div className="pt-2">
						<Label
							className="text-xs text-muted-foreground"
							htmlFor="promoCode"
						>
							Code promo
						</Label>
						<div className="mt-1.5 flex gap-2">
							<Input
								aria-label="Code promo"
								className="h-9 uppercase"
								disabled={promoBusy || Boolean(appliedPromo)}
								id="promoCode"
								maxLength={40}
								onChange={(e) => setPromoInput(e.target.value)}
								placeholder="EX: MAROC10"
								value={promoInput}
							/>
							{appliedPromo ? (
								<Button
									onClick={handleRemovePromo}
									size="sm"
									type="button"
									variant="outline"
								>
									Retirer
								</Button>
							) : (
								<Button
									disabled={promoBusy || !promoInput.trim()}
									onClick={handleApplyPromo}
									size="sm"
									type="button"
									variant="secondary"
								>
									{promoBusy ? "Vérification…" : "Appliquer"}
								</Button>
							)}
						</div>
						{promoError ? (
							<p className="mt-1.5 text-xs text-destructive" role="alert">
								{promoError}
							</p>
						) : null}
					</div>
					<div className="flex items-center justify-between border-t pt-2 text-base">
						<span className="font-semibold">Total</span>
						<span className="text-lg font-semibold tabular-nums">
							{formatPrice(finalTotal, currency)}
						</span>
					</div>
				</div>
			</section>

			<form className="mt-8 space-y-4" onSubmit={submit}>
				<div>
					<h2 className="text-lg font-semibold">Adresse de livraison</h2>
					{savedAddress ? (
						<p className="mt-1 text-xs text-muted-foreground">
							Adresse pré-remplie depuis votre dernière commande.
						</p>
					) : null}
				</div>

				<div className="space-y-1.5">
					<Label htmlFor="recipientName">Nom du destinataire</Label>
					<Input
						autoComplete="name"
						defaultValue={savedAddress?.recipientName ?? ""}
						id="recipientName"
						maxLength={100}
						minLength={2}
						name="recipientName"
						required
					/>
				</div>

				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label htmlFor="phone">Téléphone (facultatif)</Label>
						<Input
							autoComplete="tel"
							defaultValue={savedAddress?.phone ?? ""}
							id="phone"
							maxLength={30}
							name="phone"
							type="tel"
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="postalCode">Code postal</Label>
						<Input
							autoComplete="postal-code"
							defaultValue={savedAddress?.postalCode ?? ""}
							id="postalCode"
							maxLength={20}
							minLength={3}
							name="postalCode"
							required
						/>
					</div>
				</div>

				<div className="space-y-1.5">
					<Label htmlFor="addressLine1">Adresse</Label>
					<Input
						autoComplete="address-line1"
						defaultValue={savedAddress?.addressLine1 ?? ""}
						id="addressLine1"
						maxLength={120}
						minLength={3}
						name="addressLine1"
						required
					/>
				</div>

				<div className="space-y-1.5">
					<Label htmlFor="addressLine2">
						Complément d’adresse (facultatif)
					</Label>
					<Input
						autoComplete="address-line2"
						defaultValue={savedAddress?.addressLine2 ?? ""}
						id="addressLine2"
						maxLength={120}
						name="addressLine2"
					/>
				</div>

				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label htmlFor="locality">Ville</Label>
						<Input
							autoComplete="address-level2"
							defaultValue={savedAddress?.locality ?? ""}
							id="locality"
							maxLength={100}
							minLength={2}
							name="locality"
							required
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="region">Région (facultatif)</Label>
						<Input
							autoComplete="address-level1"
							defaultValue={savedAddress?.region ?? ""}
							id="region"
							maxLength={100}
							name="region"
						/>
					</div>
				</div>

				<div className="space-y-1.5">
					<Label htmlFor="countryCode">Code pays (2 lettres)</Label>
					<Input
						autoComplete="country"
						defaultValue={savedAddress?.countryCode ?? "JP"}
						id="countryCode"
						maxLength={2}
						minLength={2}
						name="countryCode"
						pattern="[A-Za-z]{2}"
						required
					/>
				</div>

				{error ? (
					<p
						className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
						role="alert"
					>
						{error}
					</p>
				) : null}

				<Button className="w-full sm:w-auto" disabled={busy} type="submit">
					{busy
						? "Redirection vers le paiement…"
						: "Continuer vers le paiement"}
				</Button>
			</form>
		</main>
	);
}
