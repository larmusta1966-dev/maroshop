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
});
