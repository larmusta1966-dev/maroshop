import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import {
	createAdminCategoryFn,
	deleteAdminCategoryFn,
	listAdminCategoriesFn,
	updateAdminCategoryFn,
} from "#/lib/admin-categories.functions";
import type {
	CategoryRecord,
	CategoryStatusFilter,
	CategoryTreeItem,
} from "#/lib/admin-categories.server";

const statuses: CategoryStatusFilter[] = ["all", "active", "inactive"];

function validateSearch(search: Record<string, unknown>) {
	return {
		query: typeof search.query === "string" ? search.query.slice(0, 100) : "",
		status: statuses.includes(search.status as CategoryStatusFilter)
			? (search.status as CategoryStatusFilter)
			: "all",
	};
}

export const Route = createFileRoute("/admin/categories")({
	validateSearch,
	loaderDeps: ({ search }) => search,
	loader: ({ deps }) => listAdminCategoriesFn({ data: deps }),
	component: AdminCategoriesPage,
});

type EditorState =
	| { mode: "create"; parentId?: number }
	| { mode: "edit"; record: CategoryRecord };

function formatError(error: unknown) {
	if (
		error instanceof Error &&
		error.message.includes("Move or delete subcategories before deleting")
	) {
		return "Déplacez ou supprimez les sous-catégories avant de supprimer cette catégorie.";
	}
	return "La modification n’a pas pu être effectuée. Veuillez réessayer.";
}

