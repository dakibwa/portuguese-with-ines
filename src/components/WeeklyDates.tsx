import { memo, useId, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import type { MyBooking } from "@/lib/auth-api";
import {
  addDaysToKey, dateKeyIn, formatLongDate, formatPriceCents, formatShortDay, formatSlotTime,
  portoDateKey, portoTimeToUtc, timeZoneName
} from "@/lib/booking-api";
import { BOOKING_TIME_ZONE } from "@/lib/config";
import { IN_PERSON, TUTOR_NAME } from "@/lib/tutor";

// A short run fits in place. Longer ones keep the first four dates in view.
function DateList({ label, heading, clock, children, compact = false }: {
  label: string;
  heading: string;
  clock?: string;
  children: ReactNode[];
  compact?: boolean;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="weekly-dates">
      <div className="weekly-dates__head">
        <strong>{heading}{clock ? <><br /><small>{clock}</small></> : null}</strong>
        {children.length > 4 ? (
          <button
            aria-controls={id}
            aria-expanded={expanded}
            className="teacher-quiet"
            onClick={() => setExpanded(!expanded)}
            type="button"
          >
            {expanded ? "Show fewer" : `Show all ${children.length} dates`}
          </button>
        ) : null}
      </div>
      <ol aria-label={label} className={compact ? "weekly-dates__times" : "weekly-dates__changes"} id={id} role="list">
        {expanded ? children : children.slice(0, 4)}
      </ol>
    </div>
  );
}

function When({ start, zone, timeOnly, nameZone }: {
  start: string; zone: string; timeOnly?: boolean; nameZone?: boolean;
}) {
  const time = formatSlotTime(start, zone);
  return (
    <time dateTime={start}>
      <span className="visually-hidden">{formatLongDate(start, zone)}, {time}</span>
      <span aria-hidden="true">{timeOnly ? null : `${formatShortDay(start, zone)} `}<b>{time}</b></span>
      {nameZone ? <small>{timeZoneName(zone)}</small> : null}
    </time>
  );
}

export const WeeklyDates = memo(function WeeklyDates({ starts, zone, skipped = [], booked = false, ongoing }: {
  starts: string[]; zone: string; skipped?: string[]; booked?: boolean; ongoing: boolean;
}) {
  const count = `${starts.length} ${starts.length === 1 ? "lesson" : "lessons"}`;
  // A week that can't be had may be past the first four dates, so it is said here.
  const missed = skipped.length ? `, ${skipped.length} ${skipped.length === 1 ? "date" : "dates"} not free` : "";
  return (
    <DateList
      compact
      heading={`${count}${booked ? " booked" : ""}${ongoing ? " so far" : ""}${missed}`}
      clock={timeZoneName(zone)}
      label={`Lesson dates, ${timeZoneName(zone)}`}
    >
      {[...starts, ...skipped].sort().map((start) => skipped.includes(start)
        ? <li className="booking-skipped" key={start}><span>{formatShortDay(start, zone)}</span><b>Not included</b></li>
        : <li key={start}><When start={start} zone={zone} /></li>)}
    </DateList>
  );
});

// Mirror handleRescheduleSeries. Count the nearest Porto week from the
// first moving lesson, keeping gaps and separating individually moved dates.
// Only the Worker can check all those times and commit the change.
export function proposedStarts(lessons: MyBooking[], start: string) {
  const dates = new Map<MyBooking, string>();
  if (!start || !lessons.length) return dates;
  const anchor = Date.parse(portoDateKey(new Date(lessons[0].startAt)));
  const target = portoDateKey(new Date(start));
  const time = formatSlotTime(start);
  let week = -1;
  for (const lesson of lessons) {
    const day = Date.parse(portoDateKey(new Date(lesson.startAt)));
    week = Math.max(week + 1, Math.round((day - anchor) / (7 * 86400000)));
    try {
      dates.set(lesson, portoTimeToUtc(addDaysToKey(target, week * 7), time));
    } catch {
      // The selected wall time does not exist on a spring clock-change day.
      return null;
    }
  }
  return dates;
}

function To() {
  return <><ArrowRight aria-hidden="true" size={15} /><span className="visually-hidden"> to </span></>;
}

type Move = {
  dates: Map<MyBooking, string>;
  location: MyBooking["location"];
  typeId: string;
  minutes: number;
  price: number;
};

export function WeeklyChanges({ lessons, kept, uncertain, studentZone, noticeHours, move, stopping = false }: {
  lessons: MyBooking[];
  kept: Set<MyBooking>;
  uncertain: Set<MyBooking>;
  studentZone: string;
  noticeHours: number;
  move?: Move;
  stopping?: boolean;
}) {
  const zoneOf = (location: MyBooking["location"]) => location === "porto" ? BOOKING_TIME_ZONE : studentZone;
  const zone = zoneOf(move?.location ?? lessons[0].location);
  const mixed = lessons.some(lesson => zoneOf(lesson.location) !== zone);
  const rows = lessons.map(lesson => {
    const from = zoneOf(lesson.location);
    const start = move?.dates.get(lesson);
    const timeChanges = start && Date.parse(start) !== Date.parse(lesson.startAt);
    const lengthChanges = move && !kept.has(lesson) && lesson.lessonType.id !== move.typeId;
    const placeChanges = move && !kept.has(lesson) && move.location !== lesson.location;
    const stays = stopping || kept.has(lesson) || Boolean(move && !timeChanges && !lengthChanges && !placeChanges);
    const price = lengthChanges ? move.price : lesson.lessonType.priceCents;
    const paid = lesson.paidByHand ? "Direct" : lesson.paymentStatus === "paid" ? "Card" : "";
    const priceLabel = paid && (move || stays) ? "Paid" : paid;
    return {
      stays,
      line: (
        <li key={lesson.reference}>
          <div className="weekly-dates__when">
            <When start={lesson.startAt} zone={from} nameZone={mixed} />
            {start && (timeChanges || from !== zone) ? (
              <span>
                <To />
                <When start={start} zone={zone} nameZone={mixed}
                  timeOnly={dateKeyIn(new Date(start), zone) === dateKeyIn(new Date(lesson.startAt), from)} />
              </span>
            ) : null}
            {lengthChanges ? <span>{lesson.lessonType.durationMinutes} <To /> {move.minutes} mins</span> : null}
            {placeChanges ? <span>{move.location === "porto" ? IN_PERSON : "Online"}</span> : null}
          </div>
          <div className="weekly-dates__result">
            {move || stays || paid ? (
              <span>{priceLabel ? `${priceLabel} ` : ""}{formatPriceCents(price)}</span>
            ) : null}
            {stays ? <strong>{!stopping && uncertain.has(lesson) ? "May stay" : "Stays"}</strong>
              : !move ? <strong className="weekly-dates__cancel">Cancel</strong> : null}
          </div>
        </li>
      )
    };
  });
  const changing = rows.filter(row => !row.stays).length;
  const staying = rows.length - changing;
  const estimate = !stopping && uncertain.size > 0;
  const summary = [
    estimate && (move ? "Proposed dates" : "Upcoming lessons"),
    !estimate && changing && `${changing} to ${move ? "change" : "cancel"}`,
    !estimate && staying && `${staying} ${staying === 1 ? "stays" : "stay"}${stopping ? " booked" : ""}`
  ].filter(Boolean).join(" · ");
  return (
    <>
      <DateList heading={summary} clock={!move && !mixed ? timeZoneName(zone) : undefined} label={move ? "Proposed lesson changes" : stopping ? "Lessons to keep" : "Lessons to cancel or keep"}>
        {rows.map(row => row.line)}
      </DateList>
      {stopping ? <p role="status">Keeping your booked lessons and stopping new weeks.</p> : kept.size || !move ? (
        <ul className="booking-payment-facts">
          {estimate ? <li>Your original terms decide whether dates marked “May stay” {move ? "move too. Later dates could shift." : "are cancelled too."}</li>
          : [...kept].some(lesson => lesson.paymentStatus !== "processing") ?
            <li>Lessons within {noticeHours} hours stay booked</li> : null}
          {[...kept].some(lesson => lesson.paymentStatus === "processing") ?
            <li>Lessons with a payment going through stay booked</li> : null}
          {!move ? <li>No new weeks will be added</li> : null}
          {!move && lessons.some(lesson => (!kept.has(lesson) || uncertain.has(lesson)) && lesson.paymentStatus === "paid" && !lesson.paidByHand) ?
            <li>Card refunds go back to the same card</li> : null}
          {!move && lessons.some(lesson => !kept.has(lesson) && lesson.paidByHand) ?
            <li>{TUTOR_NAME} handles refunds for direct payments</li> : null}
        </ul>
      ) : null}
    </>
  );
}
