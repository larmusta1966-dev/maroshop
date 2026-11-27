import { describe, expect, it } from "vitest";

import { describeCheckoutError } from "#/routes/checkout";

describe("checkout page error messages", () => {
	it("shows the mapped conflict message instead of the generic stock message", () => {
		const error = new Response("Une tentative de paiement existe déjà", {
			status: 409,
			statusText: "Une tentative de paiement existe déjà",
		});

		expect(describeCheckoutError(error)).toBe(
			"Une tentative de paiement existe déjà",
		);
	});

	it("keeps the generic stock message when no mapped message is present", () => {
		expect(describeCheckoutError(new Response("", { status: 409 }))).toBe(
			"Certains articles ne sont plus disponibles en quantité suffisante.",
		);
	});
});
