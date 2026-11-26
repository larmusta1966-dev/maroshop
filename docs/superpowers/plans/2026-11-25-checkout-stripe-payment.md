# Checkout & Stripe Payment Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can checkout a cart, create an order atomically with inventory reservation, create an idempotent Stripe Checkout Session payment attempt, and handle Stripe webhooks so payment success marks the order paid and commits its reservation in one database transaction.

**Architecture:** Checkout server functions run inside a single Drizzle DB transaction (create order + reserve lots via FEFO + mark cart converted), then create the Stripe Checkout Session with an idempotency key. Stripe webhooks are signature-verified and dispatch to a handler that re-validates/locks the order and completes payment + commits reservation in one DB transaction.

**Tech Stack:** TanStack Start server functions, Drizzle ORM, PostgreSQL, Stripe (to be added), Better Auth.

**Spec:** User request: "implement the checkout and Stripe payment flow: create the order and reserve inventory atomically, create the Stripe payment attempt idempotently, then handle payment webhooks so a successful payment marks the order paid and commits its reservation in one database transaction."

## Global Constraints

- Follow existing patterns (server functions with requireStoreOwner... for admins; checkout requires requireMemberFromHeaders).
- French copy for user-facing strings.
- Server functions pattern: createServerFn + validators + getRequestHeaders + require helpers.
- Error handling patterns: throw Response with status; custom error classes.
- Tests: vi.hoisted mocks, mock #/db, chainable query mocks, run in jsdom.
- Keep files under 500 lines (CLAUDE.md).
- Biome: tabs, double quotes for TS in src.

## Tasks

### Task 1: Add Stripe dependency and configuration
- **Files:**
  - Create: `package.json` (add stripe)
  - Create: `.env.example` (add STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET)
  - Create: `src/lib/stripe.ts`
- **Interfaces:**
  - Consumes: None (new)
  - Produces: `stripe` instance
- **Steps:**
  - [ ] Add `stripe` to `package.json` dependencies
  - [ ] Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to `.env.example`
  - [ ] Create `src/lib/stripe.ts` with `new Stripe(process.env.STRIPE_SECRET_KEY!)`
  - [ ] Add TypeScript types for Stripe client

### Task 2: Checkout core — order creation + inventory reservation in one transaction
- **Files:**
  - Create: `src/lib/checkout.server.ts`
  - Create: `src/lib/checkout.functions.ts` (validation helpers)
  - Create: `src/test/checkout.server.test.ts`
- **Interfaces:**
  - Consumes: `checkoutCartInput` (idempotencyKey, customerEmail?, address, items)
  - Produces: Order (with ID, status, items, total)
- **Steps:**
  - [ ] Create `checkoutCartInput` Zod schema (idempotencyKey, customerEmail?, address, items)
  - [ ] Create `requireStoreOwnerFromHeaders` (already exists)
  - [ ] Create `validateStockAvailability(orderItems)` helper (checks FEFO)
  - [ ] Create `computeTotals(items, prices)` helper (calculates subtotal, total)
  - [ ] Create `startCheckout(orderItems, customerEmail, address)` server function:
    - [ ] Validate items exist and have stock
    - [ ] Compute totals
    - [ ] In DB transaction:
      - [ ] Insert order (idempotency check first)
      - [ ] Insert order items with snapshots
      - [ ] Insert shipping address
      - [ ] Create reservation (status: active, expiresAt: now + 15min)
      - [ ] For each item, reserve from lots (FEFO order)
      - [ ] Update lot quantities (reservedDelta + quantity)
      - [ ] Mark order status: 'pending_payment', paymentStatus: 'unpaid'
    - [ ] Return order
  - [ ] Create test to verify order creation with valid items
  - [ ] Test insufficient stock throws 409

### Task 3: Idempotent Stripe payment attempt creation
- **Files:**
  - Create: `src/lib/payments.server.ts` (payment attempt creation)
  - Create: `src/test/payments.server.test.ts`
- **Interfaces:**
  - Consumes: orderId, idempotencyKey (from checkout)
  - Produces: PaymentAttempt (status: created, stripeCheckoutSessionId)
- **Steps:**
  - [ ] Create `createPaymentAttempt(orderId, idempotencyKey)` server function:
    - [ ] Check existing payment attempt by idempotencyKey
    - [ ] If exists: return existing attempt
    - [ ] Else: create Stripe Checkout Session with idempotencyKey `checkout:${orderId}:${idempotencyKey}`
    - [ ] Create payment attempt row with status: 'created', stripeCheckoutSessionId
    - [ ] Return attempt
  - [ ] Create test to verify idempotency (same key returns same session)

### Task 4: Stripe webhook handler — payment success marks order paid + commits reservation atomically
- **Files:**
  - Create: `src/routes/api/stripe/webhook.ts` (webhook handler)
  - Create: `src/test/webhook.server.test.ts`
- **Interfaces:**
  - Consumes: Stripe webhook event (via `request.rawBody`, `request.headers.get('stripe-signature')`)
  - Produces: 200 response
- **Steps:**
  - [ ] Create `handleStripeWebhook(request)` server function:
    - [ ] Verify raw body and Stripe signature using `stripe.webhooks.constructEvent`
    - [ ] Parse event type and data
    - [ ] On `checkout.session.completed`:
      - [ ] Check `event.data.object.payment_status === 'paid'`
      - [ ] Look up payment attempt by `stripeCheckoutSessionId`
      - [ ] Get orderId and ensure it's pending_payment
      - [ ] In DB transaction:
        - [ ] Update order: status='confirmed', paymentStatus='paid', totalAmount verified
        - [ ] Update reservation: status='committed', committedAt=now, release reserved lot quantities (reservedDelta -= qty, allocatedDelta += qty)
        - [ ] Insert order event (action: 'paid')
        - [ ] Mark webhook processed (store event.id to avoid reprocessing)
    - [ ] On `checkout.session.expired` / `checkout.session.async_payment_failed`:
      - [ ] Release reservation (status='released', releasedAt=now, reservedDelta -= qty)
      - [ ] Mark order paymentStatus='failed', status='canceled'
  - [ ] Create test to verify payment success updates order and commits reservation

### Task 5: Wire checkout server function + route
- **Files:**
  - Create: `src/routes/api/checkout.ts` (POST /api/checkout)
  - Create: `src/test/checkout.server.test.ts` (if not already created)
- **Steps:**
  - [ ] Create `createCheckoutFn` server function that calls `startCheckout()` and returns order
  - [ ] Create route with `createFileRoute('/api/checkout')` using `createServerFn`
  - [ ] Add route to root

### Task 6: Wire env / docs / run tests
- **Files:**
  - Update `.env.example` (add STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET)
  - Update `README.md` with checkout flow instructions
  - Run `bun run dev` to verify no errors
  - Run `bun run test` to verify all tests pass

---