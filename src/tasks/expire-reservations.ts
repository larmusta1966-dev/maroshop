import { defineTask } from "nitro/task";

import { expireUnpaidReservations } from "#/lib/reservation-expiry.server";

export default defineTask({
	meta: {
		name: "inventory:expire-reservations",
		description:
			"Libère les réservations de stock expirées des commandes impayées",
	},
	async run() {
		const result = await expireUnpaidReservations();
		if (result.failed > 0) {
			console.error(
				`[reservation-expiry] alert: ${result.failed} réservation(s) en échec sur ${result.scanned} scannées`,
				result,
			);
		} else if (result.expired > 0) {
			console.info(
				`Réservations expirées : ${result.expired}, ignorées : ${result.skipped}, en échec : ${result.failed}`,
			);
		}
		return { result };
	},
});
