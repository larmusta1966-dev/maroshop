import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Textarea } from "#/components/ui/textarea";
import {
	getAdminUserDetailFn,
	setAdminUserActiveFn,
	updateAdminUserNameFn,
} from "#/lib/admin-users.functions";
import type { AdminUserAuditAction } from "#/lib/admin-users.server";

export const Route = createFileRoute("/admin/users/$userId")({
	loader: ({ params }) =>
		getAdminUserDetailFn({ data: { userId: params.userId } }),
	component: AdminUserDetailPage,
});

function formatDateTime(value: Date) {
	return new Intl.DateTimeFormat("fr-FR", {
		dateStyle: "medium",
		timeStyle: "short",
	}).format(value);
}

function AdminUserDetailPage() {
	const member = Route.useLoaderData();
	const search = Route.useSearch();
	const router = useRouter();
	const [name, setName] = useState(member?.name ?? "");
	const [savingName, setSavingName] = useState(false);
	const [savingStatus, setSavingStatus] = useState(false);
	const [pendingActive, setPendingActive] = useState<boolean | null>(null);
	const [reason, setReason] = useState("");
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	useEffect(() => setName(member?.name ?? ""), [member?.name]);

	if (!member) {
		return (
			<main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
				<h1 className="text-2xl font-bold">Membre introuvable</h1>
				<p className="mt-2 text-muted-foreground">
					Ce compte n’existe pas ou ne peut pas être géré ici.
				</p>
				<Link
					className="mt-5 inline-block text-primary underline"
					search={search}
					to="/admin/users"
				>
					Retour à la liste des membres
				</Link>
			</main>
		);
	}
	const currentMember = member;

	async function saveName(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSavingName(true);
		setNotice("");
		setError("");
		try {
			const result = await updateAdminUserNameFn({
				data: { userId: currentMember.id, name },
			});
			setNotice(
				result.changed
					? "Le nom du membre a été mis à jour."
					: "Aucune modification à enregistrer.",
			);
			await router.invalidate();
		} catch {
			setError(
				"La modification n’a pas pu être enregistrée. Veuillez réessayer.",
			);
		} finally {
			setSavingName(false);
		}
	}

	async function changeStatus() {
		if (pendingActive === null) return;
		setSavingStatus(true);
		setNotice("");
		setError("");
		try {
			const result = await setAdminUserActiveFn({
				data: {
					userId: currentMember.id,
					active: pendingActive,
					reason: reason.trim() || undefined,
				},
			});
			setPendingActive(null);
			setReason("");
			setNotice(
				result.emailSent
					? pendingActive
						? "Le compte a été réactivé et le membre en a été informé par e-mail."
						: "Le compte a été désactivé et le membre en a été informé par e-mail."
					: "Le statut a été modifié, mais l’e-mail de notification n’a pas pu être envoyé.",
			);
			await router.invalidate();
		} catch {
			setError(
				"Le statut du compte n’a pas pu être modifié. Veuillez réessayer.",
			);
		} finally {
			setSavingStatus(false);
		}
	}

	const isActive = member.status === "active";
	const statusLabel = isActive ? "Actif" : "Désactivé";

	return (
		<main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
			<Link
				className="text-sm text-muted-foreground hover:text-foreground"
				search={search}
				to="/admin/users"
			>
				← Retour aux membres
			</Link>

			<div className="mt-5 flex flex-wrap items-start justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Compte membre</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">
						{member.name}
					</h1>
					<p className="mt-2 text-muted-foreground">{member.email}</p>
				</div>
				<StatusBadge active={isActive} label={statusLabel} />
			</div>

			{notice ? (
				<p
					className="mt-5 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
					role="status"
				>
					{notice}
				</p>
			) : null}
			{error ? (
				<p
					className="mt-5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
					role="alert"
				>
					{error}
				</p>
			) : null}

			<div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.75fr)]">
				<section className="rounded-xl border bg-card p-5 shadow-sm sm:p-6">
					<h2 className="text-lg font-semibold">Informations du membre</h2>
					<form className="mt-5 space-y-5" onSubmit={saveName}>
						<div>
							<label
								className="mb-2 block text-sm font-medium"
								htmlFor="member-name"
							>
								Nom
							</label>
							<Input
								autoComplete="name"
								id="member-name"
								maxLength={100}
								minLength={2}
								required
								value={name}
								onChange={(event) => setName(event.currentTarget.value)}
							/>
						</div>
						<div>
							<label
								className="mb-2 block text-sm font-medium"
								htmlFor="member-email"
							>
								Adresse e-mail
							</label>
							<Input id="member-email" readOnly value={member.email} />
							<p className="mt-2 text-xs text-muted-foreground">
								L’adresse e-mail sert à la connexion et ne peut pas être
								modifiée ici.
							</p>
						</div>
						<div className="flex flex-wrap items-center gap-3 text-sm">
							<StatusBadge
								active={member.emailVerified}
								label={
									member.emailVerified ? "E-mail vérifié" : "E-mail non vérifié"
								}
							/>
							<span className="text-muted-foreground">
								Inscription : {formatDateTime(member.createdAt)}
							</span>
						</div>
						<Button
							disabled={savingName || name.trim().length < 2}
							type="submit"
						>
							{savingName ? "Enregistrement…" : "Enregistrer le nom"}
						</Button>
					</form>
				</section>

				<section className="rounded-xl border bg-card p-5 shadow-sm sm:p-6">
					<h2 className="text-lg font-semibold">Accès à la boutique</h2>
					<p className="mt-2 text-sm leading-6 text-muted-foreground">
						{isActive
							? "Ce membre peut se connecter avec un code envoyé par e-mail."
							: "Ce compte est conservé, mais le membre ne peut pas se connecter."}
					</p>
					<Button
						className="mt-5"
						onClick={() => {
							setPendingActive(!isActive);
							setReason("");
						}}
						variant={isActive ? "destructive" : "default"}
					>
						{isActive ? "Désactiver le compte" : "Réactiver le compte"}
					</Button>
				</section>
			</div>

			<section className="mt-6 rounded-xl border bg-card shadow-sm">
				<div className="border-b p-5 sm:px-6">
					<h2 className="text-lg font-semibold">
						Historique des modifications
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						Les actions sont enregistrées avec l’administrateur et la date.
					</p>
				</div>
				{member.events.length ? (
					<ol className="divide-y">
						{member.events.map((event) => (
							<li
								className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:justify-between sm:px-6"
								key={event.id}
							>
								<div>
									<p className="font-medium">
										{auditActionLabel(event.action as AdminUserAuditAction)}
									</p>
									{event.action === "name_updated" ? (
										<p className="mt-1 text-sm text-muted-foreground">
											{event.previousName} → {event.nextName}
										</p>
									) : null}
									{event.reason ? (
										<p className="mt-1 text-sm text-muted-foreground">
											Motif interne : {event.reason}
										</p>
									) : null}
									<p className="mt-1 text-xs text-muted-foreground">
										Par l’administrateur
									</p>
								</div>
								<time
									className="shrink-0 text-sm text-muted-foreground"
									dateTime={event.createdAt.toISOString()}
								>
									{formatDateTime(event.createdAt)}
								</time>
							</li>
						))}
					</ol>
				) : (
					<p className="px-5 py-10 text-center text-sm text-muted-foreground">
						Aucune modification enregistrée.
					</p>
				)}
			</section>

			{pendingActive !== null ? (
				<div
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
					role="presentation"
				>
					<section
						aria-labelledby="status-dialog-title"
						aria-modal="true"
						className="w-full max-w-lg rounded-xl border bg-background p-6 shadow-xl"
						role="dialog"
					>
						<h2 className="text-xl font-semibold" id="status-dialog-title">
							{pendingActive
								? "Réactiver le compte ?"
								: "Désactiver le compte ?"}
						</h2>
						<p className="mt-3 text-sm leading-6 text-muted-foreground">
							{pendingActive
								? "Le membre pourra de nouveau se connecter. Une notification neutre sera envoyée par e-mail."
								: "Le membre sera immédiatement déconnecté de toutes ses sessions. Il ne pourra plus se connecter. Une notification neutre sera envoyée par e-mail."}
						</p>
						<label
							className="mt-5 block text-sm font-medium"
							htmlFor="status-reason"
						>
							Motif interne{" "}
							<span className="font-normal text-muted-foreground">
								(facultatif)
							</span>
						</label>
						<Textarea
							className="mt-2"
							id="status-reason"
							maxLength={500}
							placeholder="Visible uniquement dans l’historique administrateur"
							value={reason}
							onChange={(event) => setReason(event.currentTarget.value)}
						/>
						<div className="mt-6 flex justify-end gap-3">
							<Button
								disabled={savingStatus}
								onClick={() => setPendingActive(null)}
								variant="outline"
							>
								Annuler
							</Button>
							<Button
								disabled={savingStatus}
								onClick={changeStatus}
								variant={pendingActive ? "default" : "destructive"}
							>
								{savingStatus
									? "Enregistrement…"
									: pendingActive
										? "Confirmer la réactivation"
										: "Confirmer la désactivation"}
							</Button>
						</div>
					</section>
				</div>
			) : null}
		</main>
	);
}

function auditActionLabel(action: AdminUserAuditAction | string) {
	if (action === "name_updated") return "Nom mis à jour";
	if (action === "deactivated") return "Compte désactivé";
	if (action === "reactivated") return "Compte réactivé";
	return "Modification du compte";
}

function StatusBadge({ active, label }: { active: boolean; label: string }) {
	return (
		<span
			className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
				active
					? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
					: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
			}`}
		>
			{label}
		</span>
	);
}
