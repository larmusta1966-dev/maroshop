// Idempotent seed script for local development and E2E tests.
// Usage: bun run db:seed
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";

config({ path: ".env.local" });

const { db } = await import("#/db");
const {
	category,
	inventoryLocations,
	inventoryLots,
	productImages,
	products,
	productTranslations,
	productVariants,
} = await import("#/db/schema");

type SeedProduct = {
	categorySlug: string;
	slug: string;
	name: string;
	shortDescription: string;
	description: string;
	countryOfOrigin: string;
	originRegion: string;
	images: Array<{
		objectKey: string;
		altText: string;
		mimeType: string;
		width: number;
		height: number;
		isPrimary: boolean;
	}>;
	variants: Array<{
		sku: string;
		packLabel: string;
		priceAmount: number;
		lotCode: string;
		bestBeforeAt: string;
		quantity: number;
	}>;
};

const SEED_CATEGORIES = [
	{ name: "Huiles & Condiments", slug: "huiles-condiments" },
	{ name: "Épices & Safran", slug: "epices-safran" },
	{ name: "Miels & Douceurs", slug: "miels-douceurs" },
];

const SEED_PRODUCTS: SeedProduct[] = [
	{
		categorySlug: "huiles-condiments",
		slug: "huile-olive-vierge-meknes",
		name: "Huile d'Olive Vierge Extra de Meknès",
		shortDescription:
			"Première pression à froid, récolte précoce aux notes herbacées.",
		description:
			"Produite sur les coteaux de Meknès, cette huile d'olive vierge extra est extraite à froid dans les heures suivant la récolte.",
		countryOfOrigin: "MA",
		originRegion: "Meknès",
		images: [
			{
				objectKey: "Mina_EVOO-500mL_01.png",
				altText: "Huile d'Olive Vierge Extra de Meknès 500 ml",
				mimeType: "image/png",
				width: 5000,
				height: 5000,
				isPrimary: true,
			},
			{
				objectKey: "Mina_EVOO-1L_01.png",
				altText: "Huile d'Olive Vierge Extra de Meknès 1 L",
				mimeType: "image/png",
				width: 5000,
				height: 5000,
				isPrimary: false,
			},
		],
		variants: [
			{
				sku: "MS-HO-500",
				packLabel: "Bouteille 500 ml",
				priceAmount: 2200,
				lotCode: "LOT-HO-2026-A",
				bestBeforeAt: "2027-12-31",
				quantity: 24,
			},
			{
				sku: "MS-HO-1000",
				packLabel: "Bidon 1 L",
				priceAmount: 3900,
				lotCode: "LOT-HO-2026-B",
				bestBeforeAt: "2027-12-31",
				quantity: 12,
			},
		],
	},
	{
		categorySlug: "epices-safran",
		slug: "safran-taliouine-aop",
		name: "Safran Pur de Taliouine",
		shortDescription: "Pistils entiers récoltés à la main en haute altitude.",
		description:
			"Safran rouge intense cultivé sur les plateaux de Taliouine, séché naturellement à l'ombre pour préserver son arôme.",
		countryOfOrigin: "MA",
		originRegion: "Taliouine",
		images: [
			{
				objectKey: "Ginger_Saffron_Tagine_Vignette.png",
				altText: "Safran Pur de Taliouine",
				mimeType: "image/png",
				width: 680,
				height: 465,
				isPrimary: true,
			},
		],
		variants: [
			{
				sku: "MS-SF-002",
				packLabel: "Pot 2 g",
				priceAmount: 2800,
				lotCode: "LOT-SF-2026-A",
				bestBeforeAt: "2028-06-30",
				quantity: 18,
			},
		],
	},
	{
		categorySlug: "miels-douceurs",
		slug: "miel-euphorbe-atlas",
		name: "Miel d'Euphorbe de l'Atlas",
		shortDescription:
			"Miel brut de montagne à la texture ambrée et finale poivrée.",
		description:
			"Récolté par des apiculteurs transhumants dans le Haut Atlas, non chauffé et mis en pot artisanalement.",
		countryOfOrigin: "MA",
		originRegion: "Haut Atlas",
		images: [
			{
				objectKey: "tagine-resized.png",
				altText: "Miel d'Euphorbe de l'Atlas",
				mimeType: "image/png",
				width: 2805,
				height: 2295,
				isPrimary: true,
			},
		],
		variants: [
			{
				sku: "MS-ME-250",
				packLabel: "Pot 250 g",
				priceAmount: 2600,
				lotCode: "LOT-ME-2026-A",
				bestBeforeAt: "2028-03-31",
				quantity: 15,
			},
		],
	},
];

