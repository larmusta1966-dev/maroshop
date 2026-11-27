import { createFileRoute, Link } from "@tanstack/react-router";
import {
	AlertTriangle,
	ArrowLeft,
	Check,
	CheckCircle2,
	MapPin,
	Minus,
	Package,
	Plus,
	ShieldCheck,
	ShoppingBag,
	Sparkles,
	Truck,
} from "lucide-react";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import { formatPrice, MAX_CART_QUANTITY, useCart } from "#/lib/cart";
import { getProductDetailBySlugFn } from "#/lib/catalog.functions";
import type {
	RelatedProductSummary,
	StorefrontProductDetail,
} from "#/lib/catalog.server";

export const Route = createFileRoute("/products/$slug")({
	loader: ({ params }) =>
		getProductDetailBySlugFn({ data: { slug: params.slug } }),
	component: ProductDetailPage,
});

function ProductNotFound() {
	return (
		<main className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
			<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-muted">
				<AlertTriangle className="h-8 w-8 text-muted-foreground" />
			</div>
			<h1 className="mt-4 text-2xl font-bold tracking-tight">
				Produit non trouvé
			</h1>
			<p className="mt-2 text-muted-foreground">
				Le produit que vous recherchez n'est plus disponible ou l'adresse est
				incorrecte.
			</p>
			<div className="mt-6">
				<Link
					className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
					to="/shop"
				>
					<ArrowLeft className="h-4 w-4" />
					Retour à la boutique
				</Link>
			</div>
		</main>
	);
}

