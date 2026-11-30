export const TURNSTILE_SITE_KEY =
	import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAGZRTWWJDQgmR2cG";

export const TURNSTILE_SCRIPT_SRC =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export type TurnstileRenderOptions = {
	sitekey: string;
	action?: string;
	theme?: "auto" | "light" | "dark";
	callback?: (token: string) => void;
	"expired-callback"?: () => void;
	"error-callback"?: () => void;
};

export type TurnstileApi = {
	render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
	reset: (widgetId?: string) => void;
	remove: (widgetId?: string) => void;
};

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}
