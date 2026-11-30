import { sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	serial,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
	timestamp("created_at", { withTimezone: true, mode: "date" })
		.notNull()
		.defaultNow();
const updatedAt = () =>
	timestamp("updated_at", { withTimezone: true, mode: "date" })
		.notNull()
		.defaultNow();

export const productStatusEnum = pgEnum("product_status", [
	"draft",
	"active",
	"archived",
]);
export const cartStatusEnum = pgEnum("cart_status", [
	"open",
	"converted",
	"expired",
]);
export const inventoryReservationStatusEnum = pgEnum(
	"inventory_reservation_status",
	["active", "committed", "allocated", "released", "expired"],
);
export const inventoryMovementTypeEnum = pgEnum("inventory_movement_type", [
	"receipt",
	"adjustment",
	"reserved",
	"reservation_released",
	"allocated",
	"allocation_released",
	"shipped",
	"returned",
	"written_off",
]);
export const orderStatusEnum = pgEnum("order_status", [
	"pending_payment",
	"confirmed",
	"picking",
	"packed",
	"shipped",
	"delivered",
	"cancelled",
]);
export const paymentStatusEnum = pgEnum("payment_status", [
	"unpaid",
	"processing",
	"paid",
	"failed",
	"partially_refunded",
	"refunded",
]);
export const paymentAttemptStatusEnum = pgEnum("payment_attempt_status", [
	"created",
	"processing",
	"succeeded",
	"failed",
	"cancelled",
	"partially_refunded",
	"refunded",
]);
export const orderAddressTypeEnum = pgEnum("order_address_type", [
	"shipping",
	"billing",
]);
export const webhookEventStatusEnum = pgEnum("webhook_event_status", [
	"received",
	"processing",
	"processed",
	"failed",
]);
export const outboxEventStatusEnum = pgEnum("outbox_event_status", [
	"pending",
	"processing",
	"processed",
	"failed",
]);

export const reviewStatusEnum = pgEnum("review_status", [
	"pending",
	"approved",
	"rejected",
]);

export const user = pgTable(
	"user",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		email: text("email").notNull().unique(),
		emailVerified: boolean("email_verified").notNull().default(false),
		image: text("image"),
		deactivatedAt: timestamp("deactivated_at"),
		createdAt: timestamp("created_at").notNull(),
		updatedAt: timestamp("updated_at").notNull(),
	},
	(table) => [index("user_deactivated_at_idx").on(table.deactivatedAt)],
);