async function seed() {
	if (!process.env.DATABASE_URL) {
		throw new Error("DATABASE_URL is required to run db:seed");
	}

	await db
		.insert(inventoryLocations)
		.values({ code: "MAIN", name: "Entrepôt Principal", isActive: true })
		.onConflictDoNothing({ target: inventoryLocations.code });

	const [location] = await db
		.select({ id: inventoryLocations.id })
		.from(inventoryLocations)
		.where(eq(inventoryLocations.code, "MAIN"))
		.limit(1);

	if (!location) {
		throw new Error("Failed to resolve MAIN inventory location");
	}

	const categoryIds = new Map<string, number>();
	for (const cat of SEED_CATEGORIES) {
		await db
			.insert(category)
			.values({ name: cat.name, slug: cat.slug, isActive: true })
			.onConflictDoNothing({ target: category.slug });

		const [row] = await db
			.select({ id: category.id })
			.from(category)
			.where(eq(category.slug, cat.slug))
			.limit(1);
		if (row) categoryIds.set(cat.slug, row.id);
	}

	let createdProducts = 0;
	let createdVariants = 0;
	let createdImages = 0;

	for (const item of SEED_PRODUCTS) {
		const [existingTranslation] = await db
			.select({ productId: productTranslations.productId })
			.from(productTranslations)
			.where(
				and(
					eq(productTranslations.locale, "fr"),
					eq(productTranslations.slug, item.slug),
				),
			)
			.limit(1);

		let productId = existingTranslation?.productId;

		if (!productId) {
			const [insertedProduct] = await db
				.insert(products)
				.values({
					categoryId: categoryIds.get(item.categorySlug) ?? null,
					status: "active",
					countryOfOrigin: item.countryOfOrigin,
					originRegion: item.originRegion,
				})
				.returning({ id: products.id });

			if (!insertedProduct) {
				throw new Error(`Failed to insert product ${item.slug}`);
			}
			productId = insertedProduct.id;

			await db.insert(productTranslations).values({
				productId,
				locale: "fr",
				slug: item.slug,
				name: item.name,
				shortDescription: item.shortDescription,
				description: item.description,
			});
			createdProducts += 1;
		}

		for (const [index, variant] of item.variants.entries()) {
			await db
				.insert(productVariants)
				.values({
					productId,
					sku: variant.sku,
					packLabel: variant.packLabel,
					packCount: 1,
					priceAmount: variant.priceAmount,
					currency: "JPY",
					isActive: true,
					sortOrder: index,
				})
				.onConflictDoNothing({ target: productVariants.sku });

			const [variantRow] = await db
				.select({ id: productVariants.id })
				.from(productVariants)
				.where(eq(productVariants.sku, variant.sku))
				.limit(1);

			if (!variantRow) continue;

			const insertedLot = await db
				.insert(inventoryLots)
				.values({
					variantId: variantRow.id,
					locationId: location.id,
					lotCode: variant.lotCode,
					bestBeforeAt: variant.bestBeforeAt,
					onHandQuantity: variant.quantity,
				})
				.onConflictDoNothing({
					target: [
						inventoryLots.variantId,
						inventoryLots.locationId,
						inventoryLots.lotCode,
					],
				})
				.returning({ id: inventoryLots.id });

			if (insertedLot.length > 0) {
				createdVariants += 1;
			}
		}

		for (const [index, img] of item.images.entries()) {
			const insertedImage = await db
				.insert(productImages)
				.values({
					productId,
					objectKey: img.objectKey,
					altText: img.altText,
					mimeType: img.mimeType,
					width: img.width,
					height: img.height,
					position: index,
					isPrimary: img.isPrimary,
				})
				.onConflictDoNothing({ target: productImages.objectKey })
				.returning({ id: productImages.id });

			if (insertedImage.length > 0) {
				createdImages += 1;
			}
		}
	}

	console.log(
		`Seed complete: ${createdProducts} new product(s), ${createdVariants} new variant lot(s), ${createdImages} new image(s).`,
	);
}

try {
	await seed();
	process.exit(0);
} catch (error) {
	console.error("Seed failed:", error);
	process.exit(1);
}
