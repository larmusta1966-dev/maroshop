import { createFileRoute, Outlet } from "@tanstack/react-router";

const statuses = ["active", "deactivated", "all"] as const;

export function validateAdminUsersSearch(search: Record<string, unknown>) {
	const page = Number(search.page);
	const query =
		typeof search.query === "string" ? search.query.slice(0, 100) : "";
	const status = statuses.includes(search.status as (typeof statuses)[number])
		? (search.status as (typeof statuses)[number])
		: "all";
	return {
		page: Number.isInteger(page) && page > 0 ? page : 1,
		query,
		status,
	};
}

export const Route = createFileRoute("/admin/users")({
	component: AdminUsersLayout,
	validateSearch: validateAdminUsersSearch,
});

function AdminUsersLayout() {
	return <Outlet />;
}