export const session = pgTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: timestamp("expires_at").notNull(),
		token: text("token").notNull().unique(),
		createdAt: timestamp("created_at").notNull(),
		updatedAt: timestamp("updated_at").notNull(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: timestamp("access_token_expires_at"),
		refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
		scope: text("scope"),
		password: text("password"),
		createdAt: timestamp("created_at").notNull(),
		updatedAt: timestamp("updated_at").notNull(),
	},
	(table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = pgTable(
	"verification",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: timestamp("expires_at").notNull(),
		createdAt: timestamp("created_at"),
		updatedAt: timestamp("updated_at"),
	},
	(table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const todos = pgTable("todos", {
	id: serial().primaryKey(),
	title: text().notNull(),
	createdAt: timestamp("created_at").defaultNow(),
});

export const category = pgTable(
	"category",
	{
		id: serial().primaryKey(),
		parentId: integer("parent_id").references((): AnyPgColumn => category.id, {
			onDelete: "restrict",
		}),
		name: text("name").notNull(),
		slug: text("slug").notNull(),
		isActive: boolean("is_active").notNull().default(true),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("category_slug_unique").on(table.slug),
		index("category_parent_id_idx").on(table.parentId),
	],
);

export const adminUserAudit = pgTable(
	"admin_user_audit",
	{
		id: serial().primaryKey(),
		targetUserId: text("target_user_id")
			.notNull()
			.references(() => user.id, { onDelete: "restrict" }),
		actorUserId: text("actor_user_id")
			.notNull()
			.references(() => user.id, { onDelete: "restrict" }),
		action: text("action").notNull(),
		previousName: text("previous_name"),
		nextName: text("next_name"),
		reason: text("reason"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
	},
	(table) => [
		index("admin_user_audit_target_created_idx").on(
			table.targetUserId,
			table.createdAt,
		),
	],
);

// Catalog --------------------------------------------------------------------

export const products = pgTable(
	"products",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		categoryId: integer("category_id").references(() => category.id, {
			onDelete: "set null",
		}),
		status: productStatusEnum("status").notNull().default("draft"),
		countryOfOrigin: text("country_of_origin"),
		originRegion: text("origin_region"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		index("products_category_status_idx").on(table.categoryId, table.status),
		index("products_status_created_idx").on(table.status, table.createdAt),
	],
);

export const productTranslations = pgTable(
	"product_translations",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		locale: text("locale").notNull(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		shortDescription: text("short_description"),
		description: text("description"),
		ingredients: text("ingredients"),
		allergens: text("allergens"),
		storageInstructions: text("storage_instructions"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("product_translations_locale_slug_unique").on(
			table.locale,
			table.slug,
		),
		uniqueIndex("product_translations_product_locale_unique").on(
			table.productId,
			table.locale,
		),
		index("product_translations_product_idx").on(table.productId),
		check(
			"product_translations_name_nonempty",
			sql`length(trim(${table.name})) > 0`,
		),
		check(
			"product_translations_slug_nonempty",
			sql`length(trim(${table.slug})) > 0`,
		),
	],
);

export const productVariants = pgTable(
	"product_variants",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "restrict" }),
		sku: text("sku").notNull(),
		barcode: text("barcode"),
		packLabel: text("pack_label").notNull(),
		packCount: integer("pack_count").notNull().default(1),
		netWeightGrams: integer("net_weight_grams"),
		shippingWeightGrams: integer("shipping_weight_grams"),
		priceAmount: bigint("price_amount", { mode: "number" }).notNull(),
		currency: text("currency").notNull().default("JPY"),
		isActive: boolean("is_active").notNull().default(true),
		sortOrder: integer("sort_order").notNull().default(0),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("product_variants_sku_unique").on(table.sku),
		uniqueIndex("product_variants_barcode_unique").on(table.barcode),
		index("product_variants_product_active_idx").on(
			table.productId,
			table.isActive,
			table.sortOrder,
		),
		check("product_variants_pack_count_positive", sql`${table.packCount} > 0`),
		check("product_variants_sku_nonempty", sql`length(trim(${table.sku})) > 0`),
		check(
			"product_variants_net_weight_positive",
			sql`${table.netWeightGrams} is null or ${table.netWeightGrams} > 0`,
		),
		check(
			"product_variants_shipping_weight_positive",
			sql`${table.shippingWeightGrams} is null or ${table.shippingWeightGrams} > 0`,
		),
		check("product_variants_price_nonnegative", sql`${table.priceAmount} >= 0`),
		check(
			"product_variants_currency_format",
			sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
		),
	],
);

export const productImages = pgTable(
	"product_images",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id").references(() => productVariants.id, {
			onDelete: "set null",
		}),
		objectKey: text("object_key").notNull(),
		altText: text("alt_text").notNull(),
		mimeType: text("mime_type").notNull(),
		width: integer("width").notNull(),
		height: integer("height").notNull(),
		position: integer("position").notNull().default(0),
		isPrimary: boolean("is_primary").notNull().default(false),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("product_images_object_key_unique").on(table.objectKey),
		index("product_images_product_position_idx").on(
			table.productId,
			table.position,
		),
		index("product_images_variant_idx").on(table.variantId),
		check("product_images_width_positive", sql`${table.width} > 0`),
		check("product_images_height_positive", sql`${table.height} > 0`),
	],
);

// Carts ----------------------------------------------------------------------

export const carts = pgTable(
	"carts",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		customerUserId: text("customer_user_id").references(() => user.id, {
			onDelete: "cascade",
		}),
		guestTokenHash: text("guest_token_hash"),
		status: cartStatusEnum("status").notNull().default("open"),
		currency: text("currency").notNull().default("JPY"),
		expiresAt: timestamp("expires_at", {
			withTimezone: true,
			mode: "date",
		}),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("carts_guest_token_hash_unique").on(table.guestTokenHash),
		index("carts_customer_status_idx").on(table.customerUserId, table.status),
		index("carts_status_expires_idx").on(table.status, table.expiresAt),
		check(
			"carts_currency_format",
			sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
		),
		check(
			"carts_owner_present",
			sql`${table.customerUserId} is not null or ${table.guestTokenHash} is not null`,
		),
	],
);

