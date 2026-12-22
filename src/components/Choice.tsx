"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { usePinnedList } from "@/lib/pinned-list";

/**
 * One of several, from a list in the site's own hand rather than the
 * browser's (21 December 2026, Dan: a "drop down beautiful selecter"). Up to
 * four short choices that share a line are the sliding toggle instead.
 */
export function Choice<T extends string>({ label, options, value, onChange, disabled, autoFocus }: {
  /** Its name to a screen reader, and what is written over it. */
  label: string;
  options: readonly (readonly [value: T, label: string])[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const field = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState<number | null>(null);
  /** The letters typed so far, while they come quickly. */
  const typed = useRef({ letters: "", at: 0 });
  const open = active !== null && !disabled;
  const chosen = Math.max(0, options.findIndex(([option]) => option === value));
  usePinnedList(open, field, list);

  useLayoutEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [open, active, id]);

  function choose(index: number) {
    setActive(null);
    if (options[index][0] !== value) onChange(options[index][0]);
  }

  /** The next choice that begins with what is typed; one letter again and again goes through all of its own. */
  function spelt(key: string, at: number) {
    const letters = (at - typed.current.at < 700 ? typed.current.letters : "") + key.toLocaleLowerCase();
    typed.current = { letters, at };
    const same = letters === letters[0].repeat(letters.length);
    const from = (active ?? chosen) + (same ? 1 : 0);
    return [...options.keys()].map((step) => (from + step) % options.length)
      .find((index) => options[index][1].toLocaleLowerCase().startsWith(same ? letters[0] : letters)) ?? null;
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    const last = options.length - 1;
    const to = key === "ArrowDown" ? Math.min(last, (active ?? chosen - 1) + 1)
      : key === "ArrowUp" ? Math.max(0, (active ?? chosen + 1) - 1)
      : open && key === "Home" ? 0
      : open && key === "End" ? last
      : /^\S$/.test(key) && !event.metaKey && !event.ctrlKey && !event.altKey ? spelt(key, event.timeStamp)
      : null;
    if (to !== null) {
      event.preventDefault();
      setActive(to);
    } else if (open && (key === "Enter" || key === " ")) {
      event.preventDefault();
      choose(active);
    } else if (open && key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setActive(null);
    }
  }

  return (
    <span className="choice">
      <button
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        autoFocus={autoFocus}
        disabled={disabled}
        onBlur={() => setActive(null)}
        onClick={(event) => {
          // Safari leaves a pressed button without focus, and the list closes on losing it.
          event.currentTarget.focus();
          setActive(open ? null : chosen);
        }}
        onKeyDown={onKeyDown}
        // Pressed again in Safari it would lose focus, close, and be opened once more by the click.
        onMouseDown={(event) => event.preventDefault()}
        ref={field}
        role="combobox"
        type="button"
      >
        <span>{options[chosen]?.[1]}</span>
        <ChevronDown aria-hidden="true" size={17} />
      </button>
      {open ? (
        <span aria-label={label} className="option-list" id={id} onMouseDown={(event) => event.preventDefault()} popover="manual" ref={list} role="listbox" tabIndex={-1}>
          {options.map(([option, text], index) => (
            <span
              aria-selected={index === chosen}
              data-active={index === active}
              id={`${id}-${index}`}
              key={option}
              onClick={(event) => {
                event.preventDefault();
                choose(index);
              }}
              role="option"
            >
              {text}
              {index === chosen ? <Check aria-hidden="true" size={17} /> : null}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}
