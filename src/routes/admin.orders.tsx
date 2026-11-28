import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import {
	advanceAdminOrderStatusFn,
	cancelAdminOrderFn,
	listAdminOrdersFn,
} from "#/lib/admin-orders.functions";
import type { AdminOrderStatusFilter } from "#/lib/admin-orders.server";
import { formatPrice } from "#/lib/cart";
import {
	type FulfillmentTargetStatus,
	formatOrderStatus,
	formatPaymentStatus,
	formatReservationStatus,
	getNextFulfillmentAction,
} from "#/lib/order-display";

const statuses: AdminOrderStatusFilter[] = [
	"all",
	"pending_payment",
	"confirmed",
	"picking",
	"packed",
	"shipped",
	"delivered",
	"cancelled",
];

const STATUS_FILTER_LABELS: Record<AdminOrderStatusFilter, string> = {
	all: "Toutes",
	pending_payment: "En attente",
	confirmed: "Confirmées",
	picking: "En préparation",
	packed: "Emballées",
	shipped: "Expédiées",
	delivered: "Livrées",
	cancelled: "Annulées",
};

function validateSearch(search: Record<string, unknown>) {
	const rawPage = Number(search.page);
	return {
		query: typeof search.query === "string" ? search.query.slice(0, 100) : "",
		status: statuses.includes(search.status as AdminOrderStatusFilter)
			? (search.status as AdminOrderStatusFilter)
			: "all",
		page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
	};
}

export const Route = createFileRoute("/admin/orders")({
	validateSearch,
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => listAdminOrdersFn({ data: deps }),
	component: AdminOrdersPage,
});

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
	timeStyle: "short",
});

