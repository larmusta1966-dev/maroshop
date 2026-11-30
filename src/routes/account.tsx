import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import {
	AlertCircle,
	CheckCircle2,
	ChevronDown,
	ChevronUp,
	Clock,
	Heart,
	MapPin,
	Package,
	Truck,
} from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { getAuthContext } from "#/lib/auth.functions";
import { authClient } from "#/lib/auth-client";
import { formatPrice } from "#/lib/cart";
import { formatOrderStatus, formatPaymentStatus } from "#/lib/order-display";
import { cancelMyOrderFn, listMyOrdersFn } from "#/lib/orders.functions";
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

export { formatOrderStatus, formatPaymentStatus };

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

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
	timeStyle: "short",
});

const shortDateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
});

const FULFILLMENT_STEPS = [
	{ key: "confirmed", label: "Confirmée" },
	{ key: "processing", label: "Préparation" },
	{ key: "shipped", label: "Expédiée" },
	{ key: "delivered", label: "Livrée" },
] as const;

function getStepState(
	orderStatus: CustomerOrder["status"],
	stepKey: (typeof FULFILLMENT_STEPS)[number]["key"],
) {
	if (orderStatus === "cancelled") return "cancelled";

	const rankMap: Record<CustomerOrder["status"], number> = {
		pending_payment: 0,
		confirmed: 1,
		picking: 2,
		packed: 2,
		shipped: 3,
		delivered: 4,
		cancelled: -1,
	};

	const currentRank = rankMap[orderStatus] ?? 0;
	const stepRankMap: Record<(typeof FULFILLMENT_STEPS)[number]["key"], number> =
		{
			confirmed: 1,
			processing: 2,
			shipped: 3,
			delivered: 4,
		};

	const stepRank = stepRankMap[stepKey];
	if (currentRank > stepRank) return "completed";
	if (currentRank === stepRank) return "current";
	return "upcoming";
}

