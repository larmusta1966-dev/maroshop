import { Resend } from "resend";

type OtpType =
	| "sign-in"
	| "email-verification"
	| "forget-password"
	| "change-email";

const copy: Record<
	OtpType,
	{ subject: string; heading: string; instruction: string }
> = {
	"sign-in": {
		subject: "Votre code de connexion MarocShop",
		heading: "Votre code de connexion",
		instruction:
			"Saisissez ce code pour vous connecter à votre compte MarocShop.",
	},
	"email-verification": {
		subject: "Vérifiez votre adresse e-mail MarocShop",
		heading: "Vérification de votre adresse e-mail",
		instruction: "Saisissez ce code pour confirmer votre adresse e-mail.",
	},
	"forget-password": {
		subject: "Votre code MarocShop",
		heading: "Votre code de vérification",
		instruction: "Saisissez ce code pour continuer.",
	},
	"change-email": {
		subject: "Confirmez votre adresse e-mail MarocShop",
		heading: "Confirmation de votre adresse e-mail",
		instruction: "Saisissez ce code pour confirmer votre adresse e-mail.",
	},
};

let resend: Resend | undefined;

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export async function sendAuthOtpEmail({
	email,
	otp,
	type,
}: {
	email: string;
	otp: string;
	type: OtpType;
}) {
	const apiKey = process.env.RESEND_API_KEY;
	if (!apiKey) throw new Error("RESEND_API_KEY is not set.");

	const from =
		process.env.RESEND_FROM_EMAIL?.trim() || "MarocShop <contact@marocshop.jp>";
	resend ??= new Resend(apiKey);

	const message = copy[type];
	const { error } = await resend.emails.send({
		from: from.includes("<") ? from : `MarocShop <${from}>`,
		to: [email],
		subject: message.subject,
		html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
        <h1 style="font-size: 22px;">${message.heading}</h1>
        <p>${message.instruction}</p>
        <p style="margin: 28px 0; font-size: 32px; font-weight: bold; letter-spacing: 8px;">${escapeHtml(otp)}</p>
        <p>Ce code expire dans 5 minutes. Ne le partagez avec personne.</p>
        <p style="color: #666; font-size: 13px;">Si vous n’avez pas demandé ce code, vous pouvez ignorer cet e-mail.</p>
      </div>
    `,
		text: `${message.heading}\n\n${message.instruction}\n\nCode : ${otp}\n\nCe code expire dans 5 minutes. Ne le partagez avec personne.\nSi vous n’avez pas demandé ce code, vous pouvez ignorer cet e-mail.`,
	});

	if (error)
		throw new Error(`Failed to send authentication email: ${error.message}`);
}
