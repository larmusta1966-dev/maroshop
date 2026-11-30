import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { verifyTurnstileToken } from "#/lib/turnstile.server";

const fetchMock = vi.fn();

function mockSiteverify(response: unknown, ok = true) {
	return {
		ok,
		status: ok ? 200 : 500,
		json: async () => response,
	};
}

describe("verifyTurnstileToken", () => {
	beforeEach(() => {
		vi.stubGlobal("fetch", fetchMock);
		process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
		process.env.TURNSTILE_ALLOWED_HOSTNAMES = "marocshop.jp";
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		fetchMock.mockReset();
		delete process.env.TURNSTILE_SECRET_KEY;
		delete process.env.TURNSTILE_ALLOWED_HOSTNAMES;
	});

	it("accepts a token with the expected action and hostname", async () => {
		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: true,
				action: "contact",
				hostname: "marocshop.jp",
			}),
		);

		await expect(
			verifyTurnstileToken({
				token: "valid-token",
				expectedAction: "contact",
				remoteIp: "203.0.113.5",
			}),
		).resolves.toEqual({ ok: true });

		const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		const body = new URLSearchParams(init.body as string);
		expect(body.get("secret")).toBe("turnstile-secret");
		expect(body.get("response")).toBe("valid-token");
		expect(body.get("remoteip")).toBe("203.0.113.5");
	});

	it("rejects a missing token without calling siteverify", async () => {
		await expect(
			verifyTurnstileToken({ token: "  ", expectedAction: "contact" }),
		).resolves.toEqual({ ok: false, reason: "missing-token" });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("rejects an invalid token", async () => {
		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: false,
				"error-codes": ["invalid-input-response"],
			}),
		);

		await expect(
			verifyTurnstileToken({
				token: "bad-token",
				expectedAction: "contact",
			}),
		).resolves.toEqual({ ok: false, reason: "invalid-token" });
	});

	it("rejects a token minted for another action", async () => {
		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: true,
				action: "sign-in",
				hostname: "marocshop.jp",
			}),
		);

		await expect(
			verifyTurnstileToken({
				token: "valid-token",
				expectedAction: "contact",
			}),
		).resolves.toEqual({ ok: false, reason: "action-mismatch" });
	});

	it("rejects a token issued for an unapproved hostname", async () => {
		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: true,
				action: "contact",
				hostname: "evil.example",
			}),
		);

		await expect(
			verifyTurnstileToken({
				token: "valid-token",
				expectedAction: "contact",
			}),
		).resolves.toEqual({ ok: false, reason: "hostname-mismatch" });
	});

	it("fails closed on siteverify HTTP errors", async () => {
		fetchMock.mockResolvedValueOnce(mockSiteverify({}, false));

		await expect(
			verifyTurnstileToken({
				token: "valid-token",
				expectedAction: "contact",
			}),
		).resolves.toEqual({ ok: false, reason: "upstream-error" });
	});

	it("replays a consumed token as invalid", async () => {
		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: true,
				action: "contact",
				hostname: "marocshop.jp",
			}),
		);
		await expect(
			verifyTurnstileToken({
				token: "new-token",
				expectedAction: "contact",
		}),
		).resolves.toEqual({ ok: true });

		fetchMock.mockResolvedValueOnce(
			mockSiteverify({
				success: false,
				"error-codes": ["already-submitted"],
			}),
		);
		// Reusing the same token a second time should fail (single-use token).
		await expect(
			verifyTurnstileToken({
				token: "new-token",
				expectedAction: "contact",
		}),
		).resolves.toEqual({ ok: false, reason: "invalid-token" });
	});
});
