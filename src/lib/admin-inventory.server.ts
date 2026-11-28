import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";

import { db } from "#/db";
import {
	inventoryLocations,
	inventoryLots,
	inventoryMovements,
	productTranslations,
	productVariants,
} from "#/db/schema";
import { invalidateCatalogCache } from "#/lib/cache.server";

export type InventoryQuarantineFilter = "all" | "active" | "quarantined";

export type AdminInventoryLot = {
	id: string;
	variantId: string;
	sku: string;
	packLabel: string;
	productName: string;
	locationId: string;
	locationCode: string;
	locationName: string;
	lotCode: string;
	supplierLotCode: string | null;
	bestBeforeAt: string | null;
	receivedAt: string;
	isQuarantined: boolean;
	onHandQuantity: number;
	reservedQuantity: number;
	allocatedQuantity: number;
	availableQuantity: number;
};

export type AdminInventoryLocationOption = {
	id: string;
	code: string;
	name: string;
};

export type AdminInventoryVariantOption = {
	id: string;
	sku: string;
	packLabel: string;
	productName: string;
};

export class AdminInventoryLotNotFoundError extends Error {
	constructor(lotId: string) {
		super(`Inventory lot ${lotId} not found`);
		this.name = "AdminInventoryLotNotFoundError";
	}
}

export class AdminInventoryVariantNotFoundError extends Error {
	constructor(variantId: string) {
		super(`Variant ${variantId} not found`);
		this.name = "AdminInventoryVariantNotFoundError";
	}
}

export class AdminInventoryLocationNotFoundError extends Error {
	constructor(locationId: string) {
		super(`Inventory location ${locationId} not found`);
		this.name = "AdminInventoryLocationNotFoundError";
	}
}

export class InvalidInventoryAdjustmentError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidInventoryAdjustmentError";
	}
}

export async function listAdminInventory({
	query = "",
	quarantine = "all",
}: {
	query?: string;
	quarantine?: InventoryQuarantineFilter;
} = {}): Promise<{
	lots: AdminInventoryLot[];
	locations: AdminInventoryLocationOption[];
	variants: AdminInventoryVariantOption[];
}> {
	const conditions: SQL[] = [eq(productTranslations.locale, "fr")];

	if (quarantine === "active") {
		conditions.push(eq(inventoryLots.isQuarantined, false));
	} else if (quarantine === "quarantined") {
		conditions.push(eq(inventoryLots.isQuarantined, true));
	}

	const trimmedQuery = query.trim();
	if (trimmedQuery.length > 0) {
		const pattern = `%${trimmedQuery}%`;
		const searchCondition = or(
			ilike(inventoryLots.lotCode, pattern),
			ilike(productVariants.sku, pattern),
			ilike(productTranslations.name, pattern),
		);
		if (searchCondition) conditions.push(searchCondition);
	}

	const [lotRows, locationRows, variantRows] = await Promise.all([
		db
			.select({
				id: inventoryLots.id,
				variantId: inventoryLots.variantId,
				sku: productVariants.sku,
				packLabel: productVariants.packLabel,
				productName: productTranslations.name,
				locationId: inventoryLots.locationId,
				locationCode: inventoryLocations.code,
				locationName: inventoryLocations.name,
				lotCode: inventoryLots.lotCode,
				supplierLotCode: inventoryLots.supplierLotCode,
				bestBeforeAt: inventoryLots.bestBeforeAt,
				receivedAt: inventoryLots.receivedAt,
				isQuarantined: inventoryLots.isQuarantined,
				onHandQuantity: inventoryLots.onHandQuantity,
				reservedQuantity: inventoryLots.reservedQuantity,
				allocatedQuantity: inventoryLots.allocatedQuantity,
			})
			.from(inventoryLots)
			.innerJoin(
				productVariants,
				eq(productVariants.id, inventoryLots.variantId),
			)
			.innerJoin(
				productTranslations,
				eq(productTranslations.productId, productVariants.productId),
			)
			.innerJoin(
				inventoryLocations,
				eq(inventoryLocations.id, inventoryLots.locationId),
			)
			.where(and(...conditions))
			.orderBy(asc(inventoryLots.bestBeforeAt), asc(inventoryLots.receivedAt)),
		db
			.select({
				id: inventoryLocations.id,
				code: inventoryLocations.code,
				name: inventoryLocations.name,
			})
			.from(inventoryLocations)
			.where(eq(inventoryLocations.isActive, true))
			.orderBy(asc(inventoryLocations.name)),
		db
			.select({
				id: productVariants.id,
				sku: productVariants.sku,
				packLabel: productVariants.packLabel,
				productName: productTranslations.name,
			})
			.from(productVariants)
			.innerJoin(
				productTranslations,
				eq(productTranslations.productId, productVariants.productId),
			)
			.where(eq(productTranslations.locale, "fr"))
			.orderBy(asc(productTranslations.name), asc(productVariants.sortOrder)),
	]);

	return {
		lots: lotRows.map((row) => ({
			...row,
			receivedAt: row.receivedAt.toISOString(),
			availableQuantity:
				row.onHandQuantity - row.reservedQuantity - row.allocatedQuantity,
		})),
		locations: locationRows,
		variants: variantRows,
	};
}

