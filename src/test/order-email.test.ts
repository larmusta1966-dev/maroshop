import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({
	sendMock: vi.fn(),
}));

vi.mock("resend", () => ({
	Resend: class {
		emails = {
			send: sendMock,
		};
	},
}));

import {
	sendOrderCancellationEmail,
	sendOrderConfirmationEmail,
	sendOrderFulfillmentEmail,
} from "#/lib/order-email";

describe("order-email", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.RESEND_API_KEY = "test-key";
		process.env.BETTER_AUTH_URL = "https://marocshop.jp";
	});

	it("sends order confirmation email with formatted total and account link", async () => {
		sendMock.mockResolvedValueOnce({ data: { id: "email-1" }, error: null });

		const result = await sendOrderConfirmationEmail({
			email: "client@example.com",
			orderNumber: "MS-2026-001",
			totalAmount: 4200,
			currency: "JPY",
		});

		expect(result).toEqual({ id: "email-1" });
		expect(sendMock).toHaveBeenCalledTimes(1);
		const payload = sendMock.mock.calls[0][0];
		expect(payload.to).toEqual(["client@example.com"]);
		expect(payload.subject).toContain("MS-2026-001");
		expect(payload.html).toContain("MS-2026-001");
		expect(payload.html).toContain("https://marocshop.jp/account");
		expect(payload.text).toContain("MS-2026-001");
	});

	it("sends shipped notification email with escaped tracking note", async () => {
		sendMock.mockResolvedValueOnce({ data: { id: "email-2" }, error: null });

		await sendOrderFulfillmentEmail({
			email: "client@example.com",
			orderNumber: "MS-2026-002",
			status: "shipped",
			note: "Yamato #1234 <script>alert(1)</script>",
		});

		const payload = sendMock.mock.calls[0][0];
		expect(payload.subject).toBe(
			"Votre commande MS-2026-002 a été expédiée — MarocShop",
		);
		expect(payload.html).toContain(
			"Yamato #1234 &lt;script&gt;alert(1)&lt;/script&gt;",
		);
		expect(payload.html).not.toContain("<script>");
	});

	it("sends delivered notification email and throws on Resend error", async () => {
		sendMock.mockResolvedValueOnce({
			data: null,
			error: { message: "Resend down" },
		});

		await expect(
			sendOrderFulfillmentEmail({
				email: "client@example.com",
				orderNumber: "MS-2026-003",
				status: "delivered",
			}),
		).rejects.toThrow("Failed to send order fulfillment email: Resend down");
	});

	it("sends cancellation email with refund notice and escaped note", async () => {
		sendMock.mockResolvedValueOnce({ data: { id: "email-4" }, error: null });

		await sendOrderCancellationEmail({
			email: "client@example.com",
			orderNumber: "MS-2026-004",
			refunded: true,
			note: "Rupture de stock <b>lot</b>",
		});

		const payload = sendMock.mock.calls[0][0];
		expect(payload.subject).toBe(
			"Annulation de votre commande MS-2026-004 — MarocShop",
		);
		expect(payload.html).toContain("remboursement intégral");
		expect(payload.html).toContain("Rupture de stock &lt;b&gt;lot&lt;/b&gt;");
	});
});
