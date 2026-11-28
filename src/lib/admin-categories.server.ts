import { asc, eq } from "drizzle-orm";

import { db } from "#/db";
import { category } from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";

export type CategoryStatusFilter = "all" | "active" | "inactive";
export type CategoryRecord = typeof category.$inferSelect;
export type CategoryTreeItem = CategoryRecord & {
	children: CategoryRecord[];
	childCount: number;
};

export class CategoryNotFoundError extends Error {
	constructor() {
		super("Category not found");
		this.name = "CategoryNotFoundError";
	}
}

export class CategoryHasChildrenError extends Error {
	constructor() {
		super("Move or delete subcategories before deleting this category");
		this.name = "CategoryHasChildrenError";
	}
}

export function slugifyCategoryName(name: string) {
	const slug = name
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return slug || "categorie";
}

async function getUniqueSlug(name: string) {
	const base = slugifyCategoryName(name);
	const existingRows = await db.select({ slug: category.slug }).from(category);
	const existing = new Set(existingRows.map((row) => row.slug));
	if (!existing.has(base)) return base;
	for (let suffix = 2; ; suffix += 1) {
		const candidate = `${base}-${suffix}`;
		if (!existing.has(candidate)) return candidate;
	}
}

function matchesStatus(record: CategoryRecord, status: CategoryStatusFilter) {
	return status === "all" || (status === "active") === record.isActive;
}

function matchesQuery(record: CategoryRecord, query: string) {
	return !query || record.name.toLocaleLowerCase("fr").includes(query);
}

export async function listAdminCategories({
	query,
	status,
}: {
	query: string;
	status: CategoryStatusFilter;
}) {
	const rows = await db.select().from(category).orderBy(asc(category.name));
	const roots = rows.filter((row) => row.parentId === null);
	const children = rows.filter((row) => row.parentId !== null);
	const normalizedQuery = query.trim().toLocaleLowerCase("fr");

	const items: CategoryTreeItem[] = roots
		.map((root) => {
			const rootMatches =
				matchesStatus(root, status) && matchesQuery(root, normalizedQuery);
			const matchingChildren = children
				.filter((child) => child.parentId === root.id)
				.filter((child) => matchesStatus(child, status))
				.filter(
					(child) =>
						!normalizedQuery ||
						rootMatches ||
						matchesQuery(child, normalizedQuery),
				);
			if (!rootMatches && matchingChildren.length === 0) return null;
			return {
				...root,
				children: matchingChildren,
				childCount: children.filter((child) => child.parentId === root.id)
					.length,
			};
		})
		.filter((item): item is CategoryTreeItem => item !== null)
		.sort((a, b) => a.name.localeCompare(b.name, "fr"));

	return {
		items,
		totalCategories: roots.length,
		totalSubcategories: children.length,
	};
}

async function assertTopLevelCategory(parentId: number) {
	const [parent] = await db
		.select({ id: category.id, parentId: category.parentId })
		.from(category)
		.where(eq(category.id, parentId))
		.limit(1);
	if (!parent || parent.parentId !== null) throw new CategoryNotFoundError();
}

export async function createAdminCategory({
	name,
	parentId,
}: {
	name: string;
	parentId?: number;
}) {
	if (parentId !== undefined) await assertTopLevelCategory(parentId);
	const slug = await getUniqueSlug(name);
	const [created] = await db
		.insert(category)
		.values({ name, slug, parentId: parentId ?? null })
		.returning();
	await invalidateCatalogCache();
	return created;
}

export async function updateAdminCategory({
	id,
	name,
	parentId,
	isActive,
}: {
	id: number;
	name: string;
	parentId?: number;
	isActive?: boolean;
}) {
	const [current] = await db
		.select()
		.from(category)
		.where(eq(category.id, id))
		.limit(1);
	if (!current) throw new CategoryNotFoundError();
	if (current.parentId !== null && parentId !== undefined) {
		await assertTopLevelCategory(parentId);
	}
	const values = {
		updatedAt: new Date(),
		...(name === undefined ? {} : { name }),
		...(current.parentId !== null && parentId !== undefined
			? { parentId }
			: {}),
		...(isActive === undefined ? {} : { isActive }),
	};
	const [updated] = await db
		.update(category)
		.set(values)
		.where(eq(category.id, id))
		.returning();
	await invalidateCatalogCache();
	return updated;
}

export async function deleteAdminCategory(id: number) {
	const [current] = await db
		.select({ id: category.id })
		.from(category)
		.where(eq(category.id, id))
		.limit(1);
	if (!current) throw new CategoryNotFoundError();
	const [child] = await db
		.select({ id: category.id })
		.from(category)
		.where(eq(category.parentId, id))
		.limit(1);
	if (child) throw new CategoryHasChildrenError();
	await db.delete(category).where(eq(category.id, id));
	await invalidateCatalogCache();
	return { deleted: true };
}
