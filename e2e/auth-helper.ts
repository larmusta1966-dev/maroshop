import { randomUUID } from "node:crypto";
import { serializeSignedCookie } from "better-call";
import { config } from "dotenv";
import { Pool } from "pg";

config({ path: ".env.local" });

function getDatabaseUrl() {
	const url = process.env.DATABASE_URL;
	if (!url) {
		throw new Error("DATABASE_URL is required for authenticated E2E tests");
	}
	return url;
}

function getAuthSecret() {
	const secret = process.env.BETTER_AUTH_SECRET;
	if (!secret) {
		throw new Error(
			"BETTER_AUTH_SECRET is required for authenticated E2E tests",
		);
	}
	return secret;
}

export async function createAuthenticatedSession({
	userId,
	email,
	name,
}: {
	userId: string;
	email: string;
	name: string;
}) {
	const pool = new Pool({ connectionString: getDatabaseUrl() });
	const now = new Date();
	const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
	const sessionId = randomUUID();
	const token = `e2e-tok-${randomUUID()}`;

	try {
		await pool.query(
			`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
			 VALUES ($1, $2, $3, true, $4, $4)
			 ON CONFLICT (id) DO NOTHING`,
			[userId, name, email, now],
		);

		await pool.query(
			`INSERT INTO "session" (id, expires_at, token, created_at, updated_at, user_id)
			 VALUES ($1, $2, $3, $4, $4, $5)`,
			[sessionId, expiresAt, token, now, userId],
		);
	} finally {
		await pool.end();
	}

	const serialized = await serializeSignedCookie(
		"better-auth.session_token",
		token,
		getAuthSecret(),
	);
	const cookieValue = serialized.slice("better-auth.session_token=".length);

	return {
		token,
		cookie: {
			name: "better-auth.session_token",
			value: cookieValue,
			domain: "localhost",
			path: "/",
			httpOnly: true,
			sameSite: "Lax" as const,
		},
	};
}

export async function deleteSession(token: string) {
	const pool = new Pool({ connectionString: getDatabaseUrl() });
	try {
		await pool.query(`DELETE FROM "session" WHERE token = $1`, [token]);
	} finally {
		await pool.end();
	}
}
