"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { minuteLabel, parseMinute } from "@/lib/teacher-calendar";

/** The blob she holds is this wide, so its centre runs between the track's ends. */
const KNOB = 28;
const SMALL_KNOB = 22;

/**
 * A painted track and the one or two blobs on it. A press anywhere takes the
 * nearer blob along; a finger that turns out to be scrolling moves nothing.
 */
function Track({ at, knob = KNOB, disabled, onHold, onMove }: {
  /** Where each blob stands, from 0 to 1; not a number while nothing is chosen, when it waits, faint, halfway. */
  at: number[];
  knob?: number;
  disabled?: boolean;
  /** As a blob is taken: what puts everything back should the page scroll instead. */
  onHold: () => () => void;
  onMove: (blob: number, to: number) => void;
}) {
  const held = useRef<{ blob: number; grip: number; both: boolean; x: number; moved: boolean; undo: () => void } | null>(null);
  const [holding, setHolding] = useState(false);
  const place = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return (event.clientX - box.left - knob / 2) / (box.width - knob);
  };
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const letGo = () => {
    held.current = null;
    setHolding(false);
  };
  return (
    <span
      aria-hidden="true"
      className={`slider__track${holding ? " is-held" : ""}${at.some(Number.isNaN) ? " is-unset" : ""}`}
      onPointerCancel={() => {
        if (held.current?.moved) held.current.undo();
        letGo();
      }}
      onPointerDown={(event) => {
        if (disabled || event.button) return;
        const to = place(event);
        const blob = at.length > 1 && Math.abs(to - at[0]) < Math.abs(to - at[1]) ? 0 : at.length - 1;
        // Taken by its edge, the blob stays where it is under the finger.
        const near = at.map((value) => Math.abs(to - value) * (event.currentTarget.clientWidth - knob) <= knob * 0.75);
        held.current = { blob, grip: near[blob] ? to - at[blob] : 0, both: at.length > 1 && near.every(Boolean), x: event.clientX, moved: false, undo: onHold() };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const hold = held.current;
        if (!hold || (!hold.moved && Math.abs(event.clientX - hold.x) < 3)) return;
        if (!hold.moved) {
          setHolding(true);
          // With both under the finger, a pull to the left takes the start and one to the right the end.
          if (hold.both) {
            const pulled = event.clientX < hold.x ? 0 : 1;
            hold.grip += at[hold.blob] - at[pulled];
            hold.blob = pulled;
          }
        }
        hold.moved = true;
        onMove(hold.blob, clamp(place(event) - hold.grip));
      }}
      onPointerUp={(event) => {
        const hold = held.current;
        if (hold && !hold.moved && !hold.grip) onMove(hold.blob, clamp(place(event)));
        letGo();
      }}
      style={{ "--knob": `${knob}px`, "--from": at.length > 1 ? at[0] : 0, "--to": at[at.length - 1] || 0 } as CSSProperties}
    >
      {at.map((value, index) => <i key={index} style={{ "--at": Number.isNaN(value) ? 0.5 : value } as CSSProperties} />)}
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
const HOUR = 60;
const DAY_START = 6 * HOUR;
const DAY_END = 24 * HOUR;

/** `9`, `930`, `9.30` and `21:15` are all times. Empty while it isn't one. */
function readTime(text: string) {
  const match = /^(\d{1,2})[:.h ]?(\d{2})?$/.exec(text.trim());
  if (!match) return "";
  const minute = Number(match[1]) * 60 + Number(match[2] ?? 0);
  return Number(match[2] ?? 0) < 60 && minute <= DAY_END ? minuteLabel(minute) : "";
}

/** On its way to a time: `1`, `11:`, `113`. */
const PART = /^\d{0,2}[:.h ]?\d{0,2}$/;
/** Typed so far, it can only be this time: `9:30`, `930`, `0930`. */
const WHOLE = /^(\d{1,2}[:.h ]\d{2}|\d{4}|[3-9]\d{2})$/;
/** An hour by itself, on its way to `15:30` or already all she means. */
const HOUR_ALONE = /^([3-9]|[01]\d|2[0-4])$/;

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
        if (!PART.test(typed)) return;
        setDraft(typed);
        const read = WHOLE.test(typed) || (alone && HOUR_ALONE.test(typed)) ? readTime(typed) : "";
        if (read && read !== time) onChange(read);
      }}
      onClick={(event) => {
        // A frame later, as the last thing a press does is put the caret down;
        // by then she may be typing, and what she has typed is never selected.
        const field = event.currentTarget;
        const stood = field.value;
        requestAnimationFrame(() => { if (field.value === stood) field.select(); });
      }}
      onFocus={(event) => event.target.select()}
      placeholder="--:--"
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
export function TimeSlider({ labels, times, latest, nearby = false, disabled, invalid, onChange }: {
  labels: readonly string[];
  times: readonly string[];
  /** Where the track ends, for a day that isn’t over; midnight otherwise. */
  latest?: number;
  /** A short track, only the hours round these times: across a whole day the two blobs of half an hour would be one. */
  nearby?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (times: string[]) => void;
}) {
  const minutes = times.map(parseMinute);
  const known = minutes.filter(Number.isFinite);
  const hour = (minute: number) => Math.floor(minute / HOUR) * HOUR;
  // A time typed beyond the track lengthens it, and it stays long: one that
  // changed under her finger would carry the time off with it.
  const [track, setTrack] = useState(() => nearby
    ? [Math.max(0, hour(known[0]) - HOUR), Math.min(DAY_END, hour(known[known.length - 1]) + 3 * HOUR)]
    : [DAY_START, DAY_END]);
  const earliest = Math.min(track[0], ...known.map(hour));
  const furthest = Math.max(track[1], ...known);
  if (earliest < track[0] || furthest > track[1]) setTrack([earliest, furthest]);
  const end = latest ?? furthest;
  // Midnight ends a day. It never begins one, nor ends one before it began.
  const change = (index: number, time: string) => {
    if (index || time !== "24:00") onChange(times.map((current, at) => at !== index ? current : index && time === "00:00" ? "24:00" : time));
  };
  const set = (index: number, minute: number) => {
    const other = minutes[1 - index];
    const least = index && Number.isFinite(other) ? other + QUARTER : 0;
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
              onStep={(by) => set(index, Number.isFinite(minutes[index]) ? minutes[index] + by : Math.round((earliest + end) / 2 / QUARTER) * QUARTER)}
              time={time}
            />
          </span>
        ))}
      </span>
      <Track
        at={minutes.map((minute) => Math.min(1, Math.max(0, (minute - earliest) / (end - earliest))))}
        disabled={disabled}
        knob={nearby ? SMALL_KNOB : KNOB}
        onHold={() => () => onChange([...times])}
        onMove={(index, to) => set(index, Math.round((earliest + to * (end - earliest)) / QUARTER) * QUARTER)}
      />
    </div>
  );
}
