"use client";

import { ChevronRight, MailCheck, X } from "lucide-react";
import { IN_PERSON } from "@/lib/tutor";
import { Fragment, useState, type MouseEvent, type ReactNode } from "react";
import { AskFirst } from "@/components/teacher/EditControls";
import type { AdminBooking, AdminStudent } from "@/lib/admin-api";
import { formatBookedLessonLabel, formatMoneyCents, formatShortDay, formatSlotTime } from "@/lib/booking-api";
import type { NeedsYouItem } from "@/lib/teacher-calendar";

const SHOWN = 3;

const day = (at: string) => formatShortDay(at);
const range = (booking: AdminBooking) => `${formatSlotTime(booking.starts_at)}–${formatSlotTime(booking.ends_at)}`;
const place = (booking: AdminBooking) => (booking.location === "porto" ? IN_PERSON : "Online");
/** Each fact whole; a line breaks only after a dot, never inside a fact or before its dot. */
const facts = (...parts: (ReactNode | false | undefined)[]) => parts.filter(Boolean).map((part, index) =>
  <Fragment key={index}>{index ? "\u00a0· " : ""}<span className="teacher-needs-you__keep">{part}</span></Fragment>);

/** A trial keeps its name; every other lesson reads as its length. */
function lessonLength(booking: AdminBooking) {
  return formatBookedLessonLabel({
    id: booking.lesson_type_id ?? "",
    name: booking.lesson_name,
    durationMinutes: Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60_000),
  });
}

/** Where a payment is looked up: its own page when the id is a real one, else the list. */
function stripeHref(intent?: string | null) {
  return intent && /^pi_[A-Za-z0-9]+$/.test(intent)
    ? `https://dashboard.stripe.com/payments/${intent}`
    : "https://dashboard.stripe.com/payments";
}

/** "was Wed 16 Sept, 09:00", only when the lesson really moved. */
function was(booking: AdminBooking) {
  const before = booking.previous_starts_at;
  if (!before || Date.parse(before) === Date.parse(booking.starts_at)) return "";
  return `was ${day(before)}, ${formatSlotTime(before)}`;
}

/**
 * What waits on her, said once, under her next lesson (Phase 2, 14 October
 * 2026): each card says what happened and when, and has an action only when
 * there is something for her to do; one that only tells her something says it
 * all and has just a cross (11 November 2026, Dan: "I don't even think the
 * button for view is needed is it? the details are in it?"). The action and
 * cross end the first line, and inside a student's own card the name is not
 * said again. The choosing and the windows live in needsYou(); this only
 * words and renders them.
 */