export async function createInventoryLocation(input: {
	code: string;
	name: string;
}) {
	const [created] = await db
		.insert(inventoryLocations)
		.values({
			code: input.code.trim().toUpperCase(),
			name: input.name.trim(),
			isActive: true,
		})
		.returning({
			id: inventoryLocations.id,
			code: inventoryLocations.code,
			name: inventoryLocations.name,
		});

	return created;
}

export async function receiveInventoryLot(input: {
	variantId: string;
	locationId: string;
	lotCode: string;
	supplierLotCode?: string;
	bestBeforeAt?: string;
	quantity: number;
	note?: string;
	actorUserId: string;
}) {
	if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
		throw new InvalidInventoryAdjustmentError(
			"Received quantity must be a positive integer",
		);
	}

	const lot = await db.transaction(async (tx) => {
		const [variant] = await tx
			.select({ id: productVariants.id })
			.from(productVariants)
			.where(eq(productVariants.id, input.variantId))
			.limit(1);

		if (!variant) {
			throw new AdminInventoryVariantNotFoundError(input.variantId);
		}

		const [location] = await tx
			.select({ id: inventoryLocations.id })
			.from(inventoryLocations)
			.where(eq(inventoryLocations.id, input.locationId))
			.limit(1);

		if (!location) {
			throw new AdminInventoryLocationNotFoundError(input.locationId);
		}

		const [lot] = await tx
			.insert(inventoryLots)
			.values({
				variantId: input.variantId,
				locationId: input.locationId,
				lotCode: input.lotCode.trim(),
				supplierLotCode: input.supplierLotCode?.trim() || null,
				bestBeforeAt: input.bestBeforeAt?.trim() || null,
				onHandQuantity: input.quantity,
				reservedQuantity: 0,
				allocatedQuantity: 0,
			})
			.returning({
				id: inventoryLots.id,
				lotCode: inventoryLots.lotCode,
				onHandQuantity: inventoryLots.onHandQuantity,
			});

		await tx.insert(inventoryMovements).values({
			lotId: lot.id,
			actorUserId: input.actorUserId,
			type: "receipt",
			onHandDelta: input.quantity,
			reservedDelta: 0,
			allocatedDelta: 0,
			note: input.note?.trim() || null,
			metadata: {},
		});

		return lot;
	});

	await invalidateCatalogCache();
	return lot;
}

export async function adjustInventoryLot(input: {
	lotId: string;
	delta: number;
	note?: string;
	actorUserId: string;
}) {
	if (!Number.isInteger(input.delta) || input.delta === 0) {
		throw new InvalidInventoryAdjustmentError(
			"Adjustment delta must be a non-zero integer",
		);
	}

	const updated = await db.transaction(async (tx) => {
		const [lot] = await tx
			.select({
				id: inventoryLots.id,
				onHandQuantity: inventoryLots.onHandQuantity,
				reservedQuantity: inventoryLots.reservedQuantity,
				allocatedQuantity: inventoryLots.allocatedQuantity,
			})
			.from(inventoryLots)
			.where(eq(inventoryLots.id, input.lotId))
			.for("update");

		if (!lot) {
			throw new AdminInventoryLotNotFoundError(input.lotId);
		}

		const nextOnHand = lot.onHandQuantity + input.delta;
		const committedMinimum = lot.reservedQuantity + lot.allocatedQuantity;
		if (nextOnHand < committedMinimum) {
			throw new InvalidInventoryAdjustmentError(
				`Cannot reduce on-hand stock below committed units (${committedMinimum})`,
			);
		}

		const [updated] = await tx
			.update(inventoryLots)
			.set({
				onHandQuantity: nextOnHand,
				updatedAt: new Date(),
			})
			.where(eq(inventoryLots.id, lot.id))
			.returning({
				id: inventoryLots.id,
				onHandQuantity: inventoryLots.onHandQuantity,
			});

		await tx.insert(inventoryMovements).values({
			lotId: lot.id,
			actorUserId: input.actorUserId,
			type: "adjustment",
			onHandDelta: input.delta,
			reservedDelta: 0,
			allocatedDelta: 0,
			note: input.note?.trim() || null,
			metadata: {},
		});

		return updated;
	});

	await invalidateCatalogCache();
	return updated;
}

export async function setInventoryLotQuarantine(input: {
	lotId: string;
	isQuarantined: boolean;
}) {
	const [updated] = await db
		.update(inventoryLots)
		.set({
			isQuarantined: input.isQuarantined,
			updatedAt: new Date(),
		})
		.where(eq(inventoryLots.id, input.lotId))
		.returning({
			id: inventoryLots.id,
			isQuarantined: inventoryLots.isQuarantined,
		});

	if (!updated) {
		throw new AdminInventoryLotNotFoundError(input.lotId);
	}

	await invalidateCatalogCache();
	return updated;
}
