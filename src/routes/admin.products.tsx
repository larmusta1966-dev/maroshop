import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Switch } from "#/components/ui/switch";
import { Textarea } from "#/components/ui/textarea";
import {
	addAdminProductImageFn,
	createAdminProductFn,
	createAdminVariantFn,
	deleteAdminProductImageFn,
	listAdminProductsFn,
	setAdminProductPrimaryImageFn,
	updateAdminProductFn,
	updateAdminVariantFn,
} from "#/lib/admin-products.functions";
import type {
	AdminProduct,
	AdminProductImage,
	AdminProductStatusFilter,
	AdminVariant,
	ProductStatus,
} from "#/lib/admin-products.server";
import { formatPrice } from "#/lib/cart";

const statuses: AdminProductStatusFilter[] = [
	"all",
	"active",
	"draft",
	"archived",
];

const STATUS_LABELS: Record<AdminProductStatusFilter, string> = {
	all: "Tous",
	active: "Actifs",
	draft: "Brouillons",
	archived: "Archivés",
};

const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
	active: "Actif",
	draft: "Brouillon",
	archived: "Archivé",
};

function validateSearch(search: Record<string, unknown>) {
	return {
		query: typeof search.query === "string" ? search.query.slice(0, 100) : "",
		status: statuses.includes(search.status as AdminProductStatusFilter)
			? (search.status as AdminProductStatusFilter)
			: "all",
	};
}

export const Route = createFileRoute("/admin/products")({
	validateSearch,
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => listAdminProductsFn({ data: deps }),
	component: AdminProductsPage,
});

type ProductEditorState =
	| { mode: "create" }
	| { mode: "edit"; product: AdminProduct };

type VariantEditorState =
	| { mode: "create"; productId: string; productName: string }
	| { mode: "edit"; productName: string; variant: AdminVariant };

type ImageEditorState = {
	productId: string;
	productName: string;
};

function formatCaughtError(caught: unknown) {
	if (caught instanceof Response && caught.statusText) {
		return caught.statusText;
	}
	if (caught instanceof Error && caught.message) {
		return caught.message;
	}
	return "La modification n’a pas pu être effectuée.";
}

