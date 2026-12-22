"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Pencil, X } from "lucide-react";

/** A value that opens in place, with a small pencil at its end to say so.
    What it says is its description, so its name can say what pressing it does. */
export function EditValue({ label, field, controls, disabled, empty, onEdit, children }: {
  label: string;
  field?: string;
  controls?: string;
  disabled?: boolean;
  /** A placeholder, in the quieter ink. */
  empty?: boolean;
  onEdit: () => void;
  children: ReactNode;
}) {
  const valueId = useId();
  return <button aria-controls={controls} aria-describedby={valueId} aria-label={label} className={`teacher-edit${empty ? " is-empty" : ""}`} data-edit={field} disabled={disabled} onClick={onEdit} type="button">
    <span className="teacher-edit__value" id={valueId}>{children}</span>
    <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
  </button>;
}

/**
 * How every in-place editor ends: a small coral tick to save and a quiet
 * cross to cancel, so they share the field's line even in
 * a narrow column and never take a row of their own (10 November 2026, Dan).
 * The tick submits the form it is in.
 */
export function EditActions({ busy, saveLabel = "Save", saveDisabled, onCancel }: {
  busy?: boolean;
  saveLabel?: string;
  /** Nothing to save yet: the tick waits as a quiet outline. */
  saveDisabled?: boolean;
  onCancel: () => void;
}) {
  return <span className="teacher-edit-actions">
    <button aria-label={busy ? "Saving…" : saveLabel} className="teacher-edit-save" disabled={busy || saveDisabled} title={saveLabel} type="submit"><Check size={15} strokeWidth={3} aria-hidden="true" /></button>
    <CancelEdit disabled={busy} onCancel={onCancel} />
  </span>;
}

/** The quiet cross that closes whatever is open in place, changing nothing. */
export function CancelEdit({ disabled, label = "Cancel", onCancel }: { disabled?: boolean; label?: string; onCancel: () => void }) {
  return <button aria-label={label} className="teacher-pencil" disabled={disabled} onClick={onCancel} title={label} type="button"><X size={15} strokeWidth={2.4} aria-hidden="true" /></button>;
}

/**
 * A loss is asked about where it was pressed: what goes, then the way back.
 * Focus starts on the way back, which Escape takes too, and returns to what
 * was pressed (kept on the page, `hidden`, while this asks).
 */
export function AskFirst({ busy, className = "teacher-dialog-actions", id, onNo, onYes, yes, tone = "outline", size = "small" }: {
  /** What the button says while it works. */
  busy?: string;
  className?: string;
  /** The question's id, read out with the two buttons. */
  id: string;
  onNo: () => void;
  onYes: () => void;
  yes: string;
  tone?: "outline" | "outline-light";
  size?: "small" | "compact";
}) {
  const no = useRef<HTMLButtonElement>(null);
  // Read as this first draws: once drawn, what was pressed is hidden and has
  // already let go of the focus.
  const [pressed] = useState(() => document.activeElement);
  useLayoutEffect(() => {
    no.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (pressed instanceof HTMLElement && pressed.isConnected && document.activeElement === document.body) pressed.focus({ preventScroll: true });
      });
    };
  }, [pressed]);
  return <div aria-labelledby={id} className={className} role="group" onKeyDown={event => {
    if (event.key !== "Escape" || busy) return;
    event.preventDefault();
    event.stopPropagation();
    onNo();
  }}>
    <button className={`button button--coral button--${size}`} disabled={Boolean(busy)} onClick={onYes} type="button">{busy || yes}</button>
    <button className={`button button--${tone} button--${size}`} disabled={Boolean(busy)} onClick={onNo} ref={no} type="button">Cancel</button>
  </div>;
}
