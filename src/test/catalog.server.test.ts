import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectMock } = vi.hoisted(() => ({
	selectMock: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		select: selectMock,
	},
}));

import {
	getProductDetailBySlug,
	listStorefrontProducts,
} from "#/lib/catalog.server";

function makeWhereQuery(rows: unknown[]) {
	const chain = {
		from: vi.fn(),
		innerJoin: vi.fn(),
		leftJoin: vi.fn(),
		where: vi.fn().mockResolvedValue(rows),
	};
	chain.from.mockReturnValue(chain);
	chain.innerJoin.mockReturnValue(chain);
	chain.leftJoin.mockReturnValue(chain);
	return chain;
}

function makeOrderByQuery(rows: unknown[]) {
	const chain = {
		from: vi.fn(),
		innerJoin: vi.fn(),
		leftJoin: vi.fn(),
		where: vi.fn(),
		orderBy: vi.fn().mockResolvedValue(rows),
	};
	chain.from.mockReturnValue(chain);
	chain.innerJoin.mockReturnValue(chain);
	chain.leftJoin.mockReturnValue(chain);
	chain.where.mockReturnValue(chain);
	return chain;
}

function makeDirectOrderByQuery(rows: unknown[]) {
	const chain = {
		from: vi.fn(),
		orderBy: vi.fn().mockResolvedValue(rows),
	};
	chain.from.mockReturnValue(chain);
	return chain;
}

function makeGroupByQuery(rows: unknown[]) {
	const chain = {
		from: vi.fn(),
		innerJoin: vi.fn(),
		leftJoin: vi.fn(),
		where: vi.fn(),
		groupBy: vi.fn().mockResolvedValue(rows),
	};
	chain.from.mockReturnValue(chain);
	chain.innerJoin.mockReturnValue(chain);
	chain.leftJoin.mockReturnValue(chain);
	chain.where.mockReturnValue(chain);
	return chain;
}