export const cartItems = pgTable(
	"cart_items",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		cartId: uuid("cart_id")
			.notNull()
			.references(() => carts.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("cart_items_cart_variant_unique").on(
			table.cartId,
			table.variantId,
		),
		index("cart_items_variant_idx").on(table.variantId),
		check("cart_items_quantity_positive", sql`${table.quantity} > 0`),
	],
);

// Wishlist ---------------------------------------------------------------------

export const wishlistItems = pgTable(
	"wishlist_items",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id").references(() => productVariants.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("wishlist_items_user_product_variant_unique").on(
			table.userId,
			table.productId,
			table.variantId,
		),
		index("wishlist_items_user_created_idx").on(table.userId, table.createdAt),
		index("wishlist_items_product_idx").on(table.productId),
		index("wishlist_items_variant_idx").on(table.variantId),
	],
);

// Reviews ----------------------------------------------------------------------

export const reviews = pgTable(
	"reviews",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id").references(() => productVariants.id, {
			onDelete: "set null",
		}),
		orderId: uuid("order_id").references(() => orders.id, {
			onDelete: "set null",
		}),
		rating: integer("rating").notNull(),
		title: text("title").notNull(),
		body: text("body").notNull(),
		status: reviewStatusEnum("status").notNull().default("pending"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("reviews_user_product_variant_unique").on(
			table.userId,
			table.productId,
			table.variantId,
		),
		index("reviews_product_status_idx").on(table.productId, table.status),
		index("reviews_user_created_idx").on(table.userId, table.createdAt),
		index("reviews_variant_idx").on(table.variantId),
		index("reviews_order_idx").on(table.orderId),
		check(
			"reviews_rating_range",
			sql`${table.rating} >= 1 AND ${table.rating} <= 5`,
		),
		check("reviews_title_nonempty", sql`length(trim(${table.title})) > 0`),
		check("reviews_body_nonempty", sql`length(trim(${table.body})) > 0`),
	],
);

// Orders and payment records --------------------------------------------------

export const promoDiscountTypeEnum = pgEnum("promo_discount_type", [
	"percentage",
	"fixed_amount",
]);

export const promoCodes = pgTable(
	"promo_codes",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		code: text("code").notNull(),
		description: text("description"),
		discountType: promoDiscountTypeEnum("discount_type").notNull(),
		discountValue: bigint("discount_value", { mode: "number" }).notNull(),
		minSubtotalAmount: bigint("min_subtotal_amount", { mode: "number" })
			.notNull()
			.default(0),
		maxRedemptions: integer("max_redemptions"),
		redemptionCount: integer("redemption_count").notNull().default(0),
		isActive: boolean("is_active").notNull().default(true),
		startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }),
		expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("promo_codes_code_unique").on(table.code),
		index("promo_codes_active_idx").on(table.isActive),
		check("promo_codes_code_upper", sql`${table.code} = upper(${table.code})`),
		check("promo_codes_value_positive", sql`${table.discountValue} > 0`),
		check(
			"promo_codes_percentage_max",
			sql`${table.discountType} != 'percentage' or ${table.discountValue} <= 100`,
		),
		check(
			"promo_codes_min_subtotal_nonnegative",
			sql`${table.minSubtotalAmount} >= 0`,
		),
		check(
			"promo_codes_redemption_count_nonnegative",
			sql`${table.redemptionCount} >= 0`,
		),
		check(
			"promo_codes_max_redemptions_positive",
			sql`${table.maxRedemptions} is null or ${table.maxRedemptions} > 0`,
		),
	],
);

