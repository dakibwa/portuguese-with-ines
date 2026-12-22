"use client";

import { LESSON_AREA } from "@/lib/tutor";
import { ChevronRight, Globe, UserRound } from "lucide-react";
import { type AdminBooking } from "@/lib/admin-api";
import { formatSlotTime } from "@/lib/booking-api";
import { meetingHref } from "@/components/MeetingLink";
import { AssetMark } from "@/components/BrandMarks";
import { GoogleMeetLogo } from "@/components/GoogleMeetLogo";
import { defaultStudentMark, studentMark } from "@/lib/student-marks";
import { dateKey, dateLabel, shiftDate, shownAsAdded } from "@/lib/teacher-calendar";

/**
 * Her next lesson, or the one happening now, at the top of her schedule with
 * its call one press away (12 October 2026, at Dan's request: joining the
 * next call was the thing she did most, and it meant finding it on the week).
 * Nothing shows when nothing is booked ahead.
 */
export function NextLesson({
  bookings,
  now,
  onOpen,
  onOpenStudent,
}: {
  bookings: AdminBooking[];
  now: Date;
  onOpen: (booking: AdminBooking) => void;
  onOpenStudent?: (studentId: string) => void;
}) {
  const ahead = bookings
    .filter((booking) => booking.status === "confirmed" && Date.parse(booking.ends_at) > now.getTime())
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const next = ahead[0];
  if (!next) return null;
  const live = Date.parse(next.starts_at) <= now.getTime();
  const today = dateKey(now);
  const day = dateKey(new Date(next.starts_at));
  const when =
    day === today
      ? "Today"
      : day === shiftDate(today, 1)
        ? "Tomorrow"
        : dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
  const later = ahead.slice(1).filter((booking) => dateKey(new Date(booking.starts_at)) === today);
  const laterToday = later.length;
  const meet = meetingHref({ meetingUrl: next.meeting_url, location: next.location, status: next.status });
  const porto = next.location === "porto";
  const mark = next.student_id ? studentMark(next.student_mark || defaultStudentMark(next.student_id)) : null;

  return (
    <>
    <section className="teacher-next" aria-labelledby="teacher-next-title">
      {/* Their own splat, as at the head of the lesson itself. */}
      {mark ? <AssetMark asset={mark.src} className="teacher-next__mark" /> : null}
      <div className="teacher-next__text">
        <h2 className="teacher-eyebrow" id="teacher-next-title">
          {live ? "Happening now" : "Next lesson"}
          {laterToday ? <span className="teacher-next__more"> · {laterToday} more today</span> : null}
          {shownAsAdded(next) ? <span className="teacher-next__added">Added by you</span> : null}
        </h2>
        <div className="teacher-next__row">
          {onOpenStudent && next.student_id ? (
            <button
              className="teacher-next__student"
              onClick={() => onOpenStudent(next.student_id!)}
              title={`Open ${next.student_name} in Students`}
              type="button"
            >
              <strong>{next.student_name}</strong>
            </button>
          ) : null}
          <button className="teacher-next__lesson" data-homework-exit type="button" onClick={() => onOpen(next)}>
            {!(onOpenStudent && next.student_id) ? <strong>{next.student_name}</strong> : null}
            {/* Happening now says when already; its times are enough. */}
            <span>
              {live ? null : `${when}, `}<span className="teacher-lesson-clock">{formatSlotTime(next.starts_at)}–{formatSlotTime(next.ends_at)}</span>
            </span>
            <span className="teacher-next__place">
              {porto ? (
                <UserRound size={14} strokeWidth={2.4} aria-hidden="true" />
              ) : (
                <Globe size={14} strokeWidth={2.4} aria-hidden="true" />
              )}
              {porto ? LESSON_AREA : "Online"}
            </span>
          </button>
        </div>
      </div>
      {meet ? (
        <a
          className="teacher-next__join"
          href={meet}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Join Meet with ${next.student_name}`}
        >
          <span className="teacher-next__logo">
            <GoogleMeetLogo />
          </span>
          Join Meet
        </a>
      ) : !porto ? (
        <span className="teacher-next__waiting">Meet link on its way</span>
      ) : null}
    </section>
    {laterToday > 0 && <section className="teacher-agenda" aria-label="Later today">
      <div className="teacher-agenda__heading">
        <h3 className="teacher-eyebrow">Later today</h3>
        <a href="#teacher-week-title" className="teacher-quiet">See timetable</a>
      </div>
      {later.map((lesson) => <button className="profile-line" type="button" key={lesson.id} onClick={() => onOpen(lesson)}>
        <strong>{formatSlotTime(lesson.starts_at)}</strong>
        <span>{lesson.student_name}<small>{lesson.location === "porto" ? LESSON_AREA : "Online"} · {Math.round((Date.parse(lesson.ends_at) - Date.parse(lesson.starts_at)) / 60000)} mins</small></span>
        <ChevronRight size={17} aria-hidden />
      </button>)}
    </section>}
    </>
  );
}
