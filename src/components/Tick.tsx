"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";

/**
 * Yes or no, as one tick (16 October 2026, Dan, for "Already paid"): the
 * booking agreement's squiggle capsule with a paint dab for its box. Unticked
 * the dab is a pale lavender; ticked the capsule turns blue and the dab
 * coral, with a cream check, so it reads as done at a glance.
 */
export function Tick({ checked, disabled, onChange, plain, children }: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  /** On Students: a small soft capsule with a little checkbox, strong blue once checked. */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      aria-checked={checked}
      className={`tick${plain ? " tick--plain" : ""}${checked ? " is-checked" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      role="checkbox"
      type="button"
    >
      <span aria-hidden="true" className="tick__dab">
        {checked ? <Check size={13} strokeWidth={3.4} /> : null}
      </span>
      {children}
    </button>
  );
}
