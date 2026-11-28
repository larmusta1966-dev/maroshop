import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock, insertMock, updateMock, transactionMock } = vi.hoisted(
	() => ({
		selectMock: vi.fn(),
		insertMock: vi.fn(),
		updateMock: vi.fn(),
		transactionMock: vi.fn(),
	}),
);

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
		insert: insertMock,
		update: updateMock,
		transaction: transactionMock,
	},
}));

import {
	AdminProductImageNotFoundError,
	AdminProductNotFoundError,
	addAdminProductImage,
	createAdminProduct,
	createAdminVariant,
	deleteAdminProductImage,
	listAdminProducts,
	setAdminProductPrimaryImage,
	slugifyProductName,
	updateAdminProduct,
} from "#/lib/admin-products.server";

describe("slugifyProductName", () => {
	it("normalizes accents and punctuation into URL-safe slugs", () => {
		expect(slugifyProductName("Huile d'Argan Bio — 250 ml")).toBe(
			"huile-d-argan-bio-250-ml",
		);
	});
});

describe("listAdminProducts", () => {
	beforeEach(() => {
		selectMock.mockReset();
	});

	it("returns empty products with category options when no products exist", async () => {
		selectMock
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				innerJoin: vi.fn().mockReturnThis(),
				leftJoin: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([{ id: 1, name: "Huiles" }]),
			});

		const result = await listAdminProducts();

		expect(result).toEqual({
			products: [],
			categories: [{ id: 1, name: "Huiles" }],
		});
		expect(selectMock).toHaveBeenCalledTimes(2);
	});

	it("groups variants under their products", async () => {
		const createdAt = new Date("2026-11-27T10:00:00.000Z");
		selectMock
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				innerJoin: vi.fn().mockReturnThis(),
				leftJoin: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([
					{
						id: "prod-1",
						categoryId: 1,
						categoryName: "Huiles",
						status: "active",
						countryOfOrigin: "Maroc",
						originRegion: "Souss",
						slug: "huile-d-argan",
						name: "Huile d'argan",
						shortDescription: "Pure",
						description: null,
						createdAt,
					},
				]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([{ id: 1, name: "Huiles" }]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([
					{
						id: "var-1",
						productId: "prod-1",
						sku: "ARG-250",
						packLabel: "250 ml",
						packCount: 1,
						priceAmount: 1800,
						currency: "JPY",
						isActive: true,
						sortOrder: 0,
					},
				]),
			})
			.mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockResolvedValue([
					{
						id: "img-1",
						productId: "prod-1",
						objectKey: "Mina_EVOO-500mL_01.png",
						altText: "Huile",
						mimeType: "image/png",
						width: 5000,
						height: 5000,
						position: 0,
						isPrimary: true,
					},
				]),
			});

		const result = await listAdminProducts();

		expect(result.products).toHaveLength(1);
		expect(result.products[0]?.variants).toHaveLength(1);
		expect(result.products[0]?.variants[0]?.sku).toBe("ARG-250");
		expect(result.products[0]?.images).toHaveLength(1);
		expect(result.products[0]?.images[0]?.objectKey).toBe(
			"Mina_EVOO-500mL_01.png",
		);
	});
});

