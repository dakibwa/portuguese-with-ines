"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { countryChoices, countryName } from "@/lib/countries";
import { usePinnedList } from "@/lib/pinned-list";

const aliases: Record<string, string[]> = {
  GB: ["uk", "great britain", "england", "wales", "scotland", "northern ireland"],
  US: ["usa", "america"],
};
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\./g, "").trim();
const foldedWordsCache = new Map<string, string>();
const foldedWordsFor = (code: string, name: string) => {
  let words = foldedWordsCache.get(code);
  if (words === undefined) {
    words = fold([name, ...aliases[code] ?? []].join(" "));
    foldedWordsCache.set(code, words);
  }
  return words;
};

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
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const open = search !== null && !disabled;
  const query = fold(search ?? "");
  const { choices, suggestions } = useMemo(() => {
    if (!open) return { choices: [] as Array<{ code: string; name: string; words: string }>, suggestions: 0 };
    const { near, rest } = countryChoices(suggested);
    const list = [...near, ...rest].map(({ code, name }) => ({ code, name, words: foldedWordsFor(code, name) }));
    return { choices: list, suggestions: near.length };
  }, [open, suggested]);
  // A country's own name in full first (Ireland, not the United Kingdom with Northern Ireland in it), then a code or short name (UK, USA),
  // then the names that begin with what is typed, then those with a later word that does.
  const rank = ({ code, words }: { code: string; words: string }) =>
    words === query ? -1 : code.toLowerCase() === query || aliases[code]?.includes(query) ? 0 : words.startsWith(query) ? 1 : words.includes(` ${query}`) ? 2 : 3;
  const results = query ? choices.filter((choice) => rank(choice) < 3).sort((a, b) => rank(a) - rank(b)) : choices;
  const current = results[active];

  usePinnedList(open, field, list, 260);

  useLayoutEffect(() => {
    if (!open || !list.current) return;
    if (!current) list.current.scrollTop = 0;
    else document.getElementById(`${listId}-${current.code}`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [open, listId, current, query]);

  function start() {
    setSearch("");
    const { near, rest } = countryChoices(suggested);
    setActive([...near, ...rest].findIndex((item) => item.code === value));
  }
  function choose(code: string) {
    setSearch(null);
    onChange(code);
  }

  return (
    <span className="country-picker">
      <input
        ref={field}
        id={id}
        role="combobox"
        aria-label={ariaLabel ?? "Where you live"}
        aria-describedby={ariaDescribedBy}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-expanded={open}
        aria-activedescendant={open && current ? `${listId}-${current.code}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={open ? search : countryName(value)}
        disabled={disabled}
        required={required}
        placeholder={open ? "Search countries" : "Choose a country"}
        onClick={() => { if (!open) start(); }}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => {
          // A country typed in full is chosen, whether or not it was also pressed.
          if (current && (fold(current.name) === query || aliases[current.code]?.includes(query))) choose(current.code);
          else setSearch(null);
        }}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(event.target.value ? 0 : -1);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const key = event.key;
          if (!open && key.length === 1 && !event.altKey && !event.metaKey && !event.ctrlKey) event.currentTarget.select();
          if (key === "ArrowDown" || key === "ArrowUp") {
            event.preventDefault();
            if (!open) start();
            setActive((index) => key === "ArrowDown" ? Math.min(index + 1, results.length - 1)
              : index <= 0 ? results.length - 1 : index - 1);
          } else if (key === "Enter") {
            event.preventDefault();
            if (!open) start();
            else if (current) choose(current.code);
          } else if (open && key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setSearch(null);
          }
        }}
      />
      <input type="hidden" name={name} disabled={disabled} value={value} />
      {open ? <Search aria-hidden size={18} /> : <ChevronDown aria-hidden size={18} />}
      {open && <span id={listId} role="listbox" aria-label="Countries" className="option-list country-options"
        ref={list} popover="manual" tabIndex={-1} onMouseDown={(event) => event.preventDefault()}>
        {results.map(({ code, name: label }, index) => (
          <span key={code} id={`${listId}-${code}`} role="option" aria-label={label} aria-selected={code === value}
            data-suggested={!query && index < suggestions} data-active={index === active}
            onClick={(event) => { event.preventDefault(); choose(code); }}>
            <span aria-hidden>{code}</span>{label}
            {code === value && <Check size={17} aria-hidden />}
          </span>
        ))}
        {!results.length && <span className="country-empty" role="status">No match. Try another spelling.</span>}
      </span>}
    </span>
  );
}
