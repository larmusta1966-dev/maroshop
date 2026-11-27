export type OrderStatus =
	| "pending_payment"
	| "confirmed"
	| "picking"
	| "packed"
	| "shipped"
	| "delivered"
	| "cancelled";

export type PaymentStatus =
	| "unpaid"
	| "processing"
	| "paid"
	| "failed"
	| "partially_refunded"
	| "refunded";

export type ReservationStatus =
	| "active"
	| "committed"
	| "allocated"
	| "released"
	| "expired";

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
	pending_payment: "En attente de paiement",
	confirmed: "Confirmée",
	picking: "En préparation",
	packed: "Emballée",
	shipped: "Expédiée",
	delivered: "Livrée",
	cancelled: "Annulée",
};

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
	unpaid: "Non payée",
	processing: "Paiement en cours",
	paid: "Payée",
	failed: "Échouée",
	partially_refunded: "Partiellement remboursée",
	refunded: "Remboursée",
};

const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
	active: "Réservée",
	committed: "Confirmée",
	allocated: "Allouée",
	released: "Libérée",
	expired: "Expirée",
};

export function formatOrderStatus(status: OrderStatus) {
	return ORDER_STATUS_LABELS[status] ?? status;
}

export function formatPaymentStatus(status: PaymentStatus) {
	return PAYMENT_STATUS_LABELS[status] ?? status;
}

export function formatReservationStatus(status: ReservationStatus) {
	return RESERVATION_STATUS_LABELS[status] ?? status;
}

export type FulfillmentTargetStatus =
	| "picking"
	| "packed"
	| "shipped"
	| "delivered";

export function getNextFulfillmentAction(
	status: OrderStatus,
	paymentStatus: PaymentStatus,
): { toStatus: FulfillmentTargetStatus; label: string } | null {
	if (status === "confirmed" && paymentStatus === "paid") {
		return { toStatus: "picking", label: "Allouer et préparer" };
	}
	if (status === "picking") {
		return { toStatus: "packed", label: "Marquer emballée" };
	}
	if (status === "packed") {
		return { toStatus: "shipped", label: "Marquer expédiée" };
	}
	if (status === "shipped") {
		return { toStatus: "delivered", label: "Marquer livrée" };
	}
	return null;
}
