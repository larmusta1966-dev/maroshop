import { getConnectedRedis } from "#/lib/redis.server";

const CACHE_PREFIX = "maroshop:cache:";
const CATALOG_VERSION_KEY = `${CACHE_PREFIX}catalog:version`;

export const CATALOG_CACHE_TTL_SECONDS = 300;

export function getCatalogProductsCacheKey(version: string): string {
	return `${CACHE_PREFIX}catalog:v${version}:products`;
}

export function getCatalogProductDetailCacheKey(
	version: string,
	slug: string,
): string {
	return `${CACHE_PREFIX}catalog:v${version}:product:${slug}`;
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
	const client = await getConnectedRedis();
	if (!client) return null;

	try {
		const raw = await client.get(key);
		if (raw === null) return null;
		return JSON.parse(raw) as T;
	} catch (error) {
		console.error(`Redis cache read error for key "${key}":`, error);
		return null;
	}
}

export async function setCachedJson<T>(
	key: string,
	value: T,
	ttlSeconds: number,
): Promise<void> {
	if (value === null || value === undefined) return;
	const client = await getConnectedRedis();
	if (!client) return;

	try {
		await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
	} catch (error) {
		console.error(`Redis cache write error for key "${key}":`, error);
	}
}

export async function deleteCachedKeys(...keys: string[]): Promise<void> {
	if (keys.length === 0) return;
	const client = await getConnectedRedis();
	if (!client) return;

	try {
		await client.del(keys);
	} catch (error) {
		console.error("Redis cache delete error:", error);
	}
}

async function getCatalogCacheVersion(): Promise<string | null> {
	const client = await getConnectedRedis();
	if (!client) return null;

	try {
		return (await client.get(CATALOG_VERSION_KEY)) ?? "1";
	} catch (error) {
		console.error("Redis catalog version read error:", error);
		return null;
	}
}

export async function getCachedCatalogValue<T>(
	buildKey: (version: string) => string,
	ttlSeconds: number,
	load: () => Promise<T>,
): Promise<T> {
	const version = await getCatalogCacheVersion();
	if (!version) {
		return load();
	}

	const key = buildKey(version);
	const cached = await getCachedJson<T>(key);
	if (cached !== null) {
		return cached;
	}

	const value = await load();
	await setCachedJson(key, value, ttlSeconds);
	return value;
}

export async function invalidateCatalogCache(): Promise<void> {
	const client = await getConnectedRedis();
	if (!client) return;

	try {
		await client.incr(CATALOG_VERSION_KEY);
	} catch (error) {
		console.error("Redis catalog cache invalidation error:", error);
	}
}
