import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		to,
		className,
		onClick,
	}: {
		children: ReactNode;
		to: string;
		className?: string;
		onClick?: () => void;
	}) => (
		<a className={className} href={to} onClick={onClick}>
			{children}
		</a>
	),
}));

vi.mock("#/lib/auth.functions", () => ({
	getAuthContext: vi.fn().mockResolvedValue(null),
}));

import { StorefrontHeader } from "#/components/StorefrontHeader";
import { writeCart } from "#/lib/cart";

describe("StorefrontHeader & CartDrawer", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it("shows empty cart state and opens/closes the drawer", async () => {
		const user = userEvent.setup();
		render(<StorefrontHeader />);

		expect(screen.queryByTestId("header-cart-count")).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Ouvrir le panier" }));
		expect(screen.getByRole("dialog", { name: "Panier" })).toBeInTheDocument();
		expect(screen.getByText("Votre panier est vide")).toBeInTheDocument();

		await user.keyboard("{Escape}");
		expect(
			screen.queryByRole("dialog", { name: "Panier" }),
		).not.toBeInTheDocument();
	});

	it("syncs with writeCart, adjusts quantities, removes items, and clears cart", async () => {
		const user = userEvent.setup();
		render(<StorefrontHeader />);

		// Wait for cart to be ready
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});

		act(() => {
			writeCart([
				{
					variantId: "var-1",
					productName: "Huile d'Olive Bio",
					variantLabel: "500ml",
					sku: "HO-500",
					unitPriceAmount: 1800,
					currency: "JPY",
					quantity: 2,
				},
			]);
		});

		expect(screen.getByTestId("header-cart-count")).toHaveTextContent("2");

		await user.click(screen.getByRole("button", { name: "Ouvrir le panier" }));
		expect(screen.getByText("Votre panier (2)")).toBeInTheDocument();
		expect(screen.getByText("Huile d'Olive Bio")).toBeInTheDocument();

		// Increment quantity 2 -> 3
		await user.click(
			screen.getByRole("button", { name: "Augmenter Huile d'Olive Bio" }),
		);
		expect(screen.getByTestId("header-cart-count")).toHaveTextContent("3");

		// Decrement quantity 3 -> 2
		await user.click(
			screen.getByRole("button", { name: "Diminuer Huile d'Olive Bio" }),
		);
		expect(screen.getByTestId("header-cart-count")).toHaveTextContent("2");

		// Clear cart
		await user.click(screen.getByRole("button", { name: "Vider le panier" }));
		expect(screen.getByText("Votre panier est vide")).toBeInTheDocument();
		expect(screen.queryByTestId("header-cart-count")).not.toBeInTheDocument();
	});
});
