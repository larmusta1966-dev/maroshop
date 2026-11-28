import { createFileRoute, Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Check,
	Leaf,
	Package,
	ShieldCheck,
	Sparkles,
	Truck,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "#/components/ui/button";
import { formatPrice, useCart } from "#/lib/cart";
import { listStorefrontProductsFn } from "#/lib/catalog.functions";
import type { StorefrontProduct } from "#/lib/catalog.server";

export const Route = createFileRoute("/")({
	loader: () => listStorefrontProductsFn(),
	component: HomePage,
});

const TRUST_HIGHLIGHTS = [
	{
		icon: Leaf,
		title: "Terroir authentique",
		description:
			"Huiles pressées à froid, safran de Taliouine, miels et épices sélectionnés auprès de producteurs marocains.",
	},
	{
		icon: ShieldCheck,
		title: "Fraîcheur & traçabilité par lot",
		description:
			"Chaque lot est suivi par date de durabilité minimale (FEFO) pour garantir une fraîcheur optimale.",
	},
	{
		icon: Truck,
		title: "Commande & paiement sécurisés",
		description:
			"Réservation instantanée du stock, paiement sécurisé par carte et suivi de livraison depuis votre espace.",
	},
] as const;

function HomePage() {
	const products = Route.useLoaderData();
	const cart = useCart();
	const [addedProductId, setAddedProductId] = useState<string | null>(null);

	const categories = useMemo(() => {
		const map = new Map<
			string,
			{ id: number; name: string; slug: string; count: number }
		>();
		for (const product of products) {
			if (!product.category) continue;
			const current = map.get(product.category.slug) ?? {
				...product.category,
				count: 0,
			};
			current.count += 1;
			map.set(product.category.slug, current);
		}
		return Array.from(map.values()).sort((a, b) =>
			a.name.localeCompare(b.name, "fr"),
		);
	}, [products]);

	const featuredProducts = useMemo(() => {
		const inStock = products.filter((p) =>
			p.variants.some((v) => v.availableStock > 0),
		);
		const outOfStock = products.filter((p) =>
			p.variants.every((v) => v.availableStock <= 0),
		);
		return [...inStock, ...outOfStock].slice(0, 6);
	}, [products]);

	function handleQuickAdd(product: StorefrontProduct) {
		const firstInStock = product.variants.find((v) => v.availableStock > 0);
		if (!firstInStock) return;

		cart.add({
			variantId: firstInStock.id,
			productName: product.name,
			variantLabel: firstInStock.packLabel,
			sku: firstInStock.sku,
			unitPriceAmount: firstInStock.priceAmount,
			currency: firstInStock.currency,
			quantity: 1,
		});

		setAddedProductId(product.id);
		setTimeout(() => setAddedProductId(null), 2000);
	}

	return (
		<main>
			{/* Hero */}
			<section className="border-b bg-gradient-to-b from-muted/50 to-background">
				<div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
					<div className="max-w-2xl">
						<p className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-semibold tracking-wide text-primary uppercase shadow-2xs">
							<Sparkles className="h-3.5 w-3.5" />
							Épicerie fine &amp; terroir marocain
						</p>
						<h1 className="mt-4 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
							Les saveurs authentiques du Maroc, livrées chez vous
						</h1>
						<p className="mt-4 text-base text-muted-foreground sm:text-lg leading-relaxed">
							Huiles d&apos;olive et d&apos;argan artisanales, épices rares,
							miels de montagne et gourmandises du terroir — sélectionnés en
							petits lots avec une traçabilité rigoureuse.
						</p>
						<div className="mt-8 flex flex-wrap items-center gap-3">
							<Button asChild size="lg">
								<Link to="/shop">
									Découvrir la boutique
									<ArrowRight className="ml-2 h-4 w-4" />
								</Link>
							</Button>
							<Button asChild size="lg" variant="outline">
								<Link to="/contact">Nous contacter</Link>
							</Button>
						</div>
					</div>
				</div>
			</section>

			{/* Trust Highlights */}
			<section className="border-b bg-background">
				<div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-3 sm:px-6">
					{TRUST_HIGHLIGHTS.map((item) => {
						const Icon = item.icon;
						return (
							<div
								className="flex items-start gap-3.5 rounded-2xl border bg-card p-5 shadow-2xs"
								key={item.title}
							>
								<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
									<Icon className="h-5 w-5" />
								</div>
								<div>
									<h2 className="text-sm font-bold text-foreground">
										{item.title}
									</h2>
									<p className="mt-1 text-xs text-muted-foreground leading-relaxed">
										{item.description}
									</p>
								</div>
							</div>
						);
					})}
				</div>
			</section>

			{/* Categories */}
			{categories.length > 0 ? (
				<section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
					<div className="flex items-end justify-between gap-4">
						<div>
							<p className="text-xs font-semibold uppercase tracking-wide text-primary">
								Rayons
							</p>
							<h2 className="mt-1 text-2xl font-bold tracking-tight">
								Explorer par catégorie
							</h2>
						</div>
						<Link
							className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
							to="/shop"
						>
							Tout voir
							<ArrowRight className="h-4 w-4" />
						</Link>
					</div>

					<div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						{categories.map((cat) => (
							<Link
								className="group flex items-center justify-between rounded-xl border bg-card px-4 py-3.5 shadow-2xs hover:border-primary/40 hover:shadow-sm transition-all"
								key={cat.id}
								search={{ category: cat.slug }}
								to="/shop"
							>
								<div>
									<p className="font-semibold text-foreground group-hover:text-primary transition-colors">
										{cat.name}
									</p>
									<p className="text-xs text-muted-foreground">
										{cat.count} {cat.count > 1 ? "produits" : "produit"}
									</p>
								</div>
								<ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-primary transition-all" />
							</Link>
						))}
					</div>
				</section>
			) : null}

			{/* Featured Products */}
			<section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
				<div className="flex items-end justify-between gap-4">
					<div>
						<p className="text-xs font-semibold uppercase tracking-wide text-primary">
							Sélection du moment
						</p>
						<h2 className="mt-1 text-2xl font-bold tracking-tight">
							Nos produits phares
						</h2>
					</div>
					<Link
						className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
						to="/shop"
					>
						Voir le catalogue
						<ArrowRight className="h-4 w-4" />
					</Link>
				</div>

				{featuredProducts.length === 0 ? (
					<div className="mt-6 rounded-2xl border border-dashed bg-muted/20 p-10 text-center">
						<Package className="mx-auto h-10 w-10 text-muted-foreground/60" />
						<p className="mt-3 text-base font-semibold text-foreground">
							Notre catalogue est en cours de préparation
						</p>
						<p className="mt-1 text-sm text-muted-foreground">
							Visitez la boutique ou contactez-nous pour connaître les prochains
							arrivages.
						</p>
						<div className="mt-5">
							<Button asChild size="sm" variant="outline">
								<Link to="/shop">Accéder à la boutique</Link>
							</Button>
						</div>
					</div>
				) : (
					<div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
						{featuredProducts.map((product) => {
							const firstInStock = product.variants.find(
								(v) => v.availableStock > 0,
							);
							const hasStock = Boolean(firstInStock);
							const lowestPrice = Math.min(
								...product.variants.map((v) => v.priceAmount),
							);
							const defaultCurrency = product.variants[0]?.currency ?? "JPY";
							const wasJustAdded = addedProductId === product.id;

							return (
								<article
									className="group flex flex-col justify-between overflow-hidden rounded-2xl border bg-card shadow-sm hover:shadow-md transition-shadow"
									key={product.id}
								>
									<Link
										className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b bg-muted/40"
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
											<div className="flex flex-col items-center justify-center p-4 text-muted-foreground/60">
												<Package className="mb-1 h-12 w-12" />
												<span className="text-xs font-medium">
													Terroir Maroc
												</span>
											</div>
										)}

										{product.category ? (
											<span className="absolute top-3 left-3 rounded-full bg-background/90 px-2.5 py-0.5 text-[11px] font-semibold text-primary shadow-xs backdrop-blur-xs">
												{product.category.name}
											</span>
										) : null}

										<span
											className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs backdrop-blur-xs ${
												hasStock ? "bg-emerald-600/90" : "bg-destructive/90"
											}`}
										>
											{hasStock ? "En stock" : "Épuisé"}
										</span>
									</Link>

									<div className="flex flex-1 flex-col justify-between p-5">
										<div>
											<Link
												className="block focus:outline-none"
												params={{ slug: product.slug }}
												to="/products/$slug"
											>
												<h3 className="text-lg font-bold text-foreground hover:text-primary transition-colors">
													{product.name}
												</h3>
											</Link>
											{product.shortDescription ? (
												<p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
													{product.shortDescription}
												</p>
											) : null}
										</div>

										<div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
											<div>
												<span className="block text-[11px] text-muted-foreground">
													À partir de
												</span>
												<span className="text-base font-extrabold text-foreground">
													{formatPrice(lowestPrice, defaultCurrency)}
												</span>
											</div>

											{firstInStock ? (
												<Button
													onClick={() => handleQuickAdd(product)}
													size="sm"
													type="button"
													variant={wasJustAdded ? "secondary" : "default"}
												>
													{wasJustAdded ? (
														<>
															<Check className="mr-1.5 h-3.5 w-3.5" />
															Ajouté
														</>
													) : (
														"Ajouter"
													)}
												</Button>
											) : (
												<Button asChild size="sm" variant="outline">
													<Link
														params={{ slug: product.slug }}
														to="/products/$slug"
													>
														Voir
													</Link>
												</Button>
											)}
										</div>
									</div>
								</article>
							);
						})}
					</div>
				)}
			</section>

			{/* Editorial / Brand Story */}
			<section className="border-t bg-muted/30">
				<div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center">
					<div>
						<p className="text-xs font-semibold uppercase tracking-wide text-primary">
							Notre savoir-faire
						</p>
						<h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
							Du producteur à votre table, en toute transparence
						</h2>
						<p className="mt-4 text-sm text-muted-foreground leading-relaxed sm:text-base">
							Nous travaillons en direct avec des coopératives et domaines
							familiaux au Maroc — de Meknès à Taliouine — pour sourcer des
							récoltes en petites séries. Chaque arrivage est enregistré par lot
							avec sa date de durabilité minimale afin de préserver arômes et
							qualité nutritionnelle.
						</p>
						<div className="mt-6 flex flex-wrap gap-3">
							<Button asChild variant="default">
								<Link to="/shop">
									Explorer tout le catalogue
									<ArrowRight className="ml-2 h-4 w-4" />
								</Link>
							</Button>
							<Button asChild variant="outline">
								<Link to="/account">Suivre mes commandes</Link>
							</Button>
						</div>
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<div className="rounded-2xl border bg-card p-5 shadow-2xs">
							<p className="text-2xl font-extrabold text-primary">FEFO</p>
							<p className="mt-1 text-sm font-semibold text-foreground">
								Rotation stricte des lots
							</p>
							<p className="mt-1 text-xs text-muted-foreground leading-relaxed">
								Les lots les plus proches de leur récolte ou DDM optimale sont
								priorisés à chaque préparation de commande.
							</p>
						</div>
						<div className="rounded-2xl border bg-card p-5 shadow-2xs">
							<p className="text-2xl font-extrabold text-primary">100%</p>
							<p className="mt-1 text-sm font-semibold text-foreground">
								Origine contrôlée
							</p>
							<p className="mt-1 text-xs text-muted-foreground leading-relaxed">
								Sélection rigoureuse d&apos;huiles vierges, d&apos;épices pures
								et de spécialités artisanales sans intermédiaires superflus.
							</p>
						</div>
					</div>
				</div>
			</section>
		</main>
	);
}
