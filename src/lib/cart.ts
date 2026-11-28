import { useEffect, useState } from "react";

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

export function useCart() {
	const [lines, setLines] = useState<CartLine[]>([]);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const sync = () => {
			setLines(readCart());
		};
		sync();
		setReady(true);

		window.addEventListener(CART_EVENT, sync);
		window.addEventListener("storage", sync);
		return () => {
			window.removeEventListener(CART_EVENT, sync);
			window.removeEventListener("storage", sync);
		};
	}, []);

	function commit(next: CartLine[]) {
		writeCart(next);
		setLines(next);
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

	function clear() {
		commit([]);
	}

	return {
		lines,
		ready,
		add,
		setQuantity,
		remove,
		clear,
		count: cartCount(lines),
		total: cartTotal(lines),
	};
}
