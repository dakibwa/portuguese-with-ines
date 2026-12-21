"use client";

import { useId, type CSSProperties } from "react";

/**
 * The site's sliding toggle over a few choices that share a line: one press
 * instead of a menu to open (10 October 2026, at Dan's request).
 */
export function Segmented<T extends string>({ legend, hideLegend, options, value, onChange, disabled, className = "" }: {
  legend: string;
  /** Off screen where the choices already say what they are for. */
  hideLegend?: boolean;
  options: readonly (readonly [value: T, label: string, spoken?: string])[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`toggle-field${className ? ` ${className}` : ""}`}>
      <legend className={hideLegend ? "visually-hidden" : undefined}>{legend}</legend>
      <div className="segmented segmented--of" style={{ "--of": options.length, "--at": options.findIndex(([option]) => option === value) } as CSSProperties}>
        <span aria-hidden="true" className="segmented__thumb" />
        {options.map(([option, label, spoken]) => (
          <label className={option === value ? "is-active" : ""} key={option}>
            <input
              aria-label={spoken}
              checked={option === value}
              disabled={disabled}
              name={name}
              onChange={() => onChange(option)}
              type="radio"
              value={option}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
