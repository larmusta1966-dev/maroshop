import { Link } from "@tanstack/react-router";

import { MarocShopLogo } from "#/components/MarocShopLogo";

export function StorefrontFooter() {
	return (
		<footer className="border-t bg-muted/20">
			<div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
				<div>
					<Link
						aria-label="MarocShop"
						className="inline-flex items-center transition-opacity hover:opacity-85"
						to="/"
					>
						<MarocShopLogo className="h-7 w-auto" />
					</Link>
					<p className="text-xs mt-1.5">
						Épicerie fine &amp; spécialités du terroir marocain.
					</p>
				</div>
				<nav aria-label="Liens de pied de page" className="flex gap-5 text-xs">
					<Link className="hover:text-foreground transition-colors" to="/shop">
						Boutique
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
		</footer>
	);
}
