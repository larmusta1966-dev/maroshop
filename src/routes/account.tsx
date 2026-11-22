import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getAuthContext } from "#/lib/auth.functions";
import { authClient } from "#/lib/auth-client";

export const Route = createFileRoute("/account")({
	beforeLoad: async () => {
		const authContext = await getAuthContext();
		if (!authContext) {
			throw redirect({ to: "/sign-in", search: { redirect: "/account" } });
		}
		return authContext;
	},
	component: AccountPage,
});

function AccountPage() {
	const { user, isStoreOwner } = Route.useRouteContext();

	async function signOut() {
		await authClient.signOut();
		window.location.assign("/");
	}

	return (
		<main className="mx-auto max-w-2xl px-4 py-12">
			<section className="rounded-xl border bg-card p-6 shadow-sm sm:p-8">
				<h1 className="text-3xl font-bold">Mon compte</h1>
				<dl className="mt-8">
					<dt className="text-sm text-muted-foreground">Adresse e-mail</dt>
					<dd className="mt-1 font-medium">{user.email}</dd>
				</dl>
				<div className="mt-8 flex flex-wrap gap-4">
					{isStoreOwner ? (
						<Link
							className="text-primary underline underline-offset-4"
							to="/admin"
						>
							Administration
						</Link>
					) : null}
					<button
						className="text-primary underline underline-offset-4"
						onClick={signOut}
						type="button"
					>
						Se déconnecter
					</button>
				</div>
			</section>
		</main>
	);
}
