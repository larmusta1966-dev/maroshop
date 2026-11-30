const SITEVERIFY_URL =
	"https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function getTurnstileSecretKey(): string | undefined {
	return process.env.TURNSTILE_SECRET_KEY?.trim() || undefined;
}

export function isTurnstileConfigured(): boolean {
	return Boolean(getTurnstileSecretKey());
}

/**
 * Production must fail closed: if the secret is missing, OTP sends and contact
 * submissions should not silently bypass Turnstile.
 */
export function assertTurnstileConfiguredInProduction(): void {
	if (process.env.NODE_ENV === "production" && !isTurnstileConfigured()) {
		throw new Error(
			"TURNSTILE_SECRET_KEY is required in production to protect auth and contact forms.",
		);
	}
}

/**
 * Hostnames accepted from Turnstile's siteverify response. Explicit
 * TURNSTILE_ALLOWED_HOSTNAMES wins; otherwise derive them from the origin(s)
 * the app already trusts.
 */
export function getTurnstileAllowedHostnames(): string[] {
	const configured = (process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? "")
		.split(",")
		.map((hostname) => hostname.trim().toLowerCase())
		.filter(Boolean);
	if (configured.length > 0) return configured;

	const origins = [
		process.env.BETTER_AUTH_URL,
		...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "").split(","),
	]
		.map((origin) => origin?.trim())
		.filter((origin): origin is string => Boolean(origin));

	const hostnames = origins.flatMap((origin) => {
		try {
			return [new URL(origin).hostname.toLowerCase()];
		} catch {
			return [];
		}
	});

	return Array.from(new Set(hostnames));
}

type SiteverifyResponse = {
	success?: boolean;
	action?: string;
	hostname?: string;
	"error-codes"?: string[];
};

export type TurnstileVerification =
	| { ok: true }
	| {
			ok: false;
			reason:
				| "missing-token"
				| "not-configured"
				| "invalid-token"
				| "action-mismatch"
				| "hostname-mismatch"
				| "upstream-error";
	  };

export async function verifyTurnstileToken({
	token,
	expectedAction,
	remoteIp,
}: {
	token: string | null | undefined;
	expectedAction: string;
	remoteIp?: string;
}): Promise<TurnstileVerification> {
	if (!token?.trim()) {
		return { ok: false, reason: "missing-token" };
	}

	const secret = getTurnstileSecretKey();
	if (!secret) {
		if (process.env.NODE_ENV === "production") {
			console.error("Turnstile secret is not configured; rejecting request.");
			return { ok: false, reason: "not-configured" };
		}
		// Local development without credentials still needs to exercise the
		// form, mirroring the app's other optional integrations.
		console.warn("TURNSTILE_SECRET_KEY is unset; skipping siteverify in dev.");
		return { ok: true };
	}

	const body = new URLSearchParams({
		secret,
		response: token.trim(),
	});
	if (remoteIp) body.set("remoteip", remoteIp);

	try {
		const response = await fetch(SITEVERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body,
			signal: AbortSignal.timeout(10_000),
		});

		if (!response.ok) {
			console.error("Turnstile siteverify returned HTTP", response.status);
			return { ok: false, reason: "upstream-error" };
		}

		const result = (await response.json()) as SiteverifyResponse;
		if (!result.success) {
			console.warn("Turnstile rejected a token:", result["error-codes"]);
			return { ok: false, reason: "invalid-token" };
		}

		if (result.action !== expectedAction) {
			console.warn("Turnstile action mismatch:", result.action);
			return { ok: false, reason: "action-mismatch" };
		}

		const allowedHostnames = getTurnstileAllowedHostnames();
		if (
			allowedHostnames.length > 0 &&
			(!result.hostname ||
				!allowedHostnames.includes(result.hostname.toLowerCase()))
		) {
			console.warn("Turnstile hostname mismatch:", result.hostname);
			return { ok: false, reason: "hostname-mismatch" };
		}

		return { ok: true };
	} catch (error) {
		console.error("Turnstile siteverify request failed:", error);
		return { ok: false, reason: "upstream-error" };
	}
}
