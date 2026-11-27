import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";

import { getAuthContext } from "#/lib/auth.functions";
import { authClient } from "#/lib/auth-client";
import { formatPrice } from "#/lib/cart";
import { listMyOrdersFn } from "#/lib/orders.functions";
import type { CustomerOrder } from "#/lib/orders.server";

const accountSearchSchema = z.object({
	payment: z.enum(["success", "cancelled"]).optional().catch(undefined),
});

export const Route = createFileRoute("/account")({
	validateSearch: accountSearchSchema,
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/account" } });
		}
		return authContext;
	},
	loader: () => listMyOrdersFn(),
	component: AccountPage,
});

export function getPaymentBanner(payment: "success" | "cancelled" | undefined) {
	if (payment === "success") {
		return {
			tone: "success" as const,
			title: "Paiement confirmé",
			description:
				"Merci pour votre commande. Votre paiement a bien été pris en compte et votre commande est en cours de traitement.",
		};
	}
	if (payment === "cancelled") {
		return {
			tone: "cancelled" as const,
			title: "Paiement annulé",
			description:
				"Le paiement n’a pas été finalisé. Aucun montant n’a été débité.",
		};
	}
	return null;
}

const ORDER_STATUS_LABELS: Record<CustomerOrder["status"], string> = {
	pending_payment: "En attente de paiement",
	confirmed: "Confirmée",
	picking: "En préparation",
	packed: "Emballée",
	shipped: "Expédiée",
	delivered: "Livrée",
	cancelled: "Annulée",
};

const PAYMENT_STATUS_LABELS: Record<CustomerOrder["paymentStatus"], string> = {
	unpaid: "Non payée",
	processing: "Paiement en cours",
	paid: "Payée",
	failed: "Échouée",
	partially_refunded: "Partiellement remboursée",
	refunded: "Remboursée",
};

export function formatOrderStatus(status: CustomerOrder["status"]) {
	return ORDER_STATUS_LABELS[status] ?? status;
}

export function formatPaymentStatus(status: CustomerOrder["paymentStatus"]) {
	return PAYMENT_STATUS_LABELS[status] ?? status;
}

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
	timeStyle: "short",
});

function AccountPage() {
	const { user, isStoreOwner } = Route.useRouteContext();
	const { payment } = Route.useSearch();
	const orders = Route.useLoaderData();
	const paymentBanner = getPaymentBanner(payment);

	async function signOut() {
		await authClient.signOut();
		window.location.assign("/");
	}

	return (
		<main className="mx-auto max-w-3xl space-y-8 px-4 py-12">
			{paymentBanner ? (
				<section
					aria-live="polite"
					className={
						paymentBanner.tone === "success"
							? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-emerald-950 dark:text-emerald-100"
							: "rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950 dark:text-amber-100"
					}
					role="status"
				>
					<h2 className="text-base font-semibold">{paymentBanner.title}</h2>
					<p className="mt-1 text-sm opacity-90">{paymentBanner.description}</p>
				</section>
			) : null}

			<section className="rounded-xl border bg-card p-6 shadow-sm sm:p-8">
				<h1 className="text-3xl font-bold">Mon compte</h1>
				<dl className="mt-6">
					<dt className="text-sm text-muted-foreground">Adresse e-mail</dt>
					<dd className="mt-1 font-medium">{user.email}</dd>
				</dl>
				<div className="mt-6 flex flex-wrap gap-4">
					{isStoreOwner ? (
						<Link
							className="text-primary underline underline-offset-4"
							to="/admin"
						>
							Administration
						</Link>
					) : null}
					<button
						className="text-primary underline underline-offset-4"
						onClick={signOut}
						type="button"
					>
						Se déconnecter
					</button>
				</div>
			</section>

			<section className="space-y-4">
				<div className="flex items-center justify-between">
					<h2 className="text-2xl font-bold tracking-tight">Mes commandes</h2>
					<Link
						className="text-sm text-primary underline underline-offset-4"
						to="/shop"
					>
						Retour à la boutique
					</Link>
				</div>

				{orders.length === 0 ? (
					<div className="rounded-xl border bg-card p-8 text-center shadow-sm">
						<p className="text-muted-foreground">
							Aucune commande pour le moment.
						</p>
						<Link
							className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
							to="/shop"
						>
							Découvrir la boutique
						</Link>
					</div>
				) : (
					<ul className="space-y-4">
						{orders.map((order) => (
							<li
								className="rounded-xl border bg-card p-6 shadow-sm"
								key={order.id}
							>
								<div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
									<div>
										<p className="font-semibold">
											Commande {order.orderNumber}
										</p>
										<p className="mt-1 text-sm text-muted-foreground">
											{dateFormatter.format(new Date(order.createdAt))}
										</p>
									</div>
									<div className="flex flex-wrap items-center gap-2 text-xs font-medium">
										<span className="rounded-full border bg-muted px-3 py-1">
											{formatOrderStatus(order.status)}
										</span>
										<span className="rounded-full border bg-background px-3 py-1">
											{formatPaymentStatus(order.paymentStatus)}
										</span>
									</div>
								</div>

								<ul className="mt-4 divide-y text-sm">
									{order.items.map((item) => (
										<li
											className="flex items-center justify-between gap-4 py-2"
											key={item.id}
										>
											<div>
												<p className="font-medium">{item.productName}</p>
												<p className="text-muted-foreground">
													{item.variantLabel} × {item.quantity}
												</p>
											</div>
											<p className="font-medium tabular-nums">
												{formatPrice(item.lineTotalAmount, order.currency)}
											</p>
										</li>
									))}
								</ul>

								<div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t pt-4 text-sm">
									{order.shippingAddress ? (
										<div className="text-muted-foreground">
											<p className="font-medium text-foreground">
												Livraison : {order.shippingAddress.recipientName}
											</p>
											<p>
												{order.shippingAddress.addressLine1}
												{order.shippingAddress.addressLine2
													? `, ${order.shippingAddress.addressLine2}`
													: ""}
												, {order.shippingAddress.postalCode}{" "}
												{order.shippingAddress.locality} (
												{order.shippingAddress.countryCode})
											</p>
										</div>
									) : (
										<div />
									)}
									<div className="text-right">
										<p className="text-muted-foreground">Total</p>
										<p className="text-lg font-semibold tabular-nums">
											{formatPrice(order.totalAmount, order.currency)}
										</p>
									</div>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
		</main>
	);
}