function OrderFulfillmentTimeline({
	status,
	events,
}: {
	status: CustomerOrder["status"];
	events: CustomerOrder["events"];
}) {
	if (status === "cancelled") {
		return (
			<div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3.5 flex items-center gap-2.5 text-xs text-destructive font-medium">
				<AlertCircle className="h-4 w-4 flex-shrink-0" />
				<span>Cette commande a été annulée.</span>
			</div>
		);
	}

	// Find any tracking or shipment note from events
	const shipmentEvent = events.find(
		(e) =>
			(e.toStatus === "shipped" || e.eventType === "status_changed") &&
			e.note?.trim(),
	);

	return (
		<div className="space-y-4">
			{/* Timeline Stepper */}
			<div className="relative flex items-center justify-between">
				{/* Connector Bar */}
				<div className="absolute left-0 top-1/2 -translate-y-1/2 h-0.5 w-full bg-muted -z-0" />

				{FULFILLMENT_STEPS.map((step) => {
					const state = getStepState(status, step.key);

					return (
						<div
							className="relative z-10 flex flex-col items-center bg-card px-1"
							key={step.key}
						>
							<div
								className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold border transition-colors ${
									state === "completed"
										? "bg-primary border-primary text-primary-foreground"
										: state === "current"
											? "bg-primary/20 border-primary text-primary ring-2 ring-primary/20"
											: "bg-muted border-border text-muted-foreground"
								}`}
							>
								{state === "completed" ? (
									<CheckCircle2 className="h-4 w-4" />
								) : state === "current" ? (
									<Clock className="h-3.5 w-3.5" />
								) : (
									<span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
								)}
							</div>
							<span
								className={`mt-1.5 text-[11px] font-medium text-center whitespace-nowrap ${
									state === "current"
										? "text-primary font-bold"
										: state === "completed"
											? "text-foreground font-semibold"
											: "text-muted-foreground"
								}`}
							>
								{step.label}
							</span>
						</div>
					);
				})}
			</div>

			{/* Tracking / Dispatch Announcement if available */}
			{(status === "shipped" || status === "delivered") && (
				<div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3 text-xs">
					<Truck className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
					<div className="flex-1">
						<p className="font-semibold text-foreground">
							{status === "delivered"
								? "Colis livré avec succès"
								: "Colis en cours d'acheminement"}
						</p>
						{shipmentEvent?.note ? (
							<p className="mt-1 text-muted-foreground">
								Suivi expédition :{" "}
								<strong className="text-foreground">
									{shipmentEvent.note}
								</strong>
							</p>
						) : (
							<p className="mt-0.5 text-muted-foreground">
								Votre colis a été confié au transporteur et est en route vers
								votre adresse.
							</p>
						)}
					</div>
				</div>
			)}
		</div>
	);
}

function AccountPage() {
	const { user, isStoreOwner } = Route.useRouteContext();
	const { payment } = Route.useSearch();
	const orders = Route.useLoaderData();
	const router = useRouter();
	const paymentBanner = getPaymentBanner(payment);

	// Expand the first order by default
	const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(
		() => new Set(orders[0] ? [orders[0].id] : []),
	);
	const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
		string | null
	>(null);
	const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(
		null,
	);
	const [cancelNotice, setCancelNotice] = useState("");
	const [cancelError, setCancelError] = useState("");

	function toggleOrder(id: string) {
		setExpandedOrderIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	}

	async function handleCancelOrder(orderId: string) {
		setCancellingOrderId(orderId);
		setCancelNotice("");
		setCancelError("");
		try {
			const res = await cancelMyOrderFn({ data: { orderId } });
			setConfirmCancelOrderId(null);
			setCancelNotice(
				`La commande ${res.orderNumber} a été annulée et le stock réservé a été libéré.`,
			);
			await router.invalidate();
		} catch (err) {
			setCancelError(
				err instanceof Error
					? err.message
					: "Impossible d’annuler cette commande.",
			);
		} finally {
			setCancellingOrderId(null);
		}
	}

	async function signOut() {
		await authClient.signOut();
		window.location.assign("/");
	}

	return (
		<main className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
			{/* Payment Outcome Notification */}
			{paymentBanner ? (
				<section
					aria-live="polite"
					className={
						paymentBanner.tone === "success"
							? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-emerald-950 dark:text-emerald-100 shadow-xs"
							: "rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-amber-950 dark:text-amber-100 shadow-xs"
					}
					role="status"
				>
					<h2 className="text-base font-semibold">{paymentBanner.title}</h2>
					<p className="mt-1 text-sm opacity-90">{paymentBanner.description}</p>
				</section>
			) : null}

			{/* User Profile Card */}
			<section className="rounded-2xl border bg-card p-6 shadow-xs sm:p-8">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div>
						<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
							Mon compte
						</h1>
						<p className="mt-1 text-sm text-muted-foreground">
							Connecté en tant que{" "}
							<span className="font-medium text-foreground">{user.email}</span>
						</p>
					</div>
					<div className="flex items-center gap-3 text-sm">
						<Link
							className="inline-flex items-center gap-1.5 rounded-md border border-border px-3.5 py-1.5 font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
							to="/wishlist"
						>
							<Heart className="h-4 w-4" />
							<span>Mes favoris</span>
						</Link>
						{isStoreOwner ? (
							<Link
								className="rounded-md bg-secondary px-3.5 py-1.5 font-semibold text-secondary-foreground hover:bg-secondary/80 transition-colors"
								to="/admin"
							>
								Administration
							</Link>
						) : null}
						<button
							className="rounded-md border border-border px-3.5 py-1.5 font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
							onClick={signOut}
							type="button"
						>
							Se déconnecter
						</button>
					</div>
				</div>
			</section>

			{/* Orders Management */}
			<section className="space-y-4">
				{cancelNotice ? (
					<div
						className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-950 dark:text-emerald-100"
						role="status"
					>
						{cancelNotice}
					</div>
				) : null}
				{cancelError ? (
					<div
						className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
						role="alert"
					>
						{cancelError}
					</div>
				) : null}
				<div className="flex items-center justify-between">
					<div>
						<h2 className="text-xl font-bold tracking-tight sm:text-2xl">
							Historique des commandes
						</h2>
						<p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
							Consultez le suivi, les articles et les détails de facturation.
						</p>
					</div>
					<Link
						className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold text-primary hover:bg-muted transition-colors"
						to="/shop"
					>
						<span>Boutique</span>
						<span>→</span>
					</Link>
				</div>

				{orders.length === 0 ? (
					<div className="rounded-2xl border bg-card p-12 text-center shadow-xs">
						<Package className="mx-auto h-12 w-12 text-muted-foreground/50 mb-3" />
						<p className="font-semibold text-foreground">
							Aucune commande pour le moment
						</p>
						<p className="mt-1 text-sm text-muted-foreground max-w-sm mx-auto">
							Découvrez notre sélection de spécialités marocaines d'exception et
							passez votre première commande.
						</p>
						<Link
							className="mt-5 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors"
							to="/shop"
						>
							Découvrir la boutique
						</Link>
					</div>
				) : (
					<div className="space-y-4">
						{orders.map((order) => {
							const isExpanded = expandedOrderIds.has(order.id);
							const totalItemsCount = order.items.reduce(
								(acc, item) => acc + item.quantity,
								0,
							);

							return (
								<article
									className="rounded-2xl border bg-card shadow-xs transition-shadow hover:shadow-sm overflow-hidden"
									key={order.id}
								>
									{/* Order Summary Header / Clickable Accordion Bar */}
									<button
										aria-expanded={isExpanded}
										className="w-full flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6 text-left hover:bg-muted/30 transition-colors focus:outline-none"
										onClick={() => toggleOrder(order.id)}
										type="button"
									>
										<div className="flex items-start gap-3 sm:gap-4">
											<div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
												<Package className="h-5 w-5" />
											</div>
											<div>
												<p className="font-bold text-base text-foreground">
													Commande {order.orderNumber}
												</p>
												<p className="text-xs text-muted-foreground mt-0.5">
													Passée le{" "}
													{shortDateFormatter.format(new Date(order.createdAt))}
													{" • "}
													{totalItemsCount} article
													{totalItemsCount > 1 ? "s" : ""}
												</p>
											</div>
										</div>

										<div className="flex items-center gap-3 sm:gap-5">
											{/* Status Badges */}
											<div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
												<span className="rounded-full border bg-muted/60 px-2.5 py-1 text-foreground">
													{formatOrderStatus(order.status)}
												</span>
												<span
													className={`rounded-full px-2.5 py-1 ${
														order.paymentStatus === "paid"
															? "bg-emerald-50 text-emerald-800 border border-emerald-200"
															: "bg-muted text-muted-foreground border"
													}`}
												>
													{formatPaymentStatus(order.paymentStatus)}
												</span>
											</div>

											{/* Total Amount */}
											<div className="text-right">
												<p className="text-base font-extrabold tracking-tight tabular-nums text-foreground">
													{formatPrice(order.totalAmount, order.currency)}
												</p>
											</div>

											{/* Toggle Chevron */}
											<div className="text-muted-foreground">
												{isExpanded ? (
													<ChevronUp className="h-5 w-5" />
												) : (
													<ChevronDown className="h-5 w-5" />
												)}
											</div>
										</div>
									</button>

									{/* Expandable Order Breakdown Body */}
									{isExpanded ? (
										<div className="border-t bg-muted/10 p-5 sm:p-6 space-y-6">
											{/* Fulfillment Stepper & Tracking */}
											<div className="rounded-xl border bg-card p-5 space-y-4">
												<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
													Suivi de votre commande
												</h3>
												<OrderFulfillmentTimeline
													events={order.events}
													status={order.status}
												/>
												{order.status === "pending_payment" &&
												order.paymentStatus === "unpaid" ? (
													<div className="border-t pt-4 flex flex-wrap items-center justify-between gap-3">
														<p className="text-xs text-muted-foreground">
															Cette commande est en attente de paiement. Vous
															pouvez l’annuler à tout moment avant le règlement.
														</p>
														{confirmCancelOrderId === order.id ? (
															<div className="flex items-center gap-2">
																<button
																	className="rounded-md bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
																	disabled={cancellingOrderId === order.id}
																	onClick={() => handleCancelOrder(order.id)}
																	type="button"
																>
																	{cancellingOrderId === order.id
																		? "Annulation…"
																		: "Confirmer l’annulation"}
																</button>
																<button
																	className="rounded-md border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
																	disabled={cancellingOrderId === order.id}
																	onClick={() => setConfirmCancelOrderId(null)}
																	type="button"
																>
																	Garder
																</button>
															</div>
														) : (
															<button
																className="rounded-md border border-destructive/40 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
																onClick={() => {
																	setCancelError("");
																	setConfirmCancelOrderId(order.id);
																}}
																type="button"
															>
																Annuler la commande
															</button>
														)}
													</div>
												) : null}
											</div>

											{/* Line Items Breakdown Table */}
											<div className="rounded-xl border bg-card overflow-hidden">
												<div className="border-b bg-muted/30 px-5 py-3">
													<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
														Articles commandés ({order.items.length})
													</h3>
												</div>
												<ul className="divide-y text-sm">
													{order.items.map((item) => (
														<li
															className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5"
															key={item.id}
														>
															<div className="min-w-0 flex-1">
																<p className="font-semibold text-foreground">
																	{item.productName}
																</p>
																<p className="text-xs text-muted-foreground mt-0.5">
																	{item.variantLabel} • Réf: {item.sku}
																</p>
															</div>
															<div className="text-right flex items-center gap-6">
																<div className="text-xs text-muted-foreground">
																	<span className="tabular-nums">
																		{formatPrice(
																			item.unitPriceAmount,
																			order.currency,
																		)}
																	</span>
																	{" × "}
																	<strong className="text-foreground">
																		{item.quantity}
																	</strong>
																</div>
																<p className="font-bold tabular-nums text-foreground min-w-[70px]">
																	{formatPrice(
																		item.lineTotalAmount,
																		order.currency,
																	)}
																</p>
															</div>
														</li>
													))}
												</ul>
											</div>

											{/* Financials & Shipping Address Grid */}
											<div className="grid gap-6 sm:grid-cols-2">
												{/* Shipping Address */}
												<div className="rounded-xl border bg-card p-5 text-sm">
													<div className="flex items-center gap-2 mb-3">
														<MapPin className="h-4 w-4 text-primary" />
														<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
															Adresse de livraison
														</h3>
													</div>
													{order.shippingAddress ? (
														<address className="not-italic text-sm text-foreground space-y-1">
															<p className="font-semibold">
																{order.shippingAddress.recipientName}
															</p>
															<p className="text-muted-foreground">
																{order.shippingAddress.addressLine1}
																{order.shippingAddress.addressLine2
																	? `, ${order.shippingAddress.addressLine2}`
																	: ""}
															</p>
															<p className="text-muted-foreground">
																{order.shippingAddress.postalCode}{" "}
																{order.shippingAddress.locality}
															</p>
															<p className="text-muted-foreground font-medium">
																{order.shippingAddress.countryCode}
															</p>
														</address>
													) : (
														<p className="text-xs text-muted-foreground">
															Aucune adresse enregistrée
														</p>
													)}
												</div>

												{/* Cost Summary Breakdown */}
												<div className="rounded-xl border bg-card p-5 text-sm space-y-2.5">
													<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
														Détail du règlement
													</h3>

													<div className="flex justify-between text-xs text-muted-foreground">
														<span>Sous-total articles</span>
														<span className="tabular-nums font-medium text-foreground">
															{formatPrice(
																order.subtotalAmount,
																order.currency,
															)}
														</span>
													</div>

													{order.discountAmount > 0 ? (
														<div className="flex justify-between text-xs text-emerald-600">
															<span>Remise commerciale</span>
															<span className="tabular-nums font-medium">
																-{" "}
																{formatPrice(
																	order.discountAmount,
																	order.currency,
																)}
															</span>
														</div>
													) : null}

													<div className="flex justify-between text-xs text-muted-foreground">
														<span>Frais de livraison</span>
														<span className="tabular-nums font-medium text-foreground">
															{order.shippingAmount > 0
																? formatPrice(
																		order.shippingAmount,
																		order.currency,
																	)
																: "Offerts"}
														</span>
													</div>

													{order.taxAmount > 0 ? (
														<div className="flex justify-between text-xs text-muted-foreground">
															<span>Dont taxes / TVA</span>
															<span className="tabular-nums font-medium text-foreground">
																{formatPrice(order.taxAmount, order.currency)}
															</span>
														</div>
													) : null}

													<div className="border-t pt-2.5 flex justify-between items-baseline">
														<span className="font-bold text-foreground">
															Total payé
														</span>
														<span className="text-lg font-extrabold tabular-nums text-foreground">
															{formatPrice(order.totalAmount, order.currency)}
														</span>
													</div>
												</div>
											</div>

											{/* Order Timeline Milestones */}
											{order.events.length > 0 ? (
												<div className="rounded-xl border bg-card p-5 text-xs text-muted-foreground">
													<h3 className="font-semibold text-muted-foreground uppercase tracking-wider mb-2 text-[11px]">
														Historique des événements
													</h3>
													<ul className="space-y-1.5">
														{order.events.map((ev) => (
															<li
																className="flex items-baseline gap-2"
																key={ev.id}
															>
																<span className="tabular-nums text-muted-foreground/70">
																	{dateFormatter.format(new Date(ev.createdAt))}
																</span>
																<span>•</span>
																<span className="font-medium text-foreground">
																	{ev.note || ev.eventType}
																</span>
															</li>
														))}
													</ul>
												</div>
											) : null}
										</div>
									) : null}
								</article>
							);
						})}
					</div>
				)}
			</section>
		</main>
	);
}
