import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { db } from "#/db";
import * as schema from "#/db/schema";
import { sendAuthOtpEmail } from "#/lib/auth-email";
import { redisRateLimitStorage } from "#/lib/auth-rate-limit";
import { assertMemberCanSignIn } from "#/lib/member-access.server";

const trustedOrigins = (
	process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "http://localhost:3000"
)
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);

export const auth = betterAuth({
	appName: "MarocShop",
	database: drizzleAdapter(db, {
		provider: "pg",
		schema,
	}),
	trustedOrigins,
	session: {
		expiresIn: 60 * 60 * 24 * 7,
		updateAge: 60 * 60 * 24,
	},
	databaseHooks: {
		session: {
			create: {
				before: async (newSession) => assertMemberCanSignIn(newSession.userId),
			},
		},
	},
	rateLimit: {
		customStorage: redisRateLimitStorage,
	},
	plugins: [
		emailOTP({
			otpLength: 6,
			expiresIn: 5 * 60,
			allowedAttempts: 3,
			disableSignUp: false,
			storeOTP: "hashed",
			rateLimit: { window: 60, max: 3 },
			sendVerificationOTP: sendAuthOtpEmail,
		}),
		tanstackStartCookies(),
	],
});
