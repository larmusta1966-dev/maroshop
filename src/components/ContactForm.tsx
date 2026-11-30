"use client";

import { cn } from "cn";
import { useState } from "react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function ContactForm() {
	const [formData, setFormData] = useState({
		name: "",
		email: "",
		message: "",
		company: "",
	});
	const [status, setStatus] = useState<
		"idle" | "submitting" | "success" | "error"
	>("idle");
	const [errorMessage, setErrorMessage] = useState("");
	const [turnstileToken, setTurnstileToken] = useState("");
	const [turnstileReset, setTurnstileReset] = useState(0);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!turnstileToken) {
			setStatus("error");
			setErrorMessage("Merci de valider le contrôle anti-robot.");
			return;
		}
		setStatus("submitting");
		setErrorMessage("");

		try {
			const response = await fetch("/api/contact", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ...formData, turnstileToken }),
			});

			const data = await response.json();

			if (!response.ok) {
				throw new Error(data.message || "Erreur lors de l'envoi");
			}

			setStatus("success");
			setFormData({ name: "", email: "", message: "", company: "" });
			setTurnstileToken("");
		} catch (err) {
			setStatus("error");
			setErrorMessage(
				err instanceof Error ? err.message : "Une erreur est survenue",
			);
			// The token was consumed by siteverify, so render a fresh challenge.
			setTurnstileToken("");
			setTurnstileReset((value) => value + 1);
		}
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-6" noValidate>
			<div
				aria-hidden="true"
				className="absolute -left-[10000px] h-px w-px overflow-hidden"
			>
				<Label htmlFor="company">Company</Label>
				<Input
					id="company"
					name="company"
					type="text"
					autoComplete="off"
					tabIndex={-1}
					value={formData.company}
					onChange={(e) =>
						setFormData({ ...formData, company: e.target.value })
					}
				/>
			</div>

			<div>
				<Label htmlFor="name" className="mb-2 block">
					Nom complet *
				</Label>
				<Input
					id="name"
					name="name"
					type="text"
					required
					value={formData.name}
					onChange={(e) => setFormData({ ...formData, name: e.target.value })}
					placeholder="Votre nom"
					disabled={status === "submitting"}
					aria-invalid={status === "error"}
				/>
			</div>

			<div>
				<Label htmlFor="email" className="mb-2 block">
					Email *
				</Label>
				<Input
					id="email"
					name="email"
					type="email"
					required
					value={formData.email}
					onChange={(e) => setFormData({ ...formData, email: e.target.value })}
					placeholder="vous@exemple.com"
					disabled={status === "submitting"}
					aria-invalid={status === "error"}
				/>
			</div>

			<div>
				<Label htmlFor="message" className="mb-2 block">
					Message *
				</Label>
				<Textarea
					id="message"
					name="message"
					required
					rows={5}
					value={formData.message}
					onChange={(e) =>
						setFormData({ ...formData, message: e.target.value })
					}
					placeholder="Votre message..."
					disabled={status === "submitting"}
					aria-invalid={status === "error"}
				/>
			</div>

			<TurnstileWidget
				action="contact"
				onToken={(token) => setTurnstileToken(token ?? "")}
				resetSignal={turnstileReset}
			/>

			{status === "error" && (
				<div
					className={cn(
						"p-4 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-sm",
						"animate-in fade-in slide-in-from-top-2",
					)}
					role="alert"
				>
					{errorMessage}
				</div>
			)}

			{status === "success" && (
				<div
					className={cn(
						"p-4 rounded-md bg-green-100 border border-green-300 text-green-800 text-sm",
						"animate-in fade-in slide-in-from-top-2",
					)}
					role="status"
				>
					Merci ! Votre message a été envoyé avec succès. Nous vous répondrons
					dans les plus brefs délais.
				</div>
			)}

			<Button
				type="submit"
				size="lg"
				disabled={status === "submitting" || !turnstileToken}
				className="w-full sm:w-auto"
			>
				{status === "submitting" ? (
					<>
						<svg
							className="mr-2 h-4 w-4 animate-spin"
							xmlns="http://www.w3.org/2000/svg"
							fill="none"
							viewBox="0 0 24 24"
							aria-hidden="true"
						>
							<circle
								className="opacity-25"
								cx="12"
								cy="12"
								r="10"
								stroke="currentColor"
								strokeWidth="4"
							/>
							<path
								className="opacity-75"
								fill="currentColor"
								d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
							/>
						</svg>
						Envoi en cours...
					</>
				) : (
					"Envoyer le message"
				)}
			</Button>
		</form>
	);
}
