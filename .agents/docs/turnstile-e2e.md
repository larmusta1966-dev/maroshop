# Turnstile end-to-end validation

Manual check that real tokens pass and replays fail. Requires a real secret — never put it in this file.

## Prerequisites
- `TURNSTILE_SECRET_KEY` is set in `.env.local` (and in the production secret store) and matches the widget in the Turnstile dashboard.
- `VITE_TURNSTILE_SITE_KEY` matches the same widget.
- The widget's hostname allowlist in the dashboard includes the hosts you test: `localhost` for dev, `marocshop.jp` for live.
- Optionally set `TURNSTILE_ALLOWED_HOSTNAMES` explicitly; otherwise it is derived from `BETTER_AUTH_URL` / `BETTER_AUTH_TRUSTED_ORIGINS`.

## Run
1. `bun run dev`
2. For each surface, submit once with a fresh token, then resubmit the same token and confirm rejection:
   - **Sign-in** `http://localhost:3000/sign-in`: enter any email, complete the widget, send OTP, then resend with the same token.
   - **Contact** `http://localhost:3000/contact`: fill the form and submit, then resubmit with the same token.

## Success
- Fresh token: OTP send or contact submission succeeds.
- Reused token: server rejects it and the UI shows a bot-protection error.

## If it fails
- **Rejected immediately:** check `TURNSTILE_ALLOWED_HOSTNAMES`, the dashboard allowlist, and that `BETTER_AUTH_URL` / `BETTER_AUTH_TRUSTED_ORIGINS` match the current host. For the contact form, also confirm the widget renders (`window.turnstile` and the container id in devtools).
- **Replay accepted:** confirm the secret is actually loaded. Dev without a secret skips siteverify and would let a replay through — that path exists only for local development.

## Already covered by tests
- `src/test/turnstile.server.test.ts`: server verification, including replay.
- `src/components/ContactForm.test.tsx`: widget stub and token posting.

## Automated harness
- `e2e/turnstile-playwright.test.ts` drives the live app. It needs a reachable `localhost:3000` and the Turnstile script loaded in the browser; treat it as a next step, not a currently-passing check (the first run hit a server-startup race and the script was absent from the served pages).
