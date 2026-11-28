import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	execute: vi.fn(),
	logError: vi.fn(),
}));

vi.mock("#/db", () => ({
	db: { execute: mocks.execute },
}));

import { Route } from "#/routes/api/health";

type GetHandler = () => Promise<Response>;

const get = (
	Route.options as unknown as {
		server?: { handlers?: { GET?: GetHandler } };
	}
).server?.handlers?.GET;

describe("Healthcheck route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, "error").mockImplementation(mocks.logError);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("returns 200 when database query succeeds", async () => {
		if (!get) throw new Error("GET handler is missing");
		mocks.execute.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

		const response = await get();
		const body = (await response.json()) as {
			status: string;
			database: string;
			timestamp: string;
		};

		expect(response.status).toBe(200);
		expect(body.status).toBe("ok");
		expect(body.database).toBe("ok");
		expect(typeof body.timestamp).toBe("string");
		expect(mocks.execute).toHaveBeenCalledTimes(1);
	});

	it("returns 503 when database query fails", async () => {
		if (!get) throw new Error("GET handler is missing");
		mocks.execute.mockRejectedValueOnce(new Error("connection refused"));

		const response = await get();
		const body = (await response.json()) as {
			status: string;
			database: string;
			timestamp: string;
		};

		expect(response.status).toBe(503);
		expect(body.status).toBe("error");
		expect(body.database).toBe("unavailable");
		expect(typeof body.timestamp).toBe("string");
		expect(mocks.logError).toHaveBeenCalledTimes(1);
	});
});
