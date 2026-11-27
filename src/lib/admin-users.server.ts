import {
	and,
	count,
	desc,
	eq,
	ilike,
	isNull,
	ne,
	or,
	sql,
	sum,
} from "drizzle-orm";

import { db } from "#/db";
import {
	adminUserAudit,
	inventoryLots,
	orders,
	products,
	session,
	user,
} from "#/db/schema";
import { sendMemberStatusEmail } from "#/lib/admin-user-email";

const PAGE_SIZE = 25;
const AUDIT_LIMIT = 100;

export type AdminUserStatus = "active" | "deactivated" | "all";
export type AdminUserAuditAction =
	| "name_updated"
	| "deactivated"
	| "reactivated";

export type AdminUserListInput = {
	page: number;
	query: string;
	status: AdminUserStatus;
};

export class AdminUserNotFoundError extends Error {
	constructor() {
		super("Member not found");
		this.name = "AdminUserNotFoundError";
	}
}

function getStoreOwnerId() {
	const ownerId = process.env.STORE_ADMIN_USER_ID?.trim();
	if (!ownerId) throw new Error("STORE_ADMIN_USER_ID must be configured.");
	return ownerId;
}

function escapeLike(value: string) {
	return value.replace(/[\\%_]/g, "\\$&");
}

function getMemberConditions(input: AdminUserListInput) {
	const conditions = [ne(user.id, getStoreOwnerId())];
	if (input.status === "active") conditions.push(isNull(user.deactivatedAt));
	if (input.status === "deactivated")
		conditions.push(sql`${user.deactivatedAt} is not null`);

	const query = input.query.trim();
	if (query) {
		const pattern = `%${escapeLike(query)}%`;
		const searchCondition = or(
			ilike(user.name, pattern),
			ilike(user.email, pattern),
		);
		if (searchCondition) conditions.push(searchCondition);
	}

	const combined = and(...conditions);
	if (!combined) throw new Error("Member list filters could not be created.");
	return combined;
}

function assertManageableMember(member: { id: string } | undefined) {
	if (!member || member.id === getStoreOwnerId()) {
		throw new AdminUserNotFoundError();
	}
}

export async function getAdminDashboardStats() {
	const ownerId = getStoreOwnerId();

	const [userResult] = await db
		.select({
			active: sql<number>`count(*) filter (where ${user.deactivatedAt} is null)::int`,
			deactivated: sql<number>`count(*) filter (where ${user.deactivatedAt} is not null)::int`,
		})
		.from(user)
		.where(ne(user.id, ownerId));

	const [orderResult] = await db
		.select({
			pendingPayment: sql<number>`count(*) filter (where ${orders.status} = 'pending_payment')::int`,
			toFulfil: sql<number>`count(*) filter (where ${orders.status} in ('confirmed', 'picking', 'packed'))::int`,
			shipped: sql<number>`count(*) filter (where ${orders.status} in ('shipped', 'delivered'))::int`,
			revenueCents: sum(orders.totalAmount).as("revenue_cents"),
		})
		.from(orders)
		.where(eq(orders.paymentStatus, "paid"));

	const [productResult] = await db
		.select({ active: count() })
		.from(products)
		.where(eq(products.status, "active"));

	const [inventoryResult] = await db
		.select({
			onHand: sql<number>`coalesce(sum(${inventoryLots.onHandQuantity}), 0)::int`,
			quarantined: sql<number>`count(*) filter (where ${inventoryLots.isQuarantined})::int`,
		})
		.from(inventoryLots);

	return {
		users: {
			active: userResult?.active ?? 0,
			deactivated: userResult?.deactivated ?? 0,
		},
		orders: {
			pendingPayment: orderResult?.pendingPayment ?? 0,
			toFulfil: orderResult?.toFulfil ?? 0,
			shipped: orderResult?.shipped ?? 0,
			revenueCents: Number(orderResult?.revenueCents ?? 0),
		},
		products: {
			active: productResult?.active ?? 0,
		},
		inventory: {
			onHand: inventoryResult?.onHand ?? 0,
			quarantined: inventoryResult?.quarantined ?? 0,
		},
	};
}

export async function getAdminUserSummary() {
	const [result] = await db
		.select({
			active: sql<number>`count(*) filter (where ${user.deactivatedAt} is null)::int`,
			deactivated: sql<number>`count(*) filter (where ${user.deactivatedAt} is not null)::int`,
		})
		.from(user)
		.where(ne(user.id, getStoreOwnerId()));

	return {
		active: result?.active ?? 0,
		deactivated: result?.deactivated ?? 0,
	};
}

