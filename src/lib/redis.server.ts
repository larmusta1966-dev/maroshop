import { createClient } from "redis";

type RedisClient = ReturnType<typeof createClient>;

let redisClient: RedisClient | undefined;
let redisUrlForClient: string | undefined;
let connection: Promise<void> | undefined;

export type GetConnectedRedisOptions = {
	required?: boolean;
	missingUrlMessage?: string;
};

function getOrCreateClient(url: string): RedisClient {
	if (!redisClient || redisUrlForClient !== url) {
		redisClient = createClient({ url });
		redisUrlForClient = url;
		redisClient.on("error", (error) => {
			console.error("Redis client error:", error);
		});
	}
	return redisClient;
}

export async function getConnectedRedis(
	options: GetConnectedRedisOptions = {},
): Promise<RedisClient | null> {
	const url = process.env.REDIS_URL;
	if (!url) {
		if (options.required) {
			throw new Error(
				options.missingUrlMessage ?? "REDIS_URL must be configured.",
			);
		}
		return null;
	}

	const client = getOrCreateClient(url);

	if (!client.isOpen) {
		connection ??= client.connect().then(() => undefined);
		try {
			await connection;
		} catch (error) {
			if (options.required) {
				throw error;
			}
			console.error("Redis connection error:", error);
			return null;
		} finally {
			connection = undefined;
		}
	}

	return client;
}