function AdminCategoriesPage() {
	const result = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const [query, setQuery] = useState(search.query);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<CategoryRecord | null>(null);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	useEffect(() => setQuery(search.query), [search.query]);

	function updateSearch(next: Partial<typeof search>) {
		void navigate({ search: (previous) => ({ ...previous, ...next }) });
	}

	function submitSearch(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		updateSearch({ query: query.trim() });
	}

	async function saveCategory(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!editor) return;
		const data = new FormData(event.currentTarget);
		const name = String(data.get("name") ?? "").trim();
		const isActive = data.get("isActive") === "on";
		setBusy(true);
		setError("");
		setNotice("");
		try {
			if (editor.mode === "create") {
				await createAdminCategoryFn({
					data: { name, parentId: editor.parentId },
				});
				setNotice(
					editor.parentId
						? "La sous-catégorie a été créée."
						: "La catégorie a été créée.",
				);
			} else {
				const parentValue = String(data.get("parentId") ?? "");
				await updateAdminCategoryFn({
					data: {
						id: editor.record.id,
						name,
						isActive,
						...(editor.record.parentId === null
							? {}
							: { parentId: Number(parentValue) }),
					},
				});
				setNotice("Les modifications ont été enregistrées.");
			}
			setEditor(null);
			await router.invalidate();
		} catch (caught) {
			setError(formatError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function toggleStatus(record: CategoryRecord) {
		setBusy(true);
		setNotice("");
		setError("");
		try {
			await updateAdminCategoryFn({
				data: { id: record.id, name: record.name, isActive: !record.isActive },
			});
			setNotice(
				record.isActive
					? "L’élément a été désactivé."
					: "L’élément a été activé.",
			);
			await router.invalidate();
		} catch (caught) {
			setError(formatError(caught));
		} finally {
			setBusy(false);
		}
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await deleteAdminCategoryFn({ data: { id: deleteTarget.id } });
			setNotice(
				deleteTarget.parentId === null
					? "La catégorie a été supprimée."
					: "La sous-catégorie a été supprimée.",
			);
			setDeleteTarget(null);
			await router.invalidate();
		} catch (caught) {
			setError(formatError(caught));
		} finally {
			setBusy(false);
		}
	}

	const roots = result.items;

	return (
		<main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="text-sm font-medium text-primary">Administration</p>
					<h1 className="mt-1 text-3xl font-bold tracking-tight">Catégories</h1>
					<p className="mt-2 text-muted-foreground">
						Organisez les catégories et sous-catégories de la boutique.
					</p>
				</div>
				<Button onClick={() => setEditor({ mode: "create" })}>
					Ajouter une catégorie
				</Button>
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

			<section className="mt-7 rounded-xl border bg-card shadow-sm">
				<div className="flex flex-col gap-4 border-b p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
					<form
						className="flex w-full gap-2 sm:max-w-lg"
						onSubmit={submitSearch}
					>
						<label className="sr-only" htmlFor="category-search">
							Rechercher une catégorie
						</label>
						<Input
							id="category-search"
							maxLength={100}
							value={query}
							placeholder="Nom de catégorie ou sous-catégorie"
							onChange={(event) => setQuery(event.currentTarget.value)}
						/>
						<Button type="submit">Rechercher</Button>
					</form>
					<label className="flex items-center gap-2 text-sm font-medium">
						<span>Afficher</span>
						<select
							aria-label="Filtrer par statut"
							className="h-9 rounded-md border bg-background px-3"
							value={search.status}
							onChange={(event) =>
								updateSearch({
									status: event.currentTarget.value as CategoryStatusFilter,
								})
							}
						>
							<option value="all">Toutes</option>
							<option value="active">Actives</option>
							<option value="inactive">Inactives</option>
						</select>
					</label>
				</div>

				<div className="space-y-4 p-4 sm:p-5">
					{roots.length ? (
						roots.map((root) => (
							<CategoryCard
								key={root.id}
								root={root}
								busy={busy}
								onCreateChild={() =>
									setEditor({ mode: "create", parentId: root.id })
								}
								onDelete={(record) => setDeleteTarget(record)}
								onEdit={(record) => setEditor({ mode: "edit", record })}
								onToggle={toggleStatus}
							/>
						))
					) : (
						<div className="py-12 text-center">
							<h2 className="font-semibold">Aucune catégorie trouvée</h2>
							<p className="mt-2 text-sm text-muted-foreground">
								Essayez une autre recherche ou ajoutez une catégorie.
							</p>
						</div>
					)}
				</div>

				<footer className="border-t px-4 py-3 text-sm text-muted-foreground sm:px-5">
					{result.totalCategories} catégories · {result.totalSubcategories}{" "}
					sous-catégories
				</footer>
			</section>

			{editor ? (
				<CategoryEditor
					categories={roots}
					busy={busy}
					error={error}
					editor={editor}
					onClose={() => setEditor(null)}
					onSubmit={saveCategory}
				/>
			) : null}
			{deleteTarget ? (
				<Dialog
					title="Confirmer la suppression"
					onClose={() => setDeleteTarget(null)}
				>
					<p className="text-sm text-muted-foreground">
						Voulez-vous supprimer « {deleteTarget.name} » ? Cette action est
						définitive.
					</p>
					{error ? (
						<p className="mt-3 text-sm text-destructive" role="alert">
							{error}
						</p>
					) : null}
					<div className="mt-6 flex justify-end gap-2">
						<Button onClick={() => setDeleteTarget(null)} variant="outline">
							Annuler
						</Button>
						<Button
							disabled={busy}
							onClick={confirmDelete}
							variant="destructive"
						>
							Supprimer
						</Button>
					</div>
				</Dialog>
			) : null}
		</main>
	);
}

function CategoryCard({
	root,
	busy,
	onCreateChild,
	onDelete,
	onEdit,
	onToggle,
}: {
	root: CategoryTreeItem;
	busy: boolean;
	onCreateChild: () => void;
	onDelete: (record: CategoryRecord) => void;
	onEdit: (record: CategoryRecord) => void;
	onToggle: (record: CategoryRecord) => void;
}) {
	return (
		<article className="overflow-hidden rounded-lg border">
			<div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 p-4">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="font-semibold">{root.name}</h2>
						<StatusBadge active={root.isActive} />
					</div>
					<p className="mt-1 text-xs text-muted-foreground">/{root.slug}</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						disabled={busy}
						onClick={onCreateChild}
						size="sm"
						variant="outline"
					>
						Ajouter une sous-catégorie
					</Button>
					<ActionButtons
						busy={busy}
						record={root}
						canDelete={root.childCount === 0}
						onDelete={onDelete}
						onEdit={onEdit}
						onToggle={onToggle}
					/>
				</div>
			</div>
			{root.children.length ? (
				<ul className="divide-y">
					{root.children.map((child) => (
						<li
							className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 pl-8"
							key={child.id}
						>
							<div className="min-w-0">
								<div className="flex flex-wrap items-center gap-2">
									<span className="font-medium">{child.name}</span>
									<StatusBadge active={child.isActive} />
									{!root.isActive && child.isActive ? (
										<span className="text-xs text-muted-foreground">
											Masquée par sa catégorie
										</span>
									) : null}
								</div>
								<p className="mt-1 text-xs text-muted-foreground">
									/{root.slug}/{child.slug}
								</p>
							</div>
							<ActionButtons
								busy={busy}
								record={child}
								canDelete
								onDelete={onDelete}
								onEdit={onEdit}
								onToggle={onToggle}
							/>
						</li>
					))}
				</ul>
			) : (
				<p className="px-4 py-3 pl-8 text-sm text-muted-foreground">
					{root.childCount > 0
						? "Aucune sous-catégorie ne correspond à ces filtres"
						: "Aucune sous-catégorie"}
				</p>
			)}
			{root.childCount === 0 ? (
				<p className="border-t px-4 py-2 text-xs text-muted-foreground">
					Vous pouvez supprimer cette catégorie, car elle ne contient aucune
					sous-catégorie.
				</p>
			) : null}
		</article>
	);
}

function ActionButtons({
	record,
	busy,
	canDelete,
	onDelete,
	onEdit,
	onToggle,
}: {
	record: CategoryRecord;
	busy: boolean;
	canDelete: boolean;
	onDelete: (record: CategoryRecord) => void;
	onEdit: (record: CategoryRecord) => void;
	onToggle: (record: CategoryRecord) => void;
}) {
	return (
		<div className="flex flex-wrap gap-2">
			<Button
				disabled={busy}
				onClick={() => onEdit(record)}
				size="sm"
				variant="ghost"
			>
				Modifier
			</Button>
			<Button
				disabled={busy}
				onClick={() => onToggle(record)}
				size="sm"
				variant="ghost"
			>
				{record.isActive ? "Désactiver" : "Activer"}
			</Button>
			<Button
				disabled={busy || !canDelete}
				onClick={() => onDelete(record)}
				size="sm"
				variant="ghost"
			>
				Supprimer
			</Button>
		</div>
	);
}

function CategoryEditor({
	categories,
	busy,
	error,
	editor,
	onClose,
	onSubmit,
}: {
	categories: CategoryTreeItem[];
	busy: boolean;
	error: string;
	editor: EditorState;
	onClose: () => void;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
	const isEdit = editor.mode === "edit";
	const record = isEdit ? editor.record : null;
	const isSubcategory = isEdit
		? record?.parentId !== null
		: editor.parentId !== undefined;
	const initialParent = isEdit ? record?.parentId : editor.parentId;
	return (
		<Dialog
			title={
				isEdit
					? isSubcategory
						? "Modifier la sous-catégorie"
						: "Modifier la catégorie"
					: editor.parentId
						? "Ajouter une sous-catégorie"
						: "Ajouter une catégorie"
			}
			onClose={onClose}
		>
			<form className="space-y-4" onSubmit={onSubmit}>
				<label
					className="block space-y-1.5 text-sm font-medium"
					htmlFor="category-name"
				>
					<span>Nom</span>
					<Input
						autoFocus
						defaultValue={record?.name ?? ""}
						id="category-name"
						maxLength={80}
						minLength={1}
						name="name"
						required
					/>
				</label>
				{error ? (
					<p className="text-sm text-destructive" role="alert">
						{error}
					</p>
				) : null}
				{isSubcategory && isEdit ? (
					<label className="block space-y-1.5 text-sm font-medium">
						<span>Catégorie parente</span>
						<select
							className="h-10 w-full rounded-md border bg-background px-3 font-normal"
							defaultValue={initialParent ?? ""}
							name="parentId"
							required
						>
							{categories.map((categoryItem) => (
								<option key={categoryItem.id} value={categoryItem.id}>
									{categoryItem.name}
								</option>
							))}
						</select>
					</label>
				) : null}
				{isEdit ? (
					<label className="flex items-center gap-2 text-sm">
						<input
							defaultChecked={record?.isActive}
							name="isActive"
							type="checkbox"
						/>
						Actif
					</label>
				) : null}
				{record ? (
					<p className="text-xs text-muted-foreground">
						Identifiant d’URL : /{record.slug} (conservé après renommage)
					</p>
				) : null}
				<div className="flex justify-end gap-2 pt-2">
					<Button
						disabled={busy}
						onClick={onClose}
						type="button"
						variant="outline"
					>
						Annuler
					</Button>
					<Button disabled={busy} type="submit">
						{busy ? "Enregistrement…" : "Enregistrer"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

function Dialog({
	children,
	title,
	onClose,
}: {
	children: React.ReactNode;
	title: string;
	onClose: () => void;
}) {
	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
			<div
				aria-labelledby="category-dialog-title"
				aria-modal="true"
				className="w-full max-w-lg rounded-xl border bg-card p-5 shadow-xl"
				role="dialog"
			>
				<div className="mb-5 flex items-center justify-between gap-3">
					<h2 className="text-lg font-semibold" id="category-dialog-title">
						{title}
					</h2>
					<button
						aria-label="Fermer"
						className="rounded p-1 text-muted-foreground hover:bg-muted"
						onClick={onClose}
						type="button"
					>
						×
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}

function StatusBadge({ active }: { active: boolean }) {
	return (
		<span
			className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
				active
					? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
					: "bg-muted text-muted-foreground"
			}`}
		>
			{active ? "Active" : "Inactive"}
		</span>
	);
}