function AdminProductsPage() {
	const result = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();

	const [query, setQuery] = useState(search.query);
	const [productEditor, setProductEditor] = useState<ProductEditorState | null>(
		null,
	);
	const [variantEditor, setVariantEditor] = useState<VariantEditorState | null>(
		null,
	);
	const [imageEditor, setImageEditor] = useState<ImageEditorState | null>(null);
	const [imagePrimary, setImagePrimary] = useState(false);
	const [variantActive, setVariantActive] = useState(true);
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

	function openCreateVariant(product: AdminProduct) {
		setVariantActive(true);
		setVariantEditor({
			mode: "create",
			productId: product.id,
			productName: product.name,
		});
	}

	function openEditVariant(product: AdminProduct, variant: AdminVariant) {
		setVariantActive(variant.isActive);
		setVariantEditor({
			mode: "edit",
			productName: product.name,
			variant,
		});
	}

	async function saveProduct(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!productEditor) return;

		const data = new FormData(event.currentTarget);
		const rawCategory = String(data.get("categoryId") ?? "").trim();
		const categoryId = rawCategory ? Number(rawCategory) : null;
		const payload = {
			name: String(data.get("name") ?? "").trim(),
			slug: String(data.get("slug") ?? "").trim() || undefined,
			shortDescription:
				String(data.get("shortDescription") ?? "").trim() || undefined,
			description: String(data.get("description") ?? "").trim() || undefined,
			categoryId,
			status: String(data.get("status") ?? "draft") as ProductStatus,
			countryOfOrigin:
				String(data.get("countryOfOrigin") ?? "").trim() || undefined,
			originRegion: String(data.get("originRegion") ?? "").trim() || undefined,
		};

		setBusy(true);
		setError("");
		setNotice("");
		try {
			if (productEditor.mode === "create") {
				await createAdminProductFn({ data: payload });
				setNotice("Le produit a été créé.");
			} else {
				await updateAdminProductFn({
					data: { id: productEditor.product.id, ...payload },
				});
				setNotice("Le produit a été mis à jour.");
			}
			setProductEditor(null);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function saveVariant(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!variantEditor) return;

		const data = new FormData(event.currentTarget);
		const fields = {
			sku: String(data.get("sku") ?? "").trim(),
			packLabel: String(data.get("packLabel") ?? "").trim(),
			packCount: Number(data.get("packCount") ?? 1),
			priceAmount: Number(data.get("priceAmount") ?? 0),
			currency: String(data.get("currency") ?? "JPY")
				.trim()
				.toUpperCase(),
			isActive: variantActive,
			sortOrder: Number(data.get("sortOrder") ?? 0),
		};

		setBusy(true);
		setError("");
		setNotice("");
		try {
			if (variantEditor.mode === "create") {
				await createAdminVariantFn({
					data: { productId: variantEditor.productId, ...fields },
				});
				setNotice("La variante a été ajoutée.");
			} else {
				await updateAdminVariantFn({
					data: { id: variantEditor.variant.id, ...fields },
				});
				setNotice("La variante a été mise à jour.");
			}
			setVariantEditor(null);
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function saveImage(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!imageEditor) return;

		const data = new FormData(event.currentTarget);
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await addAdminProductImageFn({
				data: {
					productId: imageEditor.productId,
					objectKey: String(data.get("objectKey") ?? "").trim(),
					altText: String(data.get("altText") ?? "").trim(),
					mimeType: String(data.get("mimeType") ?? "image/png").trim(),
					width: Number(data.get("width") ?? 800),
					height: Number(data.get("height") ?? 800),
					isPrimary: imagePrimary,
				},
			});
			setImageEditor(null);
			setNotice("L'image a été ajoutée.");
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function setPrimaryImage(productId: string, image: AdminProductImage) {
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await setAdminProductPrimaryImageFn({
				data: { productId, imageId: image.id },
			});
			setNotice("L'image principale a été mise à jour.");
			await router.invalidate();
		} catch (caught) {
			setError(formatCaughtError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function removeImage(productId: string, image: AdminProductImage) {
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await deleteAdminProductImageFn({
				data: { productId, imageId: image.id },
			});
			setNotice("L'image a été supprimée.");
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
					<h1 className="text-3xl font-bold tracking-tight">Produits</h1>
					<p className="mt-1 text-muted-foreground">
						Gérez le catalogue produit et les variantes vendables.
					</p>
				</div>
				<Button
					onClick={() => setProductEditor({ mode: "create" })}
					type="button"
				>
					Nouveau produit
				</Button>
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

			{productEditor ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">
						{productEditor.mode === "create"
							? "Nouveau produit"
							: `Modifier : ${productEditor.product.name}`}
					</h2>
					<form
						className="mt-4 grid gap-4 sm:grid-cols-2"
						onSubmit={saveProduct}
					>
						<div className="space-y-1.5">
							<Label htmlFor="prod-name">Nom (FR)</Label>
							<Input
								defaultValue={
									productEditor.mode === "edit"
										? productEditor.product.name
										: ""
								}
								id="prod-name"
								name="name"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="prod-slug">Slug (optionnel)</Label>
							<Input
								defaultValue={
									productEditor.mode === "edit"
										? productEditor.product.slug
										: ""
								}
								id="prod-slug"
								name="slug"
								placeholder="Généré automatiquement si vide"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="prod-category">Catégorie</Label>
							<select
								className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
								defaultValue={
									productEditor.mode === "edit" &&
									productEditor.product.categoryId
										? String(productEditor.product.categoryId)
										: ""
								}
								id="prod-category"
								name="categoryId"
							>
								<option value="">Sans catégorie</option>
								{result.categories.map((cat) => (
									<option key={cat.id} value={cat.id}>
										{cat.name}
									</option>
								))}
							</select>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="prod-status">Statut</Label>
							<select
								className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
								defaultValue={
									productEditor.mode === "edit"
										? productEditor.product.status
										: "draft"
								}
								id="prod-status"
								name="status"
							>
								<option value="draft">Brouillon</option>
								<option value="active">Actif</option>
								<option value="archived">Archivé</option>
							</select>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="prod-country">Pays d’origine</Label>
							<Input
								defaultValue={
									productEditor.mode === "edit"
										? (productEditor.product.countryOfOrigin ?? "")
										: ""
								}
								id="prod-country"
								name="countryOfOrigin"
								placeholder="Maroc"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="prod-region">Région</Label>
							<Input
								defaultValue={
									productEditor.mode === "edit"
										? (productEditor.product.originRegion ?? "")
										: ""
								}
								id="prod-region"
								name="originRegion"
								placeholder="Souss-Massa"
							/>
						</div>
						<div className="space-y-1.5 sm:col-span-2">
							<Label htmlFor="prod-short">Description courte</Label>
							<Input
								defaultValue={
									productEditor.mode === "edit"
										? (productEditor.product.shortDescription ?? "")
										: ""
								}
								id="prod-short"
								name="shortDescription"
							/>
						</div>
						<div className="space-y-1.5 sm:col-span-2">
							<Label htmlFor="prod-desc">Description</Label>
							<Textarea
								defaultValue={
									productEditor.mode === "edit"
										? (productEditor.product.description ?? "")
										: ""
								}
								id="prod-desc"
								name="description"
								rows={3}
							/>
						</div>
						<div className="flex gap-2 sm:col-span-2">
							<Button disabled={busy} type="submit">
								{busy ? "Enregistrement…" : "Enregistrer"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setProductEditor(null)}
								type="button"
								variant="outline"
							>
								Annuler
							</Button>
						</div>
					</form>
				</section>
			) : null}

			{variantEditor ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">
						{variantEditor.mode === "create"
							? `Nouvelle variante — ${variantEditor.productName}`
							: `Modifier la variante — ${variantEditor.productName}`}
					</h2>
					<form
						className="mt-4 grid gap-4 sm:grid-cols-3"
						onSubmit={saveVariant}
					>
						<div className="space-y-1.5">
							<Label htmlFor="var-sku">SKU</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit" ? variantEditor.variant.sku : ""
								}
								id="var-sku"
								name="sku"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="var-label">Format / conditionnement</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit"
										? variantEditor.variant.packLabel
										: ""
								}
								id="var-label"
								name="packLabel"
								placeholder="250 ml"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="var-count">Unités par lot</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit"
										? variantEditor.variant.packCount
										: 1
								}
								id="var-count"
								min={1}
								name="packCount"
								required
								type="number"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="var-price">Prix (entier)</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit"
										? variantEditor.variant.priceAmount
										: 0
								}
								id="var-price"
								min={0}
								name="priceAmount"
								required
								type="number"
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="var-currency">Devise</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit"
										? variantEditor.variant.currency
										: "JPY"
								}
								id="var-currency"
								maxLength={3}
								minLength={3}
								name="currency"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="var-sort">Ordre</Label>
							<Input
								defaultValue={
									variantEditor.mode === "edit"
										? variantEditor.variant.sortOrder
										: 0
								}
								id="var-sort"
								min={0}
								name="sortOrder"
								type="number"
							/>
						</div>
						<div className="flex items-center gap-2 sm:col-span-3">
							<Switch
								checked={variantActive}
								id="var-active"
								onCheckedChange={setVariantActive}
							/>
							<Label htmlFor="var-active">Variante active</Label>
						</div>
						<div className="flex gap-2 sm:col-span-3">
							<Button disabled={busy} type="submit">
								{busy ? "Enregistrement…" : "Enregistrer"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setVariantEditor(null)}
								type="button"
								variant="outline"
							>
								Annuler
							</Button>
						</div>
					</form>
				</section>
			) : null}

			{imageEditor ? (
				<section className="rounded-xl border bg-card p-6 shadow-sm">
					<h2 className="text-lg font-semibold">
						Ajouter une image — {imageEditor.productName}
					</h2>
					<form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={saveImage}>
						<div className="space-y-1.5">
							<Label htmlFor="img-key">Fichier (dans /images/)</Label>
							<Input
								id="img-key"
								name="objectKey"
								placeholder="Mina_EVOO-500mL_01.png"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="img-alt">Texte alternatif</Label>
							<Input
								id="img-alt"
								name="altText"
								placeholder="Huile d'olive de Meknès"
								required
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="img-mime">Type MIME</Label>
							<Input
								defaultValue="image/png"
								id="img-mime"
								name="mimeType"
								required
							/>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="space-y-1.5">
								<Label htmlFor="img-width">Largeur (px)</Label>
								<Input
									defaultValue={800}
									id="img-width"
									min={1}
									name="width"
									required
									type="number"
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="img-height">Hauteur (px)</Label>
								<Input
									defaultValue={800}
									id="img-height"
									min={1}
									name="height"
									required
									type="number"
								/>
							</div>
						</div>
						<div className="flex items-center gap-2 sm:col-span-2">
							<Switch
								checked={imagePrimary}
								id="img-primary"
								onCheckedChange={setImagePrimary}
							/>
							<Label htmlFor="img-primary">
								Définir comme image principale
							</Label>
						</div>
						<div className="flex gap-2 sm:col-span-2">
							<Button disabled={busy} type="submit">
								{busy ? "Enregistrement…" : "Ajouter"}
							</Button>
							<Button
								disabled={busy}
								onClick={() => setImageEditor(null)}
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
						aria-label="Rechercher un produit"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Nom ou slug…"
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
							onClick={() => updateSearch({ status })}
							size="sm"
							type="button"
							variant={search.status === status ? "default" : "outline"}
						>
							{STATUS_LABELS[status]}
						</Button>
					))}
				</fieldset>
			</div>

			{result.products.length === 0 ? (
				<section className="rounded-xl border bg-card p-10 text-center shadow-sm">
					<p className="text-muted-foreground">
						Aucun produit ne correspond à ces critères.
					</p>
				</section>
			) : (
				<ul className="space-y-4">
					{result.products.map((product) => (
						<li
							className="rounded-xl border bg-card p-6 shadow-sm"
							key={product.id}
						>
							<div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
								<div>
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="text-lg font-semibold">{product.name}</h2>
										<span className="rounded-full border bg-muted px-2.5 py-0.5 text-xs font-medium">
											{PRODUCT_STATUS_LABELS[product.status]}
										</span>
										{product.categoryName ? (
											<span className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
												{product.categoryName}
											</span>
										) : null}
									</div>
									<p className="mt-1 text-sm text-muted-foreground">
										/{product.slug}
										{product.shortDescription
											? ` · ${product.shortDescription}`
											: ""}
									</p>
								</div>

								<div className="flex flex-wrap gap-2">
									<Button
										onClick={() => {
											setImagePrimary(product.images.length === 0);
											setImageEditor({
												productId: product.id,
												productName: product.name,
											});
										}}
										size="sm"
										type="button"
										variant="outline"
									>
										Ajouter une image
									</Button>
									<Button
										onClick={() => openCreateVariant(product)}
										size="sm"
										type="button"
										variant="outline"
									>
										Ajouter une variante
									</Button>
									<Button
										onClick={() => setProductEditor({ mode: "edit", product })}
										size="sm"
										type="button"
										variant="outline"
									>
										Modifier
									</Button>
								</div>
							</div>

							{product.images.length > 0 ? (
								<div className="mt-4 flex flex-wrap gap-3 border-b pb-4">
									{product.images.map((image) => (
										<div
											className="flex items-center gap-3 rounded-lg border bg-background p-2 text-xs"
											key={image.id}
										>
											<img
												alt={image.altText}
												className="size-12 rounded object-cover"
												src={`/images/${image.objectKey}`}
											/>
											<div className="space-y-1">
												<p className="max-w-44 truncate font-medium">
													{image.objectKey}
												</p>
												<div className="flex items-center gap-2">
													{image.isPrimary ? (
														<span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
															Principale
														</span>
													) : (
														<button
															className="text-muted-foreground underline hover:text-foreground"
															disabled={busy}
															onClick={() => setPrimaryImage(product.id, image)}
															type="button"
														>
															Principale
														</button>
													)}
													<button
														className="text-destructive underline hover:opacity-80"
														disabled={busy}
														onClick={() => removeImage(product.id, image)}
														type="button"
													>
														Supprimer
													</button>
												</div>
											</div>
										</div>
									))}
								</div>
							) : null}

							{product.variants.length === 0 ? (
								<p className="mt-4 text-sm text-muted-foreground">
									Aucune variante pour ce produit.
								</p>
							) : (
								<ul className="mt-4 divide-y text-sm">
									{product.variants.map((variant) => (
										<li
											className="flex flex-wrap items-center justify-between gap-4 py-2.5"
											key={variant.id}
										>
											<div>
												<p className="font-medium">
													{variant.packLabel}{" "}
													<span className="text-muted-foreground">
														(×{variant.packCount})
													</span>
												</p>
												<p className="text-xs text-muted-foreground">
													SKU : {variant.sku} ·{" "}
													{variant.isActive ? "Active" : "Inactive"}
												</p>
											</div>
											<div className="flex items-center gap-3">
												<p className="font-medium tabular-nums">
													{formatPrice(variant.priceAmount, variant.currency)}
												</p>
												<Button
													onClick={() => openEditVariant(product, variant)}
													size="sm"
													type="button"
													variant="ghost"
												>
													Modifier
												</Button>
											</div>
										</li>
									))}
								</ul>
							)}
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
