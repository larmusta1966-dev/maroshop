import {
	createFileRoute,
	Link,
	Outlet,
	redirect,
} from "@tanstack/react-router";

import { MarocShopLogo } from "#/components/MarocShopLogo";
import { getAuthContext } from "#/lib/auth.functions";

export const Route = createFileRoute("/admin")({
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/admin" } });
		}
		if (!authContext.isStoreOwner) throw redirect({ to: "/account" });
		return authContext;
	},
	component: AdminLayout,
});

function AdminLayout() {
	const { user } = Route.useRouteContext();

	return (
		<div className="min-h-screen bg-muted/30">
			<header className="border-b bg-background">
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
					<div>
						<Link
							aria-label="MarocShop Administration"
							className="inline-flex items-center gap-2.5 text-lg font-semibold"
							to="/admin"
						>
							<MarocShopLogo className="h-7 w-auto" />
							<span className="text-sm font-normal text-muted-foreground">
								Administration
							</span>
						</Link>
					</div>
					<nav
						aria-label="Navigation administration"
						className="flex items-center gap-4 text-sm"
					>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							to="/admin"
						>
							Vue d’ensemble
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							search={{ page: 1, query: "", status: "all" }}
							to="/admin/users"
						>
							Membres
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							search={{ query: "", status: "all" }}
							to="/admin/categories"
						>
							Catégories
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							search={{ page: 1, query: "", status: "all" }}
							to="/admin/orders"
						>
							Commandes
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							search={{ query: "", status: "all" }}
							to="/admin/products"
						>
							Produits
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							search={{ query: "", quarantine: "all" }}
							to="/admin/inventory"
						>
							Stock
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							to="/admin/reviews"
						>
							Avis
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							to="/admin/promos"
						>
							Promos
						</Link>
						<Link
							activeProps={{ className: "font-semibold text-primary" }}
							className="text-muted-foreground hover:text-foreground"
							to="/admin/cache"
						>
							Cache
						</Link>
						<Link
							className="text-muted-foreground hover:text-foreground"
							to="/account"
						>
							Mon compte
						</Link>
					</nav>
					<p className="hidden text-sm text-muted-foreground md:block">
						{user.email}
					</p>
				</div>
			</header>
			<Outlet />
		</div>
	);
}
