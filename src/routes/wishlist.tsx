import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	Heart,
	Package,
	Plus,
	ShoppingBag,
	Trash2,
} from "lucide-react";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import { getAuthContext } from "#/lib/auth.functions";
import { formatPrice, useCart } from "#/lib/cart";
import { useWishlist } from "#/lib/wishlist";

export const Route = createFileRoute("/wishlist")({
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/wishlist" } });
		}
		return authContext;
	},
	component: WishlistPage,
});

function WishlistPage() {
	const wishlist = useWishlist();
	const cart = useCart();
	const [removingId, setRemovingId] = useState<string | null>(null);
	const [movingToCartId, setMovingToCartId] = useState<string | null>(null);

	if (!wishlist.ready) {
		return (
			<main className="mx-auto max-w-4xl px-4 py-12">
				<p className="text-muted-foreground">Chargement de vos favoris…</p>
			</main>
		);
	}

	if (wishlist.items.length === 0) {
		return (
			<main className="mx-auto max-w-4xl px-4 py-16">
				<section className="rounded-2xl border bg-card p-12 text-center shadow-xs">
					<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-muted">
						<Heart className="h-8 w-8 text-muted-foreground/50" />
					</div>
					<h1 className="mt-4 text-2xl font-bold">Vos favoris sont vides</h1>
					<p className="mt-2 text-muted-foreground max-w-sm mx-auto">
						Ajoutez des produits à vos favoris pour les retrouver facilement
						plus tard.
					</p>
					<Link
						className="mt-6 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors"
						to="/shop"
					>
						<ArrowLeft className="h-4 w-4 mr-2" />
						Découvrir la boutique
					</Link>
				</section>
			</main>
		);
	}

	async function handleRemove(itemId: string) {
		setRemovingId(itemId);
		try {
			await wishlist.remove(itemId);
		} finally {
			setRemovingId(null);
		}
	}

	async function handleMoveToCart(itemId: string) {
		setMovingToCartId(itemId);
		try {
			const result = await wishlist.moveItemToCart(itemId);
			if (result) {
				// Optionally navigate to cart or show success
			}
		} finally {
			setMovingToCartId(null);
		}
	}

	return (
		<main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
			<div className="flex items-center justify-between mb-8">
				<div>
					<h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
						Mes favoris
					</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{wishlist.count} produit{wishlist.count > 1 ? "s" : ""} sauvegardé
						{wishlist.count > 1 ? "s" : ""}
					</p>
				</div>
				{wishlist.items.length > 0 && (
					<Button
						variant="ghost"
						size="sm"
						onClick={wishlist.clear}
						disabled={wishlist.items.length === 0}
					>
						<Trash2 className="h-4 w-4 mr-2" />
						Tout supprimer
					</Button>
				)}
			</div>

			<div className="space-y-4">
				{wishlist.items.map((item: (typeof wishlist.items)[0]) => {
					const variant = item.variantId
						? item.product.variants.find(
								(v: (typeof item.product.variants)[0]) =>
									v.id === item.variantId,
							)
						: item.product.variants[0];

					const isOutOfStock = (variant?.availableStock ?? 0) <= 0;
					const isRemoving = removingId === item.id;
					const isMoving = movingToCartId === item.id;
					const isInCart = cart.lines.some(
						(i) =>
							i.variantId === variant?.id ||
							(item.variantId && i.variantId === item.variantId),
					);

					return (
						<article
							key={item.id}
							className="flex flex-col sm:flex-row gap-4 rounded-2xl border bg-card shadow-xs overflow-hidden transition-shadow hover:shadow-sm"
						>
							{/* Product Image */}
							<Link
								className="relative flex-shrink-0 w-full sm:w-32 aspect-square sm:aspect-auto overflow-hidden bg-muted/40"
								params={{ slug: item.product.slug }}
								to="/products/$slug"
							>
								{item.product.primaryImage ? (
									<img
										alt={item.product.primaryImage.altText || item.product.name}
										className="h-full w-full object-cover object-center"
										src={`/images/${item.product.primaryImage.objectKey}`}
									/>
								) : (
									<div className="flex flex-col items-center justify-center h-full text-muted-foreground/60 p-4">
										<Package className="h-8 w-8" />
									</div>
								)}
								{isOutOfStock && (
									<div className="absolute inset-0 bg-black/40 flex items-center justify-center">
										<span className="rounded-full bg-destructive/90 px-2 py-1 text-xs font-semibold text-white">
											Épuisé
										</span>
									</div>
								)}
							</Link>

							{/* Product Info */}
							<div className="flex flex-1 flex-col p-4 sm:py-4">
								<div className="flex items-start justify-between gap-3">
									<div className="min-w-0 flex-1">
										{item.product.category && (
											<span className="inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary mb-1">
												{item.product.category.name}
											</span>
										)}
										<Link
											className="font-bold text-base text-foreground hover:text-primary transition-colors block truncate"
											params={{ slug: item.product.slug }}
											to="/products/$slug"
										>
											{item.product.name}
										</Link>
										{variant && (
											<p className="mt-1 text-sm text-muted-foreground">
												{variant.packLabel} · Réf: {variant.sku}
											</p>
										)}
									</div>
									<Button
										className="h-9 w-9 rounded-lg p-0 flex-shrink-0"
										variant="ghost"
										onClick={() => handleRemove(item.id)}
										disabled={isRemoving}
										aria-label="Retirer des favoris"
									>
										<Trash2 className="h-5 w-5 text-destructive" />
									</Button>
								</div>

								<div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
									{variant ? (
										<span className="text-lg font-extrabold text-foreground tabular-nums">
											{formatPrice(variant.priceAmount, variant.currency)}
										</span>
									) : null}

									<div className="flex items-center gap-2">
										<Button
											className="h-9 flex items-center gap-1.5"
											disabled={isOutOfStock || isMoving || isInCart}
											onClick={() => variant && handleMoveToCart(item.id)}
											size="sm"
										>
											{isMoving ? (
												<>
													<svg
														className="h-4 w-4 animate-spin"
														viewBox="0 0 24 24"
														aria-label="Chargement"
														role="img"
													>
														<circle
															className="opacity-25"
															cx="12"
															cy="12"
															r="10"
															stroke="currentColor"
															strokeWidth="4"
															fill="none"
														/>
														<path
															className="opacity-75"
															fill="currentColor"
															d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
														/>
													</svg>
													<span>Ajout…</span>
												</>
											) : isInCart ? (
												<>
													<Check className="h-4 w-4 text-emerald-500" />
													<span className="text-emerald-600">
														Dans le panier
													</span>
												</>
											) : (
												<>
													<Plus className="h-4 w-4" />
													<span>Au panier</span>
												</>
											)}
										</Button>
										<Button
											className="h-9 px-3"
											disabled={isOutOfStock}
											onClick={() =>
												variant &&
												cart.add({
													variantId: variant.id,
													productName: item.product.name,
													variantLabel: variant.packLabel,
													sku: variant.sku,
													unitPriceAmount: variant.priceAmount,
													currency: variant.currency,
													quantity: 1,
												})
											}
											size="sm"
										>
											<ShoppingBag className="h-4 w-4 mr-1" />
											Acheter
										</Button>
									</div>
								</div>
							</div>
						</article>
					);
				})}
			</div>
		</main>
	);
}
