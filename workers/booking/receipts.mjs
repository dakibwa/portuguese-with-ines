/**
 * What Inês owes a fatura-recibo for, month by month (13 October 2026, Dan:
 * "create something that makes her automation as easy as possible"). Her
 * Receipts tab and her automation read the same lines from
 * `GET /admin/receipts?month=YYYY-MM`.
 *
 * One line per amount paid or to be paid: a lesson's own price (or the no-show
 * amount that replaced it) and, separately, a late change fee. Each line has a
 * stable `id`, so an automation can remember which it has issued. `ready` is
 * true once the money is in: charged to the card, or paid to her by hand for a
 * lesson that has happened.
 *
 * Each line also says where its lesson was, where the student says they live
 * and the VAT its receipt takes (28 November 2026): see residence.mjs.
 */

import { realEmail } from "./no-email.mjs";
import { PAID_BY_HAND_MARK } from "./policy.mjs";
import { DOMESTIC_VAT, countryName, normaliseCountry, receiptVat } from "./residence.mjs";

const LESSON_STATES = {
  paid: "paid",
  refunded: "refunded",
  disputed: "disputed",
  dispute_lost: "disputed",
  payment_due: "due",
  scheduled: "charging",
  processing: "charging"
};

const FEE_STATES = {
  paid: "paid",
  refunded: "refunded",
  disputed: "disputed",
  dispute_lost: "disputed",
  payment_due: "due",
  scheduled: "charging",
  processing: "charging"
};

function lessonLabel(row) {
  return row.lesson_type_id === "trial" ? "Trial lesson" : `${row.duration_minutes}-minute lesson`;
}

/** Receipt lines for bookings whose lesson starts in the month, oldest first. */
/** The amount a claimed charge will take, from its stored request. */
function requestedCents(request) {
  try {
    return JSON.parse(request)?.amountCents ?? null;
  } catch {
    return null;
  }
}

export function receiptLines(rows, now = new Date(), noShowCents = null) {
  const lines = [];
  for (const row of rows) {
    const ended = Date.parse(row.ends_at) <= now.getTime();
    const livesIn = normaliseCountry(row.student_residence) || "";
    const vat = receiptVat(row.location, livesIn);
    const base = {
      reference: row.reference,
      lessonStartsAt: row.starts_at,
      studentName: row.student_name,
      studentEmail: realEmail(row.student_email),
      nif: row.student_nif || "",
      bookingId: row.id,
      place: row.location === "porto" ? "porto" : "online",
      // An ISO code, or empty where the student hasn't said (treated as Portugal).
      livesIn,
      livesInName: countryName(livesIn),
      vatCode: vat.code,
      vatReason: vat.reason,
      // The receipt's note for someone abroad, and what to check first.
      vatNote: vat.note,
      vatCheck: vat.check
    };
    const noShow = row.attendance_status === "no_show";
    let state = LESSON_STATES[row.payment_status] ?? null;
    let method = "card";
    // Ticked "Already paid": the money is in, whether or not it has happened
    // yet. A free lesson ('free') or an unticked record ('recorded') has no line.
    const ticked = row.payment_consent_version === PAID_BY_HAND_MARK &&
      ["not_required", "recorded", "refunded"].includes(row.payment_status);
    if (ticked) {
      // Cancelling does not return a direct payment. Keep its receipt until
      // Inês explicitly records that she refunded it herself.
      state = row.payment_status === "refunded" ? "refunded" : "paid";
      method = "by hand";
    // Nothing on a card: a lesson that happened was paid to her by hand.
    } else if (row.payment_status === "not_required" && row.status === "confirmed" && ended && !noShow) {
      state = "paid";
      method = "by hand";
    }
    // A lesson still to come only counts once its money is in (or refunded/disputed).
    if (state && !ended && state !== "paid" && state !== "refunded" && state !== "disputed") state = null;
    // A cancelled lesson keeps only money that moved.
    if (row.status === "cancelled" && state !== "paid" && state !== "refunded" && state !== "disputed") state = null;
    if (state) {
      // A no-show still charging is due the no-show amount, not the lesson's.
      const grossCents = row.charged_cents ?? (noShow ? requestedCents(row.charge_request) ?? noShowCents : null) ?? row.amount_cents ?? row.price_cents ?? null;
      const refundedCents = method === "card" ? Math.max(0, Number(row.refunded_cents ?? 0) || 0) : 0;
      let amountCents = grossCents;
      if (state === "paid" && grossCents !== null && refundedCents > 0) {
        if (refundedCents >= grossCents) {
          state = "refunded";
          amountCents = grossCents;
        } else {
          amountCents = grossCents - refundedCents;
        }
      }
      lines.push({
        ...base,
        id: `${row.id}:lesson`,
        kind: noShow ? "no-show" : "lesson",
        label: noShow ? "No-show" : lessonLabel(row),
        amountCents,
        method,
        state,
        ready: state === "paid",
        stripePaymentIntent: method === "card" ? row.stripe_payment_intent || "" : ""
      });
    }
    let feeState = FEE_STATES[row.same_day_fee_status] ?? null;
    if (feeState && row.same_day_fee_cents) {
      const feeGross = row.same_day_fee_cents;
      const feeRefunded = Math.max(0, Number(row.same_day_fee_refunded_cents ?? 0) || 0);
      let feeAmount = feeGross;
      if (feeState === "paid" && feeRefunded > 0) {
        if (feeRefunded >= feeGross) {
          feeState = "refunded";
          feeAmount = feeGross;
        } else {
          feeAmount = feeGross - feeRefunded;
        }
      }
      lines.push({
        ...base,
        id: `${row.id}:fee`,
        kind: "late-change-fee",
        label: "Late change fee",
        amountCents: feeAmount,
        method: "card",
        state: feeState,
        ready: feeState === "paid",
        stripePaymentIntent: row.same_day_fee_payment_intent || ""
      });
    }
  }
  return lines.sort((a, b) => a.lessonStartsAt.localeCompare(b.lessonStartsAt) || a.id.localeCompare(b.id));
}

/**
 * What a year's paid lines came to, split by where they are taxed: in
 * Portugal, which counts towards the limit of her exemption, and online for
 * students living abroad, which does not (PIV 29777).
 */
export function yearTotals(lines) {
  const totals = { portugalCents: 0, abroadCents: 0 };
  for (const line of lines) {
    if (!line.ready) continue;
    if (line.vatCode === DOMESTIC_VAT.code) totals.portugalCents += line.amountCents ?? 0;
    else totals.abroadCents += line.amountCents ?? 0;
  }
  return totals;
}

/** "2026-10" for a Porto month, or null. */
export function receiptMonth(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value ?? ""));
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}
