import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	getConnectedRedisMock,
	invalidateCatalogCacheMock,
	deleteCachedKeysMock,
} = vi.hoisted(() => ({
	getConnectedRedisMock: vi.fn(),
	invalidateCatalogCacheMock: vi.fn(),
	deleteCachedKeysMock: vi.fn(),
}));

vi.mock("#/lib/redis.server", () => ({
	getConnectedRedis: getConnectedRedisMock,
}));

vi.mock("#/lib/cache.server", () => ({
	CATALOG_CACHE_TTL_SECONDS: 300,
	invalidateCatalogCache: invalidateCatalogCacheMock,
	deleteCachedKeys: deleteCachedKeysMock,
}));

import {
	deleteAdminCacheKey,
	flushAdminCache,
	getAdminCacheOverview,
	InvalidCacheKeyError,
	invalidateAdminCatalogCache,
} from "#/lib/admin-cache.server";

describe("admin-cache.server", () => {
	const redisMock = {
		get: vi.fn(),
		info: vi.fn(),
		scan: vi.fn(),
		ttl: vi.fn(),
		strLen: vi.fn(),
		del: vi.fn(),
	};

	beforeEach(() => {
		vi.clearAllMocks();
		process.env.REDIS_URL = "redis://localhost:6379";
		getConnectedRedisMock.mockResolvedValue(redisMock);
	});

	it("returns disconnected overview when Redis is unavailable", async () => {
		getConnectedRedisMock.mockResolvedValueOnce(null);

		const overview = await getAdminCacheOverview();

		expect(overview).toEqual({
			configured: true,
			connected: false,
			catalogVersion: 1,
			catalogTtlSeconds: 300,
			memoryUsedBytes: null,
			memoryUsedHuman: null,
			totalCacheKeys: 0,
			totalRateLimitKeys: 0,
			entries: [],
		});
	});

	it("returns cache overview with scanned keys and memory metrics", async () => {
		redisMock.get.mockResolvedValueOnce("4");
		redisMock.info.mockResolvedValueOnce(
			"# Memory\r\nused_memory:1048576\r\nused_memory_human:1.00M\r\n",
		);
		redisMock.scan
			.mockResolvedValueOnce({
				cursor: "0",
				keys: [
					"maroshop:cache:catalog:v4:products",
					"maroshop:cache:catalog:v4:product:argan-oil",
					"maroshop:cache:catalog:version",
				],
			})
			.mockResolvedValueOnce({
				cursor: "0",
				keys: ["maroshop:better-auth:rate-limit:ip:1"],
			});
		redisMock.ttl
			.mockResolvedValueOnce(240)
			.mockResolvedValueOnce(180)
			.mockResolvedValueOnce(-1);
		redisMock.strLen
			.mockResolvedValueOnce(2048)
			.mockResolvedValueOnce(512)
			.mockResolvedValueOnce(1);

		const overview = await getAdminCacheOverview();

		expect(overview.connected).toBe(true);
		expect(overview.catalogVersion).toBe(4);
		expect(overview.memoryUsedBytes).toBe(1048576);
		expect(overview.memoryUsedHuman).toBe("1.00M");
		expect(overview.totalCacheKeys).toBe(3);
		expect(overview.totalRateLimitKeys).toBe(1);
		expect(overview.entries).toEqual([
			{
				key: "maroshop:cache:catalog:v4:product:argan-oil",
				kind: "catalog_product_detail",
				ttlSeconds: 240,
				sizeBytes: 2048,
			},
			{
				key: "maroshop:cache:catalog:v4:products",
				kind: "catalog_products",
				ttlSeconds: 180,
				sizeBytes: 512,
			},
			{
				key: "maroshop:cache:catalog:version",
				kind: "catalog_version",
				ttlSeconds: -1,
				sizeBytes: 1,
			},
		]);
	});

	it("invalidates catalog cache and returns updated version", async () => {
		redisMock.get.mockResolvedValueOnce("5");

		const result = await invalidateAdminCatalogCache();

		expect(invalidateCatalogCacheMock).toHaveBeenCalledTimes(1);
		expect(result).toEqual({ catalogVersion: 5 });
	});

	it("rejects deleting keys outside maroshop:cache: prefix", async () => {
		await expect(
			deleteAdminCacheKey("maroshop:better-auth:rate-limit:1"),
		).rejects.toBeInstanceOf(InvalidCacheKeyError);
		expect(deleteCachedKeysMock).not.toHaveBeenCalled();
	});

	it("deletes a valid cache key", async () => {
		const result = await deleteAdminCacheKey(
			"maroshop:cache:catalog:v4:products",
		);
		expect(deleteCachedKeysMock).toHaveBeenCalledWith(
			"maroshop:cache:catalog:v4:products",
		);
		expect(result).toEqual({
			deleted: true,
			key: "maroshop:cache:catalog:v4:products",
		});
	});

	it("flushes only maroshop:cache:* keys", async () => {
		redisMock.scan.mockResolvedValueOnce({
			cursor: "0",
			keys: [
				"maroshop:cache:catalog:v4:products",
				"maroshop:cache:catalog:version",
			],
		});

		const result = await flushAdminCache();

		expect(redisMock.scan).toHaveBeenCalledWith("0", {
			MATCH: "maroshop:cache:*",
			COUNT: 100,
		});
		expect(redisMock.del).toHaveBeenCalledWith([
			"maroshop:cache:catalog:v4:products",
			"maroshop:cache:catalog:version",
		]);
		expect(result).toEqual({ deletedCount: 2 });
	});
});
