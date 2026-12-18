import { TUTOR, TUTOR_TIME_ZONE } from "@/lib/tutor";
export const SAME_DAY_RESCHEDULE_FEE_CENTS = Number(
  process.env.NEXT_PUBLIC_SAME_DAY_RESCHEDULE_FEE_CENTS ?? TUTOR.defaults.lateChangeFeeCents
);
export const NO_SHOW_FEE_CENTS = Number(
  process.env.NEXT_PUBLIC_NO_SHOW_FEE_CENTS ?? TUTOR.defaults.noShowFeeCents ?? SAME_DAY_RESCHEDULE_FEE_CENTS
);
/**
 * The 14-hour rule: book, move or cancel free with at least this much notice;
 * a later move or cancellation costs the fee above. The booking Worker's
 * `minimum_notice_hours` setting enforces both, so keep the two in step.
 */
export const NOTICE_HOURS = TUTOR.defaults.noticeHours;
export const LESSON_CHANGE_DEADLINE = "Change or cancel in your calendar until the lesson’s scheduled end, even after it has started.";
/** Inês can mark a no-show from the start until this long after the end; the
 * lesson is charged once the window closes. Zero since 2 November 2026 (Dan:
 * "charged at the time of when the lessons ends"). Mirrors the Worker's constant. */
export const NO_SHOW_WINDOW_HOURS_AFTER = 0;

/** The tutor's teaching timezone. Every advertised time on the site is on it. */
export const BOOKING_TIME_ZONE = TUTOR_TIME_ZONE;

/** How long the calendar waits for account details, lesson terms or free times, including the response body. */
export const BOOKING_READ_TIMEOUT_MS = 15_000;

/** Maximum calendar window accepted by the booking Worker. */
export const MAX_BOOKING_HORIZON_DAYS = 365;

/** Used only while the API response is absent or from an older Worker. */
export const BOOKING_HORIZON_DAYS_FALLBACK = TUTOR.defaults.bookingHorizonDays;

function normalizePublicHttpUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";

    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/**
 * The booking API is the `ines-booking` Cloudflare Worker in `workers/booking/`.
 *
 * Square was removed in August 2026: Square does not onboard sellers in
 * Portugal, so the account the site pointed at could never have been hers. The
 * site now owns booking end to end rather than embedding a third party.
 */
export const BOOKING_API_BASE_URL = normalizePublicHttpUrl(process.env.NEXT_PUBLIC_BOOKING_API_BASE_URL ?? "");
export const BOOKING_CONFIGURED = Boolean(BOOKING_API_BASE_URL);

/**
 * Stripe's publishable key — public by design, it only identifies the account;
 * every sensitive operation needs the secret key, which lives in the Worker.
 * If an embedded card-setup session is active and this key is absent or in the
 * wrong mode, booking fails visibly before the student submits.
 */
export const STRIPE_PUBLISHABLE_KEY = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").trim();
export const STRIPE_EXPECTED_MODE = (process.env.NEXT_PUBLIC_STRIPE_EXPECTED_MODE ?? "").trim();
export const STRIPE_PUBLISHABLE_MODE = STRIPE_PUBLISHABLE_KEY.startsWith("pk_live_")
  ? "live"
  : STRIPE_PUBLISHABLE_KEY.startsWith("pk_test_")
    ? "test"
    : "";
export const STRIPE_PUBLISHABLE_READY = Boolean(
  STRIPE_PUBLISHABLE_MODE && (!STRIPE_EXPECTED_MODE || STRIPE_PUBLISHABLE_MODE === STRIPE_EXPECTED_MODE)
);

/**
 * Google Sign-In client id. Public by design — it identifies the app, it is not
 * a secret, and the Worker still verifies every token against it.
 */
export const GOOGLE_CLIENT_ID = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "").trim();

export const CONTACT_WHATSAPP_NUMBER = TUTOR.contact.whatsapp;
export const CONTACT_WHATSAPP_URL = `https://wa.me/${TUTOR.contact.whatsapp.replace(/\D/g, "")}`;
export const DEFAULT_CONTACT_EMAIL = "aprenderportugues.ines@gmail.com";
export const DEFAULT_PORTO_ADDRESS = "Época, Rua do Rosário, 22, Porto, Portugal";

export function whatsappUrlFor(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : CONTACT_WHATSAPP_URL;
}

// One formatter per currency and number of decimals, built on first use:
// building one costs far more than formatting with it.
const moneyFormatters = new Map<string, Intl.NumberFormat>();

/**
 * Whole euros print bare ("€25"); anything else keeps its cents ("€22.50").
 * Rounding to whole euros showed a €22.50 private rate as "€23" on the button
 * that asks the student to agree to the price.
 */
export function formatMoney(cents: number, currency = TUTOR.place.currency) {
  const fraction = cents % 100 === 0 ? 0 : 2;
  const code = currency.toUpperCase();
  const key = `${code} ${fraction}`;
  let formatter = moneyFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: code,
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction
    });
    if (moneyFormatters.size >= 16) moneyFormatters.clear();
    moneyFormatters.set(key, formatter);
  }
  return formatter.format(cents / 100);
}

export function formatMoneyCents(cents: number) {
  return formatMoney(cents, "EUR");
}

/**
 * A lesson's price as the site says it: "Free" for a price Inês set to €0
 * (16 October 2026), never "€0".
 */
export function formatPriceCents(cents: number) {
  return cents === 0 ? "Free" : formatMoneyCents(cents);
}

/** The late change fee (inside the 14-hour window). */
export const SAME_DAY_FEE_LABEL = formatMoney(SAME_DAY_RESCHEDULE_FEE_CENTS);
/** The no-show fee, configured independently of the late change fee. */
export const NO_SHOW_FEE_LABEL = formatMoney(NO_SHOW_FEE_CENTS);

/**
 * Plain minutes, always. Rendering hours split the site against itself: the
 * lessons page said "60 minutes" while the booking card beside it said "1 hour"
 * for the same lesson, and "1 hour 30 minutes" was long enough to wrap its own
 * column on a phone. One unit compares at a glance and never wraps.
 */
/** The length as a lesson's adjective: a `60-minute` lesson. */
export function formatLessonDuration(minutes: number) {
  return `${minutes}-minute`;
}
