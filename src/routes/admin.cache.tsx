import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import {
	deleteAdminCacheKeyFn,
	flushAdminCacheFn,
	getAdminCacheOverviewFn,
	invalidateAdminCatalogCacheFn,
} from "#/lib/admin-cache.functions";
import type { AdminCacheKeyKind } from "#/lib/admin-cache.server";

export const Route = createFileRoute("/admin/cache")({
	loader: () => getAdminCacheOverviewFn(),
	component: AdminCachePage,
});

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} o`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatTtl(ttlSeconds: number): string {
	if (ttlSeconds === -1) return "Persistant";
	if (ttlSeconds === -2) return "Expiré";
	if (ttlSeconds < 60) return `${ttlSeconds} s`;
	const minutes = Math.floor(ttlSeconds / 60);
	const seconds = ttlSeconds % 60;
	return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

function formatKeyKind(kind: AdminCacheKeyKind): string {
	switch (kind) {
		case "catalog_products":
			return "Catalogue (liste)";
		case "catalog_product_detail":
			return "Fiche produit";
		case "catalog_version":
			return "Version catalogue";
		default:
			return "Autre";
	}
}

function AdminCachePage() {
	const overview = Route.useLoaderData();
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	async function runAction(action: () => Promise<void>) {
		setBusy(true);
		setNotice("");
		setError("");
		try {
			await action();
			await router.invalidate();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "L’opération sur le cache a échoué.",
			);
		} finally {
			setBusy(false);
		}
	}

	function handleRefresh() {
		void runAction(async () => {
			setNotice("État du cache actualisé.");
		});
	}

	function handleInvalidateCatalog() {
		void runAction(async () => {
			const res = await invalidateAdminCatalogCacheFn();
			setNotice(
				`Cache catalogue invalidé (nouvelle version : v${res.catalogVersion}).`,
			);
		});
	}

	function handleFlushAll() {
		void runAction(async () => {
			const res = await flushAdminCacheFn();
			setNotice(
				res.deletedCount === 0
					? "Aucune clé de cache à supprimer."
					: `${res.deletedCount} clé(s) de cache supprimée(s).`,
			);
		});
	}

	function handleDeleteKey(key: string) {
		void runAction(async () => {
			await deleteAdminCacheKeyFn({ data: { key } });
			setNotice(`Clé supprimée : ${key}`);
		});
	}

	const statusLabel = !overview.configured
		? "Non configuré"
		: overview.connected
			? "Connecté"
			: "Indisponible";

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Redis</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						Gestion du cache
					</h1>
					<p className="mt-2 text-muted-foreground">
						Surveillez et invalidez le cache du catalogue sans affecter les
						compteurs de limitation de débit.
					</p>
				</div>

				<div className="flex flex-wrap gap-2">
					<Button
						disabled={busy}
						onClick={handleRefresh}
						type="button"
						variant="outline"
					>
						Actualiser
					</Button>
					<Button
						disabled={busy || !overview.connected}
						onClick={handleInvalidateCatalog}
						type="button"
					>
						Invalider le catalogue
					</Button>
					<Button
						disabled={
							busy || !overview.connected || overview.totalCacheKeys === 0
						}
						onClick={handleFlushAll}
						type="button"
						variant="destructive"
					>
						Vider le cache
					</Button>
				</div>
			</div>

			{notice ? (
				<div
					className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
					role="status"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					className="mt-6 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
					role="alert"
				>
					{error}
				</div>
			) : null}

			<section
				aria-label="Statistiques du cache"
				className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
			>
				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						État Redis
					</p>
					<p className="mt-3 text-2xl font-semibold">{statusLabel}</p>
					<p className="mt-2 text-sm text-muted-foreground">
						{overview.configured
							? "REDIS_URL configurée"
							: "Définissez REDIS_URL dans .env.local"}
					</p>
				</article>

				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						Version du catalogue
					</p>
					<p className="mt-3 text-2xl font-semibold tabular-nums">
						v{overview.catalogVersion}
					</p>
					<p className="mt-2 text-sm text-muted-foreground">
						TTL par défaut : {overview.catalogTtlSeconds} s
					</p>
				</article>

				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						Clés en cache
					</p>
					<p className="mt-3 text-2xl font-semibold tabular-nums">
						{overview.totalCacheKeys}
					</p>
					<p className="mt-2 text-sm text-muted-foreground">
						{overview.totalRateLimitKeys} clé(s) rate-limit préservée(s)
					</p>
				</article>

				<article className="rounded-xl border bg-card p-6 shadow-sm">
					<p className="text-sm font-medium text-muted-foreground">
						Mémoire utilisée
					</p>
					<p className="mt-3 text-2xl font-semibold tabular-nums">
						{overview.memoryUsedHuman ?? "—"}
					</p>
					<p className="mt-2 text-sm text-muted-foreground">
						{overview.memoryUsedBytes !== null
							? `${overview.memoryUsedBytes.toLocaleString("fr-FR")} octets`
							: "Métrique indisponible"}
					</p>
				</article>
			</section>

			<section className="mt-8 rounded-xl border bg-card shadow-sm">
				<div className="border-b px-6 py-4">
					<h2 className="text-base font-semibold">Clés de cache actives</h2>
					<p className="text-sm text-muted-foreground">
						Préfixe géré : <code>maroshop:cache:*</code>
					</p>
				</div>

				{overview.entries.length === 0 ? (
					<div className="px-6 py-10 text-center text-sm text-muted-foreground">
						{overview.connected
							? "Aucune clé de cache active pour le moment."
							: "Connectez Redis pour inspecter les clés en cache."}
					</div>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full text-left text-sm">
							<thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
								<tr>
									<th className="px-6 py-3 font-medium">Clé</th>
									<th className="px-6 py-3 font-medium">Type</th>
									<th className="px-6 py-3 font-medium">TTL</th>
									<th className="px-6 py-3 font-medium">Taille</th>
									<th className="px-6 py-3 text-right font-medium">Action</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{overview.entries.map((entry) => (
									<tr key={entry.key}>
										<td className="px-6 py-3 font-mono text-xs">{entry.key}</td>
										<td className="px-6 py-3 text-muted-foreground">
											{formatKeyKind(entry.kind)}
										</td>
										<td className="px-6 py-3 tabular-nums">
											{formatTtl(entry.ttlSeconds)}
										</td>
										<td className="px-6 py-3 tabular-nums">
											{formatBytes(entry.sizeBytes)}
										</td>
										<td className="px-6 py-3 text-right">
											<Button
												disabled={busy}
												onClick={() => handleDeleteKey(entry.key)}
												size="sm"
												type="button"
												variant="outline"
											>
												Supprimer
											</Button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</main>
	);
}
