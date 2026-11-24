import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	transaction: vi.fn(),
	select: vi.fn(),
	txSelect: vi.fn(),
	txUpdate: vi.fn(),
	txDelete: vi.fn(),
	txInsert: vi.fn(),
	auditValues: vi.fn(),
	sendEmail: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: {
		transaction: mocks.transaction,
		select: mocks.select,
	},
}));

vi.mock("#/lib/admin-user-email", () => ({
	sendMemberStatusEmail: mocks.sendEmail,
}));

import { adminUserAudit, session, user } from "#/db/schema";
import {
	setAdminUserActive,
	updateAdminUserName,
} from "#/lib/admin-users.server";
import {
	assertMemberCanSignIn,
	isMemberActive,
} from "#/lib/member-access.server";

const tx = {
	select: mocks.txSelect,
	update: mocks.txUpdate,
	delete: mocks.txDelete,
	insert: mocks.txInsert,
};

let currentMember: {
	id: string;
	name: string;
	email: string;
	deactivatedAt: Date | null;
};

describe("admin member changes", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.STORE_ADMIN_USER_ID = "owner-1";
		currentMember = {
			id: "member-1",
			name: "Maro Test",
			email: "maro@example.com",
			deactivatedAt: null,
		};

		mocks.transaction.mockImplementation(
			async (callback: (transaction: typeof tx) => Promise<unknown>) =>
				callback(tx),
		);
		mocks.txSelect.mockReturnValue({
			from: () => ({
				where: () => ({
					for: () => ({ limit: async () => [currentMember] }),
				}),
			}),
		});
		mocks.select.mockReturnValue({
			from: () => ({
				where: () => ({
					limit: async () =>
						currentMember.id === "missing" ? [] : [currentMember],
				}),
			}),
		});
		mocks.txUpdate.mockReturnValue({
			set: vi.fn().mockReturnValue({
				where: vi.fn().mockResolvedValue(undefined),
			}),
		});
		mocks.txDelete.mockReturnValue({
			where: vi.fn().mockResolvedValue(undefined),
		});
		mocks.auditValues.mockResolvedValue(undefined);
		mocks.txInsert.mockReturnValue({ values: mocks.auditValues });
		mocks.sendEmail.mockResolvedValue(undefined);
	});

	it("deactivates a member, revokes sessions, audits the action, and emails them", async () => {
		const result = await setAdminUserActive({
			actorUserId: "owner-1",
			targetUserId: "member-1",
			active: false,
			reason: "Demande du titulaire",
		});

		expect(result).toEqual({ changed: true, emailSent: true });
		expect(mocks.txUpdate).toHaveBeenCalledWith(user);
		expect(mocks.txDelete).toHaveBeenCalledWith(session);
		expect(mocks.txInsert).toHaveBeenCalledWith(adminUserAudit);
		expect(mocks.auditValues).toHaveBeenCalledWith(
			expect.objectContaining({
				targetUserId: "member-1",
				actorUserId: "owner-1",
				action: "deactivated",
				reason: "Demande du titulaire",
			}),
		);
		expect(mocks.sendEmail).toHaveBeenCalledWith({
			email: "maro@example.com",
			name: "Maro Test",
			active: false,
		});
	});

	it("reactivates a member without restoring revoked sessions", async () => {
		currentMember.deactivatedAt = new Date("2026-01-01T00:00:00Z");

		const result = await setAdminUserActive({
			actorUserId: "owner-1",
			targetUserId: "member-1",
			active: true,
			reason: undefined,
		});

		expect(result).toEqual({ changed: true, emailSent: true });
		expect(mocks.txDelete).not.toHaveBeenCalled();
		expect(mocks.auditValues).toHaveBeenCalledWith(
			expect.objectContaining({ action: "reactivated", reason: null }),
		);
		expect(mocks.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({ active: true }),
		);
	});

	it("keeps the status change when notification email delivery fails", async () => {
		mocks.sendEmail.mockRejectedValue(new Error("Resend unavailable"));

		const result = await setAdminUserActive({
			actorUserId: "owner-1",
			targetUserId: "member-1",
			active: false,
			reason: undefined,
		});

		expect(result).toEqual({ changed: true, emailSent: false });
		expect(mocks.txUpdate).toHaveBeenCalledWith(user);
		expect(mocks.auditValues).toHaveBeenCalled();
	});

	it("protects the configured owner from status changes", async () => {
		currentMember.id = "owner-1";

		await expect(
			setAdminUserActive({
				actorUserId: "owner-1",
				targetUserId: "owner-1",
				active: false,
				reason: undefined,
			}),
		).rejects.toThrow("Member not found");
		expect(mocks.txUpdate).not.toHaveBeenCalled();
		expect(mocks.sendEmail).not.toHaveBeenCalled();
	});

	it("blocks sign-in for deactivated members with a generic error", async () => {
		currentMember.deactivatedAt = new Date("2026-01-01T00:00:00Z");

		await expect(assertMemberCanSignIn("member-1")).rejects.toMatchObject({
			body: {
				code: "INVALID_CREDENTIALS",
				message: "Invalid sign-in credentials.",
			},
		});
	});

	it("does not recognize a deactivated member's existing session as active", async () => {
		currentMember.deactivatedAt = new Date("2026-01-01T00:00:00Z");
		expect(await isMemberActive("member-1")).toBe(false);
	});

	it("records before and after names for profile edits", async () => {
		const result = await updateAdminUserName({
			actorUserId: "owner-1",
			targetUserId: "member-1",
			name: "Maro Updated",
		});

		expect(result).toEqual({ changed: true });
		expect(mocks.auditValues).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "name_updated",
				previousName: "Maro Test",
				nextName: "Maro Updated",
			}),
		);
	});
});
