import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import { listCustomerOrders } from "#/lib/orders.server";

export const listMyOrdersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return listCustomerOrders(member.id);
	},
);
