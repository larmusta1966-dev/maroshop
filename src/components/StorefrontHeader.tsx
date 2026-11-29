import { Link } from "@tanstack/react-router";
import { Heart, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";

import { MarocShopLogo } from "#/components/MarocShopLogo";
import { Button } from "#/components/ui/button";
import { formatPrice, MAX_CART_QUANTITY, useCart } from "#/lib/cart";
import {
	calculateShippingAmount,
	getAmountToFreeShipping,
} from "#/lib/shipping";

export function StorefrontHeader() {
	const cart = useCart();
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOpen(false);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open]);

	const currency = cart.lines[0]?.currency ?? "JPY";

	return (
		<>
			<header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-xs">
				<div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
					<div className="flex items-center gap-6">
						<Link
							aria-label="MarocShop"
							className="inline-flex items-center transition-opacity hover:opacity-85"
							to="/"
						>
							<MarocShopLogo className="h-8 w-auto" />
						</Link>
						<nav
							aria-label="Navigation principale"
							className="hidden sm:flex items-center gap-5 text-sm font-medium text-muted-foreground"
						>
							<Link
								className="hover:text-foreground transition-colors"
								to="/shop"
							>
								Boutique
							</Link>
							<Link
								className="hover:text-foreground transition-colors"
								to="/wishlist"
							>
								Favoris
							</Link>
							<Link
								className="hover:text-foreground transition-colors"
								to="/account"
							>
								Mon compte
							</Link>
							<Link
								className="hover:text-foreground transition-colors"
								to="/contact"
							>
								Contact
							</Link>
						</nav>
					</div>

					<div className="flex items-center gap-3">
						<Link
							className="sm:hidden text-xs font-medium text-muted-foreground hover:text-foreground"
							to="/shop"
						>
							Boutique
						</Link>
						<Link
							aria-label="Mes favoris"
							className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-card text-muted-foreground shadow-xs hover:bg-accent hover:text-foreground transition-colors sm:hidden"
							to="/wishlist"
						>
							<Heart className="h-4 w-4" />
						</Link>
						<button
							aria-label="Ouvrir le panier"
							className="inline-flex h-9 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-semibold text-foreground shadow-xs hover:bg-accent transition-colors"
							onClick={() => setOpen(true)}
							type="button"
						>
							<ShoppingBag className="h-4 w-4" />
							<span>Panier</span>
							{cart.ready && cart.count > 0 ? (
								<span
									className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground tabular-nums"
									data-testid="header-cart-count"
								>
									{cart.count}
								</span>
							) : null}
						</button>
					</div>
				</div>
			</header>

			{open ? (
				<div className="fixed inset-0 z-50 flex justify-end">
					<div
						aria-hidden="true"
						className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
						onClick={() => setOpen(false)}
					/>
					<aside
						aria-label="Panier"
						aria-modal="true"
						className="relative z-10 flex h-full w-full max-w-md flex-col bg-background shadow-2xl border-l"
						role="dialog"
					>
						<div className="flex items-center justify-between border-b px-5 py-4">
							<div className="flex items-center gap-2">
								<ShoppingBag className="h-5 w-5 text-primary" />
								<h2 className="text-base font-bold">
									Votre panier ({cart.count})
								</h2>
							</div>
							<button
								aria-label="Fermer le panier"
								className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
								onClick={() => setOpen(false)}
								type="button"
							>
								<X className="h-5 w-5" />
							</button>
						</div>

						{cart.lines.length === 0 ? (
							<div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
								<div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted mb-4">
									<ShoppingBag className="h-7 w-7 text-muted-foreground" />
								</div>
								<p className="font-semibold text-foreground">
									Votre panier est vide
								</p>
								<p className="mt-1 text-sm text-muted-foreground">
									Ajoutez des produits du terroir pour commencer votre commande.
								</p>
								<Link
									className="mt-5 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
									onClick={() => setOpen(false)}
									to="/shop"
								>
									Découvrir la boutique
								</Link>
							</div>
						) : (
							<>
								<ul className="flex-1 divide-y overflow-y-auto px-5">
									{cart.lines.map((line) => (
										<li
											className="py-4 flex flex-col gap-2"
											key={line.variantId}
										>
											<div className="flex items-start justify-between gap-3">
												<div className="min-w-0">
													<p className="font-semibold text-sm text-foreground truncate">
														{line.productName}
													</p>
													<p className="text-xs text-muted-foreground">
														{line.variantLabel} · Réf: {line.sku}
													</p>
												</div>
												<button
													aria-label={`Supprimer ${line.productName}`}
													className="text-muted-foreground hover:text-destructive p-1"
													onClick={() => cart.remove(line.variantId)}
													type="button"
												>
													<Trash2 className="h-4 w-4" />
												</button>
											</div>

											<div className="flex items-center justify-between">
												<div className="flex items-center rounded-md border bg-background">
													<button
														aria-label={`Diminuer ${line.productName}`}
														className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground"
														onClick={() =>
															cart.setQuantity(
																line.variantId,
																line.quantity - 1,
															)
														}
														type="button"
													>
														<Minus className="h-3.5 w-3.5" />
													</button>
													<span className="w-8 text-center text-xs font-bold tabular-nums">
														{line.quantity}
													</span>
													<button
														aria-label={`Augmenter ${line.productName}`}
														className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
														disabled={line.quantity >= MAX_CART_QUANTITY}
														onClick={() =>
															cart.setQuantity(
																line.variantId,
																line.quantity + 1,
															)
														}
														type="button"
													>
														<Plus className="h-3.5 w-3.5" />
													</button>
												</div>

												<span className="text-sm font-bold tabular-nums">
													{formatPrice(
														line.unitPriceAmount * line.quantity,
														line.currency,
													)}
												</span>
											</div>
										</li>
									))}
								</ul>

								<div className="border-t bg-muted/20 p-5 space-y-4">
									<div className="space-y-1.5">
										<div className="flex items-center justify-between text-base font-bold">
											<span>Sous-total</span>
											<span className="tabular-nums">
												{formatPrice(cart.total, currency)}
											</span>
										</div>
										<div className="flex items-center justify-between text-xs text-muted-foreground">
											<span>Livraison estimée</span>
											<span className="tabular-nums">
												{calculateShippingAmount(cart.total) === 0
													? "Gratuite"
													: formatPrice(
															calculateShippingAmount(cart.total),
															currency,
														)}
											</span>
										</div>
										{getAmountToFreeShipping(cart.total) > 0 ? (
											<p className="text-[11px] text-muted-foreground">
												Plus que{" "}
												{formatPrice(
													getAmountToFreeShipping(cart.total),
													currency,
												)}{" "}
												pour la livraison gratuite.
											</p>
										) : null}
									</div>

									<div className="flex flex-col gap-2">
										<Link
											className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
											onClick={() => setOpen(false)}
											to="/checkout"
										>
											Passer la commande
										</Link>
										<Button
											className="w-full text-xs text-muted-foreground"
											onClick={() => cart.clear()}
											size="sm"
											type="button"
											variant="ghost"
										>
											Vider le panier
										</Button>
									</div>
								</div>
							</>
						)}
					</aside>
				</div>
			) : null}
		</>
	);
}
