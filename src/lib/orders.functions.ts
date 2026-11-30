import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireMemberFromHeaders } from "#/lib/auth.server";
import { cancelCustomerOrder, listCustomerOrders } from "#/lib/orders.server";

export const listMyOrdersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return listCustomerOrders(member.id);
	},
);

export const cancelMyOrderFn = createServerFn({ method: "POST" })
	.validator(z.object({ orderId: z.string().uuid() }))
	.handler(async ({ data }) => {
		const member = await requireMemberFromHeaders(getRequestHeaders());
		return cancelCustomerOrder({
			orderId: data.orderId,
			customerUserId: member.id,
		});
	});