describe("createAdminProduct & updateAdminProduct", () => {
	beforeEach(() => {
		transactionMock.mockReset();
	});

	it("creates a product and its French translation in one transaction", async () => {
		const txInsertValues = vi.fn().mockResolvedValue(undefined);
		const tx = {
			insert: vi
				.fn()
				.mockReturnValueOnce({
					values: vi.fn().mockReturnThis(),
					returning: vi
						.fn()
						.mockResolvedValue([{ id: "prod-1", status: "draft" }]),
				})
				.mockReturnValueOnce({
					values: txInsertValues,
				}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const created = await createAdminProduct({
			name: "Safran de Taliouine",
			status: "draft",
		});

		expect(created).toEqual({
			id: "prod-1",
			slug: "safran-de-taliouine",
			status: "draft",
		});
		expect(txInsertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				productId: "prod-1",
				locale: "fr",
				slug: "safran-de-taliouine",
				name: "Safran de Taliouine",
			}),
		);
	});

	it("throws AdminProductNotFoundError when updating a missing product", async () => {
		const tx = {
			update: vi.fn().mockReturnValueOnce({
				set: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				returning: vi.fn().mockResolvedValue([]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			updateAdminProduct({
				id: "missing-prod",
				name: "Test",
				status: "active",
			}),
		).rejects.toBeInstanceOf(AdminProductNotFoundError);
	});
});

describe("createAdminVariant", () => {
	beforeEach(() => {
		selectMock.mockReset();
		insertMock.mockReset();
	});

	it("throws AdminProductNotFoundError when the parent product does not exist", async () => {
		selectMock.mockReturnValueOnce({
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			limit: vi.fn().mockResolvedValue([]),
		});

		await expect(
			createAdminVariant({
				productId: "missing-prod",
				sku: "SKU-1",
				packLabel: "100 g",
				packCount: 1,
				priceAmount: 1000,
				currency: "jpy",
				isActive: true,
			}),
		).rejects.toBeInstanceOf(AdminProductNotFoundError);
	});

	it("inserts a variant with uppercased currency", async () => {
		selectMock.mockReturnValueOnce({
			from: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			limit: vi.fn().mockResolvedValue([{ id: "prod-1" }]),
		});
		const valuesMock = vi.fn().mockReturnThis();
		insertMock.mockReturnValueOnce({
			values: valuesMock,
			returning: vi.fn().mockResolvedValue([{ id: "var-1", sku: "SAF-01" }]),
		});

		const created = await createAdminVariant({
			productId: "prod-1",
			sku: "SAF-01",
			packLabel: "1 g",
			packCount: 1,
			priceAmount: 2500,
			currency: "jpy",
			isActive: true,
		});

		expect(created).toEqual({ id: "var-1", sku: "SAF-01" });
		expect(valuesMock).toHaveBeenCalledWith(
			expect.objectContaining({
				productId: "prod-1",
				sku: "SAF-01",
				currency: "JPY",
			}),
		);
	});
});

describe("admin product images", () => {
	beforeEach(() => {
		transactionMock.mockReset();
	});

	it("adds the first product image as primary", async () => {
		const insertValuesMock = vi.fn().mockReturnThis();
		const tx = {
			select: vi
				.fn()
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					limit: vi.fn().mockResolvedValue([{ id: "prod-1" }]),
				})
				.mockReturnValueOnce({
					from: vi.fn().mockReturnThis(),
					where: vi.fn().mockReturnThis(),
					orderBy: vi.fn().mockResolvedValue([]),
				}),
			insert: vi.fn().mockReturnValueOnce({
				values: insertValuesMock,
				returning: vi.fn().mockResolvedValue([
					{
						id: "img-1",
						objectKey: "Mina_EVOO-500mL_01.png",
						isPrimary: true,
					},
				]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const created = await addAdminProductImage({
			productId: "prod-1",
			objectKey: "/Mina_EVOO-500mL_01.png",
			altText: "Huile",
		});

		expect(created).toEqual({
			id: "img-1",
			objectKey: "Mina_EVOO-500mL_01.png",
			isPrimary: true,
		});
		expect(insertValuesMock).toHaveBeenCalledWith(
			expect.objectContaining({
				objectKey: "Mina_EVOO-500mL_01.png",
				isPrimary: true,
				position: 0,
			}),
		);
	});

	it("throws AdminProductImageNotFoundError when setting primary on a missing image", async () => {
		const tx = {
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([]),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		await expect(
			setAdminProductPrimaryImage({
				productId: "prod-1",
				imageId: "missing-img",
			}),
		).rejects.toBeInstanceOf(AdminProductImageNotFoundError);
	});

	it("promotes the next image when deleting the primary image", async () => {
		const updateSetMock = vi.fn().mockReturnThis();
		const tx = {
			delete: vi.fn().mockReturnValueOnce({
				where: vi.fn().mockReturnThis(),
				returning: vi
					.fn()
					.mockResolvedValue([{ id: "img-1", isPrimary: true }]),
			}),
			select: vi.fn().mockReturnValueOnce({
				from: vi.fn().mockReturnThis(),
				where: vi.fn().mockReturnThis(),
				orderBy: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([{ id: "img-2" }]),
			}),
			update: vi.fn().mockReturnValueOnce({
				set: updateSetMock,
				where: vi.fn().mockResolvedValue(undefined),
			}),
		};
		transactionMock.mockImplementationOnce((fn: (t: typeof tx) => unknown) =>
			fn(tx),
		);

		const deleted = await deleteAdminProductImage({
			productId: "prod-1",
			imageId: "img-1",
		});

		expect(deleted).toEqual({ id: "img-1" });
		expect(updateSetMock).toHaveBeenCalledWith({ isPrimary: true });
	});
});
