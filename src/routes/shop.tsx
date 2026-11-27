import { createFileRoute, Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button";
import { formatPrice, useCart } from "#/lib/cart";
import { listStorefrontProductsFn } from "#/lib/catalog.functions";

export const Route = createFileRoute("/shop")({
	loader: () => listStorefrontProductsFn(),
	component: ShopPage,
});

function ShopPage() {
	const products = Route.useLoaderData();
	const cart = useCart();

	return (
		<main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Boutique</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						Produits disponibles
					</h1>
					<p className="mt-2 text-muted-foreground">
						Ajoutez des articles à votre panier, puis passez au paiement.
					</p>
				</div>
				<Link
					className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
					to="/checkout"
				>
					Panier
					{cart.ready && cart.count > 0 ? (
						<span className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-xs">
							{cart.count}
						</span>
					) : null}
				</Link>
			</div>

			{products.length === 0 ? (
				<section className="mt-10 rounded-xl border bg-card p-10 text-center">
					<h2 className="font-semibold">Aucun produit disponible</h2>
					<p className="mt-2 text-sm text-muted-foreground">
						Revenez plus tard, la boutique prépare son catalogue.
					</p>
				</section>
			) : (
				<div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
					{products.map((product) => (
						<article
							className="flex flex-col rounded-xl border bg-card p-5 shadow-sm"
							key={product.id}
						>
							<div className="flex items-start justify-between gap-2">
								<Link
									className="group focus:outline-none"
									params={{ slug: product.slug }}
									to="/products/$slug"
								>
									<h2 className="text-lg font-semibold group-hover:text-primary transition-colors">
										{product.name}
									</h2>
								</Link>
								<Link
									className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
									params={{ slug: product.slug }}
									to="/products/$slug"
								>
									Détails →
								</Link>
							</div>
							{product.shortDescription ? (
								<p className="mt-2 text-sm text-muted-foreground">
									{product.shortDescription}
								</p>
							) : null}
							<ul className="mt-4 space-y-3">
								{product.variants.map((variant) => (
									<li
										className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 first:border-t-0 first:pt-0"
										key={variant.id}
									>
										<div className="min-w-0">
											<p className="text-sm font-medium">{variant.packLabel}</p>
											<p className="text-sm text-muted-foreground">
												{formatPrice(variant.priceAmount, variant.currency)}
											</p>
										</div>
										<Button
											onClick={() =>
												cart.add({
													variantId: variant.id,
													productName: product.name,
													variantLabel: variant.packLabel,
													sku: variant.sku,
													unitPriceAmount: variant.priceAmount,
													currency: variant.currency,
													quantity: 1,
												})
											}
											size="sm"
											type="button"
										>
											Ajouter
										</Button>
									</li>
								))}
							</ul>
						</article>
					))}
				</div>
			)}
		</main>
	);
}
