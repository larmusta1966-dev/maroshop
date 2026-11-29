import { useCallback, useEffect, useRef, useState } from "react";
import { getAuthContext } from "#/lib/auth.functions";
import {
	clearCartFn,
	getCartFn,
	mergeGuestCartFn,
	upsertCartFn,
} from "#/lib/cart.functions";

export type CartLine = {
	variantId: string;
	productName: string;
	variantLabel: string;
	sku: string;
	unitPriceAmount: number;
	currency: string;
	quantity: number;
};

const STORAGE_KEY = "maroshop:cart:v1";
const CART_EVENT = "maroshop:cart-updated";
export const MAX_CART_QUANTITY = 99;
const SYNC_DEBOUNCE_MS = 500;

function isCartLine(value: unknown): value is CartLine {
	if (!value || typeof value !== "object") return false;
	const line = value as Record<string, unknown>;
	return (
		typeof line.variantId === "string" &&
		typeof line.productName === "string" &&
		typeof line.variantLabel === "string" &&
		typeof line.sku === "string" &&
		typeof line.unitPriceAmount === "number" &&
		typeof line.currency === "string" &&
		typeof line.quantity === "number" &&
		line.quantity > 0
	);
}

export function readCart(): CartLine[] {
	if (typeof window === "undefined") return [];
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isCartLine);
	} catch {
		return [];
	}
}

export function writeCart(lines: CartLine[]) {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
	} catch {
		// Storage can be full or blocked; the in-memory cart still works.
	}
	window.dispatchEvent(new Event(CART_EVENT));
}

export function cartCount(lines: CartLine[]) {
	return lines.reduce((total, line) => total + line.quantity, 0);
}

export function cartTotal(lines: CartLine[]) {
	return lines.reduce(
		(total, line) => total + line.unitPriceAmount * line.quantity,
		0,
	);
}

export function formatPrice(amount: number, currency: string) {
	try {
		return new Intl.NumberFormat("fr-FR", {
			style: "currency",
			currency,
			maximumFractionDigits: currency === "JPY" ? 0 : 2,
		}).format(amount);
	} catch {
		return `${amount} ${currency}`;
	}
}

function getGuestToken(): string {
	if (typeof window === "undefined") return "";
	let token = window.localStorage.getItem("maroshop:guest-token");
	if (!token) {
		token = crypto.randomUUID();
		window.localStorage.setItem("maroshop:guest-token", token);
	}
	return token;
}

export function useCart() {
	const [lines, setLines] = useState<CartLine[]>([]);
	const [ready, setReady] = useState(false);
	const [isAuthenticated, setIsAuthenticated] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pendingSyncRef = useRef<CartLine[] | null>(null);
	const initialLoadDoneRef = useRef(false);

	useEffect(() => {
		let mounted = true;

		async function loadInitialCart() {
			try {
				const authContext = await getAuthContext();
				if (!mounted) return;

				setIsAuthenticated(!!authContext);

				if (authContext) {
					const serverCart = await getCartFn();
					const serverLines = serverCart.lines.map((line) => ({
						variantId: line.variantId,
						productName: line.productName,
						variantLabel: line.packLabel,
						sku: line.sku,
						unitPriceAmount: line.priceAmount,
						currency: line.currency,
						quantity: line.quantity,
					}));
					setLines(serverLines);
				} else {
					setLines(readCart());
				}
			} catch {
				if (!mounted) return;
				setLines(readCart());
			} finally {
				if (mounted) {
					setReady(true);
					initialLoadDoneRef.current = true;
				}
			}
		}

		loadInitialCart();

		const sync = () => {
			if (!isAuthenticated) {
				setLines(readCart());
			}
		};

		window.addEventListener(CART_EVENT, sync);
		window.addEventListener("storage", sync);
		return () => {
			mounted = false;
			window.removeEventListener(CART_EVENT, sync);
			window.removeEventListener("storage", sync);
			if (syncTimeoutRef.current) {
				clearTimeout(syncTimeoutRef.current);
			}
		};
	}, [isAuthenticated]);

	const scheduleServerSync = useCallback(
		(nextLines: CartLine[]) => {
			if (!isAuthenticated) return;

			pendingSyncRef.current = nextLines;

			if (syncTimeoutRef.current) {
				clearTimeout(syncTimeoutRef.current);
			}

			syncTimeoutRef.current = setTimeout(async () => {
				const linesToSync = pendingSyncRef.current;
				if (!linesToSync || !isAuthenticated) return;

				pendingSyncRef.current = null;
				setSyncing(true);

				try {
					await upsertCartFn({
						data: {
							lines: linesToSync.map((line) => ({
								variantId: line.variantId,
								quantity: line.quantity,
							})),
						},
					});
				} catch (error) {
					console.error("Cart sync failed:", error);
				} finally {
					setSyncing(false);
				}
			}, SYNC_DEBOUNCE_MS);
		},
		[isAuthenticated],
	);

	function commit(next: CartLine[]) {
		writeCart(next);
		setLines(next);
		if (isAuthenticated && initialLoadDoneRef.current) {
			scheduleServerSync(next);
		}
	}

	function add(line: CartLine) {
		const existing = lines.find((item) => item.variantId === line.variantId);
		const next = existing
			? lines.map((item) =>
					item.variantId === line.variantId
						? {
								...item,
								quantity: Math.min(
									MAX_CART_QUANTITY,
									item.quantity + line.quantity,
								),
							}
						: item,
				)
			: [...lines, line];
		commit(next);
	}

	function setQuantity(variantId: string, quantity: number) {
		if (quantity < 1) {
			remove(variantId);
			return;
		}
		commit(
			lines.map((item) =>
				item.variantId === variantId
					? { ...item, quantity: Math.min(MAX_CART_QUANTITY, quantity) }
					: item,
			),
		);
	}

	function remove(variantId: string) {
		commit(lines.filter((item) => item.variantId !== variantId));
	}

	async function clear() {
		commit([]);
		if (isAuthenticated) {
			try {
				await clearCartFn();
			} catch (error) {
				console.error("Server cart clear failed:", error);
			}
		}
	}

	async function mergeGuestCart() {
		if (!isAuthenticated) return;

		const guestToken = getGuestToken();
		if (!guestToken) return;

		try {
			const serverCart = await mergeGuestCartFn({ data: { guestToken } });
			const serverLines = serverCart.lines.map((line) => ({
				variantId: line.variantId,
				productName: line.productName,
				variantLabel: line.packLabel,
				sku: line.sku,
				unitPriceAmount: line.priceAmount,
				currency: line.currency,
				quantity: line.quantity,
			}));
			setLines(serverLines);
			writeCart(serverLines);
			window.localStorage.removeItem("maroshop:guest-token");
		} catch (error) {
			console.error("Guest cart merge failed:", error);
		}
	}

	return {
		lines,
		ready,
		isAuthenticated,
		syncing,
		add,
		setQuantity,
		remove,
		clear,
		mergeGuestCart,
		count: cartCount(lines),
		total: cartTotal(lines),
	};
}
