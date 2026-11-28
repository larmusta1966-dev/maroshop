export const DEFAULT_SHIPPING_AMOUNT = 800;
export const FREE_SHIPPING_THRESHOLD = 8000;

export function calculateShippingAmount(
	subtotalAmount: number,
	_countryCode?: string,
): number {
	if (subtotalAmount <= 0) return 0;
	if (subtotalAmount >= FREE_SHIPPING_THRESHOLD) return 0;
	return DEFAULT_SHIPPING_AMOUNT;
}

export function getAmountToFreeShipping(subtotalAmount: number): number {
	if (subtotalAmount <= 0) return FREE_SHIPPING_THRESHOLD;
	return Math.max(0, FREE_SHIPPING_THRESHOLD - subtotalAmount);
}
