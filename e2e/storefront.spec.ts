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

	test("switches variants, updates quantity, and renders seeded product image on product detail page", async ({
		page,
	}) => {
		await page.goto("/products/huile-olive-vierge-meknes", {
			waitUntil: "networkidle",
		});

		await expect(
			page.getByRole("heading", {
				name: "Huile d'Olive Vierge Extra de Meknès",
			}),
		).toBeVisible();

		const primaryImg = page.locator('img[src="/images/Mina_EVOO-500mL_01.png"]');
		await expect(primaryImg.first()).toBeVisible();

		// Switch from 500 ml to 1 L variant
		await page.getByRole("button", { name: /Bidon 1 L/i }).click();
		await expect(page.getByText("TTC / Bidon 1 L")).toBeVisible();

		// Increase quantity to 2 and add to cart
		await page.getByRole("button", { name: "Augmenter la quantité" }).click();
		await page.getByRole("button", { name: /Ajouter au panier/i }).click();

		await expect(page.getByTestId("header-cart-count")).toHaveText("2");

		await page.getByRole("button", { name: "Ouvrir le panier" }).click();
		const dialog = page.getByRole("dialog", { name: "Panier" });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText("Bidon 1 L")).toBeVisible();
	});

	test("filters shop by category pill and updates quantity inside cart drawer", async ({
		page,
	}) => {
		await page.goto("/shop", { waitUntil: "networkidle" });

		await page.getByRole("button", { name: "Épices & Safran" }).click();
		await expect(page).toHaveURL(/category=epices-safran/);
		await expect(page.getByText("Safran Pur de Taliouine")).toBeVisible();

		await page.getByRole("button", { name: "Ajouter" }).first().click();
		await expect(page.getByTestId("header-cart-count")).toHaveText("1");

		await page.getByRole("button", { name: "Ouvrir le panier" }).click();
		const dialog = page.getByRole("dialog", { name: "Panier" });
		await expect(dialog).toBeVisible();
		await dialog.getByRole("button", { name: /^Augmenter / }).click();
		await expect(page.getByTestId("header-cart-count")).toHaveText("2");
	});

	test("redirects unauthenticated users from protected routes to sign-in", async ({
		page,
	}) => {
		await page.goto("/account", { waitUntil: "networkidle" });
		await expect(page).toHaveURL(/\/sign-in/);
		await expect(
			page.getByRole("heading", { name: "Connexion ou inscription" }),
		).toBeVisible();

		await page.goto("/checkout", { waitUntil: "networkidle" });
		await expect(page).toHaveURL(/\/sign-in\?redirect=%2Fcheckout/);

		await page.goto("/admin", { waitUntil: "networkidle" });
		await expect(page).toHaveURL(/\/sign-in/);
	});

	test("renders the contact page and submits the contact form", async ({
		page,
	}) => {
		await page.route("**/api/contact", async (route) => {
			const payload = route.request().postDataJSON() as {
				name?: string;
				email?: string;
				message?: string;
			};
			expect(payload.name).toBe("Amina Benali");
			expect(payload.email).toBe("amina@example.com");
			expect(payload.message).toBe(
				"Bonjour, avez-vous du safran en coffret cadeau ?",
			);
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ success: true, id: "e2e-msg-1" }),
			});
		});

		await page.goto("/contact", { waitUntil: "networkidle" });
		await expect(
			page.getByRole("heading", { name: "Contactez-nous" }),
		).toBeVisible();
		await expect(
			page.getByRole("link", { name: "contact@marocshop.jp" }),
		).toBeVisible();

		await page.getByLabel("Nom complet *").fill("Amina Benali");
		await page.getByLabel("Email *").fill("amina@example.com");
		await page
			.getByLabel("Message *")
			.fill("Bonjour, avez-vous du safran en coffret cadeau ?");
		await page.getByRole("button", { name: "Envoyer le message" }).click();

		await expect(page.getByRole("status")).toContainText(
			"Merci ! Votre message a été envoyé avec succès.",
		);
		await expect(page.getByLabel("Nom complet *")).toHaveValue("");
	});
});
