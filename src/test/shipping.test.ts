import { describe, expect, it } from "vitest";
import {
	calculateShippingAmount,
	DEFAULT_SHIPPING_AMOUNT,
	FREE_SHIPPING_THRESHOLD,
	getAmountToFreeShipping,
} from "#/lib/shipping";

describe("shipping rate calculation", () => {
	it("charges the flat shipping rate below the free-shipping threshold", () => {
		expect(calculateShippingAmount(1800, "JP")).toBe(DEFAULT_SHIPPING_AMOUNT);
		expect(calculateShippingAmount(FREE_SHIPPING_THRESHOLD - 1)).toBe(
			DEFAULT_SHIPPING_AMOUNT,
		);
	});

	it("grants free shipping at or above the threshold or when subtotal is zero", () => {
		expect(calculateShippingAmount(0)).toBe(0);
		expect(calculateShippingAmount(FREE_SHIPPING_THRESHOLD)).toBe(0);
		expect(calculateShippingAmount(FREE_SHIPPING_THRESHOLD + 2500)).toBe(0);
	});

	it("computes the remaining amount needed for free shipping", () => {
		expect(getAmountToFreeShipping(0)).toBe(FREE_SHIPPING_THRESHOLD);
		expect(getAmountToFreeShipping(3000)).toBe(FREE_SHIPPING_THRESHOLD - 3000);
		expect(getAmountToFreeShipping(FREE_SHIPPING_THRESHOLD)).toBe(0);
	});
});
