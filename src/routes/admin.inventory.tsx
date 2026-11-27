import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	adjustInventoryLotFn,
	createInventoryLocationFn,
	listAdminInventoryFn,
	receiveInventoryLotFn,
	setInventoryLotQuarantineFn,
} from "#/lib/admin-inventory.functions";
import type {
	AdminInventoryLot,
	InventoryQuarantineFilter,
} from "#/lib/admin-inventory.server";

const quarantineFilters: InventoryQuarantineFilter[] = [
	"all",
	"active",
	"quarantined",
];

const QUARANTINE_LABELS: Record<InventoryQuarantineFilter, string> = {
	all: "Tous",
	active: "Disponibles",
	quarantined: "En quarantaine",
};

function validateSearch(search: Record<string, unknown>) {
	return {
		query: typeof search.query === "string" ? search.query.slice(0, 100) : "",
		quarantine: quarantineFilters.includes(
			search.quarantine as InventoryQuarantineFilter,
		)
			? (search.quarantine as InventoryQuarantineFilter)
			: "all",
	};
}

export const Route = createFileRoute("/admin/inventory")({
	validateSearch,
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => listAdminInventoryFn({ data: deps }),
	component: AdminInventoryPage,
});

function formatCaughtError(caught: unknown) {
	if (caught instanceof Response && caught.statusText) {
		return caught.statusText;
	}
	if (caught instanceof Error && caught.message) {
		return caught.message;
	}
	return "La modification n’a pas pu être effectuée.";
}

