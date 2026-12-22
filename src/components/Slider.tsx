"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { minuteLabel, parseMinute } from "@/lib/teacher-calendar";

/** The blob she holds is this wide, so its centre runs between the track's ends. */
const KNOB = 28;

/**
 * A painted track and the one or two blobs on it. A press anywhere takes the
 * nearer blob along; a finger that turns out to be scrolling moves nothing.
 */
function Track({ at, disabled, onHold, onMove }: {
  /** Where each blob stands, from 0 to 1. */
  at: number[];
  disabled?: boolean;
  /** As a blob is taken: what puts everything back should the page scroll instead. */
  onHold: () => () => void;
  onMove: (blob: number, to: number) => void;
}) {
  const held = useRef<{ blob: number; grip: number; x: number; moved: boolean; undo: () => void } | null>(null);
  const [holding, setHolding] = useState(false);
  const place = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return (event.clientX - box.left - KNOB / 2) / (box.width - KNOB);
  };
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const letGo = () => {
    held.current = null;
    setHolding(false);
  };
  return (
    <span
      aria-hidden="true"
      className={`slider__track${holding ? " is-held" : ""}`}
      onPointerCancel={() => {
        if (held.current?.moved) held.current.undo();
        letGo();
      }}
      onPointerDown={(event) => {
        if (disabled || event.button) return;
        const to = place(event);
        const blob = at.length > 1 && Math.abs(to - at[0]) < Math.abs(to - at[1]) ? 0 : at.length - 1;
        // Taken by its edge, the blob stays where it is under the finger.
        const near = Math.abs(to - at[blob]) * (event.currentTarget.clientWidth - KNOB) <= KNOB * 0.75;
        held.current = { blob, grip: near ? to - at[blob] : 0, x: event.clientX, moved: false, undo: onHold() };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const hold = held.current;
        if (!hold || (!hold.moved && Math.abs(event.clientX - hold.x) < 3)) return;
        if (!hold.moved) setHolding(true);
        hold.moved = true;
        onMove(hold.blob, clamp(place(event) - hold.grip));
      }}
      onPointerUp={(event) => {
        const hold = held.current;
        if (hold && !hold.moved && !hold.grip) onMove(hold.blob, clamp(place(event)));
        letGo();
      }}
      style={{ "--from": at.length > 1 ? at[0] : 0, "--to": at[at.length - 1] } as CSSProperties}
    >
      {at.map((value, index) => <i key={index} style={{ "--at": value } as CSSProperties} />)}
    </span>
  );
}

/**
 * A number she slides to (21 December 2026, Dan: sliders and "clever widgets"
 * rather than the browser's fields), said in words over its track. It lands
 * only on `stops`, the values worth having; one saved between two of them
 * keeps its own place.
 */
