import { useId, useRef, useState } from "react";
import { setLessonPrice, type AdminBooking } from "@/lib/admin-api";
import { formatPriceCents } from "@/lib/booking-api";
import { EditActions, EditValue } from "./EditControls";
import { euroText, typedCents } from "./StudentPrice";

/** The price beside the payment terms, separate from a weekly change of time or length. */
export function LessonPrice({ token, booking, cents, payment, busy, disabled, draft, onDraft, onBusy, onSaved }: {
  token: string;
  booking: AdminBooking;
  cents: number;
  payment: string;
  busy: boolean;
  disabled: boolean;
  draft: string | null;
  onDraft: (value: string | null) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (amount: number) => void;
}) {
  const [error, setError] = useState("");
  const hint = useId();
  const host = useRef<HTMLSpanElement>(null);
  const amount = draft === null ? null : typedCents(draft);

  function cancel() {
    onDraft(null);
    setError("");
    requestAnimationFrame(() => host.current?.querySelector("button")?.focus());
  }

  async function save() {
    if (busy || disabled || amount === cents) return;
    if (amount === null) {
      setError("Enter 0 for free or a price between €1 and €100.");
      return;
    }
    onBusy(true);
    setError("");
    try {
      await setLessonPrice(token, booking, amount);
      onSaved(amount);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The price couldn’t be saved.");
    } finally {
      onBusy(false);
    }
  }

  if (draft === null) return (
    <span className="teacher-lesson-price" ref={host}>
      <EditValue label="Change price for this lesson" disabled={busy || disabled} onEdit={() => onDraft(euroText(cents))}>
        {formatPriceCents(cents)}
      </EditValue> · {payment}
    </span>
  );
  return (
    <form className="teacher-form" onSubmit={(event) => { event.preventDefault(); void save(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="teacher-price__row">
        <label>
          <span>This lesson only</span>
          <span className="teacher-price-input">
            <span aria-hidden="true">€</span>
            <input
              aria-describedby={hint}
              aria-invalid={Boolean(error)}
              aria-label="Price for this lesson in euros"
              autoComplete="off"
              autoFocus
              disabled={busy}
              inputMode="decimal"
              onChange={(event) => { onDraft(event.target.value); setError(""); }}
              onFocus={(event) => event.target.select()}
              value={draft}
            />
          </span>
        </label>
        <EditActions busy={busy} saveDisabled={disabled || amount === cents} saveLabel={amount === 0 ? "Make lesson free" : "Save lesson price"} onCancel={cancel} />
      </div>
      <p className="teacher-price__hint" id={hint}>{amount === 0 ? "Once saved, this lesson stays free." : "Enter 0 for a free lesson."}</p>
      {error ? <p className="teacher-inline-error" role="alert">{error}</p> : null}
    </form>
  );
}
