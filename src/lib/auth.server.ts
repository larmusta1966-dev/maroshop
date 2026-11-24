import { auth } from "#/lib/auth";
import { isMemberActive } from "#/lib/member-access.server";

export type AuthenticatedUser = {
	id: string;
	email: string;
	name: string;
};

export function isStoreOwner(userId: string) {
	const ownerId = process.env.STORE_ADMIN_USER_ID?.trim();
	return Boolean(ownerId && userId === ownerId);
}

export async function getSessionFromHeaders(headers: Headers) {
	const current = await auth.api.getSession({ headers });
	if (!current) return null;
	return (await isMemberActive(current.user.id)) ? current : null;
}

export async function requireMemberFromHeaders(
	headers: Headers,
): Promise<AuthenticatedUser> {
	const session = await getSessionFromHeaders(headers);
	if (!session) throw new Response("Authentication required", { status: 401 });

	return {
		id: session.user.id,
		email: session.user.email,
		name: session.user.name,
	};
}

export async function requireStoreOwnerFromHeaders(
	headers: Headers,
): Promise<AuthenticatedUser> {
	const user = await requireMemberFromHeaders(headers);
	if (!isStoreOwner(user.id)) throw new Response("Forbidden", { status: 403 });
	return user;
}