function ProductDetailView({ product }: { product: StorefrontProductDetail }) {
	const cart = useCart();

	// Choose initial variant: first in-stock variant, or first variant available
	const firstInStock =
		product.variants.find((v) => v.availableStock > 0) ?? product.variants[0];
	const [selectedVariantId, setSelectedVariantId] = useState<string>(
		firstInStock?.id ?? "",
	);
	const [quantity, setQuantity] = useState<number>(1);
	const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
	const [justAdded, setJustAdded] = useState<boolean>(false);
	const [addedRelatedId, setAddedRelatedId] = useState<string | null>(null);

	const selectedVariant =
		product.variants.find((v) => v.id === selectedVariantId) ??
		product.variants[0];
	const availableStock = selectedVariant?.availableStock ?? 0;
	const isOutOfStock = availableStock <= 0;
	const maxAllowed = Math.min(
		availableStock > 0 ? availableStock : 1,
		MAX_CART_QUANTITY,
	);

	function handleVariantChange(variantId: string) {
		setSelectedVariantId(variantId);
		setQuantity(1);
		setJustAdded(false);
	}

	function handleAddToCart() {
		if (!selectedVariant || isOutOfStock) return;

		cart.add({
			variantId: selectedVariant.id,
			productName: product.name,
			variantLabel: selectedVariant.packLabel,
			sku: selectedVariant.sku,
			unitPriceAmount: selectedVariant.priceAmount,
			currency: selectedVariant.currency,
			quantity,
		});

		setJustAdded(true);
		setTimeout(() => setJustAdded(false), 4000);
	}

	function handleAddRelated(item: RelatedProductSummary) {
		if (!item.hasStock) return;
		cart.add({
			variantId: item.defaultVariantId,
			productName: item.name,
			variantLabel: item.defaultVariantLabel,
			sku: item.defaultVariantSku,
			unitPriceAmount: item.defaultVariantPriceAmount,
			currency: item.currency,
			quantity: 1,
		});
		setAddedRelatedId(item.id);
		setTimeout(() => setAddedRelatedId(null), 2500);
	}

	const activeImage = product.images[activeImageIndex];

	return (
		<main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
			{/* Breadcrumbs & Cart Status */}
			<div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
				<nav
					aria-label="Fil d'Ariane"
					className="flex items-center gap-2 text-sm text-muted-foreground"
				>
					<Link className="hover:text-foreground hover:underline" to="/">
						Accueil
					</Link>
					<span>/</span>
					<Link className="hover:text-foreground hover:underline" to="/shop">
						Boutique
					</Link>
					{product.category ? (
						<>
							<span>/</span>
							<span className="text-muted-foreground">
								{product.category.name}
							</span>
						</>
					) : null}
					<span>/</span>
					<span className="font-medium text-foreground truncate max-w-[200px] sm:max-w-none">
						{product.name}
					</span>
				</nav>

				<Link
					className="inline-flex h-9 items-center gap-2 rounded-md bg-secondary px-3 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
					to="/checkout"
				>
					<ShoppingBag className="h-4 w-4" />
					<span>Panier</span>
					{cart.ready && cart.count > 0 ? (
						<span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground font-semibold">
							{cart.count}
						</span>
					) : null}
				</Link>
			</div>

			{/* Main Product Layout */}
			<div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-12">
				{/* Left: Gallery / Images */}
				<div className="flex flex-col gap-4">
					<div className="relative aspect-square w-full overflow-hidden rounded-2xl border bg-muted/30 shadow-sm flex items-center justify-center">
						{activeImage ? (
							<img
								alt={activeImage.altText || product.name}
								className="h-full w-full object-cover object-center"
								src={`/images/${activeImage.objectKey}`}
							/>
						) : (
							<div className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
								<Package className="h-20 w-20 text-muted-foreground/40 mb-3" />
								<span className="text-sm font-medium">
									Spécialité Terroir Marocain
								</span>
								<span className="text-xs text-muted-foreground/70 mt-1">
									Photo non contractuelle
								</span>
							</div>
						)}
						{isOutOfStock ? (
							<div className="absolute top-4 right-4 rounded-full bg-destructive/90 px-3 py-1 text-xs font-semibold text-destructive-foreground shadow">
								Rupture de stock
							</div>
						) : availableStock <= 5 ? (
							<div className="absolute top-4 right-4 rounded-full bg-amber-500/90 px-3 py-1 text-xs font-semibold text-white shadow">
								Plus que {availableStock} en stock
							</div>
						) : null}
					</div>

					{/* Thumbnail row if multiple images */}
					{product.images.length > 1 ? (
						<div className="flex gap-3 overflow-x-auto pb-2">
							{product.images.map((img, idx) => (
								<button
									className={`relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
										idx === activeImageIndex
											? "border-primary ring-2 ring-primary/20"
											: "border-border hover:border-primary/50"
									}`}
									key={img.id}
									onClick={() => setActiveImageIndex(idx)}
									type="button"
								>
									<img
										alt={img.altText || `Aperçu ${idx + 1}`}
										className="h-full w-full object-cover"
										src={`/images/${img.objectKey}`}
									/>
								</button>
							))}
						</div>
					) : null}
				</div>

				{/* Right: Info, Variants, Add to cart */}
				<div className="flex flex-col">
					{/* Category & Origin Tags */}
					<div className="flex flex-wrap items-center gap-2">
						{product.category ? (
							<span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-0.5 text-xs font-semibold text-primary">
								{product.category.name}
							</span>
						) : null}
						{product.countryOfOrigin ? (
							<span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
								<MapPin className="h-3 w-3" />
								{product.countryOfOrigin}
								{product.originRegion ? ` (${product.originRegion})` : ""}
							</span>
						) : null}
					</div>

					{/* Title & Tagline */}
					<h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
						{product.name}
					</h1>

					{product.shortDescription ? (
						<p className="mt-2 text-base text-muted-foreground leading-relaxed">
							{product.shortDescription}
						</p>
					) : null}

					{/* Price Display */}
					{selectedVariant ? (
						<div className="mt-4 flex items-baseline gap-3">
							<span className="text-3xl font-extrabold tracking-tight text-foreground">
								{formatPrice(
									selectedVariant.priceAmount,
									selectedVariant.currency,
								)}
							</span>
							<span className="text-sm text-muted-foreground">
								TTC / {selectedVariant.packLabel}
							</span>
						</div>
					) : null}

					{/* Variant Picker */}
					<div className="mt-6 border-t pt-6">
						<label
							className="block text-sm font-semibold text-foreground mb-3"
							htmlFor="variant-selector"
						>
							Sélectionnez le format
						</label>
						<div className="grid gap-2.5 sm:grid-cols-2" id="variant-selector">
							{product.variants.map((v) => {
								const isSelected = v.id === selectedVariantId;
								const variantStock = v.availableStock;
								const outOfStock = variantStock <= 0;

								return (
									<button
										className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
											isSelected
												? "border-primary bg-primary/5 ring-2 ring-primary"
												: "border-border hover:border-primary/40 bg-card"
										} ${outOfStock ? "opacity-60" : ""}`}
										key={v.id}
										onClick={() => handleVariantChange(v.id)}
										type="button"
									>
										<div className="flex items-center justify-between w-full">
											<span className="font-medium text-sm text-foreground">
												{v.packLabel}
											</span>
											<span className="font-bold text-sm text-foreground">
												{formatPrice(v.priceAmount, v.currency)}
											</span>
										</div>

										<div className="mt-2 flex items-center justify-between text-xs w-full">
											<span className="text-muted-foreground">
												Réf: {v.sku}
											</span>
											{variantStock > 5 ? (
												<span className="text-emerald-600 font-medium flex items-center gap-1">
													<span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
													En stock
												</span>
											) : variantStock > 0 ? (
												<span className="text-amber-600 font-medium flex items-center gap-1">
													<span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
													{variantStock} restant{variantStock > 1 ? "s" : ""}
												</span>
											) : (
												<span className="text-destructive font-medium flex items-center gap-1">
													<span className="h-1.5 w-1.5 rounded-full bg-destructive" />
													Épuisé
												</span>
											)}
										</div>
									</button>
								);
							})}
						</div>
					</div>

					{/* Quantity & Add to Cart Section */}
					<div className="mt-6 border-t pt-6 space-y-4">
						<div className="flex items-center gap-4">
							<span className="text-sm font-semibold text-foreground">
								Quantité :
							</span>
							<div className="flex items-center rounded-lg border bg-background">
								<Button
									aria-label="Diminuer la quantité"
									className="h-9 w-9 rounded-r-none"
									disabled={quantity <= 1 || isOutOfStock}
									onClick={() => setQuantity((q) => Math.max(1, q - 1))}
									size="icon"
									type="button"
									variant="ghost"
								>
									<Minus className="h-4 w-4" />
								</Button>
								<span className="w-12 text-center text-sm font-bold">
									{quantity}
								</span>
								<Button
									aria-label="Augmenter la quantité"
									className="h-9 w-9 rounded-l-none"
									disabled={quantity >= maxAllowed || isOutOfStock}
									onClick={() =>
										setQuantity((q) => Math.min(maxAllowed, q + 1))
									}
									size="icon"
									type="button"
									variant="ghost"
								>
									<Plus className="h-4 w-4" />
								</Button>
							</div>
							{!isOutOfStock ? (
								<span className="text-xs text-muted-foreground">
									(Max : {maxAllowed} unité{maxAllowed > 1 ? "s" : ""})
								</span>
							) : null}
						</div>

						{/* Primary Action Button */}
						<div className="flex flex-col gap-2 pt-2">
							<Button
								className="w-full h-12 text-base font-semibold shadow-md flex items-center justify-center gap-2"
								disabled={isOutOfStock}
								onClick={handleAddToCart}
								size="lg"
								type="button"
							>
								{isOutOfStock ? (
									<span>Produit actuellement indisponible</span>
								) : justAdded ? (
									<>
										<Check className="h-5 w-5" />
										<span>Ajouté au panier !</span>
									</>
								) : (
									<>
										<ShoppingBag className="h-5 w-5" />
										<span>
											Ajouter au panier •{" "}
											{selectedVariant
												? formatPrice(
														selectedVariant.priceAmount * quantity,
														selectedVariant.currency,
													)
												: ""}
										</span>
									</>
								)}
							</Button>

							{justAdded ? (
								<div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
									<div className="flex items-center gap-2">
										<CheckCircle2 className="h-4 w-4 text-emerald-600" />
										<span>
											<strong>
												{quantity} × {selectedVariant?.packLabel}
											</strong>{" "}
											ajouté(s).
										</span>
									</div>
									<Link
										className="font-semibold underline hover:text-emerald-950"
										to="/checkout"
									>
										Finaliser la commande →
									</Link>
								</div>
							) : null}
						</div>

						{/* Trust Badges */}
						<div className="grid grid-cols-2 gap-3 pt-4 text-xs text-muted-foreground border-t">
							<div className="flex items-center gap-2">
								<ShieldCheck className="h-4 w-4 text-primary" />
								<span>Authenticité certifiée Maroc</span>
							</div>
							<div className="flex items-center gap-2">
								<Truck className="h-4 w-4 text-primary" />
								<span>Expédition soignée & traçable</span>
							</div>
							<div className="flex items-center gap-2">
								<Sparkles className="h-4 w-4 text-primary" />
								<span>Gestion FEFO garantie fraîcheur</span>
							</div>
							<div className="flex items-center gap-2">
								<Package className="h-4 w-4 text-primary" />
								<span>Emballage protecteur alimentaire</span>
							</div>
						</div>
					</div>
				</div>
			</div>

			{/* Detailed Product Specifications */}
			<section className="mt-14 border-t pt-10">
				<h2 className="text-xl font-bold tracking-tight mb-6">
					Fiche technique & Conseils
				</h2>

				<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
					{product.description ? (
						<div className="rounded-xl border bg-card p-5">
							<h3 className="font-semibold text-foreground mb-2">
								Description
							</h3>
							<p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
								{product.description}
							</p>
						</div>
					) : null}

					{product.ingredients ? (
						<div className="rounded-xl border bg-card p-5">
							<h3 className="font-semibold text-foreground mb-2">
								Ingrédients
							</h3>
							<p className="text-sm text-muted-foreground leading-relaxed">
								{product.ingredients}
							</p>
							{product.allergens ? (
								<div className="mt-3 border-t pt-2">
									<span className="font-semibold text-xs text-destructive">
										Allergènes :{" "}
									</span>
									<span className="text-xs text-muted-foreground">
										{product.allergens}
									</span>
								</div>
							) : null}
						</div>
					) : null}

					{product.storageInstructions ? (
						<div className="rounded-xl border bg-card p-5">
							<h3 className="font-semibold text-foreground mb-2">
								Conseils de conservation
							</h3>
							<p className="text-sm text-muted-foreground leading-relaxed">
								{product.storageInstructions}
							</p>
						</div>
					) : null}

					{selectedVariant?.netWeightGrams ||
					selectedVariant?.shippingWeightGrams ? (
						<div className="rounded-xl border bg-card p-5">
							<h3 className="font-semibold text-foreground mb-2">
								Poids & Dimensions ({selectedVariant.packLabel})
							</h3>
							<dl className="space-y-1.5 text-sm text-muted-foreground">
								{selectedVariant.netWeightGrams ? (
									<div className="flex justify-between">
										<dt>Poids net :</dt>
										<dd className="font-medium text-foreground">
											{selectedVariant.netWeightGrams} g
										</dd>
									</div>
								) : null}
								{selectedVariant.shippingWeightGrams ? (
									<div className="flex justify-between">
										<dt>Poids avec emballage :</dt>
										<dd className="font-medium text-foreground">
											{selectedVariant.shippingWeightGrams} g
										</dd>
									</div>
								) : null}
								{selectedVariant.barcode ? (
									<div className="flex justify-between">
										<dt>Code-barres EAN :</dt>
										<dd className="font-medium text-foreground">
											{selectedVariant.barcode}
										</dd>
									</div>
								) : null}
							</dl>
						</div>
					) : null}
				</div>
			</section>

			{/* Related Products Section */}
			{product.relatedProducts.length > 0 ? (
				<section className="mt-16 border-t pt-10">
					<div className="flex flex-wrap items-end justify-between gap-4 mb-6">
						<div>
							<h2 className="text-xl font-bold tracking-tight sm:text-2xl">
								Vous aimerez aussi
							</h2>
							<p className="text-sm text-muted-foreground mt-1">
								{product.category
									? `Autres spécialités dans la catégorie ${product.category.name}`
									: "Sélection de nos meilleures spécialités du terroir"}
							</p>
						</div>
						{product.category ? (
							<Link
								className="text-xs font-semibold text-primary hover:underline"
								search={{ category: product.category.slug }}
								to="/shop"
							>
								Voir toute la catégorie →
							</Link>
						) : null}
					</div>

					<div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
						{product.relatedProducts.map((rel) => {
							const wasAdded = addedRelatedId === rel.id;

							return (
								<article
									className="flex flex-col justify-between rounded-xl border bg-card shadow-xs hover:shadow-sm transition-shadow overflow-hidden group"
									key={rel.id}
								>
									<Link
										className="relative aspect-square w-full bg-muted/40 overflow-hidden flex items-center justify-center border-b"
										params={{ slug: rel.slug }}
										to="/products/$slug"
									>
										{rel.primaryImage ? (
											<img
												alt={rel.primaryImage.altText || rel.name}
												className="h-full w-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
												src={`/images/${rel.primaryImage.objectKey}`}
											/>
										) : (
											<div className="flex flex-col items-center justify-center text-muted-foreground/60 p-4">
												<Package className="h-10 w-10 mb-1" />
												<span className="text-[11px] font-medium">Terroir</span>
											</div>
										)}

										<div className="absolute top-2 right-2">
											{rel.hasStock ? (
												<span className="rounded-full bg-emerald-600/90 backdrop-blur-xs px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
													En stock
												</span>
											) : (
												<span className="rounded-full bg-destructive/90 backdrop-blur-xs px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
													Épuisé
												</span>
											)}
										</div>
									</Link>

									<div className="flex flex-1 flex-col p-4">
										<div className="flex-1">
											{rel.categoryName ? (
												<span className="text-[11px] font-semibold text-primary block truncate mb-1">
													{rel.categoryName}
												</span>
											) : null}
											<Link
												className="font-bold text-sm text-foreground hover:text-primary transition-colors block line-clamp-1"
												params={{ slug: rel.slug }}
												to="/products/$slug"
											>
												{rel.name}
											</Link>
											{rel.shortDescription ? (
												<p className="mt-1 text-xs text-muted-foreground line-clamp-2">
													{rel.shortDescription}
												</p>
											) : null}
										</div>

										<div className="mt-4 border-t pt-3 flex items-center justify-between gap-2">
											<span className="text-sm font-extrabold text-foreground tabular-nums">
												{formatPrice(rel.startingPriceAmount, rel.currency)}
											</span>
											<Button
												className="h-8 px-2.5 text-xs font-semibold"
												disabled={!rel.hasStock}
												onClick={() => handleAddRelated(rel)}
												size="sm"
												type="button"
											>
												{wasAdded ? (
													<span className="flex items-center gap-1">
														<Check className="h-3.5 w-3.5 text-emerald-300" />
														Ajouté
													</span>
												) : !rel.hasStock ? (
													"Épuisé"
												) : (
													"Ajouter"
												)}
											</Button>
										</div>
									</div>
								</article>
							);
						})}
					</div>
				</section>
			) : null}
		</main>
	);
}

function ProductDetailPage() {
	const product = Route.useLoaderData();

	if (!product) {
		return <ProductNotFound />;
	}

	return <ProductDetailView product={product} />;
}
