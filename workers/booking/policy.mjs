/**
 * The change policy, in one place.
 *
 * Since 21 September 2026 one 14-hour rule covers booking, moving and
 * cancelling: a student may book, move or cancel for free while the lesson is
 * at least `minimumNoticeHours` (14) elapsed hours away. Inside that window a
 * move or cancellation costs EUR 5, charged to the saved card. Students can
 * change throughout a lesson, until its scheduled end. Elapsed hours
 * need no time zone, so the rule reads the same wherever the student is.
 *
 * Earlier bookings agreed to "free until the lesson's Porto calendar day". Dan
 * decided those are never charged more than they agreed: they pay the fee only
 * when both rules would charge. The card itself is still charged the lesson
 * price after the lesson (1 September 2026), once its no-show window below has
 * closed; only an older lesson that was already paid keeps the prepaid
 * lock/refund behaviour, inside the same window.
 */

import { dateKey, homeZone } from "./time.mjs";
import { currentTutor } from "./tutor.mjs";

/** The wording a booking made under the 14-hour rule consents to. */
export const PAYMENT_CONSENT_VERSION = "2026-09-21-fourteen-hours-v1";

/**
 * The wording a card saved from the student's own account consents to: every
 * lesson, including those Inês adds for them, charged after it ends, on the
 * same change and no-show terms (12 October 2026).
 */
export const STUDENT_CARD_CONSENT_VERSION = "2026-10-12-card-on-file-v1";

/**
 * Marks a lesson Inês has been paid for by hand (`payment_consent_version`):
 * never charged, never moved onto a card, never repriced, and in Receipts as
 * paid by hand. On a lesson to come it sits on `not_required`; on one she
 * recorded after it happened, on `recorded` (16 October 2026, "Already paid").
 */
export const PAID_BY_HAND_MARK = "paid-by-hand";

/**
 * How long after a lesson's scheduled end Inês can still record or undo a
 * no-show. A no-show turns the lesson price into the EUR 5 fee, so the
 * lesson's own charge waits until this has closed. None now: a lesson is
 * charged when it ends (2 November 2026, Dan: "charged at the time of when the
 * lessons ends"), so she marks a no-show during the lesson. It was an hour
 * from 22 October 2026, and six hours before that.
 */
export const NO_SHOW_WINDOW_HOURS = 0;

/** Wording that promised free changes until the lesson's Porto calendar day. */
const LESSON_DAY_CONSENT_VERSIONS = new Set(["2026-09-01-after-lesson-v1"]);

/**
 * Effective policy terms for one booking: relaxing settings always helps the
 * student, while raising settings never tightens notice or increases fees on an
 * already-consented booking. Legacy rows (NULL snapshot) stay capped at the
 * tutor's published defaults (€5 / 14h).
 */
export function bookingNoticeHours(row, settings, tutor = currentTutor()) {
  const agreed = Number.isInteger(row?.notice_hours) ? row.notice_hours : tutor.defaults.noticeHours;
  return Math.min(settings.minimumNoticeHours, agreed);
}

export function bookingSameDayFeeCents(row, settings, tutor = currentTutor()) {
  const agreed = Number.isInteger(row?.agreed_same_day_fee_cents) ? row.agreed_same_day_fee_cents : tutor.defaults.lateChangeFeeCents;
  return Math.min(settings.sameDayChangeFeeCents, agreed);
}

export function bookingNoShowFeeCents(row, settings, tutor = currentTutor()) {
  const fallback = tutor.defaults.noShowFeeCents ?? tutor.defaults.lateChangeFeeCents;
  const agreed = Number.isInteger(row?.agreed_no_show_fee_cents) ? row.agreed_no_show_fee_cents : fallback;
  return Math.min(settings.noShowFeeCents ?? settings.sameDayChangeFeeCents, agreed);
}

/**
 * The wording a student's own booking agreed to, by when they agreed: the
 * lesson-day terms until the fourteen-hour ones replaced them on 21 September
 * 2026. For a lesson whose own record of it has been written over (ticked
 * "Already paid"), so that it never comes back on stricter terms than it had.
 */
