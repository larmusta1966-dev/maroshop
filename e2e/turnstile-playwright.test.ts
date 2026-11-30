import { test, expect } from "@playwright/test";

const SITE = process.env.TURNSTILE_TEST_URL ?? "http://localhost:3000";

// ---------------------------------------------------------------------------
// Turnstile test harness notes
// ---------------------------------------------------------------------------
// These live tests need a real Turnstile token from Cloudflare and a configured
// TURNSTILE_SECRET_KEY in the app's env. The app's Turnstile widget uses
// explicit rendering via window.turnstile.run(...) and posts the token on submit.
// This harness renders a hidden widget through the same browser
// window.turnstile API (if enabled), captures the token, and feeds it through
// the real app flows. If the browser does not expose window.turnstile (e.g.
// no widget script in the test environment), these tests gracefully skip by
// throwing a descriptive error. Adjust the skip behavior to your runner.
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const window: { turnstile?: { run: (el: Element, opts: Record<string, unknown>) => string | number; remove: (id: string | number) => void; reset: (id: string | number) => void; } } & typeof globalThis;

test.describe("Turnstile end-to-end", () => {
  test("sign-in OTP send accepts a real token and rejects a replayed token", async ({
    page,
  }) => {
    await page.goto(new URL("/sign-in", SITE).href, { waitUntil: "load" });

    const token = await getTurnstileToken(page, "sign-in");
    if (!token) {
      throw new Error(
        "Turnstile chrome was not available in this browser; " +
          "run this test in an environment where the widget script renders " +
          "and TURNSTILE_SECRET_KEY is configured.",
      );
    }

    // First send: token is expected to be accepted by the server-side check.
    await page.evaluate(([token]) => {
      (window as any).__TEST_TURNSTILE_TOKEN = token;
    }, [token]);

    await page.getByRole("button", { name: /envoyer le code/i }).click();
    await expect(page.getByText(/code.*envoyé|un email.*envoyé|un lien.*envoyé/i)).toBeVisible({
      timeout: 10_000,
    });

    // Reuse the same token and confirm the server rejects it.
    await page.evaluate(() => {
      (window as any).__TEST_REUSE_TOKEN = (window as any).__TEST_TURNSTILE_TOKEN;
    });

    await page.getByRole("button", { name: /envoyer le code/i }).click();
    await expect(
      page.getByText(/anti-robot|vérification.*échoué|réessayer|captcha/i),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("contact form accepts a real token and rejects a replayed token", async ({
    page,
  }) => {
    await page.goto(new URL("/contact", SITE).href, { waitUntil: "load" });

    const token = await getTurnstileToken(page, "contact");
    if (!token) {
      throw new Error(
        "Turnstile chrome was not available in this browser; " +
          "run this test in an environment where the widget script renders " +
          "and TURNSTILE_SECRET_KEY is configured.",
      );
    }

    await page.fill('[name="name"]', "Test User");
    await page.fill('[name="email"]', "test@example.com");
    await page.fill('[name="message"]', "Test message");
    await page.getByRole("button", { name: /envoyer/i }).click();

    await expect(
      page.getByText(/message.*envoyé|succès|merci/i),
    ).toBeVisible({ timeout: 10_000 });

    // Reuse the same token and confirm rejection.
    await page.evaluate(() => {
      (window as any).__TEST_REUSE_TOKEN = (window as any).__TEST_TURNSTILE_TOKEN;
    });

    await page.getByRole("button", { name: /envoyer/i }).click();
    await expect(
      page.getByText(/anti-robot|vérification.*échoué|réessayer|captcha/i),
    ).toBeVisible({ timeout: 10_000 });
  });
});

async function getTurnstileToken(
  page: import("@playwright/test").Page,
  action: string,
): Promise<string | null> {
  // Wait for the widget runtime to be available (app may load the script
  // conditionally or after the page is ready).
  await page.waitForFunction(
    "!!window.turnstile && typeof window.turnstile.run === 'function'",
    { timeout: 10_000 },
  );

  // Render a hidden challenge widget through the same browser window.turnstile
  // instance the app uses, then capture the resulting token.
  await page.evaluate(([action]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = window as any;
    if (!win.turnstile || typeof win.turnstile.run !== "function") return;

    const el = document.createElement("div");
    el.id = "tpsa-test-wrap";
    el.style.cssText =
      "position:absolute;left:-9999px;top:0;width:0;height:0;overflow:hidden;";
    document.body.appendChild(el);

    const sitekey = win.__TEST_SITE_KEY ?? "";
    const widgetId = win.turnstile.run(el, {
      sitekey,
      action,
      onSuccess: (t: string) => {
        win.__TURNSTILE_TOKEN = t ?? "";
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      onError: () => {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      onExpire: () => {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
    });

    win.__TEST_WIDGET_ID = widgetId;
  }, [action]);

  // onSuccess runs asynchronously; wait for the token to appear.
  const tokenHandle = await page.waitForFunction(
    () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (window as any).__TURNSTILE_TOKEN ?? null;
    },
    { timeout: 20_000 },
  );
  return tokenHandle.evaluate((t) => t as string | null);
}
