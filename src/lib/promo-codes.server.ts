import { desc, type ExtractTablesWithRelations, eq, sql } from "drizzle-orm";
import type { NodePgTransaction } from "drizzle-orm/node-postgres";

import { db } from "#/db";
import type * as schema from "#/db/schema";
import { promoCodes } from "#/db/schema";

export type PromoCodeRecord = typeof promoCodes.$inferSelect;

export type ValidatedPromoCode = {
	id: string;
	code: string;
	description: string | null;
	discountType: "percentage" | "fixed_amount";
	discountValue: number;
	discountAmount: number;
};

export class PromoCodeInvalidError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "PromoCodeInvalidError";
	}
}

export class PromoCodeConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "PromoCodeConflictError";
	}
}

type PromoTransaction = NodePgTransaction<
	typeof schema,
	ExtractTablesWithRelations<typeof schema>
>;

export function normalizePromoCode(rawCode: string): string {
	return rawCode.trim().toUpperCase();
}

export function calculatePromoDiscount(
	promo: Pick<PromoCodeRecord, "discountType" | "discountValue">,
	subtotalAmount: number,
): number {
	if (subtotalAmount <= 0) return 0;
	const raw =
		promo.discountType === "percentage"
			? Math.floor((subtotalAmount * promo.discountValue) / 100)
			: promo.discountValue;
	return Math.max(0, Math.min(raw, subtotalAmount));
}

function assertPromoEligible(
	promo: PromoCodeRecord | undefined,
	subtotalAmount: number,
	now: Date,
): asserts promo is PromoCodeRecord {
	if (!promo) {
		throw new PromoCodeInvalidError("Code promo introuvable.");
	}
	if (!promo.isActive) {
		throw new PromoCodeInvalidError("Ce code promo n’est plus actif.");
	}
	if (promo.startsAt && promo.startsAt > now) {
		throw new PromoCodeInvalidError("Ce code promo n’est pas encore actif.");
	}
	if (promo.expiresAt && promo.expiresAt <= now) {
		throw new PromoCodeInvalidError("Ce code promo a expiré.");
	}
	if (
		promo.maxRedemptions !== null &&
		promo.redemptionCount >= promo.maxRedemptions
	) {
		throw new PromoCodeInvalidError(
			"Ce code promo a atteint sa limite d’utilisation.",
		);
	}
	if (subtotalAmount < promo.minSubtotalAmount) {
		throw new PromoCodeInvalidError(
			`Montant minimum requis : ${promo.minSubtotalAmount} ¥.`,
		);
	}
}

export async function validatePromoCode({
	code,
	subtotalAmount,
	now = new Date(),
}: {
	code: string;
	subtotalAmount: number;
	now?: Date;
}): Promise<ValidatedPromoCode> {
	const normalized = normalizePromoCode(code);
	if (!normalized) {
		throw new PromoCodeInvalidError("Veuillez saisir un code promo.");
	}

	const [promo] = await db
		.select()
		.from(promoCodes)
		.where(eq(promoCodes.code, normalized))
		.limit(1);

	assertPromoEligible(promo, subtotalAmount, now);

	return {
		id: promo.id,
		code: promo.code,
		description: promo.description,
		discountType: promo.discountType,
		discountValue: promo.discountValue,
		discountAmount: calculatePromoDiscount(promo, subtotalAmount),
	};
}

export async function applyPromoCodeInTransaction(
	tx: PromoTransaction,
	{
		code,
		subtotalAmount,
		now = new Date(),
	}: {
		code: string;
		subtotalAmount: number;
		now?: Date;
	},
): Promise<{
	promoCodeId: string;
	promoCodeSnapshot: string;
	discountAmount: number;
}> {
	const normalized = normalizePromoCode(code);
	if (!normalized) {
		throw new PromoCodeInvalidError("Veuillez saisir un code promo.");
	}

	const [promo] = await tx
		.select()
		.from(promoCodes)
		.where(eq(promoCodes.code, normalized))
		.for("update")
		.limit(1);

	assertPromoEligible(promo, subtotalAmount, now);

	const discountAmount = calculatePromoDiscount(promo, subtotalAmount);

	await tx
		.update(promoCodes)
		.set({
			redemptionCount: sql`${promoCodes.redemptionCount} + 1`,
			updatedAt: now,
		})
		.where(eq(promoCodes.id, promo.id));

	return {
		promoCodeId: promo.id,
		promoCodeSnapshot: promo.code,
		discountAmount,
	};
}

export async function listPromoCodes(): Promise<PromoCodeRecord[]> {
	return db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
}

export async function createPromoCode(input: {
	code: string;
	description?: string | null;
	discountType: "percentage" | "fixed_amount";
	discountValue: number;
	minSubtotalAmount?: number;
	maxRedemptions?: number | null;
	startsAt?: Date | null;
	expiresAt?: Date | null;
}): Promise<PromoCodeRecord> {
	const normalized = normalizePromoCode(input.code);
	if (!normalized) {
		throw new PromoCodeInvalidError("Le code promo est requis.");
	}
	if (input.discountValue <= 0) {
		throw new PromoCodeInvalidError("La valeur de remise doit être positive.");
	}
	if (input.discountType === "percentage" && input.discountValue > 100) {
		throw new PromoCodeInvalidError(
			"Une remise en pourcentage ne peut pas dépasser 100 %.",
		);
	}

	const [existing] = await db
		.select({ id: promoCodes.id })
		.from(promoCodes)
		.where(eq(promoCodes.code, normalized))
		.limit(1);

	if (existing) {
		throw new PromoCodeConflictError(
			`Le code promo ${normalized} existe déjà.`,
		);
	}

	const [created] = await db
		.insert(promoCodes)
		.values({
			code: normalized,
			description: input.description?.trim() || null,
			discountType: input.discountType,
			discountValue: input.discountValue,
			minSubtotalAmount: input.minSubtotalAmount ?? 0,
			maxRedemptions: input.maxRedemptions ?? null,
			startsAt: input.startsAt ?? null,
			expiresAt: input.expiresAt ?? null,
		})
		.returning();

	if (!created) {
		throw new Error("Impossible de créer le code promo.");
	}

	return created;
}

export async function togglePromoCode(
	id: string,
	isActive: boolean,
): Promise<PromoCodeRecord> {
	const [updated] = await db
		.update(promoCodes)
		.set({ isActive, updatedAt: new Date() })
		.where(eq(promoCodes.id, id))
		.returning();

	if (!updated) {
		throw new PromoCodeInvalidError("Code promo introuvable.");
	}

	return updated;
}

export async function deletePromoCode(id: string): Promise<void> {
	await db.delete(promoCodes).where(eq(promoCodes.id, id));
}
