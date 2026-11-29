import { createFileRoute, Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Check,
	Heart,
	Package,
	Search,
	SlidersHorizontal,
	X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";

import { Button } from "#/components/ui/button";
import { formatPrice, useCart } from "#/lib/cart";
import { listStorefrontProductsFn } from "#/lib/catalog.functions";
import type { StorefrontProduct } from "#/lib/catalog.server";
import { useWishlist } from "#/lib/wishlist";

const shopSearchSchema = z.object({
	category: z.string().optional(),
	q: z.string().optional(),
	inStockOnly: z.boolean().optional(),
	sort: z.enum(["default", "price-asc", "price-desc", "name-asc"]).optional(),
});

export const Route = createFileRoute("/shop")({
	validateSearch: shopSearchSchema,
	loader: () => listStorefrontProductsFn(),
	component: ShopPage,
});

function ShopPage() {
	const products = Route.useLoaderData();
	const searchParams = Route.useSearch();
	const navigate = Route.useNavigate();
	const cart = useCart();
	const wishlist = useWishlist();

	const [addedVariantId, setAddedVariantId] = useState<string | null>(null);

	const activeCategory = searchParams.category ?? "all";
	const searchQuery = searchParams.q ?? "";
	const inStockOnly = searchParams.inStockOnly ?? false;
	const sortOrder = searchParams.sort ?? "default";

	// Extract unique categories with product counts
	const categories = useMemo(() => {
		const map = new Map<
			string,
			{ id: number; name: string; slug: string; count: number }
		>();

		for (const p of products) {
			if (p.category) {
				const current = map.get(p.category.slug) ?? {
					...p.category,
					count: 0,
				};
				current.count += 1;
				map.set(p.category.slug, current);
			}
		}

		return Array.from(map.values()).sort((a, b) =>
			a.name.localeCompare(b.name, "fr"),
		);
	}, [products]);

	// Filter & Sort
	const filteredProducts = useMemo(() => {
		let list = products.slice();

		// Category filter
		if (activeCategory !== "all") {
			list = list.filter((p) => p.category?.slug === activeCategory);
		}

		// Text search
		if (searchQuery.trim().length > 0) {
			const query = searchQuery.trim().toLowerCase();
			list = list.filter((p) => {
				const nameMatch = p.name.toLowerCase().includes(query);
				const descMatch = p.shortDescription?.toLowerCase().includes(query);
				const categoryMatch = p.category?.name.toLowerCase().includes(query);
				const variantMatch = p.variants.some(
					(v) =>
						v.packLabel.toLowerCase().includes(query) ||
						v.sku.toLowerCase().includes(query),
				);
				return nameMatch || descMatch || categoryMatch || variantMatch;
			});
		}

		// In stock filter
		if (inStockOnly) {
			list = list.filter((p) => p.variants.some((v) => v.availableStock > 0));
		}

		// Sorting
		if (sortOrder === "price-asc") {
			list.sort((a, b) => {
				const minA = Math.min(...a.variants.map((v) => v.priceAmount));
				const minB = Math.min(...b.variants.map((v) => v.priceAmount));
				return minA - minB;
			});
		} else if (sortOrder === "price-desc") {
			list.sort((a, b) => {
				const maxA = Math.max(...a.variants.map((v) => v.priceAmount));
				const maxB = Math.max(...b.variants.map((v) => v.priceAmount));
				return maxB - maxA;
			});
		} else if (sortOrder === "name-asc") {
			list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
		}

		return list;
	}, [products, activeCategory, searchQuery, inStockOnly, sortOrder]);

	function updateSearch(updates: Partial<z.infer<typeof shopSearchSchema>>) {
		navigate({
			search: (prev) => {
				const next = { ...prev, ...updates };
				// Clean undefined / default keys from URL
				if (!next.category || next.category === "all") delete next.category;
				if (!next.q || next.q.trim() === "") delete next.q;
				if (!next.inStockOnly) delete next.inStockOnly;
				if (!next.sort || next.sort === "default") delete next.sort;
				return next;
			},
		});
	}

	function handleAddToCart(product: StorefrontProduct, variantId: string) {
		const variant = product.variants.find((v) => v.id === variantId);
		if (!variant || variant.availableStock <= 0) return;

		cart.add({
			variantId: variant.id,
			productName: product.name,
			variantLabel: variant.packLabel,
			sku: variant.sku,
			unitPriceAmount: variant.priceAmount,
			currency: variant.currency,
			quantity: 1,
		});

		setAddedVariantId(variant.id);
		setTimeout(() => setAddedVariantId(null), 2000);
	}

	function handleAddToWishlist(product: StorefrontProduct, variantId: string) {
		const variant = product.variants.find((v) => v.id === variantId);
		if (!variant) return;

		wishlist.add(product.id, variant.id);
	}

	const hasActiveFilters =
		activeCategory !== "all" || searchQuery.trim().length > 0 || inStockOnly;

	return (
		<main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
			{/* Page Header */}
			<div className="border-b pb-6">
				<p className="text-sm font-semibold tracking-wide text-primary uppercase">
					Terroir & Épicerie Fine Marocaine
				</p>
				<h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
					Boutique en ligne
				</h1>
				<p className="mt-2 text-muted-foreground text-sm sm:text-base">
					Découvrez notre sélection de produits d'exception livrés directement
					chez vous.
				</p>
			</div>

			{/* Filter & Controls Bar */}
			<div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
				{/* Search Input */}
				<div className="relative flex-1 max-w-md">
					<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
					<input
						aria-label="Rechercher des produits"
						className="w-full rounded-lg border bg-background pl-9 pr-9 py-2 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
						onChange={(e) => updateSearch({ q: e.target.value })}
						placeholder="Rechercher un produit, ingrédient..."
						type="search"
						value={searchQuery}
					/>
					{searchQuery ? (
						<button
							aria-label="Effacer la recherche"
							className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
							onClick={() => updateSearch({ q: "" })}
							type="button"
						>
							<X className="h-4 w-4" />
						</button>
					) : null}
				</div>

				{/* Quick Controls: Stock Toggle & Sort */}
				<div className="flex flex-wrap items-center gap-3">
					<button
						className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
							inStockOnly
								? "border-emerald-500 bg-emerald-50 text-emerald-800"
								: "border-border bg-card text-muted-foreground hover:text-foreground"
						}`}
						onClick={() => updateSearch({ inStockOnly: !inStockOnly })}
						type="button"
					>
						<span
							className={`h-2 w-2 rounded-full ${
								inStockOnly ? "bg-emerald-600" : "bg-muted-foreground/50"
							}`}
						/>
						En stock uniquement
					</button>

					<div className="flex items-center gap-1.5 text-xs">
						<SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
						<select
							aria-label="Trier les produits"
							className="rounded-lg border bg-background px-2.5 py-2 text-xs font-medium focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
							onChange={(e) =>
								updateSearch({
									sort: e.target.value as z.infer<
										typeof shopSearchSchema
									>["sort"],
								})
							}
							value={sortOrder}
						>
							<option value="default">Tri par défaut</option>
							<option value="price-asc">Prix croissant</option>
							<option value="price-desc">Prix décroissant</option>
							<option value="name-asc">Nom (A - Z)</option>
						</select>
					</div>
				</div>
			</div>

			{/* Category Filter Pills */}
			<div className="mt-5 flex gap-2 overflow-x-auto pb-2 scrollbar-none">
				<button
					className={`flex-shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
						activeCategory === "all"
							? "bg-primary text-primary-foreground shadow-sm"
							: "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
					}`}
					onClick={() => updateSearch({ category: "all" })}
					type="button"
				>
					Tous ({products.length})
				</button>

				{categories.map((cat) => (
					<button
						className={`flex-shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
							activeCategory === cat.slug
								? "bg-primary text-primary-foreground shadow-sm"
								: "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
						}`}
						key={cat.id}
						onClick={() => updateSearch({ category: cat.slug })}
						type="button"
					>
						{cat.name} ({cat.count})
					</button>
				))}
			</div>

			{/* Filter Results Summary */}
			<div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
				<span>
					{filteredProducts.length} produit
					{filteredProducts.length > 1 ? "s" : ""} trouvé
					{filteredProducts.length > 1 ? "s" : ""}
				</span>
				{hasActiveFilters ? (
					<button
						className="text-primary hover:underline font-medium"
						onClick={() =>
							updateSearch({
								category: "all",
								q: "",
								inStockOnly: false,
								sort: "default",
							})
						}
						type="button"
					>
						Réinitialiser tous les filtres
					</button>
				) : null}
			</div>

			{/* Products Grid */}
			{filteredProducts.length === 0 ? (
				<section className="mt-10 rounded-2xl border bg-card p-12 text-center shadow-sm">
					<div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
						<Package className="h-7 w-7 text-muted-foreground" />
					</div>
					<h2 className="mt-4 font-bold text-lg text-foreground">
						Aucun produit trouvé
					</h2>
					<p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
						{hasActiveFilters
							? "Aucun article ne correspond à vos critères de recherche. Essayez d'élargir votre sélection."
							: "Revenez plus tard, la boutique prépare son catalogue."}
					</p>
					{hasActiveFilters ? (
						<div className="mt-6">
							<Button
								onClick={() =>
									updateSearch({
										category: "all",
										q: "",
										inStockOnly: false,
										sort: "default",
									})
								}
								size="sm"
								type="button"
								variant="outline"
							>
								Effacer les filtres
							</Button>
						</div>
					) : null}
				</section>
			) : (
				<div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
					{filteredProducts.map((product) => {
						const hasStock = product.variants.some((v) => v.availableStock > 0);
						const lowestPrice = Math.min(
							...product.variants.map((v) => v.priceAmount),
						);
						const defaultCurrency = product.variants[0]?.currency ?? "JPY";

						return (
							<article
								className="flex flex-col justify-between overflow-hidden rounded-2xl border bg-card shadow-sm hover:shadow-md transition-shadow group"
								key={product.id}
							>
								{/* Card Media Header */}
								<Link
									className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40 flex items-center justify-center border-b"
									params={{ slug: product.slug }}
									to="/products/$slug"
								>
									{product.primaryImage ? (
										<img
											alt={product.primaryImage.altText || product.name}
											className="h-full w-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
											src={`/images/${product.primaryImage.objectKey}`}
										/>
									) : (
										<div className="flex flex-col items-center justify-center text-muted-foreground/60 p-4">
											<Package className="h-12 w-12 mb-1" />
											<span className="text-xs font-medium">Terroir Maroc</span>
										</div>
									)}

									{/* Badges on Image */}
									<div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
										{product.category ? (
											<span className="rounded-full bg-background/90 backdrop-blur-xs px-2.5 py-0.5 text-[11px] font-semibold text-primary shadow-xs">
												{product.category.name}
											</span>
										) : null}
									</div>

									<div className="absolute top-3 right-3">
										{hasStock ? (
											<span className="rounded-full bg-emerald-600/90 backdrop-blur-xs px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs">
												En stock
											</span>
										) : (
											<span className="rounded-full bg-destructive/90 backdrop-blur-xs px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs">
												Épuisé
											</span>
										)}
									</div>
								</Link>

								{/* Card Body */}
								<div className="flex flex-1 flex-col p-5">
									<div className="flex-1">
										<Link
											className="group/title block focus:outline-none"
											params={{ slug: product.slug }}
											to="/products/$slug"
										>
											<h2 className="text-lg font-bold text-foreground group-hover/title:text-primary transition-colors">
												{product.name}
											</h2>
										</Link>

										{product.shortDescription ? (
											<p className="mt-1.5 text-xs text-muted-foreground line-clamp-2 leading-relaxed">
												{product.shortDescription}
											</p>
										) : null}

										<div className="mt-3 flex items-baseline gap-1.5">
											<span className="text-xs text-muted-foreground">
												À partir de
											</span>
											<span className="text-base font-extrabold text-foreground">
												{formatPrice(lowestPrice, defaultCurrency)}
											</span>
										</div>
									</div>

									{/* Variants List / Add to cart */}
									<div className="mt-4 border-t pt-3 space-y-2.5">
										{product.variants.map((variant) => {
											const isVariantOutOfStock = variant.availableStock <= 0;
											const wasJustAdded = addedVariantId === variant.id;
											const isInWishlist = wishlist.isInWishlist(
												product.id,
												variant.id,
											);

											return (
												<div
													className="flex items-center justify-between gap-2 text-xs"
													key={variant.id}
												>
													<div className="min-w-0 flex-1">
														<span className="font-medium text-foreground block truncate">
															{variant.packLabel}
														</span>
														<span className="text-muted-foreground">
															{formatPrice(
																variant.priceAmount,
																variant.currency,
															)}
														</span>
													</div>

													<div className="flex items-center gap-1.5">
														<Button
															className="h-8 px-3 text-xs flex items-center gap-1 font-semibold"
															disabled={isVariantOutOfStock || isInWishlist}
															onClick={() =>
																handleAddToWishlist(product, variant.id)
															}
															size="sm"
															type="button"
															variant="ghost"
															aria-label={
																isInWishlist
																	? "Déjà dans vos favoris"
																	: `Ajouter ${product.name} (${variant.packLabel}) aux favoris`
															}
														>
															<Heart
																className={`h-3.5 w-3.5 ${
																	isInWishlist
																		? "fill-current text-primary"
																		: "text-muted-foreground"
																}`}
																aria-hidden="true"
															/>
															{isInWishlist ? (
																<span className="text-primary">Favori</span>
															) : (
																<span>Favori</span>
															)}
														</Button>
														<Button
															className="h-8 px-3 text-xs flex items-center gap-1 font-semibold"
															disabled={isVariantOutOfStock}
															onClick={() =>
																handleAddToCart(product, variant.id)
															}
															size="sm"
															type="button"
														>
															{wasJustAdded ? (
																<>
																	<Check className="h-3.5 w-3.5 text-emerald-300" />
																	<span>Ajouté</span>
																</>
															) : isVariantOutOfStock ? (
																<span>Épuisé</span>
															) : (
																<span>Ajouter</span>
															)}
														</Button>
													</div>
												</div>
											);
										})}
									</div>

									{/* Link to detail page */}
									<div className="mt-4 border-t pt-3 text-center">
										<Link
											className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
											params={{ slug: product.slug }}
											to="/products/$slug"
										>
											<span>Fiche produit complète</span>
											<ArrowRight className="h-3 w-3" />
										</Link>
									</div>
								</div>
							</article>
						);
					})}
				</div>
			)}
		</main>
	);
}
