import { createFileRoute, Link } from "@tanstack/react-router";

import { getAdminDashboardStatsFn } from "#/lib/admin-users.functions";

export const Route = createFileRoute("/admin/")({
	loader: () => getAdminDashboardStatsFn(),
	component: AdminDashboard,
});

// ── helpers ──────────────────────────────────────────────────────────────────

function formatAmount(cents: number) {
	return new Intl.NumberFormat("fr-FR", {
		style: "currency",
		currency: "JPY",
		maximumFractionDigits: 0,
	}).format(cents);
}

// ── stat card ─────────────────────────────────────────────────────────────────

function StatCard({
	label,
	value,
	sub,
	accent,
}: {
	label: string;
	value: string | number;
	sub?: string;
	accent?: boolean;
}) {
	return (
		<article className="rounded-xl border bg-card p-6 shadow-sm">
			<p className="text-sm font-medium text-muted-foreground">{label}</p>
			<p
				className={`mt-3 text-4xl font-semibold tabular-nums${accent ? " text-primary" : ""}`}
			>
				{value}
			</p>
			{sub ? <p className="mt-2 text-sm text-muted-foreground">{sub}</p> : null}
		</article>
	);
}

// ── section heading ───────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
	return (
		<h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
			{children}
		</h2>
	);
}

// ── nav link button ───────────────────────────────────────────────────────────

type NavLinkProps = {
	to: string;
	search: Record<string, unknown>;
	children: React.ReactNode;
	primary?: boolean;
};

function NavLink({ to, search, children, primary }: NavLinkProps) {
	const base =
		"inline-flex h-10 items-center justify-center rounded-md px-5 text-sm font-medium";
	const variant = primary
		? "bg-primary text-primary-foreground hover:bg-primary/90"
		: "border bg-background hover:bg-muted";
	return (
		<Link className={`${base} ${variant}`} search={search} to={to}>
			{children}
		</Link>
	);
}

// ── page ──────────────────────────────────────────────────────────────────────

function AdminDashboard() {
	const stats = Route.useLoaderData();

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
			{/* header */}
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">MarocShop</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						Vue d'ensemble
					</h1>
					<p className="mt-2 text-muted-foreground">
						Tableau de bord de la boutique.
					</p>
				</div>

				<div className="flex flex-wrap gap-2">
					<NavLink
						search={{ page: 1, query: "", status: "all" }}
						to="/admin/orders"
					>
						Commandes
					</NavLink>
					<NavLink search={{ query: "", status: "all" }} to="/admin/products">
						Produits
					</NavLink>
					<NavLink
						search={{ query: "", quarantine: "all" }}
						to="/admin/inventory"
					>
						Stock
					</NavLink>
					<NavLink search={{ query: "", status: "all" }} to="/admin/categories">
						Catégories
					</NavLink>
					<NavLink search={{}} to="/admin/cache">
						Cache
					</NavLink>
					<NavLink
						primary
						search={{ page: 1, query: "", status: "all" }}
						to="/admin/users"
					>
						Membres
					</NavLink>
				</div>
			</div>

			{/* commandes */}
			<section aria-label="Statistiques commandes" className="mt-10">
				<SectionHeading>Commandes</SectionHeading>
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					<StatCard
						accent
						label="Chiffre d'affaires (payé)"
						sub="Toutes les commandes réglées."
						value={formatAmount(stats.orders.revenueCents)}
					/>
					<StatCard
						label="En attente de paiement"
						sub="Commandes non encore réglées."
						value={stats.orders.pendingPayment}
					/>
					<StatCard
						label="À expédier"
						sub="Confirmées, en préparation ou emballées."
						value={stats.orders.toFulfil}
					/>
					<StatCard
						label="Expédiées / livrées"
						sub="En transit ou remises au client."
						value={stats.orders.shipped}
					/>
				</div>
			</section>

			{/* catalogue */}
			<section aria-label="Statistiques catalogue" className="mt-8">
				<SectionHeading>Catalogue & stock</SectionHeading>
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					<StatCard
						label="Produits actifs"
						sub="Référencés et visibles en boutique."
						value={stats.products.active}
					/>
					<StatCard
						label="Unités en stock"
						sub="Quantité totale sur tous les lots."
						value={stats.inventory.onHand}
					/>
					<StatCard
						label="Lots en quarantaine"
						sub="Lots bloqués, exclus des réservations."
						value={stats.inventory.quarantined}
					/>
				</div>
			</section>

			{/* membres */}
			<section aria-label="Statistiques membres" className="mt-8">
				<SectionHeading>Membres</SectionHeading>
				<div className="grid gap-4 sm:grid-cols-2">
					<StatCard
						label="Membres actifs"
						sub="Comptes pouvant se connecter à la boutique."
						value={stats.users.active}
					/>
					<StatCard
						label="Membres désactivés"
						sub="Comptes conservés, avec accès suspendu."
						value={stats.users.deactivated}
					/>
				</div>
			</section>
		</main>
	);
}
