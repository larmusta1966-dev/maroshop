import { describe, expect, it } from "vitest";

import {
	formatOrderStatus,
	formatPaymentStatus,
	getPaymentBanner,
} from "#/routes/account";

describe("account page helpers", () => {
	it("returns a confirmation banner when payment=success", () => {
		const banner = getPaymentBanner("success");
		expect(banner?.tone).toBe("success");
		expect(banner?.title).toBe("Paiement confirmé");
	});

	it("returns a cancellation banner when payment=cancelled", () => {
		const banner = getPaymentBanner("cancelled");
		expect(banner?.tone).toBe("cancelled");
		expect(banner?.title).toBe("Paiement annulé");
	});

	it("returns null when no payment status is present", () => {
		expect(getPaymentBanner(undefined)).toBeNull();
	});

	it("formats order and payment statuses in French", () => {
		expect(formatOrderStatus("pending_payment")).toBe("En attente de paiement");
		expect(formatOrderStatus("confirmed")).toBe("Confirmée");
		expect(formatOrderStatus("delivered")).toBe("Livrée");
		expect(formatPaymentStatus("paid")).toBe("Payée");
		expect(formatPaymentStatus("unpaid")).toBe("Non payée");
	});
});
