import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StorefrontProduct } from "#/lib/catalog.server";

const { useLoaderDataMock, useSearchMock, navigateMock, cartAddMock } =
	vi.hoisted(() => ({
		useLoaderDataMock: vi.fn(),
		useSearchMock: vi.fn(),
		navigateMock: vi.fn(),
		cartAddMock: vi.fn(),
	}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: Record<string, unknown>) => ({
		...options,
		useLoaderData: useLoaderDataMock,
		useSearch: useSearchMock,
		useNavigate: () => navigateMock,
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
	listStorefrontProductsFn: vi.fn(),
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

import { Route } from "#/routes/shop";

const ShopPage = (Route as unknown as { component: () => ReactNode }).component;

const SAMPLE_PRODUCTS: StorefrontProduct[] = [
	{
		id: "p1",
		slug: "huile-olive-bio",
		name: "Huile d'Olive Bio",
		shortDescription: "Pressée à froid à Meknès",
		category: { id: 1, name: "Huiles", slug: "huiles" },
		primaryImage: null,
		variants: [
			{
				id: "v1",
				sku: "HO-500",
				packLabel: "500ml",
				packCount: 1,
				priceAmount: 1800,
				currency: "JPY",
				availableStock: 12,
			},
		],
		reviewSummary: null,
	},
	{
		id: "p2",
		slug: "huile-argan-culinaire",
		name: "Huile d'Argan",
		shortDescription: "Torréfiée artisanalement",
		category: { id: 1, name: "Huiles", slug: "huiles" },
		primaryImage: null,
		variants: [
			{
				id: "v2",
				sku: "HA-250",
				packLabel: "250ml",
				packCount: 1,
				priceAmount: 3200,
				currency: "JPY",
				availableStock: 3,
			},
		],
		reviewSummary: null,
	},
	{
		id: "p3",
		slug: "safran-taliouine",
		name: "Safran de Taliouine",
		shortDescription: "Pistils purs AOP",
		category: { id: 2, name: "Épices", slug: "epices" },
		primaryImage: null,
		variants: [
			{
				id: "v3",
				sku: "SF-002",
				packLabel: "2g",
				packCount: 1,
				priceAmount: 1200,
				currency: "JPY",
				availableStock: 0,
			},
		],
		reviewSummary: null,
	},
];

describe("ShopPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		useLoaderDataMock.mockReturnValue(SAMPLE_PRODUCTS);
		useSearchMock.mockReturnValue({});
	});

	it("renders category pills with counts and stock badges", () => {
		render(<ShopPage />);

		expect(
			screen.getByRole("button", { name: "Tous (3)" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Épices (1)" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Huiles (2)" }),
		).toBeInTheDocument();

		expect(screen.getByText("3 produits trouvés")).toBeInTheDocument();
		expect(screen.getAllByText("En stock")).toHaveLength(2);
		expect(screen.getAllByText("Épuisé").length).toBeGreaterThanOrEqual(1);
	});

	it("updates search params when clicking a category pill and filters products", async () => {
		const user = userEvent.setup();
		const { rerender } = render(<ShopPage />);

		await user.click(screen.getByRole("button", { name: "Huiles (2)" }));
		expect(navigateMock).toHaveBeenCalledTimes(1);

		const searchUpdater = navigateMock.mock.calls[0][0].search as (
			prev: Record<string, unknown>,
		) => Record<string, unknown>;
		expect(searchUpdater({})).toEqual({ category: "huiles" });

		useSearchMock.mockReturnValue({ category: "huiles" });
		rerender(<ShopPage />);

		expect(screen.getByText("2 produits trouvés")).toBeInTheDocument();
		expect(screen.getByText("Huile d'Olive Bio")).toBeInTheDocument();
		expect(screen.getByText("Huile d'Argan")).toBeInTheDocument();
		expect(screen.queryByText("Safran de Taliouine")).not.toBeInTheDocument();
	});

	it("filters by search query (including SKU) and shows empty state with reset", async () => {
		const user = userEvent.setup();
		useSearchMock.mockReturnValue({ q: "SF-002" });
		const { rerender } = render(<ShopPage />);

		expect(screen.getByText("1 produit trouvé")).toBeInTheDocument();
		expect(screen.getByText("Safran de Taliouine")).toBeInTheDocument();
		expect(screen.queryByText("Huile d'Olive Bio")).not.toBeInTheDocument();

		useSearchMock.mockReturnValue({ q: "inexistant" });
		rerender(<ShopPage />);

		expect(screen.getByText("Aucun produit trouvé")).toBeInTheDocument();
		await user.click(
			screen.getByRole("button", { name: "Effacer les filtres" }),
		);
		expect(navigateMock).toHaveBeenCalledTimes(1);
	});

	it("filters in-stock products and sorts by price", () => {
		useSearchMock.mockReturnValue({ inStockOnly: true, sort: "price-desc" });
		render(<ShopPage />);

		expect(screen.getByText("2 produits trouvés")).toBeInTheDocument();
		expect(screen.queryByText("Safran de Taliouine")).not.toBeInTheDocument();

		const headings = screen.getAllByRole("heading", { level: 2 });
		expect(headings.map((h) => h.textContent)).toEqual([
			"Huile d'Argan",
			"Huile d'Olive Bio",
		]);
	});

	it("adds an in-stock product to the cart", async () => {
		const user = userEvent.setup();
		render(<ShopPage />);

		const addButtons = screen.getAllByRole("button", { name: "Ajouter" });
		await user.click(addButtons[0]);

		expect(cartAddMock).toHaveBeenCalledWith({
			variantId: "v1",
			productName: "Huile d'Olive Bio",
			variantLabel: "500ml",
			sku: "HO-500",
			unitPriceAmount: 1800,
			currency: "JPY",
			quantity: 1,
		});
	});
});
