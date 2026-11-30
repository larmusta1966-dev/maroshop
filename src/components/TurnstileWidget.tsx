import { useEffect, useRef } from "react";

import {
	TURNSTILE_SCRIPT_SRC,
	TURNSTILE_SITE_KEY,
	type TurnstileApi,
} from "#/lib/turnstile";

const SCRIPT_ID = "cf-turnstile-script";

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
	if (typeof window === "undefined") {
		return Promise.reject(new Error("Turnstile is browser-only"));
	}
	if (window.turnstile) return Promise.resolve(window.turnstile);
	if (scriptPromise) return scriptPromise;

	scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
		const existing = document.getElementById(
			SCRIPT_ID,
		) as HTMLScriptElement | null;

		const resolveApi = () => {
			if (window.turnstile) {
				resolve(window.turnstile);
			} else {
				reject(new Error("Turnstile script loaded without an API"));
			}
		};

		if (existing) {
			existing.addEventListener("load", resolveApi, { once: true });
			existing.addEventListener(
				"error",
				() => reject(new Error("Turnstile script failed to load")),
				{ once: true },
			);
			return;
		}

		const script = document.createElement("script");
		script.id = SCRIPT_ID;
		script.src = TURNSTILE_SCRIPT_SRC;
		script.async = true;
		script.defer = true;
		script.onload = resolveApi;
		script.onerror = () => {
			scriptPromise = null;
			reject(new Error("Turnstile script failed to load"));
		};
		document.head.appendChild(script);
	}).catch((error) => {
		scriptPromise = null;
		throw error;
	});

	return scriptPromise;
}

export type TurnstileWidgetProps = {
	/** Turnstile action name, checked by the server during siteverify. */
	action: string;
	onToken: (token: string | null) => void;
	/** Increment after a token is consumed to render a fresh challenge. */
	resetSignal?: number;
	className?: string;
};

export function TurnstileWidget({
	action,
	onToken,
	resetSignal = 0,
	className,
}: TurnstileWidgetProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const widgetIdRef = useRef<string | null>(null);
	const onTokenRef = useRef(onToken);

	useEffect(() => {
		onTokenRef.current = onToken;
	}, [onToken]);

	useEffect(() => {
		let cancelled = false;

		loadTurnstile()
			.then((turnstile) => {
				if (cancelled || !containerRef.current) return;
				widgetIdRef.current = turnstile.render(containerRef.current, {
					sitekey: TURNSTILE_SITE_KEY,
					action,
					theme: "auto",
					callback: (token) => onTokenRef.current(token),
					"expired-callback": () => onTokenRef.current(null),
					"error-callback": () => onTokenRef.current(null),
				});
			})
			.catch((error) => {
				console.error("Turnstile failed to initialise:", error);
				onTokenRef.current(null);
			});

		return () => {
			cancelled = true;
			const widgetId = widgetIdRef.current;
			widgetIdRef.current = null;
			if (widgetId && window.turnstile) {
				window.turnstile.remove(widgetId);
			}
		};
	}, [action]);

	useEffect(() => {
		if (resetSignal === 0) return;
		const widgetId = widgetIdRef.current;
		if (widgetId && window.turnstile) {
			window.turnstile.reset(widgetId);
			onTokenRef.current(null);
		}
	}, [resetSignal]);

	return <div className={className} ref={containerRef} />;
}
