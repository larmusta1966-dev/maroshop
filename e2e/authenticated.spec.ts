import { expect, test } from "@playwright/test";

import { createAuthenticatedSession, deleteSession } from "./auth-helper";

test.describe("Authenticated Customer & Admin E2E", () => {
	test("loads customer account page when authenticated", async ({ page }) => {
		const { token, cookie } = await createAuthenticatedSession({
			userId: "e2e-customer-user",
			email: "e2e-customer@marocshop.test",
			name: "Client E2E",
		});

		try {
			await page.context().addCookies([cookie]);
			await page.goto("/account", { waitUntil: "networkidle" });

			await expect(
				page.getByRole("heading", { name: "Mon compte" }),
			).toBeVisible();
			await expect(page.getByText("Connecté en tant que")).toBeVisible();
		} finally {
			await deleteSession(token);
		}
	});

	test("renders checkout shipping form and updates cart quantity when authenticated", async ({
		page,
	}) => {
		const { token, cookie } = await createAuthenticatedSession({
			userId: "e2e-customer-user",
			email: "e2e-customer@marocshop.test",
			name: "Client E2E",
		});

		try {
			await page.context().addCookies([cookie]);
			await page.goto("/products/safran-taliouine-aop", {
				waitUntil: "networkidle",
			});
			await page.getByRole("button", { name: /Ajouter au panier/i }).click();
			await expect(page.getByTestId("header-cart-count")).toHaveText("1");

			await page.goto("/checkout", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Adresse de livraison" }),
			).toBeVisible();

			await page.getByRole("button", { name: "Augmenter la quantité" }).click();
			await expect(page.getByTestId("header-cart-count")).toHaveText("2");
		} finally {
			await deleteSession(token);
		}
	});

	test("loads admin dashboard and products page for store owner", async ({
		page,
	}) => {
		const adminUserId = process.env.STORE_ADMIN_USER_ID?.trim();
		test.skip(
			!adminUserId,
			"STORE_ADMIN_USER_ID must be set to run admin E2E tests",
		);
		if (!adminUserId) return;

		const { token, cookie } = await createAuthenticatedSession({
			userId: adminUserId,
			email: "e2e-admin@marocshop.test",
			name: "Admin E2E",
		});

		try {
			await page.context().addCookies([cookie]);
			await page.goto("/admin", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Vue d'ensemble" }),
			).toBeVisible();

			await page.goto("/admin/products", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Produits" }),
			).toBeVisible();
			await expect(
				page.getByText("Huile d'Olive Vierge Extra de Meknès"),
			).toBeVisible();
			await expect(
				page.getByRole("button", { name: "Ajouter une image" }).first(),
			).toBeVisible();
		} finally {
			await deleteSession(token);
		}
	});

	test("creates and deletes a category on /admin/categories", async ({
		page,
	}) => {
		const adminUserId = process.env.STORE_ADMIN_USER_ID?.trim();
		test.skip(
			!adminUserId,
			"STORE_ADMIN_USER_ID must be set to run admin E2E tests",
		);
		if (!adminUserId) return;

		const { token, cookie } = await createAuthenticatedSession({
			userId: adminUserId,
			email: "e2e-admin@marocshop.test",
			name: "Admin E2E",
		});

		const categoryName = `Catégorie E2E ${Date.now()}`;

		try {
			await page.context().addCookies([cookie]);
			await page.goto("/admin/categories", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Catégories" }),
			).toBeVisible();

			await page
				.getByRole("button", { name: "Ajouter une catégorie" })
				.click();
			const createDialog = page.getByRole("dialog", {
				name: "Ajouter une catégorie",
			});
			await createDialog.getByLabel("Nom").fill(categoryName);
			await createDialog.getByRole("button", { name: "Enregistrer" }).click();

			await expect(page.getByRole("status")).toContainText(
				"La catégorie a été créée.",
			);
			const card = page.locator("article", { hasText: categoryName });
			await expect(card).toBeVisible();

			await card.getByRole("button", { name: "Supprimer" }).click();
			const deleteDialog = page.getByRole("dialog", {
				name: "Confirmer la suppression",
			});
			await deleteDialog.getByRole("button", { name: "Supprimer" }).click();

			await expect(page.getByRole("status")).toContainText(
				"La catégorie a été supprimée.",
			);
			await expect(card).not.toBeVisible();
		} finally {
			await deleteSession(token);
		}
	});

	test("toggles lot quarantine and browses admin orders and users", async ({
		page,
	}) => {
		const adminUserId = process.env.STORE_ADMIN_USER_ID?.trim();
		test.skip(
			!adminUserId,
			"STORE_ADMIN_USER_ID must be set to run admin E2E tests",
		);
		if (!adminUserId) return;

		const { token, cookie } = await createAuthenticatedSession({
			userId: adminUserId,
			email: "e2e-admin@marocshop.test",
			name: "Admin E2E",
		});

		try {
			await page.context().addCookies([cookie]);

			await page.goto("/admin/inventory", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Stock & Lots" }),
			).toBeVisible();

			const firstQuarantineBtn = page
				.getByRole("button", { name: "Quarantaine", exact: true })
				.first();
			await firstQuarantineBtn.click();
			await expect(page.getByRole("status")).toContainText(
				"a été mis en quarantaine.",
			);

			await page
				.getByRole("button", { name: "Lever la quarantaine", exact: true })
				.first()
				.click();
			await expect(page.getByRole("status")).toContainText(
				"a été remis en stock disponible.",
			);

			await page.goto("/admin/orders", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Commandes" }),
			).toBeVisible();
			await expect(
				page.getByRole("button", { name: "Confirmées" }),
			).toBeVisible();

			await page.goto("/admin/users", { waitUntil: "networkidle" });
			await expect(
				page.getByRole("heading", { name: "Membres" }),
			).toBeVisible();
			await expect(
				page.getByRole("heading", { name: "Compte administrateur" }),
			).toBeVisible();
			await expect(
				page.getByLabel("Filtrer les membres par statut"),
			).toBeVisible();
		} finally {
			await deleteSession(token);
		}
	});
});
