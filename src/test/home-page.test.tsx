import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StorefrontProduct } from "#/lib/catalog.server";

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
	listStorefrontProductsFn: vi.fn(),
}));

vi.mock("#/lib/cart", async () => {
	const actual =
		await vi.importActual<typeof import("#/lib/cart")>("#/lib/cart");
	return {
		...actual,
		useCart: () => ({
			lines: [],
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

import { Route } from "#/routes/index";

const HomePage = (Route as unknown as { component: () => ReactNode }).component;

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
				availableStock: 10,
			},
		],
		reviewSummary: null,
	},
	{
		id: "p2",
		slug: "safran-taliouine",
		name: "Safran de Taliouine",
		shortDescription: "Pistils purs AOP",
		category: { id: 2, name: "Épices", slug: "epices" },
		primaryImage: null,
		variants: [
			{
				id: "v2",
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

describe("HomePage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		useLoaderDataMock.mockReturnValue(SAMPLE_PRODUCTS);
	});

	it("renders the MarocShop hero, categories, and featured products", () => {
		render(<HomePage />);

		expect(
			screen.getByRole("heading", {
				name: /Les saveurs authentiques du Maroc/i,
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Découvrir la boutique/i }),
		).toHaveAttribute("href", "/shop");

		expect(screen.getByText("Explorer par catégorie")).toBeInTheDocument();
		expect(screen.getByText("Huile d'Olive Bio")).toBeInTheDocument();
		expect(screen.getByText("Safran de Taliouine")).toBeInTheDocument();
		expect(
			screen.getByText("Du producteur à votre table, en toute transparence"),
		).toBeInTheDocument();
	});

	it("adds the first in-stock variant to the cart on quick add", async () => {
		const user = userEvent.setup();
		render(<HomePage />);

		await user.click(screen.getByRole("button", { name: "Ajouter" }));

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

	it("renders empty catalog state when no products are loaded", () => {
		useLoaderDataMock.mockReturnValue([]);
		render(<HomePage />);

		expect(
			screen.getByText("Notre catalogue est en cours de préparation"),
		).toBeInTheDocument();
	});
});
