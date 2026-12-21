"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Mail, Pause, Repeat, UserPlus } from "lucide-react";
import { AccountAvatar } from "@/components/AccountMenu";
import { DefaultComeBackEmail } from "@/components/teacher/DormantEmail";
import { NeedsYou } from "@/components/teacher/NeedsYou";
import { StudentSetupRow, type StudentRowSelection } from "@/components/teacher/StudentSetupRow";
import type { AdminStudent } from "@/lib/admin-api";
import { formatMoneyCents, formatShortDay } from "@/lib/booking-api";
import { defaultStudentMark } from "@/lib/student-marks";
import { HOMEWORK } from "@/lib/tutor";
import { taughtGlanceLabel, type StudentWorkspaceRow, type studentWorkspace } from "@/lib/teacher-calendar";

export type StudentOpenRequest = StudentRowSelection & { key: number };

type StudentFilter = "all" | "active" | "weekly" | "attention" | "dormant";

function needsAttention(row: StudentWorkspaceRow) {
  return (
    row.items.length > 0 ||
    (HOMEWORK && Boolean(row.student.homeworkToReview?.length)) ||
    row.progress.stage === "todo" ||
    row.progress.openLessons > 0
  );
}

function rowStageHint(row: StudentWorkspaceRow) {
  const item = row.items[0];
  if (item?.kind === "declined") return "Card declined";
  if (item?.kind === "payment") return "Check payment";
  if (item && "booking" in item) {
    const what = item.kind === "first" ? "First lesson" : item.kind === "cancelled" ? "Cancelled" : "Lesson moved";
    return `${what} · ${formatShortDay(item.booking.starts_at)}`;
  }
  if (HOMEWORK && row.student.homeworkToReview?.length) return "Homework to review";
  if (row.student.dormant) return "Dormant";
  if (row.progress.openCents) return `${formatMoneyCents(row.progress.openCents)} open`;
  if (row.progress.stage === "todo") {
    return row.progress.next === "pay"
      ? "Ask to pay"
      : row.progress.next === "card"
        ? "Ask for card"
        : "Invite to send";
  }
  if (row.progress.stage === "waiting") return "Link sent";
  return "All set";
}

