import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";

import { db } from "#/db";

export const Route = createFileRoute("/api/health")({
	server: {
		handlers: {
			GET: async () => {
				const timestamp = new Date().toISOString();
				try {
					await db.execute(sql`SELECT 1`);
					return Response.json(
						{
							status: "ok",
							database: "ok",
							timestamp,
						},
						{ status: 200 },
					);
				} catch (error) {
					console.error("Healthcheck database error:", error);
					return Response.json(
						{
							status: "error",
							database: "unavailable",
							timestamp,
						},
						{ status: 503 },
					);
				}
			},
		},
	},
});
