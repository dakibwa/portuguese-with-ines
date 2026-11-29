"use client";

import { useMemo } from "react";
import { countryChoices } from "@/lib/countries";

/**
 * Where someone usually lives, as a country (28 November 2026, Dan: put it
 * "on the onus of the student"). Nothing is chosen for them: Portugal comes
 * first, then the country their connection is in, then every country by name.
 */
export function ResidenceSelect({
  value,
  onChange,
  suggested = "",
  disabled = false,
  id,
  name = "residence",
  ariaLabel,
  ariaDescribedBy,
  required = true
}: {
  value: string;
  onChange: (code: string) => void;
  /** The country their connection is in, offered after Portugal. */
  suggested?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  /** Off where the rest of a form can be saved without it. */
  required?: boolean;
}) {
  const { near, rest } = useMemo(() => countryChoices(suggested), [suggested]);
  return (
    <select
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
      autoComplete="country"
      disabled={disabled}
      id={id}
      name={name}
      onChange={(event) => onChange(event.target.value)}
      required={required}
      value={value}
    >
      <option disabled value="">Choose a country</option>
      {near.map(({ code, name: country }) => <option key={code} value={code}>{country}</option>)}
      <optgroup label="Other countries">
        {rest.map(({ code, name: country }) => <option key={code} value={code}>{country}</option>)}
      </optgroup>
    </select>
  );
}
