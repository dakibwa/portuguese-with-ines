"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Search, UserPlus, X } from "lucide-react";
import { type AdminStudent } from "@/lib/admin-api";
import { AccountAvatar } from "@/components/AccountAvatar";
import { defaultStudentMark } from "@/lib/student-marks";
import { LessonForm } from "@/components/teacher/LessonForm";
import { NewStudentForm } from "@/components/teacher/NewStudentForm";
import { restoreDialogFocus } from "@/lib/dialog-focus";
import { lockPageScroll } from "@/lib/scroll-lock";
import { useDialogBackdrop } from "@/lib/dialog-backdrop";
import { dateLabel, minuteLabel, taughtGlanceLabel } from "@/lib/teacher-calendar";

/**
 * In-place quick-add dialog right on Timetable: clicking an open slot lets Inês
 * pick (or create) a student and book the lesson without leaving Timetable.
 */
export function QuickAddLesson({
  token,
  date,
  minute,
  known,
  onCreated,
  onStudentAdded,
  onRefreshStudents,
  onClose,
}: {
  token: string;
  date: string;
  minute: number;
  known: AdminStudent[];
  onCreated: (student: AdminStudent, message: string) => void;
  onStudentAdded: (student: AdminStudent) => void;
  onRefreshStudents: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"pick" | "new" | "lesson">(known.length ? "pick" : "new");
  const [selected, setSelected] = useState<AdminStudent | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const backdropHandlers = useDialogBackdrop(() => {
    if (!busy) onClose();
  });

  useLayoutEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = lockPageScroll();
    const dialog = dialogRef.current;
    dialog?.showModal();
    if (step === "pick") searchRef.current?.focus({ preventScroll: true });
    return () => {
      dialog?.close();
      releaseScroll();
      restoreDialogFocus(previous);
    };
    // Only run showModal/close once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const sorted = [...known].sort((a, b) => {
      const aDormant = a.dormant ? 1 : 0;
      const bDormant = b.dormant ? 1 : 0;
      if (aDormant !== bDormant) return aDormant - bDormant;
      return a.name.localeCompare(b.name);
    });
    if (!needle) return sorted;
    return sorted.filter(
      (student) =>
        student.name.toLocaleLowerCase().includes(needle) ||
        student.email.toLocaleLowerCase().includes(needle) ||
        student.phone.toLocaleLowerCase().includes(needle),
    );
  }, [known, query]);

  const time = minuteLabel(minute);
  const slotHeading = `${dateLabel(date, { weekday: "short", day: "numeric", month: "short" })} · ${time}`;

  return (
    <dialog
      aria-labelledby="teacher-quick-add-title"
      className="teacher-lesson-dialog teacher-quick-add"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      ref={dialogRef}
      {...backdropHandlers}
    >
      <button
        aria-label="Close new lesson"
        className="teacher-dialog-close"
        disabled={busy}
        onClick={onClose}
        type="button"
      >
        <X size={20} aria-hidden="true" />
      </button>
      <div className="teacher-quick-add__head">
        <h2 id="teacher-quick-add-title">
          {step === "new" ? "Add a student" : "New lesson"}
        </h2>
        {step === "lesson" ? null : <p className="teacher-quick-add__slot">{slotHeading}</p>}
      </div>

      {step === "pick" ? (
        <div className="teacher-quick-add__pick">
          <div className="teacher-quick-add__toolbar">
            <label className="teacher-search teacher-quick-add__search">
              <Search size={16} aria-hidden="true" />
              <input
                aria-label="Find a student"
                autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a student…"
                ref={searchRef}
                type="search"
                value={query}
              />
            </label>
            <button
              className="teacher-quiet"
              disabled={busy}
              onClick={() => setStep("new")}
              type="button"
            >
              <UserPlus size={15} aria-hidden="true" />
              New student
            </button>
          </div>
          {matches.length ? (
            <ul className="teacher-picker__list teacher-quick-add__list" aria-label="Choose a student">
              {matches.map((student) => {
                const taught = taughtGlanceLabel(student.lessonsTaught, student.minutesTaught);
                return (
                  <li key={student.id}>
                    <button
                      className="teacher-picker__choice"
                      disabled={busy}
                      onClick={() => {
                        setSelected(student);
                        setStep("lesson");
                      }}
                      type="button"
                    >
                      <AccountAvatar mark={student.mark || defaultStudentMark(student.id)} name={student.name} />
                      <span className="teacher-picker__who">
                        <strong>{student.name}</strong>
                        <span>
                          {taught || student.email || "No email yet"}
                          {student.dormant ? " · Dormant" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="teacher-empty-week">No student matches “{query.trim()}”.</p>
          )}
        </div>
      ) : step === "new" ? (
        <NewStudentForm
          cancelLabel={known.length ? "Back to students" : "Cancel"}
          onAdded={(student) => {
            onStudentAdded(student);
            setSelected(student);
            setStep("lesson");
          }}
          onBusy={setBusy}
          onCancel={() => (known.length ? setStep("pick") : onClose())}
          token={token}
        />
      ) : selected ? (
        <div className="teacher-quick-add__lesson">
          <div className="teacher-quick-add__selected">
            <span className="teacher-quick-add__student">
              <AccountAvatar mark={selected.mark || defaultStudentMark(selected.id)} name={selected.name} />
              <strong>{selected.name}</strong>
            </span>
            <button
              className="teacher-quiet"
              disabled={busy}
              onClick={() => setStep("pick")}
              type="button"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Change student
            </button>
          </div>
          <LessonForm
            date={date}
            idPrefix="teacher-quick-add"
            key={`${selected.id}-${date}-${time}`}
            onBusy={setBusy}
            onCreated={(line) => onCreated(selected, line)}
            onRefresh={onRefreshStudents}
            student={selected}
            time={time}
            token={token}
          />
        </div>
      ) : null}
    </dialog>
  );
}
