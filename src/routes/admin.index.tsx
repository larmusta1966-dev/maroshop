import { createFileRoute, Link } from "@tanstack/react-router";

import { getAdminUserSummaryFn } from "#/lib/admin-users.functions";

export const Route = createFileRoute("/admin/")({
	loader: () => getAdminUserSummaryFn(),
	component: AdminDashboard,
});

function AdminDashboard() {
	const counts = Route.useLoaderData();

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">MarocShop</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						Vue d’ensemble
					</h1>
					<p className="mt-2 text-muted-foreground">
						Gérez les membres et le catalogue de la boutique.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Link
						className="inline-flex h-10 items-center justify-center rounded-md border bg-background px-5 text-sm font-medium hover:bg-muted"
						search={{ page: 1, query: "", status: "all" }}
						to="/admin/orders"
					>
						Gérer les commandes
					</Link>
					<Link
						className="inline-flex h-10 items-center justify-center rounded-md border bg-background px-5 text-sm font-medium hover:bg-muted"
						search={{ query: "", status: "all" }}
						to="/admin/products"
					>
						Gérer les produits
					</Link>
					<Link
						className="inline-flex h-10 items-center justify-center rounded-md border bg-background px-5 text-sm font-medium hover:bg-muted"
						search={{ query: "", quarantine: "all" }}
						to="/admin/inventory"
					>
						Gérer le stock
					</Link>
					<Link
						className="inline-flex h-10 items-center justify-center rounded-md border bg-background px-5 text-sm font-medium hover:bg-muted"
						search={{ query: "", status: "all" }}
						to="/admin/categories"
					>
						Gérer les catégories
					</Link>
					<Link
						className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
						search={{ page: 1, query: "", status: "all" }}
						to="/admin/users"
					>
						Gérer les membres
					</Link>
				</div>
			</div>

			<section
				aria-label="Résumé des membres"
				className="mt-8 grid gap-4 sm:grid-cols-2"
			>
				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						Membres actifs
					</p>
					<p className="mt-3 text-4xl font-semibold tabular-nums">
						{counts.active}
					</p>
					<p className="mt-2 text-sm text-muted-foreground">
						Comptes pouvant se connecter à la boutique.
					</p>
				</article>
				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						Membres désactivés
					</p>
					<p className="mt-3 text-4xl font-semibold tabular-nums">
						{counts.deactivated}
					</p>
					<p className="mt-2 text-sm text-muted-foreground">
						Comptes conservés, avec accès suspendu.
					</p>
				</article>
			</section>
		</main>
	);
}