function AdminOrdersPage() {
	const result = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const [query, setQuery] = useState(search.query);
	const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
	const [notesByOrderId, setNotesByOrderId] = useState<Record<string, string>>(
		{},
	);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	useEffect(() => setQuery(search.query), [search.query]);

	function updateSearch(next: Partial<typeof search>) {
		void navigate({ search: (previous) => ({ ...previous, ...next }) });
	}

	function submitSearch(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		updateSearch({ query: query.trim(), page: 1 });
	}

	async function handleAdvance(
		orderId: string,
		orderNumber: string,
		toStatus: FulfillmentTargetStatus,
	) {
		setBusyOrderId(orderId);
		setError("");
		setNotice("");
		try {
			const note = notesByOrderId[orderId]?.trim() || undefined;
			await advanceAdminOrderStatusFn({
				data: { orderId, toStatus, note },
			});
			setNotesByOrderId((prev) => ({ ...prev, [orderId]: "" }));
			setNotice(
				`La commande ${orderNumber} est passée à « ${formatOrderStatus(toStatus)} ».`,
			);
			await router.invalidate();
		} catch (caught) {
			const message =
				caught instanceof Response && caught.statusText
					? caught.statusText
					: caught instanceof Error && caught.message
						? caught.message
						: "Impossible de mettre à jour la commande.";
			setError(message);
		} finally {
			setBusyOrderId(null);
		}
	}

	async function handleCancel(
		orderId: string,
		orderNumber: string,
		isPaid: boolean,
	) {
		const promptMessage = isPaid
			? `Annuler la commande ${orderNumber}, libérer le stock et émettre un remboursement Stripe ?`
			: `Annuler la commande ${orderNumber} et libérer le stock réservé ?`;
		if (!window.confirm(promptMessage)) return;

		setBusyOrderId(orderId);
		setError("");
		setNotice("");
		try {
			const note = notesByOrderId[orderId]?.trim() || undefined;
			const updated = await cancelAdminOrderFn({ data: { orderId, note } });
			setNotesByOrderId((prev) => ({ ...prev, [orderId]: "" }));
			setNotice(
				updated.paymentStatus === "refunded"
					? `La commande ${orderNumber} a été annulée et remboursée.`
					: `La commande ${orderNumber} a été annulée.`,
			);
			await router.invalidate();
		} catch (caught) {
			const message =
				caught instanceof Response && caught.statusText
					? caught.statusText
					: caught instanceof Error && caught.message
						? caught.message
						: "Impossible d'annuler la commande.";
			setError(message);
		} finally {
			setBusyOrderId(null);
		}
	}

	const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

	return (
		<main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<h1 className="text-3xl font-bold tracking-tight">Commandes</h1>
					<p className="mt-1 text-muted-foreground">
						Suivez les paiements, allouez le stock et gérez la préparation.
					</p>
				</div>
				<p className="text-sm text-muted-foreground">
					{result.total} commande{result.total > 1 ? "s" : ""}
				</p>
			</div>

			{notice ? (
				<div
					className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-950 dark:text-emerald-100"
					role="status"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
					role="alert"
				>
					{error}
				</div>
			) : null}

			<div className="flex flex-wrap items-center justify-between gap-4">
				<form className="flex w-full max-w-md gap-2" onSubmit={submitSearch}>
					<Input
						aria-label="Rechercher une commande"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="N° de commande ou e-mail client…"
						value={query}
					/>
					<Button type="submit" variant="outline">
						Rechercher
					</Button>
				</form>

				<fieldset
					aria-label="Filtrer par statut"
					className="flex flex-wrap gap-1.5 border-0 p-0"
				>
					{statuses.map((status) => (
						<Button
							key={status}
							onClick={() => updateSearch({ status, page: 1 })}
							size="sm"
							type="button"
							variant={search.status === status ? "default" : "outline"}
						>
							{STATUS_FILTER_LABELS[status]}
						</Button>
					))}
				</fieldset>
			</div>

			{result.orders.length === 0 ? (
				<section className="rounded-xl border bg-card p-10 text-center shadow-sm">
					<p className="text-muted-foreground">
						Aucune commande ne correspond à ces critères.
					</p>
				</section>
			) : (
				<ul className="space-y-4">
					{result.orders.map((order) => {
						const nextAction = getNextFulfillmentAction(
							order.status,
							order.paymentStatus,
						);
						const isBusy = busyOrderId === order.id;

						return (
							<li
								className="rounded-xl border bg-card p-6 shadow-sm"
								key={order.id}
							>
								<div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
									<div>
										<p className="text-lg font-semibold">{order.orderNumber}</p>
										<p className="mt-0.5 text-sm text-muted-foreground">
											{order.customerEmail} ·{" "}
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
										{order.reservationStatus ? (
											<span className="rounded-full border bg-background px-3 py-1 text-muted-foreground">
												Stock :{" "}
												{formatReservationStatus(order.reservationStatus)}
											</span>
										) : null}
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
													{item.variantLabel} · SKU {item.sku} × {item.quantity}
												</p>
											</div>
											<p className="font-medium tabular-nums">
												{formatPrice(item.lineTotalAmount, order.currency)}
											</p>
										</li>
									))}
								</ul>

								<div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t pt-4">
									{order.shippingAddress ? (
										<div className="text-sm text-muted-foreground">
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

									<div className="flex flex-wrap items-center gap-4">
										<div className="text-right">
											<p className="text-xs text-muted-foreground">Total</p>
											<p className="text-lg font-semibold tabular-nums">
												{formatPrice(order.totalAmount, order.currency)}
											</p>
										</div>
										{nextAction ||
										order.status === "pending_payment" ||
										order.status === "confirmed" ||
										order.status === "picking" ||
										order.status === "packed" ? (
											<Input
												aria-label={`Note ou suivi pour ${order.orderNumber}`}
												className="w-56"
												disabled={isBusy}
												maxLength={300}
												onChange={(event) =>
													setNotesByOrderId((prev) => ({
														...prev,
														[order.id]: event.target.value,
													}))
												}
												placeholder="Note ou n° de suivi (facultatif)"
												value={notesByOrderId[order.id] ?? ""}
											/>
										) : null}
										{nextAction ? (
											<Button
												disabled={isBusy}
												onClick={() =>
													handleAdvance(
														order.id,
														order.orderNumber,
														nextAction.toStatus,
													)
												}
												type="button"
											>
												{isBusy ? "Mise à jour…" : nextAction.label}
											</Button>
										) : null}
										{order.status === "pending_payment" ||
										order.status === "confirmed" ||
										order.status === "picking" ||
										order.status === "packed" ? (
											<Button
												disabled={isBusy}
												onClick={() =>
													handleCancel(
														order.id,
														order.orderNumber,
														order.paymentStatus === "paid",
													)
												}
												type="button"
												variant="destructive"
											>
												{order.paymentStatus === "paid"
													? "Annuler & rembourser"
													: "Annuler"}
											</Button>
										) : null}
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}

			{totalPages > 1 ? (
				<div className="flex items-center justify-between border-t pt-4 text-sm">
					<p className="text-muted-foreground">
						Page {result.page} sur {totalPages}
					</p>
					<div className="flex gap-2">
						<Button
							disabled={result.page <= 1}
							onClick={() => updateSearch({ page: result.page - 1 })}
							size="sm"
							type="button"
							variant="outline"
						>
							Précédent
						</Button>
						<Button
							disabled={result.page >= totalPages}
							onClick={() => updateSearch({ page: result.page + 1 })}
							size="sm"
							type="button"
							variant="outline"
						>
							Suivant
						</Button>
					</div>
				</div>
			) : null}
		</main>
	);
}
