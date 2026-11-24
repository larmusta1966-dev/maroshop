import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	select: vi.fn(),
	insert: vi.fn(),
	insertValues: vi.fn(),
	insertReturning: vi.fn(),
	update: vi.fn(),
	updateSet: vi.fn(),
	updateWhere: vi.fn(),
	updateReturning: vi.fn(),
	delete: vi.fn(),
	deleteWhere: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: mocks.select,
		insert: mocks.insert,
		update: mocks.update,
		delete: mocks.delete,
	},
}));

import { category } from "#/db/schema";
import {
	CategoryHasChildrenError,
	createAdminCategory,
	deleteAdminCategory,
	listAdminCategories,
	slugifyCategoryName,
	updateAdminCategory,
} from "#/lib/admin-categories.server";

function selectRows(rows: unknown[]) {
	return {
		from: () =>
			Object.assign(Promise.resolve(rows), {
				orderBy: async () => rows,
				where: () => ({ limit: async () => rows.slice(0, 1) }),
			}),
	};
}

describe("admin categories", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.select.mockImplementation(() => selectRows([]));
		mocks.insert.mockReturnValue({ values: mocks.insertValues });
		mocks.insertValues.mockReturnValue({ returning: mocks.insertReturning });
		mocks.insertReturning.mockResolvedValue([]);
		mocks.update.mockReturnValue({ set: mocks.updateSet });
		mocks.updateSet.mockReturnValue({ where: mocks.updateWhere });
		mocks.updateWhere.mockReturnValue({ returning: mocks.updateReturning });
		mocks.updateReturning.mockResolvedValue([]);
		mocks.delete.mockReturnValue({ where: mocks.deleteWhere });
		mocks.deleteWhere.mockResolvedValue(undefined);
	});

	it("creates an accent-safe unique slug", async () => {
		mocks.select.mockImplementationOnce(() => selectRows([{ slug: "ete" }]));
		mocks.insertReturning.mockResolvedValue([
			{ id: 1, name: "Été", slug: "ete-2", parentId: null, isActive: true },
		]);

		const result = await createAdminCategory({ name: "Été" });

		expect(slugifyCategoryName("  Épicerie fine  ")).toBe("epicerie-fine");
		expect(mocks.insert).toHaveBeenCalledWith(category);
		expect(mocks.insertValues).toHaveBeenCalledWith({
			name: "Été",
			slug: "ete-2",
			parentId: null,
		});
		expect(result?.slug).toBe("ete-2");
	});

	it("keeps the slug stable when a subcategory is renamed and moved", async () => {
		mocks.select
			.mockImplementationOnce(() =>
				selectRows([
					{
						id: 2,
						parentId: 1,
						name: "Femme",
						slug: "femme",
						isActive: true,
					},
				]),
			)
			.mockImplementationOnce(() => selectRows([{ id: 3, parentId: null }]));
		mocks.updateReturning.mockResolvedValue([
			{ id: 2, parentId: 3, name: "Mode femme", slug: "femme", isActive: true },
		]);

		const result = await updateAdminCategory({
			id: 2,
			name: "Mode femme",
			parentId: 3,
		});

		expect(mocks.updateSet).toHaveBeenCalledWith(
			expect.objectContaining({ name: "Mode femme", parentId: 3 }),
		);
		expect(mocks.updateSet.mock.calls[0]?.[0]).not.toHaveProperty("slug");
		expect(result?.slug).toBe("femme");
	});

	it("prevents deleting a category that still has children", async () => {
		mocks.select
			.mockImplementationOnce(() => selectRows([{ id: 1 }]))
			.mockImplementationOnce(() => selectRows([{ id: 2 }]));

		await expect(deleteAdminCategory(1)).rejects.toBeInstanceOf(
			CategoryHasChildrenError,
		);
		expect(mocks.delete).not.toHaveBeenCalled();
	});

	it("deletes a leaf category after lookup", async () => {
		mocks.select
			.mockImplementationOnce(() => selectRows([{ id: 2 }]))
			.mockImplementationOnce(() => selectRows([]));

		await expect(deleteAdminCategory(2)).resolves.toEqual({ deleted: true });
		expect(mocks.delete).toHaveBeenCalledWith(category);
		expect(mocks.deleteWhere).toHaveBeenCalledOnce();
	});

	it("filters by a matching subcategory while preserving its parent context", async () => {
		mocks.select.mockImplementationOnce(() =>
			selectRows([
				{
					id: 1,
					parentId: null,
					name: "Vêtements",
					slug: "vetements",
					isActive: true,
				},
				{
					id: 2,
					parentId: 1,
					name: "Été",
					slug: "ete",
					isActive: true,
				},
				{
					id: 3,
					parentId: 1,
					name: "Hiver",
					slug: "hiver",
					isActive: true,
				},
			]),
		);

		const result = await listAdminCategories({ query: "été", status: "all" });

		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.name).toBe("Vêtements");
		expect(result.items[0]?.children.map((item) => item.name)).toEqual(["Été"]);
	});
});