export function studentConsentVersionAt(consentAt) {
  return consentAt && String(consentAt) < "2026-09-22" ? "2026-09-01-after-lesson-v1" : PAYMENT_CONSENT_VERSION;
}

/** True when moving or cancelling now falls inside the fee window. */
export function isLateChange(row, now = new Date(), noticeHours = currentTutor().defaults.noticeHours) {
  const start = new Date(row.starts_at);
  const late = start.getTime() - now.getTime() < noticeHours * 3600000;
  if (!LESSON_DAY_CONSENT_VERSIONS.has(row.payment_consent_version)) return late;
  // A lesson still running after Porto's midnight keeps the same late terms.
  return late && dateKey(now, homeZone()) >= dateKey(start, homeZone());
}

export function changePolicy(row, now = new Date(), noticeHours = currentTutor().defaults.noticeHours) {
  const paid = row.payment_status === "paid";
  const paidByHand = row.payment_consent_version === PAID_BY_HAND_MARK;
  const scheduled = row.payment_status === "scheduled" || row.payment_status === "processing";
  // A free lesson has nothing to take a fee from and no card behind it
  // (16 October 2026): it can change as late as any other, with no fee.
  const free = row.payment_status === "free";
  const late = isLateChange(row, now, noticeHours);

  return {
    paid,
    paidByHand,
    scheduled,
    late,
    // A saved-card lesson can still move or cancel inside the window: that
    // action is what triggers the EUR 5 charge. Older already-paid lessons
    // retain their lock instead. A lesson already paid to Inês by hand has no
    // EUR 5 fee here: she handles any adjustment directly. Inês herself never
    // consults this policy.
    feeApplies: !paid && !paidByHand && !free && late,
    locked: paid && late,
    // Only money actually taken by Stripe comes back automatically.
    refundOnCancel: paid && !late
  };
}

/**
 * Split a recurring run for the destructive bulk action. Bulk cancellation
 * never applies the EUR 5 fee behind the scenes: an occurrence inside the fee
 * window stays booked and every later occurrence can go.
 */
export function planSeriesCancellation(rows, now = new Date(), noticeHours = currentTutor().defaults.noticeHours) {
  const cancellable = [];
  const kept = [];

  for (const row of rows) {
    const policy = changePolicy(row, now, noticeHours);
    if (policy.late) kept.push(row);
    else cancellable.push({ row, refund: policy.refundOnCancel });
  }

  return { cancellable, kept };
}

/**
 * A duration change is also a price change. Legacy pay-in-person bookings and
 * future recurring lessons that have not charged yet can change safely. A paid
 * lesson would need a partial refund or a second charge, while a payment-due
 * lesson may already have a hosted Checkout Session for the old amount; neither
 * should be rewritten silently by the reschedule endpoint.
 */
export function lessonTypeChangeProblem(row, currentLessonType, nextLessonType, tutor = currentTutor()) {
  if (currentLessonType.id === nextLessonType.id) return "";
  if (currentLessonType.id === "trial" || nextLessonType.id === "trial") {
    return "A trial lesson can’t be changed into another lesson length. Choose a new date and time, or cancel it and book another lesson.";
  }

  // Paid to Inês by hand for this length: another length is hers to arrange.
  if (row.payment_consent_version === PAID_BY_HAND_MARK) {
    return `This lesson is already paid. To change its length, reply to your confirmation email and ${tutor.shortName} will help.`;
  }
  if (row.payment_status === "not_required" || row.payment_status === "scheduled") return "";
  // Allowed only onto another free length; the caller knows the new price.
  if (row.payment_status === "free") return "";
  if (row.payment_status === "paid") {
    return "This lesson is already paid. To change its length, cancel it for a refund and book the other length.";
  }
  if (row.payment_status === "payment_due") {
    return "This lesson already has a payment due. Pay or cancel it before choosing another lesson length.";
  }
  return "This lesson’s length can’t be changed while its payment is being processed.";
}
