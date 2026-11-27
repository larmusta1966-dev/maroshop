import { createServerFn } from "@tanstack/react-start";

import { listStorefrontProducts } from "#/lib/catalog.server";

export const listStorefrontProductsFn = createServerFn({
	method: "GET",
}).handler(async () => {
	return listStorefrontProducts();
});
