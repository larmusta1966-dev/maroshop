import { Resend } from "resend";

import { formatPrice } from "#/lib/cart";

const DEFAULT_FROM_ADDRESS = "MarocShop <contact@marocshop.jp>";
const DEFAULT_BASE_URL = "http://localhost:3000";

let resend: Resend | undefined;

function getResend(): Resend {
	const apiKey = process.env.RESEND_API_KEY;
	if (!apiKey) {
		throw new Error(
			"RESEND_API_KEY is not set. Add it to .env.local (see .env.example).",
		);
	}
	resend ??= new Resend(apiKey);
	return resend;
}

function formatFrom(value: string): string {
	return value.includes("<") ? value : `MarocShop <${value}>`;
}

function escapeHtml(str: string): string {
	return str
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function getAccountUrl(): string {
	const base = (process.env.BETTER_AUTH_URL ?? DEFAULT_BASE_URL).replace(
		/\/+$/,
		"",
	);
	return `${base}/account`;
}

export async function sendOrderConfirmationEmail({
	email,
	orderNumber,
	totalAmount,
	currency,
}: {
	email: string;
	orderNumber: string;
	totalAmount: number;
	currency: string;
}) {
	const fromAddress =
		process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_ADDRESS;
	const formattedTotal = formatPrice(totalAmount, currency);
	const accountUrl = getAccountUrl();
	const safeOrderNumber = escapeHtml(orderNumber);
	const safeTotal = escapeHtml(formattedTotal);

	const { data, error } = await getResend().emails.send({
		from: formatFrom(fromAddress),
		to: [email],
		subject: `Confirmation de votre commande ${orderNumber} — MarocShop`,
		html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
        <h2 style="color: #1a1a1a; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
          Merci pour votre commande !
        </h2>
        <p>Bonjour,</p>
        <p>
          Nous avons bien reçu votre paiement pour la commande
          <strong>${safeOrderNumber}</strong> d’un montant total de
          <strong>${safeTotal}</strong>.
        </p>
        <p>
          Notre équipe prépare votre colis avec soin. Vous recevrez un nouvel
          e-mail dès que votre commande sera expédiée.
        </p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(accountUrl)}" style="display: inline-block; background: #1a1a1a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: bold;">
            Suivre ma commande
          </a>
        </p>
        <hr style="margin: 28px 0; border: none; border-top: 1px solid #e5e5e5;" />
        <p style="font-size: 12px; color: #888;">
          MarocShop — Épicerie fine &amp; terroir marocain
        </p>
      </div>
    `,
		text: [
			`Merci pour votre commande ${orderNumber} — MarocShop`,
			"",
			`Nous avons bien reçu votre paiement d'un montant total de ${formattedTotal}.`,
			"Notre équipe prépare votre colis avec soin. Vous recevrez un nouvel e-mail dès que votre commande sera expédiée.",
			"",
			`Suivre ma commande : ${accountUrl}`,
			"",
			"MarocShop",
		].join("\n"),
	});

	if (error) {
		throw new Error(
			`Failed to send order confirmation email: ${error.message}`,
		);
	}

	return data;
}

