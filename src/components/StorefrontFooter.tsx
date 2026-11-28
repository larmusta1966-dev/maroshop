import { Link } from "@tanstack/react-router";

export function StorefrontFooter() {
	return (
		<footer className="border-t bg-muted/20">
			<div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
				<div>
					<p className="font-bold text-foreground">MarocShop</p>
					<p className="text-xs mt-0.5">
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