export async function listAdminUsers(input: AdminUserListInput) {
	const where = getMemberConditions(input);
	const ownerId = getStoreOwnerId();
	const [owner] = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			emailVerified: user.emailVerified,
			createdAt: user.createdAt,
		})
		.from(user)
		.where(eq(user.id, ownerId))
		.limit(1);
	const [totalResult] = await db
		.select({ total: count() })
		.from(user)
		.where(where);
	const total = totalResult?.total ?? 0;
	const totalPages = Math.ceil(total / PAGE_SIZE);
	const page = Math.min(input.page, Math.max(totalPages, 1));
	const items = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			emailVerified: user.emailVerified,
			createdAt: user.createdAt,
			deactivatedAt: user.deactivatedAt,
		})
		.from(user)
		.where(where)
		.orderBy(desc(user.createdAt), desc(user.id))
		.limit(PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE);

	return {
		owner: owner ?? null,
		items: items.map((item) => ({
			...item,
			status: item.deactivatedAt
				? ("deactivated" as const)
				: ("active" as const),
		})),
		page,
		pageSize: PAGE_SIZE,
		total,
		totalPages,
	};
}

export async function getAdminUserDetail(targetUserId: string) {
	const [member] = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			emailVerified: user.emailVerified,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt,
			deactivatedAt: user.deactivatedAt,
		})
		.from(user)
		.where(eq(user.id, targetUserId))
		.limit(1);
	if (!member || member.id === getStoreOwnerId()) return null;

	const events = await db
		.select({
			id: adminUserAudit.id,
			action: adminUserAudit.action,
			previousName: adminUserAudit.previousName,
			nextName: adminUserAudit.nextName,
			reason: adminUserAudit.reason,
			actorUserId: adminUserAudit.actorUserId,
			createdAt: adminUserAudit.createdAt,
		})
		.from(adminUserAudit)
		.where(eq(adminUserAudit.targetUserId, targetUserId))
		.orderBy(desc(adminUserAudit.createdAt), desc(adminUserAudit.id))
		.limit(AUDIT_LIMIT);

	return {
		...member,
		status: member.deactivatedAt
			? ("deactivated" as const)
			: ("active" as const),
		events,
	};
}

export async function updateAdminUserName({
	actorUserId,
	targetUserId,
	name,
}: {
	actorUserId: string;
	targetUserId: string;
	name: string;
}) {
	if (actorUserId !== getStoreOwnerId())
		throw new Response("Forbidden", { status: 403 });

	return db.transaction(async (tx) => {
		const [member] = await tx
			.select({ id: user.id, name: user.name })
			.from(user)
			.where(eq(user.id, targetUserId))
			.for("update")
			.limit(1);
		assertManageableMember(member);
		if (!member) throw new AdminUserNotFoundError();
		if (member.name === name) return { changed: false };

		const now = new Date();
		await tx
			.update(user)
			.set({ name, updatedAt: now })
			.where(eq(user.id, targetUserId));
		await tx.insert(adminUserAudit).values({
			targetUserId,
			actorUserId,
			action: "name_updated",
			previousName: member.name,
			nextName: name,
		});
		return { changed: true };
	});
}

export async function setAdminUserActive({
	actorUserId,
	targetUserId,
	active,
	reason,
}: {
	actorUserId: string;
	targetUserId: string;
	active: boolean;
	reason: string | undefined;
}) {
	if (actorUserId !== getStoreOwnerId())
		throw new Response("Forbidden", { status: 403 });

	const update = await db.transaction(async (tx) => {
		const [member] = await tx
			.select({
				id: user.id,
				name: user.name,
				email: user.email,
				deactivatedAt: user.deactivatedAt,
			})
			.from(user)
			.where(eq(user.id, targetUserId))
			.for("update")
			.limit(1);
		assertManageableMember(member);
		if (!member) throw new AdminUserNotFoundError();

		const currentlyActive = member.deactivatedAt === null;
		if (currentlyActive === active) return { changed: false as const };

		const now = new Date();
		await tx
			.update(user)
			.set({ deactivatedAt: active ? null : now, updatedAt: now })
			.where(eq(user.id, targetUserId));

		if (!active) {
			await tx.delete(session).where(eq(session.userId, targetUserId));
		}

		await tx.insert(adminUserAudit).values({
			targetUserId,
			actorUserId,
			action: active ? "reactivated" : "deactivated",
			reason: reason?.trim() || null,
		});
		return {
			changed: true as const,
			name: member.name,
			email: member.email,
		};
	});

	if (!update.changed) return { changed: false, emailSent: true };

	try {
		await sendMemberStatusEmail({
			email: update.email,
			name: update.name,
			active,
		});
		return { changed: true, emailSent: true };
	} catch (error) {
		console.error("Member status email error:", error);
		return { changed: true, emailSent: false };
	}
}
