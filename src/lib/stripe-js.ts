/**
 * Stripe's embedded checkout loader.
 *
 * The script is loaded only when a payment starts so browsing carries no
 * Stripe weight. A 20s timeout + failed-Promise reset ensures a stalled
 * `js.stripe.com/v3/` script on a flaky mobile network never permanently
 * wedges checkout retries.
 */

export const STRIPE_JS_TIMEOUT_MS = 20_000;

let stripeJs: Promise<void> | null = null;

export function resetStripeJsLoader() {
  stripeJs = null;
}

export function loadStripeJs(timeoutMs = STRIPE_JS_TIMEOUT_MS): Promise<void> {
  if (typeof window !== "undefined" && typeof window.Stripe === "function") return Promise.resolve();
  if (!stripeJs) {
    stripeJs = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/v3/";
      let settled = false;
      const failed = () => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
        script.remove();
        stripeJs = null;
        reject(new Error("The payment form couldn’t load. Please check your connection and try again."));
      };
      const timer = globalThis.setTimeout(failed, timeoutMs);
      script.onload = () => {
        if (settled) return;
        if (typeof window === "undefined" || typeof window.Stripe !== "function") {
          failed();
          return;
        }
        settled = true;
        globalThis.clearTimeout(timer);
        resolve();
      };
      script.onerror = failed;
      document.head.appendChild(script);
    });
  }
  return stripeJs;
}
