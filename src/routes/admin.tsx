import { createFileRoute, redirect } from "@tanstack/react-router";

import { getAuthContext } from "#/lib/auth.functions";

export const Route = createFileRoute("/admin")({
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/admin" } });
		}
		if (!authContext.isStoreOwner) throw redirect({ to: "/account" });
		return authContext;
	},
	component: AdminPage,
});

function AdminPage() {
	const { user } = Route.useRouteContext();

	return (
		<main className="mx-auto max-w-3xl px-4 py-12">
			<h1 className="text-3xl font-bold">Administration</h1>
			<p className="mt-3 text-muted-foreground">
				Connecté en tant que {user.email}.
			</p>
			<p className="mt-6 rounded-lg border p-4 text-sm text-muted-foreground">
				L’accès administrateur est configuré. Les outils de gestion du catalogue
				et des commandes pourront être ajoutés ici.
			</p>
		</main>
	);
}
