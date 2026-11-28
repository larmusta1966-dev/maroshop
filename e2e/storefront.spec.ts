import { expect, test } from "@playwright/test";

test.describe("Storefront & Cart Drawer E2E", () => {
	test("displays MarocShop homepage and navigates to shop", async ({ page }) => {
		await page.goto("/", { waitUntil: "networkidle" });

		await expect(
			page.getByRole("heading", {
				name: /Les saveurs authentiques du Maroc/i,
			}),
		).toBeVisible();

		await page.getByRole("link", { name: /Découvrir la boutique/i }).click();
		await expect(page).toHaveURL(/\/shop$/);
		await expect(
			page.getByRole("heading", { name: "Boutique en ligne" }),
		).toBeVisible();
	});

	test("navigates shop filters, updates cart drawer, and reaches checkout", async ({
		page,
	}) => {
		await page.goto("/shop", { waitUntil: "networkidle" });

		await expect(
			page.getByRole("heading", { name: "Boutique en ligne" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Ouvrir le panier" }),
		).toBeVisible();

		// Search input updates URL search params and shows reset button
		const searchInput = page.getByLabel("Rechercher des produits");
		await searchInput.fill("produit-qui-nexiste-pas-xyz");
		await expect(page).toHaveURL(/q=produit-qui-nexiste-pas-xyz/);
		await expect(page.getByText("Aucun produit trouvé")).toBeVisible();
		await page.getByRole("button", { name: "Effacer les filtres" }).click();
		await expect(page).toHaveURL(/\/shop$/);

		// Check if seeded in-stock products exist; if so, test full product -> cart -> checkout flow
		const addButtons = page.getByRole("button", { name: "Ajouter" });
		const count = await addButtons.count();

		if (count > 0) {
			const firstProductLink = page.locator("article a").first();
			await firstProductLink.click();

			await expect(page).toHaveURL(/\/products\//);
			const addToCartBtn = page.getByRole("button", {
				name: /Ajouter au panier/i,
			});
			if (await addToCartBtn.isEnabled()) {
				await addToCartBtn.click();
				await expect(page.getByTestId("header-cart-count")).toHaveText("1");
			} else {
				await page.goto("/shop", { waitUntil: "networkidle" });
				await addButtons.first().click();
				await expect(page.getByTestId("header-cart-count")).toHaveText("1");
			}

			await page.getByRole("button", { name: "Ouvrir le panier" }).click();
			const dialog = page.getByRole("dialog", { name: "Panier" });
			await expect(dialog).toBeVisible();
			await expect(dialog.getByText("Votre panier (1)")).toBeVisible();

			await dialog.getByRole("link", { name: "Passer la commande" }).click();
			await expect(page).toHaveURL(/\/checkout/);
		} else {
			// Empty catalog: verify empty cart drawer, then seed localStorage cart and verify drawer -> checkout
			await page.getByRole("button", { name: "Ouvrir le panier" }).click();
			const dialog = page.getByRole("dialog", { name: "Panier" });
			await expect(dialog).toBeVisible();
			await expect(dialog.getByText("Votre panier est vide")).toBeVisible();
			await dialog.getByRole("button", { name: "Fermer le panier" }).click();
			await expect(dialog).not.toBeVisible();

			await page.evaluate(() => {
				window.localStorage.setItem(
					"maroshop:cart:v1",
					JSON.stringify([
						{
							variantId: "e2e-var-1",
							productName: "Huile d'Olive Bio",
							variantLabel: "500ml",
							sku: "HO-500",
							unitPriceAmount: 1800,
							currency: "JPY",
							quantity: 1,
						},
					]),
				);
				window.dispatchEvent(new Event("maroshop:cart-updated"));
			});

			await expect(page.getByTestId("header-cart-count")).toHaveText("1");
			await page.getByRole("button", { name: "Ouvrir le panier" }).click();
			await expect(dialog.getByText("Huile d'Olive Bio")).toBeVisible();
			await dialog.getByRole("link", { name: "Passer la commande" }).click();
			await expect(page).toHaveURL(/\/checkout/);
		}
	});
});
