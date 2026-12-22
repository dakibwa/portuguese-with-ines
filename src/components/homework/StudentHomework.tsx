"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowLeft, CheckCircle2, Send } from "lucide-react";
import { readSession } from "@/lib/auth-api";
import { fetchHomeworkSheet, saveHomeworkAnswers, takeBackHomework, type HomeworkProgress, type StudentHomeworkData } from "@/lib/homework-api";
import { TUTOR_NAME, TUTOR_SUBJECT } from "@/lib/tutor";
import { HomeworkSplat } from "./HomeworkArt";
import { HomeworkWorksheet } from "./HomeworkWorksheet";
import "@/app/homework.css";

/**
 * One lesson's homework sheet, opened from that lesson's row beneath their
 * calendar (9 November 2026, Dan: one schedule for their lessons, past
 * lessons and homework). Back saves first and returns to Your lessons.
 */
export function StudentHomework({ bookingId, leaveGuard, onBack }: {
  bookingId: string;
  leaveGuard: RefObject<(() => Promise<boolean>) | null>;
  onBack: () => void;
}) {
  const [token] = useState(() => readSession());
  const [selected, setSelected] = useState<StudentHomeworkData | null>(null);
  const [draft, setDraft] = useState<HomeworkProgress | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "asking" | "save" | "submit">("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"online" | "print">("online");
  // A save that failed is said by what was pressed: the way out at the top, or the buttons at the foot.
  const [leaving, setLeaving] = useState(false);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const active = useRef(true);
  const unsaved = useRef(false);
  const dirty = Boolean(selected && draft && JSON.stringify(draft.answers) !== JSON.stringify(selected.progress.answers));
  const submission = draft?.submission;
  const awaitingReview = Boolean(submission && !submission.returnedAt);
  const answered = Object.values(draft?.answers ?? {}).filter(answer => answer.trim()).length;
  const changedSinceSubmission = Boolean(draft && submission && Object.entries(draft.answers).some(([id, answer]) => answer !== (submission.answers[id] ?? "")));
  useEffect(() => {
    if (error && !busy) errorMessage.current?.focus();
  }, [error, busy]);
  // Account navigation waits for a save; a failed save keeps the answers visible.
  useEffect(() => {
    leaveGuard.current = async () => !busy && (!dirty || await save(false, true));
    return () => { leaveGuard.current = null; };
  });

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    void fetchHomeworkSheet(token, bookingId, controller.signal).then(result => {
      if (!active.current || readSession() !== token) return;
      setSelected(result); setDraft(result.progress); setError("");
    }).catch(caught => { if (!controller.signal.aborted && active.current) setError((caught as Error).message); });
    return () => { active.current = false; controller.abort(); };
  }, [token, bookingId, attempt]);
  useEffect(() => {
    unsaved.current = dirty;
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { if (unsaved.current) event.preventDefault(); };
    // Next's header links do not unload the document. Save before following one.
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || link.hasAttribute("data-terms-privacy") || (link.target && link.target !== "_self")) return;
      const destination = new URL(link.href);
      if (!/^https?:$/.test(destination.protocol) || (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search && destination.hash)) return;
      // The menu still needs its click to close and release the page. A failed
      // save can then show its error beside the answers instead of behind it.
      event.preventDefault();
      void leaveGuard.current?.().then(allowed => { if (allowed) window.location.assign(destination.href); });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", followLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", followLink, true);
    };
  }, [dirty, leaveGuard]);

  // The browser's Back can take this page away without unloading it: the answers go with a last save.
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; });
  useEffect(() => () => { if (unsaved.current && latest.current && readSession() === token) void saveHomeworkAnswers(token, bookingId, latest.current).catch(() => {}); }, [token, bookingId]);

  async function refresh() {
    if (busy) return;
    setBusy("asking"); setError(""); setNotice(""); setLeaving(false);
    try {
      const result = await fetchHomeworkSheet(token, bookingId);
      if (!active.current || readSession() !== token) return;
      setSelected(result); setDraft(result.progress);
    } catch (error) { if (active.current) setError((error as Error).message); }
    finally { if (active.current) setBusy(""); }
  }
  async function takeBack() {
    if (!selected || !draft || busy) return;
    setBusy("asking"); setError(""); setNotice(""); setLeaving(false);
    try {
      const progress = await takeBackHomework(token, selected.bookingId, draft.updatedAt);
      if (!active.current || readSession() !== token) return;
      setDraft(progress); setSelected({ ...selected, progress });
      setNotice("Taken back. You can edit your answers and submit again when ready.");
    } catch (caught) { if (active.current) setError((caught as Error).message); }
    finally { if (active.current) setBusy(""); }
  }
  async function save(submit = false, toLeave = false) {
    if (!selected || !draft || busy) return false;
    setBusy(submit ? "submit" : "save"); setError(""); setNotice(""); setLeaving(toLeave);
    try {
      const progress = await saveHomeworkAnswers(token, selected.bookingId, draft, submit);
      if (!active.current || readSession() !== token) return false;
      unsaved.current = false;
      setDraft(progress); setSelected({ ...selected, progress });
      setNotice(submit ? `Sent to ${TUTOR_NAME}. Your feedback appears here after ${TUTOR_SUBJECT} approves it.` : "Answers saved.");
      return true;
    } catch (error) { if (active.current) setError((error as Error).message); return false; }
    finally { if (active.current) setBusy(""); }
  }

  const problem = error ? <p className="homework-error" ref={errorMessage} role="alert" tabIndex={-1}>{error}</p> : null;
  return <div className="student-homework">
    {selected && draft ? <>
      <div className="homework-toolbar">
        <button type="button" className="homework-back" disabled={Boolean(busy)} onClick={async () => {
          if (dirty && !await save(false, true)) return;
          onBack();
        }}><ArrowLeft size={16} aria-hidden="true" />Your lessons</button>
        {awaitingReview ? <span className="homework-status homework-status--sent"><Send size={15} aria-hidden="true" />Sent to {TUTOR_NAME}</span>
          : submission && !changedSinceSubmission ? null
          : <span className="homework-status homework-status--quiet">{dirty ? "Unsaved answers" : draft.updatedAt ? "Saved" : "Ready to start"}</span>}
      </div>
      {leaving || view === "print" ? problem : null}
      {/* Approved by Inês: as plain a Done as she sees on her side. */}
      {submission?.returnedAt && !changedSinceSubmission ? <div className="homework-done">
        <span className="homework-done__dab" aria-hidden="true"><CheckCircle2 size={26} /></span>
        <span className="homework-done__text"><strong>Done</strong><small>{TUTOR_NAME} has checked it</small></span>
        <HomeworkSplat seed={`${selected.bookingId}-done`} className="homework-done__mark" />
      </div> : null}
      <HomeworkWorksheet key={selected.bookingId} {...selected} answers={draft.answers} disabled={Boolean(busy) || awaitingReview}
        marks={submission?.returnedAt ? submission.marks : undefined} markedAnswers={submission?.answers} onViewChange={setView}
        onAnswer={(id, answer) => setDraft({ ...draft, answers: { ...draft.answers, [id]: answer } })} />
      {view === "online" ? <div className="homework-save">
        <p role="status">{busy === "submit" ? `Saving your work and preparing it for ${TUTOR_NAME}…` : busy ? "One moment…" : notice || (awaitingReview
          ? `${TUTOR_NAME} is checking your work. Your answers are saved.`
          : submission?.returnedAt ? "You can change your answers and send them again."
          : selected.aiMarking ? `${TUTOR_NAME} checks your answers before you see any feedback. Claude, Anthropic’s AI, suggests marks for written answers, so keep personal details out.`
          : `${TUTOR_NAME} checks your answers and sends you feedback here.`)}</p>
        {leaving ? null : problem}
        <div className="homework-save__actions">
          {awaitingReview ? <>
            {submission?.state !== "marking" ? (
              <button type="button" className="button button--outline button--compact" disabled={Boolean(busy)} onClick={() => void takeBack()}>Take back to edit</button>
            ) : null}
            <button type="button" className="button button--outline button--compact" disabled={Boolean(busy)} onClick={() => void refresh()}>Check for feedback</button>
          </> : <>
            <button type="button" className="button button--outline button--compact" disabled={Boolean(busy) || !dirty} onClick={() => void save()}>{busy === "save" ? "Saving…" : "Save answers"}</button>
            <button type="button" className="button button--blue button--compact" disabled={Boolean(busy) || !answered || Boolean(submission && !changedSinceSubmission)} onClick={() => void save(true)}>{busy === "submit" ? "Sending…" : submission ? "Send again" : `Submit to ${TUTOR_NAME}`}</button>
          </>}
        </div>
      </div> : <p className="homework-help homework-help--paper">Paper answers aren’t marked automatically. To send them to {TUTOR_NAME}, type them in Do online.</p>}
    </> : error ? <>
      <div className="homework-toolbar">
        <button type="button" className="homework-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Your lessons</button>
      </div>
      <div className="homework-error" role="alert"><p>{error}</p><button className="button button--outline button--compact" type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button></div>
    </> : <p className="homework-loading" role="status">Opening your homework…</p>}
  </div>;
}
