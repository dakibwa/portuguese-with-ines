"use client";

import { useId, type ReactNode } from "react";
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
