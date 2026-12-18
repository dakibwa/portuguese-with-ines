"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { countryChoices, countryName } from "@/lib/countries";

const aliases: Record<string, string> = {
  GB: "uk great britain england wales scotland northern ireland",
  US: "usa america",
};
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\./g, "").trim();
const foldedWordsCache = new Map<string, string>();
const foldedWordsFor = (code: string, name: string) => {
  let words = foldedWordsCache.get(code);
  if (words === undefined) {
    words = fold(`${name} ${aliases[code] ?? ""}`);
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
  const results = query ? choices.filter(({ code, words }) =>
    code.toLowerCase() === query || words.startsWith(query) || words.includes(` ${query}`)
  ).sort((a, b) => Number(b.code.toLowerCase() === query) - Number(a.code.toLowerCase() === query)) : choices;
  const current = results[active];

  // The field may be in a scrolling lesson sheet or close to the phone keyboard.
  useLayoutEffect(() => {
    const panel = list.current;
    const input = field.current;
    if (!open || !panel || !input) return;
    const viewport = window.visualViewport;
    const position = () => {
      const rect = input.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const above = rect.top - top - 14;
      const below = bottom - rect.bottom - 14;
      const flip = below < 215 && above > below;
      const width = Math.min(innerWidth - 24, Math.max(260, rect.width));
      Object.assign(panel.style, {
        width: `${width}px`,
        left: `${Math.max(12, Math.min(rect.left, innerWidth - width - 12))}px`,
        top: flip ? "auto" : `${rect.bottom + 6}px`,
        bottom: flip ? `${innerHeight - rect.top + 6}px` : "auto",
        maxHeight: `${Math.max(56, Math.min(292, flip ? above : below))}px`
      });
    };
    panel.showPopover?.();
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open]);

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
        onBlur={() => setSearch(null)}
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
      {open && <span id={listId} role="listbox" aria-label="Countries" className="country-options"
        ref={list} popover="manual" onMouseDown={(event) => event.preventDefault()}>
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
