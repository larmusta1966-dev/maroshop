import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
	getProductDetailBySlug,
	listStorefrontProducts,
} from "#/lib/catalog.server";

export const listStorefrontProductsFn = createServerFn({
	method: "GET",
}).handler(async () => {
	return listStorefrontProducts();
});

const slugInput = z.object({
	slug: z.string().min(1),
});

export const getProductDetailBySlugFn = createServerFn({
	method: "GET",
})
	.validator(slugInput)
	.handler(async ({ data }) => {
		return getProductDetailBySlug(data.slug);
	});