describe("catalog.server", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("getProductDetailBySlug", () => {
		it("returns null if no product matches the slug", async () => {
			selectMock.mockImplementationOnce(() => makeWhereQuery([]));

			const result = await getProductDetailBySlug("non-existent-product");
			expect(result).toBeNull();
		});

		it("returns product detail with variants, stock and category", async () => {
			const translationRows = [
				{
					productId: "prod-1",
					locale: "fr",
					slug: "huile-olive-bio",
					name: "Huile d'Olive Vierge Extra Bio",
					shortDescription: "Huile premium de Meknès",
					description: "Pressée à froid, récolte précoce.",
					ingredients: "100% Olives Picholine marocaine",
					allergens: null,
					storageInstructions: "À conserver à l'abri de la lumière.",
					countryOfOrigin: "Maroc",
					originRegion: "Meknès",
					categoryId: 42,
				},
			];

			const categoryRows = [
				{
					id: 42,
					name: "Huiles & Condiments",
					slug: "huiles-et-condiments",
				},
			];

			const variantRows = [
				{
					id: "var-1",
					sku: "HO-500",
					barcode: "1234567890",
					packLabel: "Bouteille 500ml",
					packCount: 1,
					netWeightGrams: 500,
					shippingWeightGrams: 850,
					priceAmount: 1800,
					currency: "JPY",
				},
				{
					id: "var-2",
					sku: "HO-6X500",
					barcode: "1234567891",
					packLabel: "Carton 6x500ml",
					packCount: 6,
					netWeightGrams: 3000,
					shippingWeightGrams: 5200,
					priceAmount: 9800,
					currency: "JPY",
				},
			];

			const stockRows = [
				{
					variantId: "var-1",
					availableQuantity: 24,
				},
			];

			const imageRows = [
				{
					id: "img-1",
					objectKey: "products/huile-olive.jpg",
					altText: "Bouteille huile d'olive",
					isPrimary: true,
					position: 0,
					variantId: null,
				},
			];

			const chains = [
				makeWhereQuery(translationRows),
				makeWhereQuery(categoryRows),
				makeOrderByQuery(variantRows),
				makeGroupByQuery(stockRows),
				makeOrderByQuery(imageRows),
			];
			let callIndex = 0;
			selectMock.mockImplementation(() => chains[callIndex++]);

			const result = await getProductDetailBySlug("huile-olive-bio");

			expect(result).not.toBeNull();
			expect(result?.id).toBe("prod-1");
			expect(result?.name).toBe("Huile d'Olive Vierge Extra Bio");
			expect(result?.category).toEqual({
				id: 42,
				name: "Huiles & Condiments",
				slug: "huiles-et-condiments",
			});
			expect(result?.variants).toHaveLength(2);
			expect(result?.variants[0]).toEqual({
				id: "var-1",
				sku: "HO-500",
				barcode: "1234567890",
				packLabel: "Bouteille 500ml",
				packCount: 1,
				netWeightGrams: 500,
				shippingWeightGrams: 850,
				priceAmount: 1800,
				currency: "JPY",
				availableStock: 24,
			});
			// var-2 had no inventory lots, defaults to 0
			expect(result?.variants[1].availableStock).toBe(0);
			expect(result?.images).toHaveLength(1);
			expect(result?.images[0].objectKey).toBe("products/huile-olive.jpg");
		});

		it("prefers French translation when multiple locales are found", async () => {
			const translationRows = [
				{
					productId: "prod-2",
					locale: "en",
					slug: "argan-oil",
					name: "Pure Argan Oil",
					shortDescription: "Cosmetic argan oil",
					description: "100% pure",
					ingredients: null,
					allergens: null,
					storageInstructions: null,
					countryOfOrigin: "Maroc",
					originRegion: "Agadir",
					categoryId: null,
				},
				{
					productId: "prod-2",
					locale: "fr",
					slug: "argan-oil",
					name: "Huile d'Argan Pure",
					shortDescription: "Huile d'argan cosmétique",
					description: "100% pure",
					ingredients: null,
					allergens: null,
					storageInstructions: null,
					countryOfOrigin: "Maroc",
					originRegion: "Agadir",
					categoryId: null,
				},
			];

			const chains = [
				makeWhereQuery(translationRows),
				makeOrderByQuery([]), // variants
				makeOrderByQuery([]), // images
			];
			let callIndex = 0;
			selectMock.mockImplementation(() => chains[callIndex++]);

			const result = await getProductDetailBySlug("argan-oil");
			expect(result?.name).toBe("Huile d'Argan Pure");
		});
	});

	describe("listStorefrontProducts", () => {
		it("groups variants, category, images and stock by product", async () => {
			const translationRows = [
				{
					productId: "p1",
					locale: "fr",
					slug: "p1-slug",
					name: "Huile d'Olive",
					shortDescription: "Huile premium",
					categoryId: 10,
					categoryName: "Huiles",
					categorySlug: "huiles",
				},
				{
					productId: "p2",
					locale: "fr",
					slug: "p2-slug",
					name: "Produit sans variant",
					shortDescription: "Desc 2",
					categoryId: null,
					categoryName: null,
					categorySlug: null,
				},
			];

			const variantRows = [
				{
					id: "v1",
					productId: "p1",
					sku: "SKU-1",
					packLabel: "Bouteille 500ml",
					packCount: 1,
					priceAmount: 1200,
					currency: "JPY",
				},
			];

			const imageRows = [
				{
					productId: "p1",
					objectKey: "products/olive.jpg",
					altText: "Olive",
					isPrimary: true,
				},
			];

			const stockRows = [
				{
					variantId: "v1",
					availableQuantity: 15,
				},
			];

			const chains = [
				makeWhereQuery(translationRows),
				makeOrderByQuery(variantRows),
				makeDirectOrderByQuery(imageRows),
				makeGroupByQuery(stockRows),
			];
			let callIndex = 0;
			selectMock.mockImplementation(() => chains[callIndex++]);

			const results = await listStorefrontProducts();
			expect(results).toHaveLength(1);
			expect(results[0].id).toBe("p1");
			expect(results[0].category).toEqual({
				id: 10,
				name: "Huiles",
				slug: "huiles",
			});
			expect(results[0].primaryImage).toEqual({
				objectKey: "products/olive.jpg",
				altText: "Olive",
			});
			expect(results[0].variants).toHaveLength(1);
			expect(results[0].variants[0].availableStock).toBe(15);
		});
	});
});
