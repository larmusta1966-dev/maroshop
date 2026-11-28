import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StorefrontProductDetail } from "#/lib/catalog.server";

const { useLoaderDataMock, cartAddMock } = vi.hoisted(() => ({
	useLoaderDataMock: vi.fn(),
	cartAddMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: Record<string, unknown>) => ({
		...options,
		useLoaderData: useLoaderDataMock,
	}),
	Link: ({
		children,
		to,
		className,
	}: {
		children: ReactNode;
		to: string;
		className?: string;
	}) => (
		<a className={className} href={to}>
			{children}
		</a>
	),
}));

vi.mock("#/lib/catalog.functions", () => ({
	getProductDetailBySlugFn: vi.fn(),
}));

vi.mock("#/lib/cart", async () => {
	const actual =
		await vi.importActual<typeof import("#/lib/cart")>("#/lib/cart");
	return {
		...actual,
		useCart: () => ({
			items: [],
			count: 0,
			subtotalAmount: 0,
			currency: "JPY",
			ready: true,
			add: cartAddMock,
			setQuantity: vi.fn(),
			remove: vi.fn(),
			clear: vi.fn(),
		}),
	};
});

import { Route } from "#/routes/products.$slug";

const ProductDetailPage = (Route as unknown as { component: () => ReactNode })
	.component;

const SAMPLE_PRODUCT: StorefrontProductDetail = {
	id: "prod-1",
	slug: "huile-olive-bio",
	name: "Huile d'Olive Vierge Extra Bio",
	shortDescription: "Huile premium de Meknès",
	description: "Pressée à froid, récolte précoce.",
	ingredients: "100% Olives Picholine",
	allergens: null,
	storageInstructions: "À l'abri de la lumière",
	countryOfOrigin: "Maroc",
	originRegion: "Meknès",
	category: {
		id: 42,
		name: "Huiles & Condiments",
		slug: "huiles-et-condiments",
	},
	images: [],
	variants: [
		{
			id: "var-out",
			sku: "HO-250",
			barcode: null,
			packLabel: "Bouteille 250ml",
			packCount: 1,
			netWeightGrams: 250,
			shippingWeightGrams: 450,
			priceAmount: 1100,
			currency: "JPY",
			availableStock: 0,
		},
		{
			id: "var-in-1",
			sku: "HO-500",
			barcode: null,
			packLabel: "Bouteille 500ml",
			packCount: 1,
			netWeightGrams: 500,
			shippingWeightGrams: 850,
			priceAmount: 1800,
			currency: "JPY",
			availableStock: 3,
		},
		{
			id: "var-in-2",
			sku: "HO-1000",
			barcode: null,
			packLabel: "Bidon 1L",
			packCount: 1,
			netWeightGrams: 1000,
			shippingWeightGrams: 1500,
			priceAmount: 3200,
			currency: "JPY",
			availableStock: 10,
		},
	],
	relatedProducts: [
		{
			id: "rel-1",
			slug: "huile-argan-culinaire",
			name: "Huile d'Argan Culinaire",
			shortDescription: "Torréfiée à froid",
			categoryName: "Huiles & Condiments",
			primaryImage: null,
			startingPriceAmount: 2200,
			currency: "JPY",
			hasStock: true,
			defaultVariantId: "rel-var-2",
			defaultVariantLabel: "500ml",
			defaultVariantSku: "AC-500",
			defaultVariantPriceAmount: 3900,
		},
		{
			id: "rel-2",
			slug: "vinaigre-figue",
			name: "Vinaigre de Figue",
			shortDescription: "Vieilli en fût",
			categoryName: "Huiles & Condiments",
			primaryImage: null,
			startingPriceAmount: 1400,
			currency: "JPY",
			hasStock: false,
			defaultVariantId: "rel-var-3",
			defaultVariantLabel: "250ml",
			defaultVariantSku: "VF-250",
			defaultVariantPriceAmount: 1400,
		},
	],
};

describe("ProductDetailPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("renders ProductNotFound when loader returns null", () => {
		useLoaderDataMock.mockReturnValue(null);
		render(<ProductDetailPage />);

		expect(screen.getByText("Produit non trouvé")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Retour à la boutique/i }),
		).toHaveAttribute("href", "/shop");
	});

	it("selects the first in-stock variant by default and allows switching variants & quantity", async () => {
		const user = userEvent.setup();
		useLoaderDataMock.mockReturnValue(SAMPLE_PRODUCT);
		render(<ProductDetailPage />);

		// First in-stock variant is var-in-1 (500ml, 1800 JPY, 3 in stock)
		expect(screen.getByText("TTC / Bouteille 500ml")).toBeInTheDocument();
		expect(screen.getByText("(Max : 3 unités)")).toBeInTheDocument();

		// Increase quantity twice (1 -> 3, capped at maxAllowed = 3)
		const incBtn = screen.getByRole("button", {
			name: "Augmenter la quantité",
		});
		await user.click(incBtn);
		await user.click(incBtn);
		expect(incBtn).toBeDisabled();

		// Switch to Bidon 1L: resets quantity to 1 and updates price/max
		await user.click(screen.getByRole("button", { name: /Bidon 1L/i }));
		expect(screen.getByText("TTC / Bidon 1L")).toBeInTheDocument();
		expect(screen.getByText("(Max : 10 unités)")).toBeInTheDocument();

		await user.click(incBtn);
		await user.click(
			screen.getByRole("button", { name: /Ajouter au panier/i }),
		);

		expect(cartAddMock).toHaveBeenCalledWith({
			variantId: "var-in-2",
			productName: "Huile d'Olive Vierge Extra Bio",
			variantLabel: "Bidon 1L",
			sku: "HO-1000",
			unitPriceAmount: 3200,
			currency: "JPY",
			quantity: 2,
		});

		// Switching to out-of-stock variant disables add-to-cart
		await user.click(screen.getByRole("button", { name: /Bouteille 250ml/i }));
		expect(
			screen.getByRole("button", {
				name: "Produit actuellement indisponible",
			}),
		).toBeDisabled();
	});

	it("renders related products and adds the in-stock default variant at its actual price", async () => {
		const user = userEvent.setup();
		useLoaderDataMock.mockReturnValue(SAMPLE_PRODUCT);
		render(<ProductDetailPage />);

		expect(screen.getByText("Vous aimerez aussi")).toBeInTheDocument();
		expect(screen.getByText("Huile d'Argan Culinaire")).toBeInTheDocument();
		expect(screen.getByText("Vinaigre de Figue")).toBeInTheDocument();

		const addRelatedBtn = screen.getByRole("button", { name: "Ajouter" });
		await user.click(addRelatedBtn);

		expect(cartAddMock).toHaveBeenCalledWith({
			variantId: "rel-var-2",
			productName: "Huile d'Argan Culinaire",
			variantLabel: "500ml",
			sku: "AC-500",
			unitPriceAmount: 3900,
			currency: "JPY",
			quantity: 1,
		});

		const soldOutRelatedBtn = screen.getByRole("button", { name: "Épuisé" });
		expect(soldOutRelatedBtn).toBeDisabled();
	});
});
