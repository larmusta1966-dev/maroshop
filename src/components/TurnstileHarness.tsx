import { useEffect, useRef, useState } from "react";

import { TURNSTILE_SITE_KEY, TURNSTILE_SCRIPT_SRC } from "#/lib/turnstile";

// NOTE: this is a harness-only component for manual end-to-end token capture
// and is not wired into the app's real forms. It is useful when you need to
// see the token produced by the widget outside the form submit flow.

export function TurnstileHarness({
  action = "sign-in",
  onToken,
}: {
  action?: string;
  onToken?: (token: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [widgetId, setWidgetId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.turnstile) {
      const script = document.createElement("script");
      script.id = "cf-turnstile-harness-script";
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.addEventListener("load", () => setReady(true), { once: true });
      script.addEventListener("error", () => setReady(false), { once: true });
      document.head.appendChild(script);
    } else {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready || !containerRef.current || !window.turnstile) return;
    const id = window.turnstile.render(containerRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      action,
      theme: "auto",
      callback: (t: string) => {
        setToken(t);
        onToken?.(t);
      },
      "expired-callback": () => {
        setToken(null);
        onToken?.(null);
      },
      "error-callback": () => {
        setToken(null);
        onToken?.(null);
      },
    });
    setWidgetId(id);
    return () => {
      if (id && window.turnstile) {
        window.turnstile.remove(id);
      }
    };
  }, [ready, action, onToken]);

  return (
    <div style={{ marginTop: 16 }}>
      <p>
        Turnstile harness for action "{action}". Site key: {TURNSTILE_SITE_KEY}
      </p>
      <div ref={containerRef} />
      <pre style={{ marginTop: 8 }}>
        widgetId: {widgetId ?? "—"}
        {token ? `token: ${token}` : ""}
      </pre>
      {!ready && <p style={{ color: "red" }}>Turnstile script not ready.</p>}
    </div>
  );
}
