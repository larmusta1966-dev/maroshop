# MarocShop

E-commerce storefront and admin portal for Moroccan food and specialty products, built with TanStack Start, React 19, Drizzle ORM, PostgreSQL, Better Auth, Stripe, and Resend.

## Getting Started

1. Install dependencies:

```bash
bun install
```

2. Copy `.env.example` to `.env.local` and fill in the required values.

3. Start PostgreSQL and Redis:

```bash
docker compose --env-file .env.local up -d postgres redis
```

4. Push or migrate the Drizzle schema and seed sample catalog data:

```bash
bun run db:push
bun run db:seed
```

5. Start the development server:

```bash
bun run dev
```

The app runs at `http://localhost:3000`.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | Password for the local Postgres container (`docker-compose.yml`). |
| `DATABASE_URL` | PostgreSQL connection string; use the same password as `POSTGRES_PASSWORD`. |
| `BETTER_AUTH_SECRET` | Secret used to sign and encrypt Better Auth sessions (`openssl rand -base64 32`). |
| `BETTER_AUTH_URL` | Canonical app origin (`http://localhost:3000` locally, HTTPS origin in production). |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Comma-separated origins allowed to make auth requests. |
| `STORE_ADMIN_USER_ID` | User ID allowed into `/admin`. Set after the owner's first OTP sign-in (or to `e2e-admin-user` for local/CI E2E). |
| `REDIS_URL` | Redis connection URL used for atomic auth and contact-form rate-limit counters. |
| `RESEND_API_KEY` | Resend API key for auth OTP, order emails, and contact-form submissions. |
| `RESEND_FROM_EMAIL` | Sender address on `marocshop.jp`. Defaults to `contact@marocshop.jp`. |
| `RESEND_TO_EMAIL` | Inbox that receives contact-form submissions. Defaults to `RESEND_FROM_EMAIL`. |
| `STRIPE_SECRET_KEY` | Stripe secret key for checkout sessions and admin refunds. |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret for `/api/stripe/webhook`. |
| `VITE_TURNSTILE_SITE_KEY` | Public Cloudflare Turnstile site key embedded in the OTP and contact forms. |
| `TURNSTILE_SECRET_KEY` | Turnstile secret used for server-side siteverify. Required in production. |
| `TURNSTILE_ALLOWED_HOSTNAMES` | Optional comma-separated hostnames accepted from siteverify (defaults to `BETTER_AUTH_URL` / trusted origins). |

## Member Authentication & Admin

- Members can browse the catalog without signing in. `/sign-in` sends a 6-digit email OTP through Resend (5-minute expiry, 3 attempts; 7-day rolling sessions).
- Every admin server function checks `requireStoreOwnerFromHeaders`. To configure the single store administrator:
  1. Start the app and sign in once using the owner's email.
  2. Read that account's `id` from the PostgreSQL `"user"` table.
  3. Set `STORE_ADMIN_USER_ID` to that ID and restart the app.
- Admin routes cover `/admin` (overview), `/admin/products`, `/admin/categories`, `/admin/inventory` (lot-based FEFO stock & quarantine), `/admin/orders` (fulfillment & Stripe refunds), and `/admin/users`.

## Bot Protection (Cloudflare Turnstile)

The sign-in OTP endpoint and the contact form are protected by [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/):

- `/sign-in` renders the widget with action `sign-in` and sends its token to Better Auth as `x-captcha-response`; the server enforces it on `/email-otp/send-verification-otp` (send and resend).
- `/api/contact` verifies `turnstileToken` with `https://challenges.cloudflare.com/turnstile/v0/siteverify`, requiring `success: true`, action `contact`, and an approved hostname before sending email.
- Set `VITE_TURNSTILE_SITE_KEY` (public) and `TURNSTILE_SECRET_KEY` (server-only) in `.env.local`. Without a secret the integration is skipped locally; production refuses to start.

## Email (Resend)

- Contact-form submissions (`/api/contact`) and order/auth emails are sent via [Resend](https://resend.com) from `marocshop.jp` (`src/lib/email.ts`, `src/lib/order-email.ts`, `src/lib/auth-email.ts`).
- `/api/contact` limits each client IP to 5 submissions per 15 minutes using Redis (`429` over limit, `503` if Redis is unavailable) and includes a honeypot field.
- Verify the setup with:

```bash
bun run email:test
```

### Verify the domain (one-time, in the Resend dashboard)

1. Add `marocshop.jp` at https://resend.com/domains.
2. Publish the DNS records Resend shows:
   - `MX` `send.marocshop.jp` -> `feedback-smtp.us-east-1.amazonses.com` (priority `10`)
   - `TXT` `send.marocshop.jp` -> `v=spf1 include:amazonses.com ~all`
   - `TXT` `resend._domainkey.marocshop.jp` -> DKIM public key from dashboard
3. Optional DMARC: `TXT` `_dmarc.marocshop.jp` -> `v=DMARC1; p=none; rua=mailto:contact@marocshop.jp`.

## Linting, Typecheck & Tests

```bash
bun run check       # Biome lint + format check
npx tsc --noEmit    # TypeScript typecheck
bun run test        # Vitest unit & integration tests
bun run test:watch  # Vitest watch mode
```

### Playwright E2E Tests

Ensure PostgreSQL is running, the schema is pushed, and the catalog is seeded, with `STORE_ADMIN_USER_ID` set in `.env.local` (or the environment):

```bash
bun run test:e2e
```

## Production & Docker Deployment

Build and run the Nitro production server locally with Bun:

```bash
bun run build
bun .output/server/index.mjs
```

Or build and run the multi-stage container image ([Dockerfile](Dockerfile)):

```bash
docker build -t maroshop:local .
docker run --rm -p 3000:3000 --env-file .env.local maroshop:local
```

The container exposes port `3000` and includes a `HEALTHCHECK` against `GET /api/health`, which executes `SELECT 1` against PostgreSQL and returns `200` when healthy or `503` when the database is unavailable.