function AdminInventoryPage() {
	const result = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();

	const [query, setQuery] = useState(search.query);
	const [showLocationForm, setShowLocationForm] = useState(false);
	const [showReceiveForm, setShowReceiveForm] = useState(false);
	const [adjustLot, setAdjustLot] = useState<AdminInventoryLot | null>(null);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	useEffect(() => setQuery(search.query), [search.query]);

	function updateSearch(next: Partial<typeof search>) {
		void navigate({ search: (previous) => ({ ...previous, ...next }) });
	}

	function submitSearch(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		updateSearch({ query: query.trim() });
	}

	async function handleCreateLocation(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await createInventoryLocationFn({
				data: {
					code: String(data.get("code") ?? "").trim(),
					name: String(data.get("name") ?? "").trim(),
				},
			});
			setNotice("L’emplacement a été créé.");
			setShowLocationForm(false);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function handleReceiveLot(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const bestBefore = String(data.get("bestBeforeAt") ?? "").trim();
		const supplierLotCode = String(data.get("supplierLotCode") ?? "").trim();
		const note = String(data.get("note") ?? "").trim();

		setBusy(true);
		setError("");
		setNotice("");
		try {
			await receiveInventoryLotFn({
				data: {
					variantId: String(data.get("variantId") ?? ""),
					locationId: String(data.get("locationId") ?? ""),
					lotCode: String(data.get("lotCode") ?? "").trim(),
					supplierLotCode: supplierLotCode || undefined,
					bestBeforeAt: bestBefore || undefined,
					quantity: Number(data.get("quantity") ?? 0),
					note: note || undefined,
				},
			});
			setNotice("Le lot a été réceptionné.");
			setShowReceiveForm(false);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function handleAdjustLot(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!adjustLot) return;
		const data = new FormData(event.currentTarget);
		const delta = Number(data.get("delta") ?? 0);
		const note = String(data.get("note") ?? "").trim();

		setBusy(true);
		setError("");
		setNotice("");
		try {
			await adjustInventoryLotFn({
				data: {
					lotId: adjustLot.id,
					delta,
					note: note || undefined,
				},
			});
			setNotice(`Le lot ${adjustLot.lotCode} a été ajusté.`);
			setAdjustLot(null);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function toggleQuarantine(lot: AdminInventoryLot) {
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await setInventoryLotQuarantineFn({
				data: {
					lotId: lot.id,
					isQuarantined: !lot.isQuarantined,
				},
			});
			setNotice(
				!lot.isQuarantined
					? `Le lot ${lot.lotCode} a été mis en quarantaine.`
					: `Le lot ${lot.lotCode} a été remis en stock disponible.`,
			);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<h1 className="text-3xl font-bold tracking-tight">Stock & Lots</h1>
					<p className="mt-1 text-muted-foreground">
						Réceptionnez des lots FEFO, suivez les DLUO et ajustez les
						quantités.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						onClick={() => setShowLocationForm((open) => !open)}
						type="button"
						variant="outline"
					>
						Nouvel emplacement
					</Button>
					<Button
						disabled={
							result.locations.length === 0 || result.variants.length === 0
						}
						onClick={() => setShowReceiveForm((open) => !open)}
						type="button"
					>
						Réceptionner un lot
					</Button>
				</div>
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

			{showLocationForm ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">Nouvel emplacement de stock</h2>
					<form
						className="mt-4 grid gap-4 sm:grid-cols-2"
						onSubmit={handleCreateLocation}
					>
						<div className="space-y-1.5">
							<Label htmlFor="loc-code">Code</Label>
							<Input id="loc-code" name="code" placeholder="TYO-1" required />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="loc-name">Nom</Label>
							<Input
								id="loc-name"
								name="name"
								placeholder="Entrepôt Tokyo"
								required
							/>
						</div>
						<div className="flex gap-2 sm:col-span-2">
							<Button disabled={busy} type="submit">
								{busy ? "Création…" : "Créer"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setShowLocationForm(false)}
								type="button"
								variant="outline"
							>
								Annuler
							</Button>
						</div>
					</form>
				</section>
			) : null}

			{showReceiveForm ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">Réceptionner un nouveau lot</h2>
					<form
						className="mt-4 grid gap-4 sm:grid-cols-3"
						onSubmit={handleReceiveLot}
					>
						<div className="space-y-1.5 sm:col-span-2">
							<Label htmlFor="lot-variant">Variante</Label>
							<select
								className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
								id="lot-variant"
								name="variantId"
								required
							>
								{result.variants.map((variant) => (
									<option key={variant.id} value={variant.id}>
										{variant.productName} — {variant.packLabel} ({variant.sku})
									</option>
								))}
							</select>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="lot-location">Emplacement</Label>
							<select
								className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
								id="lot-location"
								name="locationId"
								required
							>
								{result.locations.map((loc) => (
									<option key={loc.id} value={loc.id}>
										{loc.name} ({loc.code})
									</option>
								))}
							</select>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="lot-code">Code lot</Label>
							<Input
								id="lot-code"
								name="lotCode"
								placeholder="LOT-2026-11"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="lot-supplier">Code lot fournisseur</Label>
							<Input
								id="lot-supplier"
								name="supplierLotCode"
								placeholder="Optionnel"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="lot-dluo">DLUO (best-before)</Label>
							<Input id="lot-dluo" name="bestBeforeAt" type="date" />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="lot-qty">Quantité reçue</Label>
							<Input
								defaultValue={1}
								id="lot-qty"
								min={1}
								name="quantity"
								required
								type="number"
							/>
						</div>
						<div className="space-y-1.5 sm:col-span-2">
							<Label htmlFor="lot-note">Note</Label>
							<Input
								id="lot-note"
								name="note"
								placeholder="Réception fournisseur…"
							/>
						</div>
						<div className="flex gap-2 sm:col-span-3">
							<Button disabled={busy} type="submit">
								{busy ? "Enregistrement…" : "Réceptionner"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setShowReceiveForm(false)}
								type="button"
								variant="outline"
							>
								Annuler
							</Button>
						</div>
					</form>
				</section>
			) : null}

			{adjustLot ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">
						Ajuster le lot {adjustLot.lotCode} ({adjustLot.productName} —{" "}
						{adjustLot.packLabel})
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						En stock : {adjustLot.onHandQuantity} · Réservé :{" "}
						{adjustLot.reservedQuantity} · Alloué :{" "}
						{adjustLot.allocatedQuantity}
					</p>
					<form
						className="mt-4 grid gap-4 sm:grid-cols-3"
						onSubmit={handleAdjustLot}
					>
						<div className="space-y-1.5">
							<Label htmlFor="adj-delta">Variation (+ ou -)</Label>
							<Input
								id="adj-delta"
								name="delta"
								placeholder="-2 ou 5"
								required
								type="number"
							/>
						</div>
						<div className="space-y-1.5 sm:col-span-2">
							<Label htmlFor="adj-note">Motif</Label>
							<Input
								id="adj-note"
								name="note"
								placeholder="Inventaire, casse, correction…"
							/>
						</div>
						<div className="flex gap-2 sm:col-span-3">
							<Button disabled={busy} type="submit">
								{busy ? "Enregistrement…" : "Appliquer l’ajustement"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setAdjustLot(null)}
								type="button"
								variant="outline"
							>
								Annuler
							</Button>
						</div>
					</form>
				</section>
			) : null}

			<div className="flex flex-wrap items-center justify-between gap-4">
				<form className="flex w-full max-w-md gap-2" onSubmit={submitSearch}>
					<Input
						aria-label="Rechercher un lot"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Code lot, SKU ou produit…"
						value={query}
					/>
					<Button type="submit" variant="outline">
						Rechercher
					</Button>
				</form>

				<fieldset
					aria-label="Filtrer par disponibilité"
					className="flex flex-wrap gap-1.5 border-0 p-0"
				>
					{quarantineFilters.map((filter) => (
						<Button
							key={filter}
							onClick={() => updateSearch({ quarantine: filter })}
							size="sm"
							type="button"
							variant={search.quarantine === filter ? "default" : "outline"}
						>
							{QUARANTINE_LABELS[filter]}
						</Button>
					))}
				</fieldset>
			</div>

			{result.lots.length === 0 ? (
				<section className="rounded-xl border bg-card p-10 text-center shadow-sm">
					<p className="text-muted-foreground">
						Aucun lot de stock ne correspond à ces critères.
					</p>
				</section>
			) : (
				<ul className="space-y-4">
					{result.lots.map((lot) => (
						<li
							className="rounded-xl border bg-card p-6 shadow-sm"
							key={lot.id}
						>
							<div className="flex flex-wrap items-start justify-between gap-4">
								<div>
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="text-lg font-semibold">
											{lot.productName} — {lot.packLabel}
										</h2>
										{lot.isQuarantined ? (
											<span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:text-amber-200">
												Quarantaine
											</span>
										) : null}
									</div>
									<p className="mt-1 text-sm text-muted-foreground">
										Lot {lot.lotCode} · SKU {lot.sku} · {lot.locationName} (
										{lot.locationCode})
										{lot.bestBeforeAt ? ` · DLUO ${lot.bestBeforeAt}` : ""}
									</p>
								</div>

								<div className="flex flex-wrap gap-2">
									<Button
										disabled={busy}
										onClick={() => setAdjustLot(lot)}
										size="sm"
										type="button"
										variant="outline"
									>
										Ajuster
									</Button>
									<Button
										disabled={busy}
										onClick={() => toggleQuarantine(lot)}
										size="sm"
										type="button"
										variant="outline"
									>
										{lot.isQuarantined ? "Lever la quarantaine" : "Quarantaine"}
									</Button>
								</div>
							</div>

							<dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 text-sm sm:grid-cols-4">
								<div>
									<dt className="text-muted-foreground">Disponible</dt>
									<dd className="mt-0.5 text-lg font-semibold tabular-nums">
										{lot.availableQuantity}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground">En stock</dt>
									<dd className="mt-0.5 font-medium tabular-nums">
										{lot.onHandQuantity}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground">Réservé</dt>
									<dd className="mt-0.5 font-medium tabular-nums">
										{lot.reservedQuantity}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground">Alloué</dt>
									<dd className="mt-0.5 font-medium tabular-nums">
										{lot.allocatedQuantity}
									</dd>
								</div>
							</dl>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
