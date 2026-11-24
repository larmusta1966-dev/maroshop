import { Resend } from "resend";

let resend: Resend | undefined;

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function getResend() {
	const apiKey = process.env.RESEND_API_KEY;
	if (!apiKey) throw new Error("RESEND_API_KEY is not set.");
	resend ??= new Resend(apiKey);
	return resend;
}

export async function sendMemberStatusEmail({
	email,
	name,
	active,
}: {
	email: string;
	name: string;
	active: boolean;
}) {
	const from =
		process.env.RESEND_FROM_EMAIL?.trim() || "MarocShop <contact@marocshop.jp>";
	const subject = active
		? "Votre compte MarocShop est de nouveau accessible"
		: "Information concernant votre compte MarocShop";
	const message = active
		? "Votre compte est de nouveau accessible. Vous pouvez vous connecter avec votre adresse e-mail et un nouveau code de vérification."
		: "L’accès à votre compte MarocShop a été désactivé. Si vous pensez qu’il s’agit d’une erreur, contactez-nous à contact@marocshop.jp.";
	const safeName = escapeHtml(name);
	const { error } = await getResend().emails.send({
		from: from.includes("<") ? from : `MarocShop <${from}>`,
		to: [email],
		subject,
		html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1a1a1a"><p>Bonjour ${safeName},</p><p>${message}</p><p style="color:#666;font-size:13px">MarocShop</p></div>`,
		text: `Bonjour ${name},\n\n${message}\n\nMarocShop`,
	});

	if (error)
		throw new Error(`Failed to send account status email: ${error.message}`);
}
