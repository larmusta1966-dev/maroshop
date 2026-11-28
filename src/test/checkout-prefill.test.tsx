import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useLoaderDataMock } = vi.hoisted(() => ({
	useLoaderDataMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: Record<string, unknown>) => ({
		...options,
		useLoaderData: useLoaderDataMock,
	}),
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	redirect: vi.fn(),
}));

vi.mock("#/lib/auth.functions", () => ({
	getAuthContext: vi.fn(),
}));

vi.mock("#/lib/checkout.functions", () => ({
	checkoutCartFn: vi.fn(),
	getSavedShippingAddressFn: vi.fn(),
}));

vi.mock("#/lib/cart", async () => {
	const actual =
		await vi.importActual<typeof import("#/lib/cart")>("#/lib/cart");
	return {
		...actual,
		useCart: () => ({
			lines: [
				{
					variantId: "v1",
					productName: "Huile d'Olive Bio",
					variantLabel: "500ml",
					sku: "HO-500",
					unitPriceAmount: 1800,
					currency: "JPY",
					quantity: 1,
				},
			],
			count: 1,
			total: 1800,
			ready: true,
			add: vi.fn(),
			setQuantity: vi.fn(),
			remove: vi.fn(),
			clear: vi.fn(),
		}),
	};
});

import { Route } from "#/routes/checkout";

const CheckoutPage = (Route as unknown as { component: () => ReactNode })
	.component;

describe("CheckoutPage saved shipping address pre-fill", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("pre-fills shipping form fields when a previous address exists", () => {
		useLoaderDataMock.mockReturnValue({
			recipientName: "Amina Benali",
			phone: "+81 90 1234 5678",
			addressLine1: "1-2-3 Shibuya",
			addressLine2: "Apt 4B",
			locality: "Tokyo",
			region: "Tokyo",
			postalCode: "150-0002",
			countryCode: "JP",
		});

		render(<CheckoutPage />);

		expect(
			screen.getByText("Adresse pré-remplie depuis votre dernière commande."),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Nom du destinataire")).toHaveValue(
			"Amina Benali",
		);
		expect(screen.getByLabelText("Téléphone (facultatif)")).toHaveValue(
			"+81 90 1234 5678",
		);
		expect(screen.getByLabelText("Code postal")).toHaveValue("150-0002");
		expect(screen.getByLabelText("Adresse")).toHaveValue("1-2-3 Shibuya");
		expect(screen.getByLabelText("Ville")).toHaveValue("Tokyo");
		expect(screen.getByLabelText("Code pays (2 lettres)")).toHaveValue("JP");
	});

	it("renders empty fields with JP default when no previous address exists", () => {
		useLoaderDataMock.mockReturnValue(null);

		render(<CheckoutPage />);

		expect(
			screen.queryByText("Adresse pré-remplie depuis votre dernière commande."),
		).not.toBeInTheDocument();
		expect(screen.getByLabelText("Nom du destinataire")).toHaveValue("");
		expect(screen.getByLabelText("Code pays (2 lettres)")).toHaveValue("JP");
	});
});
