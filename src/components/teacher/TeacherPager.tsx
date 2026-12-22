"use client";

import type { RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dateLabel } from "@/lib/teacher-calendar";

/**
 * A month the pager turns, named in full; on a phone the visible name is
 * short (`Sept 2026`), so the heading and the pager share one row rather
 * than the arrows dropping onto a line of their own. The full name is still
 * what is read aloud.
 */
export function MonthLabel({ month }: { month: string }) {
  return <>
    <span className="teacher-month-label">{dateLabel(month, { month: "long", year: "numeric" })}</span>
    <span className="teacher-month-label--short" aria-hidden="true">{dateLabel(month, { month: "short" })}<span> {month.slice(0, 4)}</span></span>
  </>;
}

/**
 * The one pager on Inês's pages (14 October 2026, Dan: "there feels
 * inconsistencies here"): the Timetable's week and the Receipts month
 * turn the same way. The arrows never move. `This week` /
 * `This month` shows to their left only once she has turned away from the
 * current one, because the heading already says where she is. Its place is
 * held while it is out of sight (hidden, not removed), so on a narrow screen
 * the heading and pager lay out the same either way and nothing shifts.
 */
export function TeacherPager({ unit, away, headingRef, onCurrent, onNext, onPrevious, disabled, hideNext, hidePrevious, nextDisabled, previousDisabled }: {
  unit: "week" | "month";
  /** Away from the current week or month: only then is there a way back. */
  away: boolean;
  /** The heading that names the period. The way back disappears when used, so focus moves here. */
  headingRef: RefObject<HTMLElement | null>;
  onCurrent: () => void;
  onNext: () => void;
  onPrevious: () => void;
  /** Temporarily busy (keeps arrows visible while a form submits). */
  disabled?: boolean;
  /** At a boundary where moving further is impossible: hide the unpressable arrow. */
  hideNext?: boolean;
  hidePrevious?: boolean;
  nextDisabled?: boolean;
  previousDisabled?: boolean;
}) {
  const showPrevious = !(hidePrevious ?? previousDisabled);
  const showNext = !(hideNext ?? nextDisabled);
  return (
    <div className="teacher-pager">
      <button
        className={`teacher-quiet teacher-pager-current${away ? "" : " is-idle"}`}
        disabled={!away || disabled}
        onClick={() => {
          headingRef.current?.focus({ preventScroll: true });
          onCurrent();
        }}
        type="button"
      >
        This {unit}
      </button>
      {showPrevious ? (
        <button className="teacher-icon-button" aria-label={`Previous ${unit}`} disabled={disabled} onClick={onPrevious} type="button"><ChevronLeft size={19} aria-hidden="true" /></button>
      ) : null}
      {showNext ? (
        <button className="teacher-icon-button" aria-label={`Next ${unit}`} disabled={disabled} onClick={onNext} type="button"><ChevronRight size={19} aria-hidden="true" /></button>
      ) : null}
    </div>
  );
}