export function NeedsYou({ items, onMeet, onStudent, onDismiss, onWaive, waivingId = "", onSeeAll, embedded = false }: {
  items: NeedsYouItem[];
  onMeet: () => void;
  /** Opens a student's card on their lessons. */
  onStudent: (student: AdminStudent, panel?: "lessons" | "history", lessonId?: string) => void;
  onDismiss: (key: string) => void;
  /** Waives a declined charge, once she has said yes. */
  onWaive?: (bookingId: string, part: "lesson" | "fee") => void;
  waivingId?: string;
  /** The Timetable shows only the first few notices. */
  onSeeAll?: () => void;
  embedded?: boolean;
}) {
  // The declined charge she is being asked about, by its notice's key.
  const [asking, setAsking] = useState("");
  if (!items.length) return null;

  /** Gone at once; focus moves to the next notice, else the one before, else the card. */
  function dismiss(key: string, event: MouseEvent<HTMLButtonElement>) {
    const notice = event.currentTarget.closest("li");
    const list = notice?.parentElement;
    const at = list ? Array.prototype.indexOf.call(list.children, notice) : -1;
    const card = notice?.closest<HTMLElement>("[data-student-id]")?.dataset.studentId;
    onDismiss(key);
    requestAnimationFrame(() => {
      const near = list?.isConnected ? (list.children[at] ?? list.children[at - 1]) : null;
      const home = card
        ? Array.from(document.querySelectorAll<HTMLElement>(".teacher-student[data-student-id]")).find(entry => entry.dataset.studentId === card)?.querySelector<HTMLElement>(".teacher-setup__profile")
        : document.getElementById("teacher-week-title");
      (near?.querySelector<HTMLElement>("button, a") ?? home)?.focus({ preventScroll: true });
    });
  }

  function card(item: NeedsYouItem) {
    // Said whole for a screen reader; inside their card the name is already above.
    let full = "";
    let who = "";
    let detail: ReactNode = "";
    let action: ReactNode = null;
    // A first lesson's note is said in the notice, so nothing needs opening.
    let note = "";

    if (item.kind === "meet") {
      who = full = item.reconnect ? "Google Meet needs reconnecting" : "Google Meet isn’t connected";
      detail = item.reconnect ? "Until then, new lessons get no Meet link" : "Until then, online lessons get no Meet link";
      action = (
        <button className="teacher-quiet" data-homework-exit type="button" onClick={onMeet}>
          {item.reconnect ? "Reconnect" : "Connect"}<span className="visually-hidden"> Google Meet</span>
        </button>
      );
    } else if (item.kind === "payment") {
      const { review, part } = item;
      const name = review.student_name;
      const what = part === "lesson" ? "payment"
        : part === "fee" ? "late change fee"
        : part === "dispute" ? "disputed payment"
        : part === "fee-dispute" ? "disputed late change fee"
        : "refund";
      full = name ? `${name}’s ${what} needs checking` : "A payment needs checking";
      who = embedded ? `${what[0].toUpperCase()}${what.slice(1)} needs checking` : full;
      // A reference is read and quoted whole, so it never breaks at its hyphen.
      detail = facts(Number.isFinite(Date.parse(review.starts_at ?? "")) && `Lesson on ${day(review.starts_at!)}, ${formatSlotTime(review.starts_at!)}`, review.reference);
      action = (
        <a
          className="teacher-quiet"
          href={stripeHref((part === "fee" || part === "fee-dispute") ? review.same_day_fee_payment_intent : review.stripe_payment_intent)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Stripe<span className="visually-hidden"> for {review.reference}</span>
        </a>
      );
    } else if (item.kind === "declined") {
      const { student, payment } = item;
      const what = payment.part === "fee" ? "Late change fee" : payment.part === "no-show" ? "No-show fee" : "Lesson";
      const amount = payment.amountCents == null ? "" : formatMoneyCents(payment.amountCents);
      const part = payment.part === "fee" ? "fee" : "lesson";
      const when = Number.isFinite(Date.parse(payment.startsAt)) ? `${day(payment.startsAt)} · ${formatSlotTime(payment.startsAt)}` : "";
      const waiving = `${payment.bookingId}:${part}`;
      const asked = asking === item.key;
      return <li key={item.key} className="teacher-decline">
        {!embedded && <strong>{student.name}</strong>}
        <div className="teacher-decline__amount">{amount && <strong>{amount}</strong>} Card declined</div>
        <div>{[what, when].filter(Boolean).join(" · ")}</div>
        {asked
          ? <div className="teacher-decline__sent" id={`waive-${waiving}`}>Waive {amount || "it"}? {student.name.split(" ")[0]} won’t owe it.</div>
          : <div className="teacher-decline__sent"><MailCheck size={16} aria-hidden />Payment link sent</div>}
        <div className="teacher-decline__actions" hidden={asked}>
          <button className="button button--blue button--compact" type="button" onClick={() => onStudent(student, "history", payment.bookingId)}>
            View lesson<ChevronRight size={16} aria-hidden />
          </button>
          {onWaive && <button className="button button--outline-light button--compact" type="button" disabled={Boolean(waivingId)} onClick={() => setAsking(item.key)}>Waive</button>}
        </div>
        {asked ? <AskFirst
          busy={waivingId === waiving ? "Waiving…" : ""}
          className="teacher-decline__actions"
          id={`waive-${waiving}`}
          onNo={() => setAsking("")}
          onYes={() => onWaive?.(payment.bookingId, part)}
          size="compact"
          tone="outline-light"
          yes="Yes, waive"
        /> : null}
      </li>;
    } else if (item.kind === "changed") {
      const { booking, count } = item;
      full = `${booking.student_name} changed their ${count > 1 ? "weekly lessons" : "lesson"}`;
      who = embedded ? `Changed their ${count > 1 ? "weekly lessons" : "lesson"}` : full;
      detail = count > 1
        ? facts(`${count} from ${day(booking.starts_at)}`, range(booking), place(booking), was(booking), item.first && "first lesson")
        : facts(day(booking.starts_at), range(booking), place(booking), was(booking), item.first && "first lesson");
    } else if (item.kind === "cancelled") {
      const { booking, count } = item;
      full = `${booking.student_name} cancelled their ${count > 1 ? "weekly lessons" : "lesson"}`;
      who = embedded ? `Cancelled their ${count > 1 ? "weekly lessons" : "lesson"}` : full;
      // The time is open again; the notice says all there is to know.
      detail = count > 1
        ? facts(`${count} from ${day(booking.starts_at)}`, range(booking))
        : facts(day(booking.starts_at), range(booking), place(booking));
    } else {
      const { booking } = item;
      full = `${booking.student_name}’s first lesson`;
      who = embedded ? "First lesson" : full;
      detail = facts(day(booking.starts_at), range(booking), lessonLength(booking), place(booking));
      note = booking.notes?.trim() ?? "";
    }

    const dismissKey = "dismiss" in item ? item.dismiss : "";
    return (
      <li className="teacher-lesson-card teacher-notice" key={item.key}>
        {/* First, so they float at the end of the first line and the words
            flow round them: the facts take the full width once past them. */}
        {action || dismissKey ? <span className="teacher-notice__actions">
          {action}
          {dismissKey ? <button className="teacher-icon-button teacher-notice__dismiss" type="button" aria-label={`Dismiss: ${full}`} title="Dismiss" onClick={event => dismiss(dismissKey, event)}>
            <X size={15} aria-hidden="true" />
          </button> : null}
        </span> : null}
        <strong className="teacher-notice__title">{who}</strong>
        <span className="teacher-notice__facts">{detail}</span>
        {note ? <span className="teacher-notice__note"><span>Their note</span> {note}</span> : null}
      </li>
    );
  }

  if (embedded) return <ul className="teacher-lesson-cards teacher-student-notices">{items.map(card)}</ul>;

  return <div className="teacher-needs-you">
    <section aria-label="Needs you">
      <h2 className="teacher-eyebrow">Needs you</h2>
      <ul className="teacher-lesson-cards">{(onSeeAll ? items.slice(0, SHOWN) : items).map(card)}</ul>
      {onSeeAll && items.length > SHOWN ? <button className="teacher-quiet teacher-needs-you__all" data-homework-exit onClick={onSeeAll} type="button">See all in Students</button> : null}
    </section>
  </div>;
}
