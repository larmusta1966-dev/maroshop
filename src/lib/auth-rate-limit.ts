import type { BetterAuthRateLimitStorage } from "better-auth";

import { getConnectedRedis } from "#/lib/redis.server";

const consumeScript = `
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2]) * 1000
local maxRequests = tonumber(ARGV[3])
local values = redis.call('HMGET', KEYS[1], 'count', 'lastRequest')
local count = tonumber(values[1])
local lastRequest = tonumber(values[2])

if not count or not lastRequest or now - lastRequest >= windowMs then
  redis.call('HSET', KEYS[1], 'count', 1, 'lastRequest', now)
  redis.call('EXPIRE', KEYS[1], math.ceil(windowMs / 1000))
  return { 1, 0 }
end

if count >= maxRequests then
  return { 0, math.max(1, math.ceil((lastRequest + windowMs - now) / 1000)) }
end

redis.call('HSET', KEYS[1], 'count', count + 1, 'lastRequest', now)
redis.call('EXPIRE', KEYS[1], math.ceil(windowMs / 1000))
return { 1, 0 }
`;

const redisPrefix = "maroshop:better-auth:rate-limit:";

export type RateLimitRule = {
	window: number;
	max: number;
};

export type RateLimitResult = {
	allowed: boolean;
	retryAfter: number | null;
};

function validateRule(rule: RateLimitRule) {
	if (
		!Number.isFinite(rule.window) ||
		rule.window <= 0 ||
		!Number.isInteger(rule.max) ||
		rule.max <= 0
	) {
		throw new TypeError(
			"Rate-limit windows and maximum requests must be positive values.",
		);
	}
}

export async function consumeRateLimit(
	key: string,
	rule: RateLimitRule,
): Promise<RateLimitResult> {
	validateRule(rule);
	const client = await getConnectedRedis({
		required: true,
		missingUrlMessage:
			"REDIS_URL must be configured for Better Auth rate limiting.",
	});
	if (!client) {
		throw new Error(
			"REDIS_URL must be configured for Better Auth rate limiting.",
		);
	}
	const result = await client.eval(consumeScript, {
		keys: [key],
		arguments: [String(Date.now()), String(rule.window), String(rule.max)],
	});

	if (!Array.isArray(result) || result.length !== 2) {
		throw new Error("Redis returned an invalid rate-limit result.");
	}

	const [allowed, retryAfter] = result.map(Number);
	return {
		allowed: allowed === 1,
		retryAfter: allowed === 1 ? null : retryAfter,
	};
}

export const redisRateLimitStorage: BetterAuthRateLimitStorage = {
	async consume(key, rule) {
		return consumeRateLimit(`${redisPrefix}${key}`, rule);
	},
};