export const orders = pgTable(
	"orders",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderNumber: text("order_number").notNull(),
		customerUserId: text("customer_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		customerEmail: text("customer_email").notNull(),
		status: orderStatusEnum("status").notNull().default("pending_payment"),
		paymentStatus: paymentStatusEnum("payment_status")
			.notNull()
			.default("unpaid"),
		currency: text("currency").notNull(),
		subtotalAmount: bigint("subtotal_amount", { mode: "number" }).notNull(),
		discountAmount: bigint("discount_amount", { mode: "number" })
			.notNull()
			.default(0),
		shippingAmount: bigint("shipping_amount", { mode: "number" })
			.notNull()
			.default(0),
		taxAmount: bigint("tax_amount", { mode: "number" }).notNull().default(0),
		totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
		promoCodeId: uuid("promo_code_id").references(() => promoCodes.id, {
			onDelete: "set null",
		}),
		promoCodeSnapshot: text("promo_code_snapshot"),
		checkoutIdempotencyKey: text("checkout_idempotency_key").notNull(),
		placedAt: timestamp("placed_at", { withTimezone: true, mode: "date" }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("orders_order_number_unique").on(table.orderNumber),
		uniqueIndex("orders_checkout_idempotency_key_unique").on(
			table.checkoutIdempotencyKey,
		),
		index("orders_customer_created_idx").on(
			table.customerUserId,
			table.createdAt,
		),
		index("orders_status_created_idx").on(table.status, table.createdAt),
		index("orders_payment_status_created_idx").on(
			table.paymentStatus,
			table.createdAt,
		),
		check(
			"orders_currency_format",
			sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
		),
		check("orders_subtotal_nonnegative", sql`${table.subtotalAmount} >= 0`),
		check("orders_discount_nonnegative", sql`${table.discountAmount} >= 0`),
		check("orders_shipping_nonnegative", sql`${table.shippingAmount} >= 0`),
		check("orders_tax_nonnegative", sql`${table.taxAmount} >= 0`),
		check("orders_total_nonnegative", sql`${table.totalAmount} >= 0`),
		check(
			"orders_discount_within_subtotal",
			sql`${table.discountAmount} <= ${table.subtotalAmount}`,
		),
		check(
			"orders_total_matches_components",
			sql`${table.totalAmount} = ${table.subtotalAmount} - ${table.discountAmount} + ${table.shippingAmount} + ${table.taxAmount}`,
		),
	],
);

export const orderItems = pgTable(
	"order_items",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderId: uuid("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "restrict" }),
		productId: uuid("product_id").references(() => products.id, {
			onDelete: "set null",
		}),
		variantId: uuid("variant_id").references(() => productVariants.id, {
			onDelete: "set null",
		}),
		lineNumber: integer("line_number").notNull(),
		productNameSnapshot: text("product_name_snapshot").notNull(),
		variantLabelSnapshot: text("variant_label_snapshot").notNull(),
		skuSnapshot: text("sku_snapshot").notNull(),
		quantity: integer("quantity").notNull(),
		unitPriceAmount: bigint("unit_price_amount", { mode: "number" }).notNull(),
		lineTotalAmount: bigint("line_total_amount", { mode: "number" }).notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("order_items_order_line_unique").on(
			table.orderId,
			table.lineNumber,
		),
		index("order_items_variant_idx").on(table.variantId),
		check("order_items_line_number_positive", sql`${table.lineNumber} > 0`),
		check("order_items_quantity_positive", sql`${table.quantity} > 0`),
		check(
			"order_items_unit_price_nonnegative",
			sql`${table.unitPriceAmount} >= 0`,
		),
		check(
			"order_items_line_total_nonnegative",
			sql`${table.lineTotalAmount} >= 0`,
		),
	],
);

export const orderAddresses = pgTable(
	"order_addresses",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderId: uuid("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "restrict" }),
		type: orderAddressTypeEnum("type").notNull(),
		recipientName: text("recipient_name").notNull(),
		phone: text("phone"),
		addressLine1: text("address_line_1").notNull(),
		addressLine2: text("address_line_2"),
		locality: text("locality").notNull(),
		region: text("region"),
		postalCode: text("postal_code").notNull(),
		countryCode: text("country_code").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("order_addresses_order_type_unique").on(
			table.orderId,
			table.type,
		),
		check(
			"order_addresses_country_code_format",
			sql`length(${table.countryCode}) = 2 and ${table.countryCode} = upper(${table.countryCode})`,
		),
	],
);

export const orderEvents = pgTable(
	"order_events",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderId: uuid("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "restrict" }),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		eventType: text("event_type").notNull(),
		fromStatus: orderStatusEnum("from_status"),
		toStatus: orderStatusEnum("to_status"),
		note: text("note"),
		metadata: jsonb("metadata")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: createdAt(),
	},
	(table) => [
		index("order_events_order_created_idx").on(table.orderId, table.createdAt),
	],
);

export const paymentAttempts = pgTable(
	"payment_attempts",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderId: uuid("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "restrict" }),
		provider: text("provider").notNull().default("stripe"),
		status: paymentAttemptStatusEnum("status").notNull().default("created"),
		amount: bigint("amount", { mode: "number" }).notNull(),
		currency: text("currency").notNull(),
		idempotencyKey: text("idempotency_key").notNull(),
		stripeCheckoutSessionId: text("stripe_checkout_session_id"),
		stripePaymentIntentId: text("stripe_payment_intent_id"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("payment_attempts_idempotency_key_unique").on(
			table.idempotencyKey,
		),
		uniqueIndex("payment_attempts_stripe_session_unique").on(
			table.stripeCheckoutSessionId,
		),
		uniqueIndex("payment_attempts_stripe_intent_unique").on(
			table.stripePaymentIntentId,
		),
		index("payment_attempts_order_created_idx").on(
			table.orderId,
			table.createdAt,
		),
		check("payment_attempts_amount_nonnegative", sql`${table.amount} >= 0`),
		check(
			"payment_attempts_currency_format",
			sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
		),
	],
);

export const paymentWebhookEvents = pgTable(
	"payment_webhook_events",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		providerEventId: text("provider_event_id").notNull(),
		eventType: text("event_type").notNull(),
		status: webhookEventStatusEnum("status").notNull().default("received"),
		payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
		attemptCount: integer("attempt_count").notNull().default(0),
		lastError: text("last_error"),
		receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
		processedAt: timestamp("processed_at", {
			withTimezone: true,
			mode: "date",
		}),
	},
	(table) => [
		uniqueIndex("payment_webhook_events_provider_id_unique").on(
			table.providerEventId,
		),
		index("payment_webhook_events_status_received_idx").on(
			table.status,
			table.receivedAt,
		),
		check(
			"payment_webhook_events_attempt_count_nonnegative",
			sql`${table.attemptCount} >= 0`,
		),
	],
);

// Stock, lots, reservations, and immutable movements -------------------------

export const inventoryLocations = pgTable(
	"inventory_locations",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		code: text("code").notNull(),
		name: text("name").notNull(),
		isActive: boolean("is_active").notNull().default(true),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [uniqueIndex("inventory_locations_code_unique").on(table.code)],
);

export const inventoryLots = pgTable(
	"inventory_lots",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		locationId: uuid("location_id")
			.notNull()
			.references(() => inventoryLocations.id, { onDelete: "restrict" }),
		lotCode: text("lot_code").notNull(),
		supplierLotCode: text("supplier_lot_code"),
		bestBeforeAt: date("best_before_at", { mode: "string" }),
		receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
			.notNull()
			.defaultNow(),
		isQuarantined: boolean("is_quarantined").notNull().default(false),
		onHandQuantity: integer("on_hand_quantity").notNull().default(0),
		reservedQuantity: integer("reserved_quantity").notNull().default(0),
		allocatedQuantity: integer("allocated_quantity").notNull().default(0),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("inventory_lots_variant_location_code_unique").on(
			table.variantId,
			table.locationId,
			table.lotCode,
		),
		index("inventory_lots_fefo_idx").on(
			table.variantId,
			table.locationId,
			table.isQuarantined,
			table.bestBeforeAt,
			table.receivedAt,
		),
		check(
			"inventory_lots_on_hand_nonnegative",
			sql`${table.onHandQuantity} >= 0`,
		),
		check(
			"inventory_lots_reserved_nonnegative",
			sql`${table.reservedQuantity} >= 0`,
		),
		check(
			"inventory_lots_allocated_nonnegative",
			sql`${table.allocatedQuantity} >= 0`,
		),
		check(
			"inventory_lots_commitments_within_stock",
			sql`${table.reservedQuantity} + ${table.allocatedQuantity} <= ${table.onHandQuantity}`,
		),
	],
);

