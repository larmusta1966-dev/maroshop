import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContactForm } from "./ContactForm";

// Stubs the Turnstile runtime used by ContactForm so the submit button stays
// enabled and the posted payload includes a token.
beforeEach(() => {
	window.turnstile = {
		render: vi.fn(() => "stub-widget-id"),
		reset: vi.fn(),
		remove: vi.fn(),
	} as unknown as Window["turnstile"];
});

afterEach(() => {
	vi.restoreAllMocks();
	delete (window as unknown as Record<string, unknown>)["turnstile"];
});

describe("ContactForm", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("sends the form and shows a success message", async () => {
		const user = userEvent.setup();
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({ success: true }),
		});
		vi.stubGlobal("fetch", fetchMock);
		// The real widget loads an external script; provide the same explicit
		// render API so the component receives a token without network access.
		vi.stubGlobal("turnstile", {
			render: (
				_container: HTMLElement,
				options: { callback?: (token: string) => void },
			) => {
				options.callback?.("test-turnstile-token");
				return "test-widget";
			},
			reset: vi.fn(),
			remove: vi.fn(),
		});

		render(<ContactForm />);

		await user.type(screen.getByLabelText("Nom complet *"), "Maro Test");
		await user.type(screen.getByLabelText("Email *"), "maro@example.com");
		await user.type(
			screen.getByLabelText("Message *"),
			"Bonjour, ceci est un message de test.",
		);
		await user.click(
			screen.getByRole("button", { name: "Envoyer le message" }),
		);

		await waitFor(() => {
			expect(screen.getByRole("status")).toHaveTextContent(
				"Votre message a été envoyé",
			);
		});

		expect(fetchMock).toHaveBeenCalledWith(
			"/api/contact",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: expect.stringContaining("test-turnstile-token"),
			}),
		);
	});
});
