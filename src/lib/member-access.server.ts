import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";

import { db } from "#/db";
import { user } from "#/db/schema";

export async function isMemberActive(userId: string) {
	const [member] = await db
		.select({ deactivatedAt: user.deactivatedAt })
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	return Boolean(member && !member.deactivatedAt);
}

export async function assertMemberCanSignIn(userId: string) {
	if (!(await isMemberActive(userId))) {
		throw APIError.from("FORBIDDEN", {
			message: "Invalid sign-in credentials.",
			code: "INVALID_CREDENTIALS",
		});
	}
}
