import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { listAdminUsersFn } from "#/lib/admin-users.functions";
import type { AdminUserStatus } from "#/lib/admin-users.server";

export const Route = createFileRoute("/admin/users/")({
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => listAdminUsersFn({ data: deps }),
	component: AdminUsersPage,
});

function formatDate(value: Date) {
	return new Intl.DateTimeFormat("fr-FR", {
		day: "2-digit",
		month: "short",
		year: "numeric",
	}).format(value);
}

function AdminUsersPage() {
	const result = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const [query, setQuery] = useState(search.query);

	useEffect(() => setQuery(search.query), [search.query]);

	function submitSearch(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		void navigate({
			search: (previous) => ({ ...previous, query: query.trim(), page: 1 }),
		});
	}

	function changeStatus(status: AdminUserStatus) {
		void navigate({
			search: (previous) => ({ ...previous, status, page: 1 }),
		});
	}

	function changePage(page: number) {
		void navigate({ search: (previous) => ({ ...previous, page }) });
	}

	const displayedPage = result.totalPages ? result.page : 1;

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Administration</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">Membres</h1>
					<p className="mt-2 text-muted-foreground">
						Consultez et gérez les comptes de vos clients.
					</p>
				</div>
				<p className="text-sm text-muted-foreground">
					{result.total} {result.total > 1 ? "comptes" : "compte"}
				</p>
			</div>

			{result.owner ? (
				<section
					aria-labelledby="admin-account-heading"
					className="mt-7 rounded-xl border bg-muted/30 p-4 sm:p-5"
				>
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h2 className="font-semibold" id="admin-account-heading">
								Compte administrateur
							</h2>
							<p className="mt-1 text-sm text-muted-foreground">
								{result.owner.name} · {result.owner.email}
							</p>
						</div>
						<div className="flex flex-wrap gap-2">
							<StatusBadge label="Administrateur" kind="neutral" />
							<StatusBadge
								label={result.owner.emailVerified ? "Vérifié" : "Non vérifié"}
								kind={result.owner.emailVerified ? "success" : "neutral"}
							/>
						</div>
					</div>
					<p className="mt-3 text-xs text-muted-foreground">
						Ce compte est protégé et ne peut pas être modifié depuis la gestion
						des membres.
					</p>
				</section>
			) : null}

			<section className="mt-7 rounded-xl border bg-card shadow-sm">
				<div className="flex flex-col gap-4 border-b p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
					<form
						className="flex w-full gap-2 sm:max-w-lg"
						onSubmit={submitSearch}
					>
						<label className="sr-only" htmlFor="member-search">
							Rechercher un membre
						</label>
						<Input
							id="member-search"
							maxLength={100}
							onChange={(event) => setQuery(event.currentTarget.value)}
							placeholder="Nom ou adresse e-mail"
							value={query}
						/>
						<Button type="submit">Rechercher</Button>
					</form>
					<label className="flex items-center gap-2 text-sm font-medium">
						<span>Afficher</span>
						<select
							aria-label="Filtrer les membres par statut"
							className="h-9 rounded-md border bg-background px-3"
							value={search.status}
							onChange={(event) =>
								changeStatus(event.currentTarget.value as AdminUserStatus)
							}
						>
							<option value="active">Actifs</option>
							<option value="deactivated">Désactivés</option>
							<option value="all">Tous</option>
						</select>
					</label>
				</div>

				{result.items.length ? (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[760px] text-left text-sm">
							<thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
								<tr>
									<th className="px-5 py-3 font-medium">Membre</th>
									<th className="px-5 py-3 font-medium">Vérification</th>
									<th className="px-5 py-3 font-medium">Statut</th>
									<th className="px-5 py-3 font-medium">Inscription</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{result.items.map((member) => (
									<tr className="hover:bg-muted/30" key={member.id}>
										<td className="px-5 py-4">
											<Link
												className="font-medium text-foreground hover:text-primary hover:underline"
												params={{ userId: member.id }}
												search={search}
												to="/admin/users/$userId"
											>
												{member.name}
											</Link>
											<p className="mt-1 text-muted-foreground">
												{member.email}
											</p>
										</td>
										<td className="px-5 py-4">
											<StatusBadge
												label={member.emailVerified ? "Vérifié" : "Non vérifié"}
												kind={member.emailVerified ? "success" : "neutral"}
											/>
										</td>
										<td className="px-5 py-4">
											<StatusBadge
												label={
													member.status === "active" ? "Actif" : "Désactivé"
												}
												kind={
													member.status === "active" ? "success" : "warning"
												}
											/>
										</td>
										<td className="px-5 py-4 text-muted-foreground">
											{formatDate(member.createdAt)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<div className="px-5 py-14 text-center">
						<h2 className="font-semibold">Aucun membre trouvé</h2>
						<p className="mt-2 text-sm text-muted-foreground">
							Essayez de modifier la recherche ou le filtre.
						</p>
					</div>
				)}

				<footer className="flex items-center justify-between gap-3 border-t px-4 py-4 sm:px-5">
					<p className="text-sm text-muted-foreground">
						Page {displayedPage} sur {Math.max(result.totalPages, 1)}
					</p>
					<div className="flex gap-2">
						<Button
							disabled={displayedPage <= 1}
							onClick={() => changePage(displayedPage - 1)}
							variant="outline"
						>
							Précédent
						</Button>
						<Button
							disabled={displayedPage >= result.totalPages}
							onClick={() => changePage(displayedPage + 1)}
							variant="outline"
						>
							Suivant
						</Button>
					</div>
				</footer>
			</section>
		</main>
	);
}

function StatusBadge({
	label,
	kind,
}: {
	label: string;
	kind: "success" | "warning" | "neutral";
}) {
	const styles = {
		success:
			"bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
		warning:
			"bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
		neutral: "bg-muted text-muted-foreground",
	};
	return (
		<span
			className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[kind]}`}
		>
			{label}
		</span>
	);
}
