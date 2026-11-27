import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	constructEvent: vi.fn(),
	handlePaymentWebhookEvent: vi.fn(),
	logError: vi.fn(),
}));

vi.mock("stripe", () => ({
	default: { webhooks: { constructEvent: mocks.constructEvent } },
}));

vi.mock("#/lib/payments.server", () => ({
	handlePaymentWebhookEvent: mocks.handlePaymentWebhookEvent,
}));

import { Route } from "#/routes/api/stripe/webhook";

type PostHandler = (context: { request: Request }) => Promise<Response>;

const post = (
	Route.options as unknown as {
		server?: { handlers?: { POST?: PostHandler } };
	}
).server?.handlers?.POST;

function postWebhook(body: string, signature?: string) {
	if (!post) throw new Error("POST handler is missing");
	return post({
		request: new Request("http://localhost/api/stripe/webhook", {
			method: "POST",
			headers: signature ? { "stripe-signature": signature } : {},
			body,
		}),
	});
}

describe("Stripe webhook route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
		mocks.constructEvent.mockReturnValue({ id: "evt_1" });
		vi.spyOn(console, "error").mockImplementation(mocks.logError);
	});

	afterEach(() => {
		delete process.env.STRIPE_WEBHOOK_SECRET;
		vi.restoreAllMocks();
	});

	it("returns 500 when fulfillment is not persisted so Stripe retries", async () => {
		mocks.handlePaymentWebhookEvent.mockRejectedValue(new Error("not ready"));

		const response = await postWebhook("{}", "sig");

		expect(response.status).toBe(500);
		expect(mocks.handlePaymentWebhookEvent).toHaveBeenCalledWith({
			id: "evt_1",
		});
	});

	it("acknowledges a fully processed event", async () => {
		mocks.handlePaymentWebhookEvent.mockResolvedValue({ skipped: true });

		const response = await postWebhook("{}", "sig");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ received: true });
	});

	it("rejects requests without a signature", async () => {
		const response = await postWebhook("{}");

		expect(response.status).toBe(400);
		expect(mocks.handlePaymentWebhookEvent).not.toHaveBeenCalled();
	});

	it("rejects requests with an invalid signature", async () => {
		mocks.constructEvent.mockImplementation(() => {
			throw new Error("bad signature");
		});

		const response = await postWebhook("{}", "sig");

		expect(response.status).toBe(400);
		expect(mocks.handlePaymentWebhookEvent).not.toHaveBeenCalled();
	});

	it("reports a missing webhook secret as unavailable", async () => {
		delete process.env.STRIPE_WEBHOOK_SECRET;

		const response = await postWebhook("{}", "sig");

		expect(response.status).toBe(503);
	});
});
