"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AccountAvatar } from "@/components/AccountMenu";
import { addStudent, type AdminStudent } from "@/lib/admin-api";
import { STUDENT_MARKS } from "@/lib/student-marks";
import { PRICE_RANGE_ERROR, PriceFields, pricesFromDraft, type PriceDraft } from "@/components/teacher/StudentPrice";

/**
 * A new student's details, in the profile's own form: a name is enough to
 * start, the rest can follow (13 October 2026, Dan). Nothing is emailed by
 * this; their price is set from the start so their welcome finds them on it
 * with no code to type. Saving lands on their profile, ready for lessons, or,
 * for someone with none yet, on their welcome (16 October 2026, Inês), which
 * still waits for her to press Send.
 */
export function NewStudentForm({ token, onBusy, onAdded, onCancel, cancelLabel, offerNoLessons = false }: {
  token: string;
  /** From a time on her timetable the lesson is the point, so only Add a student offers none. */
  offerNoLessons?: boolean;
  onBusy: (busy: boolean) => void;
  onAdded: (student: AdminStudent, next: "lessons" | "welcome") => void;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const [details, setDetails] = useState({ email: "", name: "", phone: "", nif: "", mark: "" });
  const [prices, setPrices] = useState<PriceDraft>({ 60: "", 90: "" });
  const [busy, setBusyState] = useState(false);
  const [error, setError] = useState("");
  const more = useRef<HTMLDetailsElement>(null);
  const setBusy = (value: boolean) => {
    setBusyState(value);
    onBusy(value);
  };
  const set = (field: keyof typeof details) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setDetails((current) => ({ ...current, [field]: event.target.value }));

  return (
    <>
      {/* Next: their lessons says what follows; this is what it can't say. */}
      <ul className="booking-payment-facts teacher-profile__facts">
        <li>Nothing is emailed until you send their welcome</li>
      </ul>
      <form
        className="teacher-form teacher-profile__form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const next = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "welcome" ? "welcome" : "lessons";
          const agreed = pricesFromDraft(prices, { keepEmpty: false });
          if (!agreed) {
            if (more.current) more.current.open = true;
            setError(PRICE_RANGE_ERROR);
            return;
          }
          setBusy(true);
          setError("");
          try {
            const result = await addStudent(token, {
              email: details.email.trim(),
              name: details.name.trim(),
              phone: details.phone.trim(),
              nif: details.nif.trim(),
              mark: details.mark,
              prices: agreed,
            });
            onAdded(result.student, next);
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : "The student couldn’t be added.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <span>Full name</span>
          <input autoCapitalize="words" autoComplete="off" disabled={busy} onChange={set("name")} required spellCheck={false} type="text" value={details.name} />
        </label>
        {/* A name is enough to start; she can add the rest later (13 October 2026, Dan). */}
        <label>
          {/* Its aside is its placeholder, as a NIF's is (10 November 2026). */}
          <span>Email</span>
          <input autoComplete="off" disabled={busy} onChange={set("email")} placeholder="Optional, for their welcome" type="email" value={details.email} />
        </label>
        {/* Name and email are all most students need on day one, so the rest
            waits, folded, a press away (27 October 2026, Dan: onboarding
            should feel easy). Their price still goes in from the start. */}
        <details className="teacher-profile__more" ref={more}>
          <summary className="teacher-quiet"><ChevronDown size={15} aria-hidden="true" />Phone, NIF, price and splat</summary>
          <div className="teacher-profile__more-body">
            <label>
              <span>Phone</span>
              <input autoComplete="off" disabled={busy} onChange={set("phone")} placeholder="Optional" type="tel" value={details.phone} />
            </label>
            <label>
              <span>NIF</span>
              <input autoComplete="off" autoCorrect="off" disabled={busy} inputMode="numeric" spellCheck={false} onChange={set("nif")} placeholder="Optional, for receipts" type="text" value={details.nif} />
            </label>
            <fieldset className="teacher-profile__price">
              <legend>Their price <span className="teacher-field-optional">(optional, per lesson)</span></legend>
              <PriceFields draft={prices} disabled={busy} idPrefix="teacher-student-price" invalid={error === PRICE_RANGE_ERROR} onChange={setPrices} />
            </fieldset>
            <div className="teacher-profile__splat">
              <span id="teacher-student-splat">Their splat</span>
              <div aria-labelledby="teacher-student-splat" className="my-lessons__marks" role="group">
                {[{ id: "", label: "Their initial" }, ...STUDENT_MARKS].map((choice) => (
                  <button
                    aria-label={choice.label}
                    aria-pressed={details.mark === choice.id}
                    className="my-lessons__mark"
                    disabled={busy}
                    key={choice.id || "initial"}
                    onClick={() => setDetails((current) => ({ ...current, mark: choice.id }))}
                    type="button"
                  >
                    <AccountAvatar mark={choice.id} name={details.name.trim() || "?"} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </details>
        {error ? <p className="teacher-inline-error" id="teacher-student-price-error" role="alert">{error}</p> : null}
        {/* Two choices side by side, blue and outline: the dialog's own
            close is the way out, so Add a student needs no Cancel beside them
            (27 October 2026, Dan: one calm footer). */}
        <div className="teacher-dialog-actions">
          <button className="button button--blue button--compact" disabled={busy} type="submit" value="lessons">{busy ? "Adding…" : "Next: their lessons"}</button>
          {/* No lessons yet: their welcome asks them to book one (16 October 2026, Inês). */}
          {offerNoLessons
            ? <button className="button button--outline button--compact" disabled={busy} type="submit" value="welcome">No lessons yet</button>
            : <button className="button button--outline button--compact" disabled={busy} onClick={onCancel} type="button">{cancelLabel}</button>}
        </div>
      </form>
    </>
  );
}
