import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Tag, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import {
	createAdminPromoCodeFn,
	deleteAdminPromoCodeFn,
	listAdminPromoCodesFn,
	toggleAdminPromoCodeFn,
} from "#/lib/promo-codes.functions";

export const Route = createFileRoute("/admin/promos")({
	loader: () => listAdminPromoCodesFn(),
	component: AdminPromosPage,
});

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "medium",
});

function AdminPromosPage() {
	const promos = Route.useLoaderData();
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [discountType, setDiscountType] = useState<
		"percentage" | "fixed_amount"
	>("percentage");

	async function handleCreate(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = event.currentTarget;
		const data = new FormData(form);
		const code = String(data.get("code") ?? "").trim();
		const description = String(data.get("description") ?? "").trim();
		const discountValue = Number(data.get("discountValue") ?? 0);
		const minSubtotalAmount = Number(data.get("minSubtotalAmount") ?? 0);
		const maxRedemptionsRaw = String(data.get("maxRedemptions") ?? "").trim();
		const expiresAtRaw = String(data.get("expiresAt") ?? "").trim();

		setBusy(true);
		setNotice("");
		setError("");
		try {
			await createAdminPromoCodeFn({
				data: {
					code,
					description: description || undefined,
					discountType,
					discountValue,
					minSubtotalAmount: minSubtotalAmount || 0,
					maxRedemptions: maxRedemptionsRaw ? Number(maxRedemptionsRaw) : null,
					expiresAt: expiresAtRaw
						? new Date(`${expiresAtRaw}T23:59:59.000Z`).toISOString()
						: null,
				},
			});
			form.reset();
			setNotice(`Code promo ${code.toUpperCase()} créé.`);
			await router.invalidate();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Impossible de créer le code promo.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleToggle(id: string, nextActive: boolean) {
		setBusy(true);
		setNotice("");
		setError("");
		try {
			await toggleAdminPromoCodeFn({ data: { id, isActive: nextActive } });
			setNotice(nextActive ? "Code promo activé." : "Code promo désactivé.");
			await router.invalidate();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Impossible de modifier ce code promo.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function handleDelete(id: string) {
		setBusy(true);
		setNotice("");
		setError("");
		try {
			await deleteAdminPromoCodeFn({ data: { id } });
			setNotice("Code promo supprimé.");
			await router.invalidate();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Impossible de supprimer ce code promo.",
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
			<div>
				<p className="text-sm font-medium text-primary">Promotions</p>
				<h1 className="mt-1 text-3xl font-bold tracking-tight">
					Codes promo & remises
				</h1>
				<p className="mt-2 text-muted-foreground">
					Créez et gérez les codes promotionnels applicables lors du paiement.
				</p>
			</div>

			{notice ? (
				<div
					className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-950 dark:text-emerald-100"
					role="status"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
					role="alert"
				>
					{error}
				</div>
			) : null}

			<section className="rounded-xl border bg-card p-6 shadow-xs">
				<h2 className="text-lg font-semibold">Nouveau code promo</h2>
				<form
					className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
					onSubmit={handleCreate}
				>
					<div className="space-y-1.5">
						<Label htmlFor="promo-code">Code</Label>
						<Input
							className="uppercase"
							id="promo-code"
							maxLength={40}
							minLength={2}
							name="code"
							placeholder="BIENVENUE10"
							required
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="promo-type">Type de remise</Label>
						<Select
							onValueChange={(value) =>
								setDiscountType(value as "percentage" | "fixed_amount")
							}
							value={discountType}
						>
							<SelectTrigger id="promo-type">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="percentage">Pourcentage (%)</SelectItem>
								<SelectItem value="fixed_amount">Montant fixe (¥)</SelectItem>
							</SelectContent>
						</Select>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="promo-value">
							Valeur ({discountType === "percentage" ? "%" : "¥"})
						</Label>
						<Input
							id="promo-value"
							max={discountType === "percentage" ? 100 : undefined}
							min={1}
							name="discountValue"
							required
							type="number"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="promo-min">Sous-total minimum (¥)</Label>
						<Input
							defaultValue={0}
							id="promo-min"
							min={0}
							name="minSubtotalAmount"
							type="number"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="promo-max">Limite d’utilisations</Label>
						<Input
							id="promo-max"
							min={1}
							name="maxRedemptions"
							placeholder="Illimité"
							type="number"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor="promo-expires">Date d’expiration</Label>
						<Input id="promo-expires" name="expiresAt" type="date" />
					</div>

					<div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
						<Label htmlFor="promo-desc">Description (facultatif)</Label>
						<Input
							id="promo-desc"
							maxLength={200}
							name="description"
							placeholder="Offre de bienvenue"
						/>
					</div>

					<div className="sm:col-span-2 lg:col-span-3">
						<Button disabled={busy} type="submit">
							Créer le code promo
						</Button>
					</div>
				</form>
			</section>

			<section className="rounded-xl border bg-card shadow-xs overflow-hidden">
				{promos.length === 0 ? (
					<div className="p-12 text-center">
						<Tag className="mx-auto h-10 w-10 text-muted-foreground/50" />
						<p className="mt-3 font-semibold">Aucun code promo</p>
						<p className="mt-1 text-sm text-muted-foreground">
							Créez votre premier code promo ci-dessus.
						</p>
					</div>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full text-sm">
							<thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
								<tr>
									<th className="px-4 py-3">Code</th>
									<th className="px-4 py-3">Remise</th>
									<th className="px-4 py-3">Minimum</th>
									<th className="px-4 py-3">Utilisations</th>
									<th className="px-4 py-3">Expiration</th>
									<th className="px-4 py-3">Statut</th>
									<th className="px-4 py-3 text-right">Actions</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{promos.map((promo) => (
									<tr key={promo.id}>
										<td className="px-4 py-3">
											<span className="font-mono font-semibold">
												{promo.code}
											</span>
											{promo.description ? (
												<p className="text-xs text-muted-foreground">
													{promo.description}
												</p>
											) : null}
										</td>
										<td className="px-4 py-3 tabular-nums">
											{promo.discountType === "percentage"
												? `${promo.discountValue} %`
												: `${promo.discountValue} ¥`}
										</td>
										<td className="px-4 py-3 tabular-nums">
											{promo.minSubtotalAmount} ¥
										</td>
										<td className="px-4 py-3 tabular-nums">
											{promo.redemptionCount}
											{promo.maxRedemptions !== null
												? ` / ${promo.maxRedemptions}`
												: ""}
										</td>
										<td className="px-4 py-3 text-xs text-muted-foreground">
											{promo.expiresAt
												? dateFormatter.format(new Date(promo.expiresAt))
												: "Aucune"}
										</td>
										<td className="px-4 py-3">
											<span
												className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
													promo.isActive
														? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
														: "bg-muted text-muted-foreground"
												}`}
											>
												{promo.isActive ? "Actif" : "Inactif"}
											</span>
										</td>
										<td className="px-4 py-3 text-right">
											<div className="inline-flex items-center gap-2">
												<Button
													disabled={busy}
													onClick={() =>
														handleToggle(promo.id, !promo.isActive)
													}
													size="sm"
													type="button"
													variant="outline"
												>
													{promo.isActive ? "Désactiver" : "Activer"}
												</Button>
												<Button
													aria-label={`Supprimer ${promo.code}`}
													disabled={busy}
													onClick={() => handleDelete(promo.id)}
													size="sm"
													type="button"
													variant="ghost"
												>
													<Trash2 className="h-4 w-4 text-destructive" />
												</Button>
											</div>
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
