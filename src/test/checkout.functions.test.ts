import { describe, expect, it } from "vitest";
import { checkoutErrorResponse } from "#/lib/checkout.functions";
import {
	EmptyCartError,
	MixedCurrencyError,
	OrderNotFoundError,
	VariantUnavailableError,
} from "#/lib/checkout.server";
import {
	InsufficientInventoryError,
	InventoryOrderNotReservableError,
	InventoryReservationStateError,
} from "#/lib/inventory.server";
import { PaymentAttemptExistsError } from "#/lib/payments.server";

describe("checkout error responses", () => {
	it("maps an empty cart to 400", () => {
		expect(checkoutErrorResponse(new EmptyCartError())?.status).toBe(400);
	});

	it("maps mixed currencies to 400", () => {
		expect(checkoutErrorResponse(new MixedCurrencyError())?.status).toBe(400);
	});

	it("maps an unavailable variant to 409", () => {
		expect(
			checkoutErrorResponse(new VariantUnavailableError(["v1"]))?.status,
		).toBe(409);
	});

	it("maps insufficient inventory to 409", () => {
		expect(
			checkoutErrorResponse(new InsufficientInventoryError("v1", 2, 1))?.status,
		).toBe(409);
	});

	it("maps an active payment attempt to 409", () => {
		expect(
			checkoutErrorResponse(new PaymentAttemptExistsError("order-1"))?.status,
		).toBe(409);
	});

	it("maps inventory state conflicts to 409", () => {
		expect(
			checkoutErrorResponse(
				new InventoryReservationStateError("r1", "released", "commit"),
			)?.status,
		).toBe(409);
		expect(
			checkoutErrorResponse(new InventoryOrderNotReservableError("order-1"))
				?.status,
		).toBe(409);
	});

	it("maps a missing order to 404", () => {
		expect(checkoutErrorResponse(new OrderNotFoundError())?.status).toBe(404);
	});

	it("leaves unexpected errors unmapped", () => {
		expect(checkoutErrorResponse(new Error("boom"))).toBeNull();
	});
});