export async function sendOrderFulfillmentEmail({
	email,
	orderNumber,
	status,
	note,
}: {
	email: string;
	orderNumber: string;
	status: "shipped" | "delivered";
	note?: string | null;
}) {
	const fromAddress =
		process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_ADDRESS;
	const accountUrl = getAccountUrl();
	const safeOrderNumber = escapeHtml(orderNumber);
	const trimmedNote = note?.trim() ? note.trim() : null;

	const isShipped = status === "shipped";
	const subject = isShipped
		? `Votre commande ${orderNumber} a été expédiée — MarocShop`
		: `Votre commande ${orderNumber} a été livrée — MarocShop`;
	const heading = isShipped
		? "Votre commande est en route !"
		: "Votre commande a été livrée !";
	const bodyText = isShipped
		? `Bonne nouvelle : votre commande ${orderNumber} vient d'être expédiée.`
		: `Votre commande ${orderNumber} a été marquée comme livrée. Nous espérons qu'elle vous plaira !`;

	const noteHtml = trimmedNote
		? `<p style="background: #f5f5f5; border-left: 3px solid #f97316; padding: 10px 14px; margin: 16px 0; font-size: 14px;"><strong>Information de suivi :</strong><br />${escapeHtml(trimmedNote)}</p>`
		: "";
	const noteText = trimmedNote
		? `\nInformation de suivi : ${trimmedNote}\n`
		: "";

	const { data, error } = await getResend().emails.send({
		from: formatFrom(fromAddress),
		to: [email],
		subject,
		html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
        <h2 style="color: #1a1a1a; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
          ${heading}
        </h2>
        <p>Bonjour,</p>
        <p>${escapeHtml(bodyText).replace(safeOrderNumber, `<strong>${safeOrderNumber}</strong>`)}</p>
        ${noteHtml}
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(accountUrl)}" style="display: inline-block; background: #1a1a1a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: bold;">
            Voir ma commande
          </a>
        </p>
        <hr style="margin: 28px 0; border: none; border-top: 1px solid #e5e5e5;" />
        <p style="font-size: 12px; color: #888;">
          MarocShop — Épicerie fine &amp; terroir marocain
        </p>
      </div>
    `,
		text: [
			heading,
			"",
			bodyText,
			noteText,
			`Voir ma commande : ${accountUrl}`,
			"",
			"MarocShop",
		]
			.filter((line) => line !== "")
			.join("\n"),
	});

	if (error) {
		throw new Error(`Failed to send order fulfillment email: ${error.message}`);
	}

	return data;
}

export async function sendOrderCancellationEmail({
	email,
	orderNumber,
	refunded,
	note,
}: {
	email: string;
	orderNumber: string;
	refunded: boolean;
	note?: string | null;
}) {
	const fromAddress =
		process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_ADDRESS;
	const accountUrl = getAccountUrl();
	const safeOrderNumber = escapeHtml(orderNumber);
	const trimmedNote = note?.trim() ? note.trim() : null;

	const subject = `Annulation de votre commande ${orderNumber} — MarocShop`;
	const heading = "Votre commande a été annulée";
	const bodyText = refunded
		? `Votre commande ${orderNumber} a été annulée et un remboursement intégral vient d'être émis sur votre moyen de paiement.`
		: `Votre commande ${orderNumber} a été annulée. Aucun montant n'a été débité.`;

	const noteHtml = trimmedNote
		? `<p style="background: #f5f5f5; border-left: 3px solid #f97316; padding: 10px 14px; margin: 16px 0; font-size: 14px;"><strong>Motif / note :</strong><br />${escapeHtml(trimmedNote)}</p>`
		: "";
	const noteText = trimmedNote ? `\nMotif / note : ${trimmedNote}\n` : "";

	const { data, error } = await getResend().emails.send({
		from: formatFrom(fromAddress),
		to: [email],
		subject,
		html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
        <h2 style="color: #1a1a1a; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
          ${heading}
        </h2>
        <p>Bonjour,</p>
        <p>${escapeHtml(bodyText).replace(safeOrderNumber, `<strong>${safeOrderNumber}</strong>`)}</p>
        ${noteHtml}
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(accountUrl)}" style="display: inline-block; background: #1a1a1a; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: bold;">
            Voir mon compte
          </a>
        </p>
        <hr style="margin: 28px 0; border: none; border-top: 1px solid #e5e5e5;" />
        <p style="font-size: 12px; color: #888;">
          MarocShop — Épicerie fine &amp; terroir marocain
        </p>
      </div>
    `,
		text: [
			heading,
			"",
			bodyText,
			noteText,
			`Voir mon compte : ${accountUrl}`,
			"",
			"MarocShop",
		]
			.filter((line) => line !== "")
			.join("\n"),
	});

	if (error) {
		throw new Error(
			`Failed to send order cancellation email: ${error.message}`,
		);
	}

	return data;
}