export const inventoryReservations = pgTable(
	"inventory_reservations",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		orderId: uuid("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "restrict" }),
		status: inventoryReservationStatusEnum("status")
			.notNull()
			.default("active"),
		expiresAt: timestamp("expires_at", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		committedAt: timestamp("committed_at", {
			withTimezone: true,
			mode: "date",
		}),
		releasedAt: timestamp("released_at", {
			withTimezone: true,
			mode: "date",
		}),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("inventory_reservations_one_active_per_order_unique")
			.on(table.orderId)
			.where(sql`${table.status} = 'active'`),
		index("inventory_reservations_expiry_idx").on(
			table.status,
			table.expiresAt,
		),
		index("inventory_reservations_order_created_idx").on(
			table.orderId,
			table.createdAt,
		),
	],
);

export const inventoryReservationItems = pgTable(
	"inventory_reservation_items",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		reservationId: uuid("reservation_id")
			.notNull()
			.references(() => inventoryReservations.id, { onDelete: "restrict" }),
		lotId: uuid("lot_id")
			.notNull()
			.references(() => inventoryLots.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("inventory_reservation_items_reservation_lot_unique").on(
			table.reservationId,
			table.lotId,
		),
		index("inventory_reservation_items_lot_idx").on(table.lotId),
		check(
			"inventory_reservation_items_quantity_positive",
			sql`${table.quantity} > 0`,
		),
	],
);

export const inventoryMovements = pgTable(
	"inventory_movements",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		lotId: uuid("lot_id")
			.notNull()
			.references(() => inventoryLots.id, { onDelete: "restrict" }),
		orderId: uuid("order_id").references(() => orders.id, {
			onDelete: "restrict",
		}),
		reservationId: uuid("reservation_id").references(
			() => inventoryReservations.id,
			{ onDelete: "restrict" },
		),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		type: inventoryMovementTypeEnum("type").notNull(),
		onHandDelta: integer("on_hand_delta").notNull().default(0),
		reservedDelta: integer("reserved_delta").notNull().default(0),
		allocatedDelta: integer("allocated_delta").notNull().default(0),
		note: text("note"),
		metadata: jsonb("metadata")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: createdAt(),
	},
	(table) => [
		index("inventory_movements_lot_created_idx").on(
			table.lotId,
			table.createdAt,
		),
		index("inventory_movements_order_created_idx").on(
			table.orderId,
			table.createdAt,
		),
		check(
			"inventory_movements_nonzero_delta",
			sql`${table.onHandDelta} <> 0 or ${table.reservedDelta} <> 0 or ${table.allocatedDelta} <> 0`,
		),
	],
);

// Durable integration work ---------------------------------------------------

export const outboxEvents = pgTable(
	"outbox_events",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		eventType: text("event_type").notNull(),
		aggregateId: uuid("aggregate_id").notNull(),
		status: outboxEventStatusEnum("status").notNull().default("pending"),
		payload: jsonb("payload")
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'::jsonb`),
		attemptCount: integer("attempt_count").notNull().default(0),
		availableAt: timestamp("available_at", {
			withTimezone: true,
			mode: "date",
		})
			.notNull()
			.defaultNow(),
		lockedAt: timestamp("locked_at", { withTimezone: true, mode: "date" }),
		processedAt: timestamp("processed_at", {
			withTimezone: true,
			mode: "date",
		}),
		lastError: text("last_error"),
		createdAt: createdAt(),
	},
	(table) => [
		index("outbox_events_pending_idx").on(table.status, table.availableAt),
		index("outbox_events_aggregate_created_idx").on(
			table.aggregateId,
			table.createdAt,
		),
		check(
			"outbox_events_attempt_count_nonnegative",
			sql`${table.attemptCount} >= 0`,
		),
	],
);
