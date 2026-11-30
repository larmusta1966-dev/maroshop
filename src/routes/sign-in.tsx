import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { z } from "zod";

import { TurnstileWidget } from "#/components/TurnstileWidget";
import { authClient } from "#/lib/auth-client";
import { mergeGuestCartFn } from "#/lib/cart.functions";

const searchSchema = z.object({ redirect: z.string().optional() });

function safeReturnPath(value: string | undefined) {
	if (!value?.startsWith("/") || value.startsWith("//")) return "/account";
	return value;
}

export const Route = createFileRoute("/sign-in")({
	validateSearch: searchSchema,
	component: SignInPage,
});

function SignInPage() {
	const { redirect } = Route.useSearch();
	const returnTo = safeReturnPath(redirect);
	const [email, setEmail] = useState("");
	const [otp, setOtp] = useState("");
	const [codeSent, setCodeSent] = useState(false);
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState("");
	const [statusMessage, setStatusMessage] = useState("");
	const [turnstileToken, setTurnstileToken] = useState("");
	const [turnstileReset, setTurnstileReset] = useState(0);

	function consumeTurnstileToken() {
		setTurnstileToken("");
		setTurnstileReset((value) => value + 1);
	}

	async function requestCode(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		setErrorMessage("");
		setStatusMessage("");

		if (!turnstileToken) {
			setErrorMessage("Merci de valider le contrôle anti-robot.");
			setBusy(false);
			return;
		}

		try {
			const result = await authClient.emailOtp.sendVerificationOtp({
				email: email.trim(),
				type: "sign-in",
				fetchOptions: {
					headers: { "x-captcha-response": turnstileToken },
				},
			});

			if (result.error) {
				setErrorMessage(
					"Impossible d’envoyer le code. Veuillez réessayer dans quelques instants.",
				);
				return;
			}

			setCodeSent(true);
		} catch {
			setErrorMessage(
				"Impossible d’envoyer le code. Vérifiez votre connexion et réessayez.",
			);
		} finally {
			consumeTurnstileToken();
			setBusy(false);
		}
	}

	async function verifyCode(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		setErrorMessage("");
		setStatusMessage("");

		try {
			const result = await authClient.signIn.emailOtp({
				email: email.trim(),
				otp: otp.trim(),
			});

			if (result.error) {
				setErrorMessage(
					"Code invalide ou expiré. Demandez un nouveau code et réessayez.",
				);
				return;
			}

			// Merge guest cart after successful sign-in
			try {
				const guestToken =
					typeof window !== "undefined"
						? window.localStorage.getItem("maroshop:guest-token")
						: null;
				if (guestToken) {
					await mergeGuestCartFn({ data: { guestToken } });
				}
			} catch (mergeError) {
				console.error("Guest cart merge failed:", mergeError);
			}

			window.location.assign(returnTo);
		} catch {
			setErrorMessage(
				"Code invalide ou expiré. Demandez un nouveau code et réessayez.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function resendCode() {
		setBusy(true);
		setErrorMessage("");
		setStatusMessage("");

		if (!turnstileToken) {
			setErrorMessage("Merci de valider le contrôle anti-robot.");
			setBusy(false);
			return;
		}

		try {
			const result = await authClient.emailOtp.sendVerificationOtp({
				email: email.trim(),
				type: "sign-in",
				fetchOptions: {
					headers: { "x-captcha-response": turnstileToken },
				},
			});

			if (result.error) {
				setErrorMessage(
					"Impossible d’envoyer un nouveau code. Veuillez patienter puis réessayer.",
				);
			} else {
				setOtp("");
				setStatusMessage("Un nouveau code a été envoyé.");
			}
		} catch {
			setErrorMessage(
				"Impossible d’envoyer un nouveau code. Vérifiez votre connexion et réessayez.",
			);
		} finally {
			consumeTurnstileToken();
			setBusy(false);
		}
	}

	return (
		<main className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
			<section className="w-full rounded-xl border bg-card p-6 shadow-sm sm:p-8">
				<h1 className="text-3xl font-bold">Connexion ou inscription</h1>
				<p className="mt-3 text-muted-foreground">
					Entrez votre adresse e-mail. Nous vous enverrons un code de connexion.
					Votre compte sera créé après vérification.
				</p>

				<div className="mt-6">
					<TurnstileWidget
						action="sign-in"
						onToken={(token) => setTurnstileToken(token ?? "")}
						resetSignal={turnstileReset}
					/>
				</div>

				{!codeSent ? (
					<form className="mt-8 space-y-5" onSubmit={requestCode}>
						<label
							className="block space-y-2 text-sm font-medium"
							htmlFor="email"
						>
							Adresse e-mail
							<input
								autoComplete="email"
								className="w-full rounded-md border bg-background px-3 py-2 text-base font-normal"
								id="email"
								maxLength={254}
								onChange={(event) => setEmail(event.target.value)}
								required
								type="email"
								value={email}
							/>
						</label>
						<button
							className="w-full rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
							disabled={busy || !turnstileToken}
							type="submit"
						>
							{busy ? "Envoi…" : "Recevoir un code"}
						</button>
					</form>
				) : (
					<form className="mt-8 space-y-5" onSubmit={verifyCode}>
						<p className="text-sm text-muted-foreground">
							Code envoyé à{" "}
							<span className="font-medium text-foreground">{email}</span>. Il
							expire dans 5 minutes.
						</p>
						<label
							className="block space-y-2 text-sm font-medium"
							htmlFor="otp"
						>
							Code à 6 chiffres
							<input
								autoComplete="one-time-code"
								className="w-full rounded-md border bg-background px-3 py-3 text-center font-mono text-2xl tracking-[0.5em]"
								id="otp"
								inputMode="numeric"
								maxLength={6}
								onChange={(event) =>
									setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
								}
								pattern="[0-9]{6}"
								required
								value={otp}
							/>
						</label>
						<button
							className="w-full rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
							disabled={busy || otp.length !== 6}
							type="submit"
						>
							{busy ? "Vérification…" : "Vérifier et continuer"}
						</button>
						<button
							className="w-full text-sm text-primary underline underline-offset-4"
							disabled={busy || !turnstileToken}
							onClick={resendCode}
							type="button"
						>
							Renvoyer un code
						</button>
						<button
							className="w-full text-sm text-muted-foreground underline underline-offset-4"
							disabled={busy}
							onClick={() => {
								setCodeSent(false);
								setOtp("");
								setErrorMessage("");
								setStatusMessage("");
							}}
							type="button"
						>
							Modifier l’adresse e-mail
						</button>
					</form>
				)}

				{errorMessage ? (
					<p aria-live="polite" className="mt-5 text-sm text-destructive">
						{errorMessage}
					</p>
				) : null}
				{statusMessage ? (
					<p aria-live="polite" className="mt-5 text-sm text-muted-foreground">
						{statusMessage}
					</p>
				) : null}
			</section>
		</main>
	);
}