export function Slider({ label, stops, value, say, disabled, onChange }: {
  label: string;
  stops: readonly number[];
  value: number;
  say: (value: number) => string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [given] = useState(value);
  const values = stops.includes(given) ? stops : [...stops, given].sort((a, b) => a - b);
  const last = values.length - 1;
  const at = Math.max(0, values.indexOf(value));
  const go = (index: number) => {
    if (index !== at) onChange(values[index]);
  };
  return (
    <span className="slider">
      <span aria-hidden="true" className="slider__value">{say(value)}</span>
      <span className="slider__bar" onMouseDown={(event) => event.preventDefault()}>
        {/* The range itself, for the keyboard and for being read aloud; a
            blob taken with the mouse hands it the focus. */}
        <input
          ref={input}
          aria-label={label}
          aria-valuetext={say(value)}
          disabled={disabled}
          max={last}
          min={0}
          onChange={(event) => go(Number(event.target.value))}
          type="range"
          value={at}
        />
        <Track
          at={[at / last]}
          disabled={disabled}
          onHold={() => {
            input.current?.focus({ preventScroll: true });
            return () => onChange(value);
          }}
          onMove={(_, to) => go(Math.round(to * last))}
        />
      </span>
    </span>
  );
}

/** Times on a track land on quarter hours; typed, they are exact. */
const QUARTER = 15;
const DAY_START = 6 * 60;
const DAY_END = 24 * 60;

/** `9`, `930`, `9.30` and `21:15` are all times. Empty while it isn't one. */
function readTime(text: string) {
  const match = /^(\d{1,2})[:.h ]?(\d{2})?$/.exec(text.trim());
  if (!match) return "";
  const minute = Number(match[1]) * 60 + Number(match[2] ?? 0);
  return Number(match[2] ?? 0) < 60 && minute <= DAY_END ? minuteLabel(minute) : "";
}

/** Typed so far, it can only be this time: `9:30`, `930`, `0930`. */
const WHOLE = /^(\d{1,2}[:.h ]\d{2}|\d{4}|[3-9]\d{2})$/;
/** An hour by itself, on its way to `15:30` or already all she means. */
const HOUR = /^([3-9]|[01]\d|2[0-4])$/;

function TimeField({ label, time, alone, disabled, invalid, onChange, onStep }: {
  label: string;
  time: string;
  /** The only time asked for: its hour counts at once, so what saves it is ready. */
  alone: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (time: string) => void;
  onStep: (by: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const settle = () => {
    const read = draft === null ? "" : readTime(draft);
    if (read && read !== time) onChange(read);
    setDraft(null);
  };
  return (
    <input
      aria-invalid={invalid || undefined}
      aria-label={label}
      autoComplete="off"
      disabled={disabled}
      inputMode="numeric"
      onBlur={settle}
      onChange={(event) => {
        // The first thing typed takes the whole time’s place wherever the caret
        // is: Safari lets go of the selection as the press that made it ends.
        const first = draft === null ? (event.nativeEvent as InputEvent).data : null;
        const typed = first ?? event.target.value;
        if (typed.length > 5) return;
        setDraft(typed);
        const read = WHOLE.test(typed) || (alone && HOUR.test(typed)) ? readTime(typed) : "";
        if (read && read !== time) onChange(read);
      }}
      onFocus={(event) => event.target.select()}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          setDraft(null);
          onStep(event.key === "ArrowUp" ? QUARTER : -QUARTER);
        } else if (event.key === "Enter" && draft !== null && readTime(draft) !== time) {
          // The first Enter settles a time half typed; the next one saves.
          event.preventDefault();
          settle();
        }
      }}
      type="text"
      value={draft ?? time}
    />
  );
}

/**
 * One time of day, or a start and an end, on one track (21 December 2026,
 * Dan). It slides in quarter hours, and each time can still be typed to the
 * minute.
 */
export function TimeSlider({ labels, times, latest, disabled, invalid, onChange }: {
  labels: readonly string[];
  times: readonly string[];
  /** Where the track ends, for a day that isn’t over; midnight otherwise. */
  latest?: number;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (times: string[]) => void;
}) {
  const minutes = times.map(parseMinute);
  // An earlier time typed in lengthens the track, and it stays long: one that
  // changed under her finger would carry the time off with it.
  const [start, setStart] = useState(DAY_START);
  const earliest = Math.min(start, ...minutes.filter(Number.isFinite).map((minute) => Math.floor(minute / 60) * 60));
  if (earliest < start) setStart(earliest);
  const end = latest ?? DAY_END;
  // Midnight ends a day; it never ends one before it began.
  const change = (index: number, time: string) =>
    onChange(times.map((current, at) => at !== index ? current : index && time === "00:00" ? "24:00" : time));
  const set = (index: number, minute: number) => {
    const other = minutes[1 - index];
    const least = index && Number.isFinite(other) ? other + QUARTER : earliest;
    const most = index ? DAY_END : Number.isFinite(other) ? other - QUARTER : latest ?? DAY_END - QUARTER;
    const next = Math.max(least, Math.min(most, minute));
    if (next !== minutes[index]) change(index, minuteLabel(next));
  };
  return (
    <div className="time-slider">
      <span className="time-slider__times">
        {times.map((time, index) => (
          <span key={labels[index]}>
            {index ? <span aria-hidden="true">–</span> : null}
            <TimeField
              alone={times.length === 1}
              disabled={disabled}
              invalid={invalid}
              label={labels[index]}
              onChange={(next) => change(index, next)}
              onStep={(by) => set(index, minutes[index] + by)}
              time={time}
            />
          </span>
        ))}
      </span>
      <Track
        at={minutes.map((minute) => Math.min(1, Math.max(0, (minute - earliest) / (end - earliest))))}
        disabled={disabled}
        onHold={() => () => onChange([...times])}
        onMove={(index, to) => set(index, Math.round((earliest + to * (end - earliest)) / QUARTER) * QUARTER)}
      />
    </div>
  );
}
