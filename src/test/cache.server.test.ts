import { beforeEach, describe, expect, it, vi } from "vitest";

const { getConnectedRedisMock } = vi.hoisted(() => ({
	getConnectedRedisMock: vi.fn(),
}));

vi.mock("#/lib/redis.server", () => ({
	getConnectedRedis: getConnectedRedisMock,
}));

import {
	CATALOG_CACHE_TTL_SECONDS,
	deleteCachedKeys,
	getCachedCatalogValue,
	getCachedJson,
	getCatalogProductDetailCacheKey,
	getCatalogProductsCacheKey,
	invalidateCatalogCache,
	setCachedJson,
} from "#/lib/cache.server";

describe("cache.server", () => {
	const redisMock = {
		get: vi.fn(),
		set: vi.fn(),
		del: vi.fn(),
		incr: vi.fn(),
	};

	beforeEach(() => {
		vi.clearAllMocks();
		getConnectedRedisMock.mockResolvedValue(redisMock);
	});

	it("returns null on cache miss and stores JSON on set", async () => {
		redisMock.get.mockResolvedValueOnce(null);
		expect(await getCachedJson("maroshop:cache:test")).toBeNull();

		await setCachedJson("maroshop:cache:test", { ok: true }, 60);
		expect(redisMock.set).toHaveBeenCalledWith(
			"maroshop:cache:test",
			JSON.stringify({ ok: true }),
			{ EX: 60 },
		);
	});

	it("does not cache null or undefined values", async () => {
		await setCachedJson("maroshop:cache:null", null, 60);
		await setCachedJson("maroshop:cache:undef", undefined, 60);
		expect(redisMock.set).not.toHaveBeenCalled();
	});

	it("fails open when Redis is not configured", async () => {
		getConnectedRedisMock.mockResolvedValue(null);
		const load = vi.fn().mockResolvedValue([{ id: "p1" }]);

		const result = await getCachedCatalogValue(
			getCatalogProductsCacheKey,
			CATALOG_CACHE_TTL_SECONDS,
			load,
		);

		expect(result).toEqual([{ id: "p1" }]);
		expect(load).toHaveBeenCalledTimes(1);
	});

	it("returns cached catalog value on hit without calling loader", async () => {
		redisMock.get
			.mockResolvedValueOnce("3")
			.mockResolvedValueOnce(JSON.stringify({ id: "p1", slug: "argan" }));
		const load = vi.fn();

		const result = await getCachedCatalogValue(
			(v) => getCatalogProductDetailCacheKey(v, "argan"),
			CATALOG_CACHE_TTL_SECONDS,
			load,
		);

		expect(result).toEqual({ id: "p1", slug: "argan" });
		expect(redisMock.get).toHaveBeenNthCalledWith(
			1,
			"maroshop:cache:catalog:version",
		);
		expect(redisMock.get).toHaveBeenNthCalledWith(
			2,
			"maroshop:cache:catalog:v3:product:argan",
		);
		expect(load).not.toHaveBeenCalled();
	});

	it("loads and caches catalog value on miss", async () => {
		redisMock.get.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
		const load = vi.fn().mockResolvedValue([{ id: "p1" }]);

		const result = await getCachedCatalogValue(
			getCatalogProductsCacheKey,
			CATALOG_CACHE_TTL_SECONDS,
			load,
		);

		expect(result).toEqual([{ id: "p1" }]);
		expect(load).toHaveBeenCalledTimes(1);
		expect(redisMock.set).toHaveBeenCalledWith(
			"maroshop:cache:catalog:v1:products",
			JSON.stringify([{ id: "p1" }]),
			{ EX: CATALOG_CACHE_TTL_SECONDS },
		);
	});

	it("increments catalog version on invalidation", async () => {
		await invalidateCatalogCache();
		expect(redisMock.incr).toHaveBeenCalledWith(
			"maroshop:cache:catalog:version",
		);
	});

	it("deletes explicit cache keys", async () => {
		await deleteCachedKeys("key-1", "key-2");
		expect(redisMock.del).toHaveBeenCalledWith(["key-1", "key-2"]);
	});
});