/** One list at every width. On a phone, the profile replaces the list. */
export function StudentList({
  active = true,
  token,
  students,
  workspace,
  error,
  sending,
  request,
  onAddStudent,
  onStudentsChanged,
  onStudentDeleted,
  onWelcome,
  onMeet,
  onDismiss,
  onWaive,
  waivingId = "",
  onRetry,
}: {
  active?: boolean;
  token: string;
  students: AdminStudent[] | null;
  workspace: ReturnType<typeof studentWorkspace>;
  error: string;
  sending: string;
  request: StudentOpenRequest | null;
  onAddStudent: () => void;
  onStudentsChanged: (student?: AdminStudent) => void;
  onStudentDeleted?: (studentId: string, studentName: string) => void;
  /** Resolves true once their email has gone. */
  onWelcome: (student: AdminStudent, again?: boolean) => Promise<boolean> | void;
  onMeet: () => void;
  onDismiss: (key: string) => void;
  onWaive?: (bookingId: string, part: "lesson" | "fee") => void;
  waivingId?: string;
  onRetry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [requestedFilter, setFilter] = useState<StudentFilter>("all");
  const filter = requestedFilter === "dormant" && !workspace.dormant.length ? "all" : requestedFilter;
  const [choosing, setChoosing] = useState(false);
  const chooser = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState<StudentRowSelection | null>(null);
  const [isDesktopSplit, setIsDesktopSplit] = useState(false);
  const explicitlyClosed = useRef(false);
  const [busyStudent, setBusyStudent] = useState("");
  const [editingDefault, setEditingDefault] = useState(false);
  const [defaultSaved, setDefaultSaved] = useState(false);
  // Any come-back email open and untouched follows a default she saves.
  const [defaultVersion, setDefaultVersion] = useState(0);
  // What was just done to each student, kept here across selections.
  const [notices, setNotices] = useState<Record<string, string>>({});
  // Whose row takes focus once their card closes on phone.
  const focusBack = useRef("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 960px)");
    const sync = () => setIsDesktopSplit(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!request) return;
    explicitlyClosed.current = false;
    setQuery("");
    setFilter("all");
    setExpanded(request);
  }, [request]);

  const allRows = useMemo<StudentWorkspaceRow[]>(
    () => [
      ...workspace.sections.needs,
      ...workspace.sections.todo,
      ...workspace.sections.waiting,
      ...workspace.sections.set,
      ...workspace.dormant,
    ],
    [workspace],
  );

  const counts = useMemo(
    () => ({
      all: allRows.length,
      active: allRows.filter((row) => !row.student.dormant).length,
      weekly: allRows.filter((row) => !row.student.dormant && (Boolean(row.student.weekly) || Boolean(row.student.pausedWeekly))).length,
      attention: allRows.filter((row) => !row.student.dormant && needsAttention(row)).length,
      dormant: workspace.dormant.length,
    }),
    [allRows, workspace.dormant.length],
  );

  const term = query.trim().toLowerCase();
  const filteredRows = useMemo(
    () =>
      allRows.filter((row) => {
        if (filter === "active" && row.student.dormant) return false;
        if (filter === "weekly" && (row.student.dormant || (!row.student.weekly && !row.student.pausedWeekly))) return false;
        if (filter === "attention" && (row.student.dormant || !needsAttention(row))) return false;
        if (filter === "dormant" && !row.student.dormant) return false;
        if (!term) return true;
        return (
          row.student.name.toLowerCase().includes(term) ||
          row.student.email.toLowerCase().includes(term) ||
          row.student.phone.toLowerCase().includes(term)
        );
      }),
    [allRows, filter, term],
  );

  // On desktop master-detail, auto-open the first visible student once the
  // Students tab is actually visible, unless Inês explicitly closed the card.
  // silentFocus keeps keyboard focus on the tab strip / search bar.
  useEffect(() => {
    if (!active || !isDesktopSplit || explicitlyClosed.current || expanded || !filteredRows.length) return;
    // A receipt or a timetable link can queue its selection in this same render.
    setExpanded(current => current ?? { studentId: filteredRows[0].student.id, panel: "history", silentFocus: true });
  }, [active, isDesktopSplit, expanded, filteredRows]);

  const openId = expanded?.studentId ?? "";
  const openRow = openId ? allRows.find((row) => row.student.id === openId) : undefined;
  const dormantCount = counts.dormant;

  // Closed on phone, return focus to that student's card.
  useEffect(() => {
    if (expanded || busyStudent || !focusBack.current) return;
    const id = focusBack.current;
    focusBack.current = "";
    const target = Array.from(document.querySelectorAll<HTMLElement>("[data-student-id]"))
      .find((card) => card.dataset.studentId === id)
      ?.querySelector<HTMLElement>(".teacher-setup__profile, .teacher-master-row__button");
    (target ?? search.current)?.focus({ preventScroll: true });
    if (!isDesktopSplit) target?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [expanded, busyStudent, isDesktopSplit]);

  const noticeProps = {
    onMeet,
    onDismiss,
    onWaive,
    waivingId,
    onStudent: (student: AdminStudent, panel: "lessons" | "history" = "lessons", lessonId?: string) => {
      if (!busyStudent) {
        explicitlyClosed.current = false;
        setExpanded({ studentId: student.id, panel, lessonToOpen: lessonId ? { id: lessonId } : undefined });
      }
    },
  };

  const renderFullCard = ({ student, progress, items }: StudentWorkspaceRow) => {
    const selected = expanded?.studentId === student.id ? expanded : null;
    return (
      <StudentSetupRow
        key={student.id}
        compact={!isDesktopSplit}
        lessonToOpen={selected?.lessonToOpen}
        attention={items.length ? <NeedsYou {...noticeProps} embedded items={items} /> : null}
        locked={Boolean(busyStudent)}
        onBusy={(busy) => setBusyStudent(busy ? student.id : "")}
        onChanged={onStudentsChanged}
        onDeleted={(id, name) => {
          explicitlyClosed.current = false;
          setExpanded(null);
          onStudentDeleted?.(id, name);
        }}
        notice={notices[student.id] ?? ""}
        onNotice={(message) =>
          setNotices((current) =>
            current[student.id] === message || (!message && !current[student.id])
              ? current
              : { ...current, [student.id]: message },
          )
        }
        onSelect={(panel) => {
          if (!panel) {
            focusBack.current = student.id;
            // On desktop master-detail, closing a sub-panel (Add lesson / Invite / Come-back)
            // returns smoothly to the student's profile card; closing from profile closes the pane.
            if (isDesktopSplit && selected?.panel && selected.panel !== "history") {
              setExpanded({ studentId: student.id, panel: "history" });
              return;
            }
            explicitlyClosed.current = true;
            setExpanded(null);
            return;
          }
          explicitlyClosed.current = false;
          setExpanded({ ...selected, studentId: student.id, panel, lessonToOpen: undefined, homeworkId: undefined, openDetails: false, silentFocus: false });
        }}
        onHomework={(homeworkId) => {
          explicitlyClosed.current = false;
          setExpanded((current) => ({
            studentId: student.id,
            panel: "history",
            homeworkId,
            homeworkRequestKey: (current?.homeworkRequestKey ?? 0) + 1,
          }));
        }}
        onWelcome={onWelcome}
        sending={sending}
        student={student}
        progress={progress}
        step={selected?.panel ?? null}
        date={selected?.date}
        time={selected?.time}
        homeworkId={selected?.homeworkId}
        homeworkRequestKey={selected?.homeworkRequestKey}
        openDetails={selected?.openDetails}
        silentFocus={Boolean(selected?.silentFocus) || !active}
        comeBackDefaultVersion={defaultVersion}
        token={token}
      />
    );
  };

  const { done, total } = workspace.allSet;
  const filterChips: { key: StudentFilter; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "active", label: "Active", count: counts.active },
    { key: "weekly", label: "Weekly", count: counts.weekly },
    { key: "attention", label: "Needs attention", count: counts.attention },
    ...(dormantCount ? [{ key: "dormant" as const, label: "Dormant", count: dormantCount }] : []),
  ];

  // On phone (< 960px), opening a student hides the list chrome to keep the screen calm.
  const hideChromeOnMobile = !isDesktopSplit && Boolean(openRow);
  const chosen = filterChips.find(chip => chip.key === filter) ?? filterChips[0];

  const list = !hideChromeOnMobile && (
    <ul className="teacher-students-master__list" aria-label="Students">
      {filteredRows.map((entry) => {
        const { student } = entry;
        const isSelected = openRow?.student.id === student.id;
        const taught = taughtGlanceLabel(student.lessonsTaught, student.minutesTaught);
        const hasFlag = needsAttention(entry);
        const stageLabel = rowStageHint(entry);
        return (
          <li
            className={`teacher-master-row${isSelected ? " is-selected" : ""}${student.dormant ? " is-dormant" : ""}`}
            data-student-id={student.id}
            key={student.id}
          >
            <button
              aria-label={isDesktopSplit ? undefined : `Open ${student.name}’s profile`}
              aria-describedby={`student-glance-${student.id}`}
              aria-current={isSelected ? "true" : undefined}
              className="teacher-master-row__button"
              disabled={Boolean(busyStudent)}
              onClick={() => {
                explicitlyClosed.current = false;
                setExpanded({ studentId: student.id, panel: "history" });
              }}
              type="button"
            >
              <AccountAvatar mark={student.mark || defaultStudentMark(student.id)} name={student.name} />
              <span className="teacher-master-row__text">
                <span className="teacher-master-row__top">
                  <strong>{student.name}</strong>
                  {hasFlag ? <span className="teacher-master-row__dot" aria-label="Needs attention" /> : null}
                </span>
                <span className="teacher-master-row__meta" id={`student-glance-${student.id}`}>
                  <span className={hasFlag && !isDesktopSplit ? "needs-attention" : undefined}>
                    {taught && (isDesktopSplit || (!hasFlag && entry.progress.stage !== "waiting")) ? taught : stageLabel}
                  </span>
                  {student.weekly ? (
                    <span className="teacher-master-row__tag">
                      <Repeat size={11} strokeWidth={2.4} aria-hidden="true" />
                      Weekly
                    </span>
                  ) : student.pausedWeekly ? (
                    <span className="teacher-master-row__tag">
                      <Pause size={11} strokeWidth={2.4} aria-hidden="true" />
                      Paused
                    </span>
                  ) : student.dormant && taught ? (
                    <span className="teacher-master-row__tag">Dormant</span>
                  ) : null}
                </span>
              </span>
              {!isDesktopSplit && <ChevronRight size={17} aria-hidden />}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section className="teacher-students" aria-labelledby="teacher-students-title">
      <h2 className="visually-hidden" id="teacher-students-title">Students</h2>

      {hideChromeOnMobile ? null : (
        <>
          <div className="teacher-students__bar">
            <label className="teacher-students__search">
              <span className="visually-hidden">Find a student</span>
              <input
                data-homework-exit
                disabled={Boolean(busyStudent)}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a student"
                ref={search}
                type="search"
                value={query}
              />
            </label>
            <button
              className="button button--coral button--compact"
              aria-label="Add a student"
              disabled={Boolean(busyStudent)}
              onClick={onAddStudent}
              type="button"
            >
              <UserPlus size={16} aria-hidden="true" />
              <span className="teacher-students__add-full" aria-hidden="true">Add a student</span>
              <span className="teacher-students__add-short" aria-hidden="true">Add</span>
            </button>
            {filter === "dormant" && dormantCount && !editingDefault ? (
              <button
                className="teacher-quiet teacher-dormant-default-btn"
                disabled={Boolean(busyStudent)}
                onClick={() => {
                  setDefaultSaved(false);
                  setEditingDefault(true);
                }}
                type="button"
              >
                <Mail size={14} aria-hidden="true" />
                Default come-back email
              </button>
            ) : null}
          </div>

          {students?.length ? (
            <div className="teacher-students__controls"
              onKeyDown={event => {
                if (choosing && event.key === "Escape") {
                  setChoosing(false);
                  chooser.current?.focus();
                }
              }}
              onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setChoosing(false);
              }}>
              <button className="teacher-students__filter" type="button" ref={chooser} aria-expanded={choosing}
                aria-controls="student-filters" disabled={Boolean(busyStudent)} onClick={() => setChoosing(!choosing)}>
                <span>{chosen.key === "attention" ? "To check" : chosen.label} · {chosen.count}</span>
                <ChevronDown size={16} aria-hidden />
              </button>
              <div id="student-filters" className="teacher-filter-chips" role="group" aria-label="Filter students">
                {filterChips.map((chip) => (
                  <button
                    aria-pressed={filter === chip.key}
                    className={`teacher-filter-chip${filter === chip.key ? " is-active" : ""}`}
                    disabled={Boolean(busyStudent)}
                    key={chip.key}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => {
                      setFilter(chip.key);
                      setChoosing(false);
                      chooser.current?.focus({ preventScroll: true });
                    }}
                    type="button"
                  >
                    <span>{chip.label}</span>
                    <span className="teacher-filter-chip__count">{chip.count}</span>
                  </button>
                ))}
              </div>
              {total ? (
                <div className="teacher-students__progress">
                  <p>
                    <strong>{done} of {total}</strong><span> {total === 1 ? "student" : "students"}</span> set up
                  </p>
                  <span className="teacher-students__meter" aria-hidden="true">
                    <i style={{ width: `${Math.round((done / total) * 100)}%` }} />
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {editingDefault ? (
            <DefaultComeBackEmail
              token={token}
              onSaved={() => {
                setEditingDefault(false);
                setDefaultSaved(true);
                setDefaultVersion((value) => value + 1);
              }}
              onClose={() => setEditingDefault(false)}
            />
          ) : null}
          {defaultSaved ? (
            <p className="teacher-inline-success" role="status">
              <Check size={15} aria-hidden="true" />
              Saved. Each come-back email now starts from it.
            </p>
          ) : null}

          <NeedsYou {...noticeProps} heading="Check first" items={workspace.general} />
        </>
      )}

      {error ? (
        <div className="teacher-inline-error" role="alert">
          <p>{error}</p>
          <button className="button button--outline button--small" onClick={onRetry} type="button">
            Try again
          </button>
        </div>
      ) : null}

      {!students && !error ? <p role="status">Loading your students…</p> : null}
      {students && !students.length ? (
        <p>No students yet. Press Add a student to set up your first.</p>
      ) : !isDesktopSplit && students && !filteredRows.length && !openRow ? (
        <p role="status">
          {query.trim() ? `No students match “${query.trim()}”.` : "No students in this filter."}
        </p>
      ) : null}

      {isDesktopSplit ? (
        students?.length ? (
          <div className="teacher-students-split">
            <div className="teacher-students-master" aria-label="Student list">
              {filteredRows.length ? (
                list
              ) : (
                <p className="teacher-students-master__empty" role="status">
                  {query.trim() ? `No students match “${query.trim()}”.` : "No students in this filter."}
                </p>
              )}
            </div>
            <div className="teacher-students-detail" aria-label="Student details">
              {openRow ? (
                <ul className="teacher-students__open" aria-label="Open student">
                  {renderFullCard(openRow)}
                </ul>
              ) : (
                <div className="teacher-students-detail__empty">
                  <p className="teacher-eyebrow">Student profile</p>
                  <p>Choose a student on the left to view their details, plan, lessons and receipts.</p>
                </div>
              )}
            </div>
          </div>
        ) : null
      ) : (
        <>
          {openRow ? (
            <ul className="teacher-students__open" aria-label="Open student">
              {renderFullCard(openRow)}
            </ul>
          ) : null}
          {!openRow && filteredRows.length ? list : null}
        </>
      )}
    </section>
  );
}
