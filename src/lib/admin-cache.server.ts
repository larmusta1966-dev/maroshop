import {
	CATALOG_CACHE_TTL_SECONDS,
	deleteCachedKeys,
	invalidateCatalogCache,
} from "#/lib/cache.server";
import { getConnectedRedis } from "#/lib/redis.server";

const CACHE_PREFIX = "maroshop:cache:";
const CATALOG_VERSION_KEY = `${CACHE_PREFIX}catalog:version`;
const RATE_LIMIT_PREFIX = "maroshop:better-auth:rate-limit:";
const MAX_LISTED_KEYS = 200;

export type AdminCacheKeyKind =
	| "catalog_products"
	| "catalog_product_detail"
	| "catalog_version"
	| "other";

export type AdminCacheEntry = {
	key: string;
	kind: AdminCacheKeyKind;
	ttlSeconds: number;
	sizeBytes: number;
};

export type AdminCacheOverview = {
	configured: boolean;
	connected: boolean;
	catalogVersion: number;
	catalogTtlSeconds: number;
	memoryUsedBytes: number | null;
	memoryUsedHuman: string | null;
	totalCacheKeys: number;
	totalRateLimitKeys: number;
	entries: AdminCacheEntry[];
};

export class InvalidCacheKeyError extends Error {
	constructor(key: string) {
		super(`Invalid cache key: ${key}`);
		this.name = "InvalidCacheKeyError";
	}
}

function classifyCacheKey(key: string): AdminCacheKeyKind {
	if (key === CATALOG_VERSION_KEY) return "catalog_version";
	if (/:catalog:v\d+:products$/.test(key)) return "catalog_products";
	if (/:catalog:v\d+:product:/.test(key)) return "catalog_product_detail";
	return "other";
}

function parseRedisMemoryInfo(info: string): {
	memoryUsedBytes: number | null;
	memoryUsedHuman: string | null;
} {
	const bytesMatch = /^used_memory:(\d+)/m.exec(info);
	const humanMatch = /^used_memory_human:([^\r\n]+)/m.exec(info);
	return {
		memoryUsedBytes: bytesMatch ? Number(bytesMatch[1]) : null,
		memoryUsedHuman: humanMatch ? humanMatch[1].trim() : null,
	};
}

async function scanKeys(
	client: NonNullable<Awaited<ReturnType<typeof getConnectedRedis>>>,
	pattern: string,
	limit = Number.POSITIVE_INFINITY,
): Promise<string[]> {
	const keys: string[] = [];
	let cursor = "0";

	do {
		const reply = await client.scan(cursor, {
			MATCH: pattern,
			COUNT: 100,
		});
		cursor = String(reply.cursor);
		for (const key of reply.keys) {
			keys.push(key);
			if (keys.length >= limit) {
				return keys;
			}
		}
	} while (cursor !== "0");

	return keys;
}

export async function getAdminCacheOverview(): Promise<AdminCacheOverview> {
	const configured = Boolean(process.env.REDIS_URL);
	const client = await getConnectedRedis();

	if (!client) {
		return {
			configured,
			connected: false,
			catalogVersion: 1,
			catalogTtlSeconds: CATALOG_CACHE_TTL_SECONDS,
			memoryUsedBytes: null,
			memoryUsedHuman: null,
			totalCacheKeys: 0,
			totalRateLimitKeys: 0,
			entries: [],
		};
	}

	const [versionRaw, memoryInfo, cacheKeys, rateLimitKeys] = await Promise.all([
		client.get(CATALOG_VERSION_KEY),
		client.info("memory").catch(() => ""),
		scanKeys(client, `${CACHE_PREFIX}*`),
		scanKeys(client, `${RATE_LIMIT_PREFIX}*`),
	]);

	const { memoryUsedBytes, memoryUsedHuman } = parseRedisMemoryInfo(memoryInfo);
	const sortedKeys = [...cacheKeys].sort().slice(0, MAX_LISTED_KEYS);

	const entries: AdminCacheEntry[] = await Promise.all(
		sortedKeys.map(async (key) => {
			const [ttlSeconds, sizeBytes] = await Promise.all([
				client.ttl(key),
				client.strLen(key),
			]);
			return {
				key,
				kind: classifyCacheKey(key),
				ttlSeconds,
				sizeBytes,
			};
		}),
	);

	return {
		configured,
		connected: true,
		catalogVersion: versionRaw ? Number(versionRaw) || 1 : 1,
		catalogTtlSeconds: CATALOG_CACHE_TTL_SECONDS,
		memoryUsedBytes,
		memoryUsedHuman,
		totalCacheKeys: cacheKeys.length,
		totalRateLimitKeys: rateLimitKeys.length,
		entries,
	};
}

export async function invalidateAdminCatalogCache(): Promise<{
	catalogVersion: number;
}> {
	await invalidateCatalogCache();
	const client = await getConnectedRedis();
	const versionRaw = client ? await client.get(CATALOG_VERSION_KEY) : null;
	return {
		catalogVersion: versionRaw ? Number(versionRaw) || 1 : 1,
	};
}

export async function deleteAdminCacheKey(
	key: string,
): Promise<{ deleted: true; key: string }> {
	if (!key.startsWith(CACHE_PREFIX)) {
		throw new InvalidCacheKeyError(key);
	}
	await deleteCachedKeys(key);
	return { deleted: true, key };
}

export async function flushAdminCache(): Promise<{ deletedCount: number }> {
	const client = await getConnectedRedis();
	if (!client) {
		return { deletedCount: 0 };
	}

	const keys = await scanKeys(client, `${CACHE_PREFIX}*`);
	if (keys.length === 0) {
		return { deletedCount: 0 };
	}

	await client.del(keys);
	return { deletedCount: keys.length };
}
