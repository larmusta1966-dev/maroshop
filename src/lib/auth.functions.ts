import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { getSessionFromHeaders } from "#/lib/auth.server";

export const getAuthContext = createServerFn({ method: "GET" }).handler(
	async () => {
		const session = await getSessionFromHeaders(getRequestHeaders());
		if (!session) return null;

		const ownerId = process.env.STORE_ADMIN_USER_ID?.trim();
		return {
			user: {
				id: session.user.id,
				email: session.user.email,
				name: session.user.name,
			},
			isStoreOwner: Boolean(ownerId && session.user.id === ownerId),
		};
	},
);
