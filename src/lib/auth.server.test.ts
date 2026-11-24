import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getSession: vi.fn(),
	isMemberActive: vi.fn(),
}));

vi.mock("#/lib/auth", () => ({
	auth: { api: { getSession: mocks.getSession } },
}));

vi.mock("#/lib/member-access.server", () => ({
	isMemberActive: mocks.isMemberActive,
}));

import { requireStoreOwnerFromHeaders } from "#/lib/auth.server";

describe("store owner authorization", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.STORE_ADMIN_USER_ID = "owner-1";
		mocks.isMemberActive.mockResolvedValue(true);
	});

	it("allows only the configured owner", async () => {
		mocks.getSession.mockResolvedValue({
			user: { id: "owner-1", email: "owner@example.com", name: "Owner" },
		});

		await expect(
			requireStoreOwnerFromHeaders(new Headers()),
		).resolves.toMatchObject({
			id: "owner-1",
			email: "owner@example.com",
		});
	});

	it("rejects an authenticated member", async () => {
		mocks.getSession.mockResolvedValue({
			user: { id: "member-1", email: "member@example.com", name: "Member" },
		});

		await expect(
			requireStoreOwnerFromHeaders(new Headers()),
		).rejects.toMatchObject({
			status: 403,
		});
	});

	it("rejects unauthenticated requests", async () => {
		mocks.getSession.mockResolvedValue(null);

		await expect(
			requireStoreOwnerFromHeaders(new Headers()),
		).rejects.toMatchObject({
			status: 401,
		});
	});
});
