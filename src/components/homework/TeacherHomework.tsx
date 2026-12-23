"use client";

import { LANGUAGE, LANGUAGE_CODE, LANGUAGE_VARIETY } from "@/lib/tutor";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Camera, Sparkles, CheckCircle2, ChevronDown, Image as ImageIcon, Lock, PenLine, Plus, RotateCcw, Send, SlidersHorizontal, Trash2, X } from "lucide-react";
import { deleteTeacherHomework, HOMEWORK_PHOTO_LIMIT, prepareHomeworkPhoto, teacherHomeworkRequest, transcribeHomeworkPhotos, type HomeworkQuestion, type HomeworkSheet, type TeacherHomeworkData, type HomeworkMark } from "@/lib/homework-api";
import { readSession } from "@/lib/auth-api";
import { useLeaveGuard } from "@/lib/leave-guard";
import { Tick } from "@/components/Tick";
import { AskFirst } from "@/components/teacher/EditControls";
import ready from "../../../tutors/ines/homework.json";
import { HomeworkSplat } from "./HomeworkArt";
import { answerText, keyOf, keyText } from "./HomeworkOptions";
import { HomeworkWorksheet } from "./HomeworkWorksheet";
import "@/app/homework.css";

/** Her own worksheets, ready to use and hers to change: a name, then its levels or its pages. The Worker checks one as it does any other. */
const readySheets = ready as unknown as { name: string; part?: string; levels: string[]; minutes: number; notes: string; sheet: HomeworkSheet }[];
const readyNames = [...new Set(readySheets.map(({ name }) => name))];

const emptyQuestion = (): HomeworkQuestion => ({ id: `new-${Date.now()}`, prompt: "", answer: "", explanation: "", marking: "written" });
const emptySheet = (): HomeworkSheet => ({
  title: "Vamos praticar", objective: "", reminder: "Amanhã, tenta recordar três coisas que praticaste, sem olhar para a ficha.",
  sections: [{ title: "Recorda", instruction: "", example: "", questions: [emptyQuestion()] }],
});

export function TeacherHomework({ bookingId, token, asked, onBusy }: {
  bookingId: string;
  token: string;
  /** Each time she asks for it by name, from Homework to review or its email, she is brought to it. */
  asked?: number;
  onBusy?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const [saved, setSaved] = useState<TeacherHomeworkData | null>(null);
  const [draft, setDraft] = useState<TeacherHomeworkData | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Photos waiting to be read, and those already read (kept only in this tab, to compare).
  const [photos, setPhotos] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [showPhoto, setShowPhoto] = useState(-1);
  const [writing, setWriting] = useState(false);
  const [uncertain, setUncertain] = useState<string[]>([]);
  const [mode, setMode] = useState<"edit" | "preview">("preview");
  const [reviewed, setReviewed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [reviewMarks, setReviewMarks] = useState<Record<string, HomeworkMark> | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A new sheet is one decision at a time: what, level, length, then Generate.
  const [step, setStep] = useState<Step>("what");
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const active = useRef(true);
  const editor = useRef<HTMLElement>(null);
  const controller = useRef<AbortController | null>(null);
  const dirty = Boolean(draft && saved && (JSON.stringify(draft) !== JSON.stringify(saved) ||
    (reviewMarks && JSON.stringify(reviewMarks) !== JSON.stringify(saved.progress.submission?.marks))));
  // Unread photos are work too: leaving would lose them.
  const unsaved = dirty || photos.length > 0;

  useEffect(() => {
    active.current = true;
    const abort = new AbortController(); controller.current = abort;
    void teacherHomeworkRequest(token, bookingId, "", undefined, abort.signal).then(result => {
      if (!active.current || readSession() !== token) return;
      setDraft(result); setSaved(result);
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); });
    return () => { active.current = false; abort.abort(); };
  }, [bookingId, token, attempt]);
  useEffect(() => {
    if (draft?.progress.submission?.state !== "marking") return;
    const abort = new AbortController();
    let pending = false;
    const interval = window.setInterval(() => {
      if (pending) return;
      pending = true;
      void teacherHomeworkRequest(token, bookingId, "", undefined, abort.signal).then(result => {
        if (!abort.signal.aborted && active.current && readSession() === token) { setDraft(result); setSaved(result); }
      }).catch(() => {}).finally(() => { pending = false; });
    }, 5000);
    // A late marking read must not replace the review Inês has begun editing.
    return () => { window.clearInterval(interval); abort.abort(); };
  }, [bookingId, token, draft?.progress.submission?.state]);
  useEffect(() => { onBusy?.(Boolean(busy)); }, [busy, onBusy]);
  const loaded = Boolean(draft);
  const toTop = () => { editor.current?.scrollIntoView({ block: "start" }); editor.current?.querySelector("h3")?.focus({ preventScroll: true }); };
  useEffect(() => { if (asked && loaded) toTop(); }, [asked, loaded]);
  // Each step's question takes focus as it arrives, never on first opening.
  useEffect(() => {
    if (moved.current) stepHeading.current?.focus({ preventScroll: true });
  }, [step, busy]);
  useLeaveGuard(editor, {
    unsaved, busy: Boolean(busy), question: "Leave without saving this homework draft?",
    onLeave: () => { setDraft(saved); setReviewMarks(null); setReviewed(false); setPhotos([]); setStep("what"); },
  });

  function edit(values: Partial<TeacherHomeworkData>) {
    if (!draft) return;
    setDraft({ ...draft, ...values }); setReviewed(false); setNotice("");
  }
  async function addPhotos(files: FileList | null) {
    const chosen = [...(files ?? [])].slice(0, HOMEWORK_PHOTO_LIMIT - photos.length);
    if (!chosen.length) { if (files?.length) setError(`Add up to ${HOMEWORK_PHOTO_LIMIT} photos at a time.`); return; }
    setBusy("photo"); setError(""); setUncertain([]);
    try {
      const images = await Promise.all(chosen.map(prepareHomeworkPhoto));
      if (!active.current) return;
      setPhotos(current => [...current, ...images].slice(0, HOMEWORK_PHOTO_LIMIT));
      // A photo is the answer to the first step: on to the level.
      if (step === "what" && !photos.length) { moved.current = true; setStep("level"); }
    } catch (error) { if (active.current) setError((error as Error).message); }
    finally { if (active.current) setBusy(""); }
  }
  // Saves, generates, publishes or returns `source`, the draft as it stands
  // unless a step has just changed it (a transcription feeding a draft).
  async function send(action: "save" | "generate" | "publish" | "return", source: TeacherHomeworkData) {
    const result = await teacherHomeworkRequest(token, bookingId, action === "save" ? "" : action,
      action === "return" ? { submissionId: source.progress.submission?.id, updatedAt: source.progress.updatedAt,
        marks: reviewMarks ?? source.progress.submission?.marks, approved: true }
        : { notes: source.notes, level: source.level, minutes: source.minutes, sheet: source.sheet, updatedAt: source.updatedAt, reviewed }, controller.current?.signal);
    if (!active.current || readSession() !== token) return;
    setDraft(result); setSaved(result); setReviewMarks(null); setReviewed(false);
    if (action !== "save") setMode("preview");
    setNotice(action === "return" ? "Done. Your feedback is with the student." : action === "publish" ? "Published. They’ll find it in Your lessons." : action === "generate" ? "Draft ready." : "Draft saved.");
    if (action === "return") window.dispatchEvent(new Event("homework-returned"));
  }
  async function deleteSheet() {
    if (!draft || busy) return;
    setBusy("delete"); setError(""); setNotice("");
    try {
      // One she hasn't saved is nowhere but here.
      if (saved?.updatedAt) await deleteTeacherHomework(token, bookingId);
      if (!active.current || readSession() !== token) return;
      const fresh = await teacherHomeworkRequest(token, bookingId, "", undefined, controller.current?.signal);
      if (!active.current || readSession() !== token) return;
      setDraft(fresh); setSaved(fresh); setReviewMarks(null); setReviewed(false); setConfirmingDelete(false); setStep("what");
      setNotice("Homework deleted.");
      window.dispatchEvent(new Event("homework-returned"));
    } catch (caught) { if (active.current) setError((caught as Error).message); }
    finally { if (active.current) setBusy(""); }
  }
  async function run(action: "save" | "generate" | "publish" | "return") {
    if (!draft || busy) return;
    setBusy(action); setError(""); setNotice("");
    try { await send(action, draft); }
    catch (error) { if (active.current) setError((error as Error).message); }
    finally { if (active.current) setBusy(""); }
  }
  /** Photos are read, then the draft is made from what they say, in one press.
   *  Anything the reader was unsure of stops it at Check the notes first. */
  async function make() {
    if (!draft || busy) return;
    if (draft.sheet && !window.confirm("Replace this draft with a new sheet? Your lesson notes will stay.")) return;
    setError(""); setNotice("");
    let source = draft;
    try {
      if (photos.length) {
        setBusy("transcribe");
        const result = await transcribeHomeworkPhotos(token, bookingId, photos, draft.updatedAt, controller.current?.signal);
        if (!active.current || readSession() !== token) return;
        const notes = [draft.notes, result.notes].filter(Boolean).join("\n\n");
        if (notes.length > 10000) throw new Error("These notes are too long to add another photo. Shorten the notes, then read the photo again.");
        source = { ...draft, notes };
        setDraft(source); setRead(photos); setPhotos([]); setShowPhoto(-1); setUncertain(result.uncertain);
        if (!result.notes) { setWriting(true); moved.current = true; setStep("what"); setError("No lesson text was found. Try a clearer photo, or type the notes."); return; }
        // Anything the reader was unsure of is hers to check before a draft.
        if (result.uncertain.length) { moved.current = true; setStep("check"); return; }
      }
      if (source.notes.trim().length < 10) throw new Error("Add a few notes about what you worked on.");
      setBusy("generate");
      await send("generate", source);
    } catch (error) { if (active.current) setError((error as Error).message); }
    finally { if (active.current) setBusy(""); }
  }

  const photoInput = (camera: boolean) => <input type="file" accept="image/*" multiple className="visually-hidden" disabled={Boolean(busy) || photos.length >= HOMEWORK_PHOTO_LIMIT}
    {...(camera ? { capture: "environment" as const } : {})} onChange={event => { const files = event.target.files; void addPhotos(files).finally(() => { event.target.value = ""; }); }} />;
  const canMake = Boolean(photos.length) || (draft?.notes.trim().length ?? 0) >= 10;
  const thumbs = (list: string[], pending: boolean) => list.length ? <ul className="homework-photos" aria-label={pending ? "Photos to read" : "Photos read"}>
    {list.map((image, index) => <li key={index}>
      <button type="button" className="homework-photo-thumb" aria-label={`${showPhoto === index && !pending ? "Hide" : "View"} photo ${index + 1}`} aria-expanded={pending ? undefined : showPhoto === index}
        onClick={() => pending ? undefined : setShowPhoto(value => value === index ? -1 : index)} disabled={pending}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt={`Lesson notes, photo ${index + 1}`} />
      </button>
      {pending ? <button type="button" className="homework-photo-remove" aria-label={`Remove photo ${index + 1}`} disabled={Boolean(busy)} onClick={() => setPhotos(current => current.filter((_, i) => i !== index))}><X size={15} aria-hidden="true" /></button> : null}
    </li>)}
  </ul> : null;
  const notesField = (labelledBy?: string) => draft ? <textarea id={`${inputId}-notes`} className="homework-notes__field" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : "Lesson notes"} value={draft.notes} rows={5} maxLength={10000}
    onChange={event => edit({ notes: event.target.value })} placeholder="Words, grammar and examples from the lesson" /> : null;
  // Steps after the first stack their decisions above, as booking's do.
  const order: Step[] = ["what", "level", "length", "ready"];
  const go = (next: Step) => { moved.current = true; setError(""); setNotice(""); setStep(next); };
  const back = (from: Step) => go(from === "check" ? "ready" : order[Math.max(0, order.indexOf(from) - 1)]);
  const readyOption = <button type="button" className="homework-option" disabled={Boolean(busy)} onClick={() => go("sheet")}><BookOpen size={17} aria-hidden="true" />Your worksheets</button>;
  // One of hers as it came, not yet changed or saved: she can still put it back and look at another.
  const picked = readySheets.find(({ sheet }) => sheet === draft?.sheet);
  function pick({ levels, minutes, notes, sheet }: typeof readySheets[number]) {
    if (!draft) return;
    edit({ level: levels.includes(draft.level) ? draft.level : levels[0], minutes, notes: draft.notes.trim() ? draft.notes : notes, sheet });
    setError(""); setMode("preview"); setStep("what"); toTop();
  }
  function putBack() {
    if (!draft || !saved) return;
    edit({ level: saved.level, minutes: saved.minutes, notes: draft.notes === picked?.notes ? "" : draft.notes, sheet: null });
    go("sheet");
  }
  const uncertainList = uncertain.length ? <ul className="homework-uncertain" aria-label="Unsure readings">{uncertain.map((item, index) => <li key={index}>{item}</li>)}</ul> : null;
  // eslint-disable-next-line @next/next/no-img-element
  const fullPhoto = read[showPhoto] ? <img className="homework-photo-full" src={read[showPhoto]} alt="Lesson notes to compare with the transcription" /> : null;
  // Fine-tune and Save draft: beside the format control under a preview, on their own row above the editor.
  const draftTools = draft ? <>
    {draft.sheet ? <button type="button" className="homework-link homework-finetune" aria-pressed={mode === "edit"} disabled={Boolean(busy)} onClick={() => setMode(value => value === "edit" ? "preview" : "edit")}>
      <SlidersHorizontal size={15} aria-hidden="true" />Fine-tune</button> : null}
    {/* As in Your details, saving appears once there is something to save. */}
    {dirty || busy === "save" ? <button className="button button--outline button--compact" type="button" disabled={Boolean(busy)} onClick={() => void run("save")}>{busy === "save" ? "Saving…" : "Save draft"}</button> : null}
  </> : null;
  const start = Boolean(draft && !draft.sheet && !draft.publishedAt);
  const returned = Boolean(draft?.progress.submission?.returnedAt);
  // The one place the draft's privacy is told: a lock, its words on hover and for screen readers.
  const privateNote = `Private draft: only you can see it.${draft?.aiAvailable ? " Anthropic reads any photos; this site doesn’t keep them." : ""}`;
  const firstName = draft?.studentName.split(" ")[0] ?? "";
  // Photos stay what they are once their notes have been read.
  const pages = photos.length ? photos : read;
  const whatSummary = pages.length ? `${pages.length} ${pages.length === 1 ? "photo" : "photos"}` : draft?.notes.trim() ? "Typed notes" : "No notes";
  const summaries = draft ? ([
    ["what", "Lesson", whatSummary, pages[0] ?? null],
    ["level", "Level", draft.level, null],
    ["length", "Length", `${draft.minutes} mins`, null],
  ] as const).filter(([id]) => order.indexOf(id) < order.indexOf(step === "check" ? "ready" : step)) : [];
  const stepHead = (title: string, from?: Step) => <div className="homework-step__head">
    {from ? <button type="button" className="homework-back homework-step__back" onClick={() => back(from)}><ArrowLeft size={16} aria-hidden="true" />Back</button> : null}
    <h4 id={`${inputId}-step`} tabIndex={-1} ref={stepHeading}><HomeworkSplat seed={`${bookingId}-${title}`} className="homework-step__mark" />{title}</h4>
  </div>;

  return <section className="teacher-homework" ref={editor} aria-labelledby={`${inputId}-title`}>
    <div className="homework-toolbar homework-toolbar--head"><h3 id={`${inputId}-title`} tabIndex={-1}><HomeworkSplat seed={bookingId} className="homework-heading-mark" />Homework</h3>
      {draft ? <div className="homework-toolbar__side">
        {returned ? <span className="homework-status homework-status--returned homework-status--done"><CheckCircle2 size={15} aria-hidden="true" />Done</span>
          : draft.publishedAt ? <span className="homework-status homework-status--published"><Send size={14} aria-hidden="true" />Published</span>
          : <span className="homework-private" title={privateNote}><Lock size={15} aria-hidden="true" /><span className="visually-hidden">{privateNote}</span></span>}
        {picked ? <button type="button" className="homework-link" disabled={Boolean(busy)} onClick={putBack}><ArrowLeft size={14} aria-hidden="true" />Your worksheets</button> : draft.sheet || draft.publishedAt || draft.updatedAt ? (
          <button
            type="button"
            className="homework-link"
            disabled={Boolean(busy)}
            hidden={confirmingDelete}
            onClick={() => { setError(""); setConfirmingDelete(true); }}
          >
            <Trash2 size={14} aria-hidden="true" />Delete
          </button>
        ) : null}
      </div> : null}
    </div>
    {confirmingDelete ? (
      <div className="teacher-ask">
        <p id={`${inputId}-delete`}>Delete this homework{draft?.publishedAt ? " and any student answers" : ""}?</p>
        <AskFirst busy={busy === "delete" ? "Deleting…" : ""} id={`${inputId}-delete`} onNo={() => setConfirmingDelete(false)} onYes={() => void deleteSheet()} yes="Yes, delete" />
      </div>
    ) : null}
    {error && !draft ? <div className="homework-error" role="alert"><p>{error}</p><button type="button" className="button button--outline button--compact" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button></div> : null}
    {!draft && !error ? <p className="homework-loading" role="status">Loading homework…</p> : null}
    {draft && start ? busy === "transcribe" || busy === "generate" ? <HomeworkWorking key="working" seed={bookingId} reading={busy === "transcribe"} pages={photos.length || read.length} level={draft.level} minutes={draft.minutes} />
      : <div className="homework-steps">
      {summaries.map(([id, label, value, image]) => <div className="homework-summary" key={id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image ? <img className="homework-summary__photo" src={image} alt="" /> : <HomeworkSplat seed={`${bookingId}-${id}`} className="homework-summary__mark" />}
        <span className="homework-summary__copy"><small>{label}</small><strong>{value}</strong></span>
        <button type="button" className="homework-summary__change" aria-label={`Change ${label.toLowerCase()}`} disabled={Boolean(busy)} onClick={() => go(id)}>Change</button>
      </div>)}
      <div className="homework-step" key={step}>
        {step === "what" ? <>
          {stepHead("What did you work on?")}
          {draft.aiAvailable && !writing ? <>
            {thumbs(photos, true)}
            {photos.length < HOMEWORK_PHOTO_LIMIT ? <label className={`homework-capture${photos.length ? " homework-capture--again" : ""}`}>
              <HomeworkSplat seed={`${bookingId}-photo`} className="homework-capture__mark" />
              <span className="homework-capture__icon" aria-hidden="true"><Camera size={26} /></span>
              <span className="homework-capture__text"><strong>{photos.length ? "Add a page" : "Take a photo"}</strong></span>
              {photoInput(true)}
            </label> : null}
            <div className="homework-step__options">
              {photos.length ? <button type="button" className="button button--blue button--compact" disabled={Boolean(busy)} onClick={() => go("level")}>Next<ArrowRight size={16} aria-hidden="true" /></button> : null}
              {photos.length < HOMEWORK_PHOTO_LIMIT ? <label className="homework-option"><ImageIcon size={17} aria-hidden="true" />Gallery{photoInput(false)}</label> : null}
              {photos.length ? null : <><button type="button" className="homework-option" onClick={() => setWriting(true)}><PenLine size={17} aria-hidden="true" />Type it</button>{readyOption}</>}
            </div>
          </> : <>
            {notesField(`${inputId}-step`)}{thumbs(read, false)}{fullPhoto}
            <div className="homework-step__options">
              <button type="button" className="button button--blue button--compact" disabled={draft.aiAvailable && draft.notes.trim().length < 10} onClick={() => go("level")}>Next<ArrowRight size={16} aria-hidden="true" /></button>
              {draft.aiAvailable ? <button type="button" className="homework-option" onClick={() => setWriting(false)}><Camera size={17} aria-hidden="true" />Photo instead</button> : readyOption}
            </div>
          </>}
        </> : step === "sheet" ? <>
          {stepHead("Your worksheets", "sheet")}
          <dl className="homework-ready">{readyNames.map(name => <div key={name}><dt>{name}</dt><dd className="homework-choices homework-choices--small">
            {readySheets.filter(item => item.name === name).map(item => { const part = item.part ?? item.levels.join("–"); return <button type="button" key={part} aria-label={`${name}, ${part}`} onClick={() => pick(item)}>{part}</button>; })}
          </dd></div>)}</dl>
        </> : step === "level" ? <>
          {stepHead("Level", "level")}
          <Choices label="Level" options={levels.map(level => [level, level])} value={draft.level} onPick={level => { edit({ level }); go("length"); }} />
        </> : step === "length" ? <>
          {stepHead("Length", "length")}
          <Choices label="Length" wide options={lengths.map(minutes => [String(minutes), `${minutes} mins`])} value={String(draft.minutes)} onPick={minutes => { edit({ minutes: Number(minutes) }); go("ready"); }} />
        </> : step === "check" ? <>
          {stepHead("Check the notes", "check")}
          {notesField(`${inputId}-step`)}{uncertainList}{thumbs(read, false)}{fullPhoto}
          <button className="button button--blue homework-make" type="button" disabled={draft.notes.trim().length < 10} onClick={() => void make()}><Sparkles size={17} aria-hidden="true" />Generate homework</button>
        </> : <>
          {stepHead(draft.aiAvailable ? "Ready" : "Ready to write", "ready")}
          {draft.aiAvailable
            ? <button className="button button--blue homework-make" type="button" disabled={!canMake} onClick={() => void make()}><Sparkles size={17} aria-hidden="true" />Generate homework</button>
            : <button className="button button--blue homework-make" type="button" onClick={() => { edit({ sheet: emptySheet() }); setMode("edit"); }}><PenLine size={17} aria-hidden="true" />Write the sheet</button>}
        </>}
        {error ? <div className="homework-error" role="alert"><p>{error}</p></div> : null}
      </div>
    </div> : null}
    {draft && !start && !draft.publishedAt ? <>
      <details className="homework-source">
        <summary><ChevronDown size={18} aria-hidden="true" /><strong>Lesson notes</strong><span>{draft.level} · {draft.minutes} mins</span><Lock size={13} aria-hidden="true" className="homework-source__lock" /></summary>
        <fieldset disabled={Boolean(busy)}>
          {notesField()}
          {draft.aiAvailable ? <><div className="homework-photo-tools">
            {photos.length < HOMEWORK_PHOTO_LIMIT ? <label className="homework-option"><Camera size={17} aria-hidden="true" />Add a photo{photoInput(true)}</label> : null}
            {thumbs(photos, true)}{thumbs(read, false)}
          </div>{fullPhoto}{uncertainList}</> : null}
          <div className="homework-settings">
            <Choices label="Level" small options={levels.map(level => [level, level])} value={draft.level} onPick={level => edit({ level })} />
            <Choices label="Length" small options={lengths.map(minutes => [String(minutes), `${minutes} mins`])} value={String(draft.minutes)} onPick={minutes => edit({ minutes: Number(minutes) })} />
          </div>
          {draft.aiAvailable ? <button className="button button--outline button--compact homework-remake" type="button" disabled={!canMake} onClick={() => void make()}><Sparkles size={17} aria-hidden="true" />Make a new draft</button> : null}
        </fieldset>
      </details>
      {busy === "transcribe" || busy === "generate" ? <HomeworkWorking seed={bookingId} reading={busy === "transcribe"} pages={photos.length} level={draft.level} minutes={draft.minutes} /> : null}
      {error ? <div className="homework-error" role="alert"><p>{error}</p></div> : null}
      {draft.sheet && mode === "preview" ? null : <div className="homework-toolbar homework-toolbar--actions">{draftTools}</div>}
    </> : null}
    {draft?.publishedAt && error ? <div className="homework-error" role="alert"><p>{error}</p></div> : null}
    {draft?.sheet && draft.progress.submission && !draft.progress.submission.returnedAt ? <HomeworkReview
      sheet={draft.sheet} answers={draft.progress.submission.answers}
      marks={reviewMarks ?? draft.progress.submission.marks ?? {}}
      marking={draft.progress.submission.state === "marking"} note={draft.progress.submission.markingNote}
      busy={Boolean(busy)} onChange={setReviewMarks} onApprove={() => void run("return")} /> : draft?.sheet && !(start && busy) ? <>
      {returned ? <div className="homework-done" role="status">
        <span className="homework-done__dab" aria-hidden="true"><CheckCircle2 size={26} /></span>
        <span className="homework-done__text"><strong>Done</strong><small>{firstName} has your feedback</small></span>
        <HomeworkSplat seed={`${bookingId}-done`} className="homework-done__mark" />
      </div> : null}
      {!draft.publishedAt && mode === "edit" ? <SheetEditor sheet={draft.sheet} disabled={Boolean(busy)} ai={draft.aiAvailable} onChange={sheet => edit({ sheet })} />
        : <HomeworkWorksheet sheet={draft.sheet} level={draft.level} minutes={draft.minutes} lessonAt={draft.lessonAt}
          answers={draft.progress.submission?.answers ?? (draft.publishedAt ? draft.progress.answers : undefined)}
          marks={draft.progress.submission?.marks} markedAnswers={draft.progress.submission?.answers} preview tools={draft.publishedAt ? undefined : draftTools} />}
      {draft.publishedAt ? returned ? null : <p className="homework-help homework-help--state">{draft.progress.updatedAt ? `${firstName} has started.` : `Waiting for ${firstName}.`}</p> : <div className="homework-publish">
        <Tick checked={reviewed} disabled={Boolean(busy)} onChange={setReviewed}>I checked the {LANGUAGE} and the answers</Tick>
        <button type="button" className="button button--blue button--compact" disabled={Boolean(busy) || !reviewed} onClick={() => void run("publish")}>{busy === "publish" ? "Publishing…" : "Publish for student"}</button>
      </div>}
    </> : null}
    <p className="homework-notice" role="status">{busy === "photo" ? "Preparing photo…" : notice || (dirty && !start ? "Unsaved changes" : "")}</p>
  </section>;
}

const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
const lengths = [10, 15, 20];
type Step = "what" | "sheet" | "level" | "length" | "ready" | "check";

/** One decision as booking's time choices: filled blobs, the current one blue. */
function Choices({ label, options, value, onPick, wide, small }: { label: string; options: (readonly [string, string])[]; value: string; onPick: (value: string) => void; wide?: boolean; small?: boolean }) {
  return <div role="group" aria-label={label} className={`homework-choices${wide ? " homework-choices--wide" : ""}${small ? " homework-choices--small" : ""}`}>
    {small ? <span className="homework-choices__label" aria-hidden="true">{label}</span> : null}
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} className={id === value ? "is-selected" : ""} onClick={() => onPick(id)}>{text}</button>)}
  </div>;
}

/**
 * While Claude reads and writes: what is happening now, what comes next, and
 * a line that fills gently towards the end without pretending to know when.
 */
function HomeworkWorking({ seed, reading, pages, level, minutes }: { seed: string; reading: boolean; pages: number; level: string; minutes: number }) {
  return <div className="homework-working" role="status" aria-live="polite">
    <HomeworkSplat seed={`${seed}-working`} className="homework-working__mark" />
    <h4>{reading ? "Reading your notes" : "Writing the homework"}</h4>
    <ol className="homework-working__steps">
      {pages ? <li className={reading ? "is-current" : "is-done"}>{reading ? null : <CheckCircle2 size={15} aria-hidden="true" />}Reading {pages} {pages === 1 ? "photo" : "photos"}</li> : null}
      <li className={reading ? "" : "is-current"}>{level} · {minutes} mins</li>
    </ol>
    <span className="homework-working__bar" aria-hidden="true"><span key={reading ? "read" : "write"} /></span>
  </div>;
}

/** Another way to answer keeps what she has written: an answer becomes the options, and the right option the answer. */
function answeredBy(question: HomeworkQuestion, way: string): HomeworkQuestion {
  const { format, options, answer = "", acceptedAnswers = [] } = question;
  if (way === "choice" || way === "order") return { ...question, format: way, options: options ?? answer.split("\n") };
  const same = !format || options?.join("\n") === answer, key = same ? answer : keyOf(question);
  // What is accepted must be what the key now says, or a right answer would be marked wrong.
  const kept = !format || acceptedAnswers.includes(key) || (same && acceptedAnswers.length > 0);
  return { ...question, format: undefined, marking: way as "written" | "exact", answer: key, acceptedAnswers: kept ? acceptedAnswers : [key] };
}

function SheetEditor({ sheet, disabled, ai, onChange }: { sheet: HomeworkSheet; disabled: boolean; ai: boolean; onChange: (sheet: HomeworkSheet) => void }) {
  function sectionChange(index: number, values: Partial<HomeworkSheet["sections"][number]>) {
    onChange({ ...sheet, sections: sheet.sections.map((section, si) => si === index ? { ...section, ...values } : section) });
  }
  function questionChange(si: number, qi: number, values: Partial<HomeworkQuestion>) {
    sectionChange(si, { questions: sheet.sections[si].questions.map((question, i) => i === qi ? { ...question, ...values } : question) });
  }
  return <fieldset className="homework-editor" disabled={disabled}>
    <div className="homework-editor__intro"><label>Title<input maxLength={160} value={sheet.title} onChange={e => onChange({ ...sheet, title: e.target.value })} /></label>
      <label>Learning goal<textarea maxLength={400} value={sheet.objective} onChange={e => onChange({ ...sheet, objective: e.target.value })} rows={2} /></label></div>
    {sheet.sections.map((section, si) => <section aria-label={`Section ${si + 1}`} key={si} role="group">
      <div className="homework-toolbar"><h4>Section {si + 1}</h4>{sheet.sections.length > 1 ? <button className="homework-link" type="button" onClick={() => onChange({ ...sheet, sections: sheet.sections.filter((_, i) => si !== i) })}>Remove section</button> : null}</div>
      <label>Heading<input maxLength={120} value={section.title} onChange={e => sectionChange(si, { title: e.target.value })} /></label>
      <div className="homework-editor__pair"><label>Instruction<textarea maxLength={600} rows={2} value={section.instruction} onChange={e => sectionChange(si, { instruction: e.target.value })} /></label>
        <label>Worked example <small>Optional</small><textarea maxLength={800} rows={2} value={section.example} onChange={e => sectionChange(si, { example: e.target.value })} /></label></div>
      {section.questions.map((q, qi) => <div aria-label={`Question ${qi + 1}`} className="homework-editor__question" key={qi} role="group">
        <div className="homework-editor__pair"><label>Question {qi + 1}<textarea rows={2} maxLength={800} value={q.prompt} onChange={e => questionChange(si, qi, { prompt: e.target.value })} /></label>
          {q.format ? <label>Options <small>One per line, {q.format === "choice" ? "the right one first" : "in the right order"}. The student sees them mixed.</small><textarea rows={4} maxLength={1700} value={(q.options ?? []).join("\n")} onChange={e => questionChange(si, qi, { options: e.target.value.split("\n") })} /></label>
            : <label>Answer or example answer<textarea rows={2} maxLength={1200} value={q.answer} onChange={e => questionChange(si, qi, { answer: e.target.value })} /></label>}</div>
        <label>Explanation <small>Optional</small><textarea rows={2} maxLength={800} value={q.explanation} onChange={e => questionChange(si, qi, { explanation: e.target.value })} /></label>
        <div className="homework-editor__marking"><Choices small label="Answered by" options={[["written", "Written answer"], ["exact", "Short answer"], ["choice", "Choose one"], ["order", "Put in order"]]}
          value={q.format ?? q.marking ?? "written"} onPick={way => questionChange(si, qi, answeredBy(q, way))} />
          <small>{q.format ? "Checked against your options." : q.marking === "exact" ? "Checked against the accepted answers." : ai ? "AI suggests a mark, you approve it." : "You mark it."}</small></div>
        {q.marking === "exact" && !q.format ? <label>Accepted answers <small>One per line. Include every valid alternative.</small><textarea rows={3} maxLength={9600} value={(q.acceptedAnswers ?? []).join("\n")} onChange={e => questionChange(si, qi, { acceptedAnswers: e.target.value.split("\n") })} /></label> : null}
        {section.questions.length > 1 ? <button className="homework-link" type="button" onClick={() => sectionChange(si, { questions: section.questions.filter((_, i) => i !== qi) })}><Trash2 size={15} aria-hidden="true" />Remove question {qi + 1}</button> : null}
      </div>)}
      {section.questions.length < 6 && sheet.sections.flatMap(s => s.questions).length < 12 ? <button className="homework-link" type="button" onClick={() => sectionChange(si, { questions: [...section.questions, emptyQuestion()] })}><Plus size={16} aria-hidden="true" />Add question</button> : null}
    </section>)}
    {sheet.sections.length < 4 && sheet.sections.flatMap(s => s.questions).length < 12 ? <button type="button" className="button button--outline button--compact homework-editor__add" onClick={() => onChange({ ...sheet, sections: [...sheet.sections, { title: "", instruction: "", example: "", questions: [emptyQuestion()] }] })}>Add section</button> : null}
    <label>Review reminder<textarea maxLength={400} rows={2} value={sheet.reminder} onChange={e => onChange({ ...sheet, reminder: e.target.value })} /></label>
  </fieldset>;
}

function HomeworkReview({ sheet, answers, marks, marking, note, busy, onChange, onApprove }: {
  sheet: HomeworkSheet; answers: Record<string, string>; marks: Record<string, HomeworkMark>; marking: boolean;
  note?: string; busy: boolean; onChange: (marks: Record<string, HomeworkMark>) => void; onApprove: () => void;
}) {
  const id = useId();
  // Answers she has opened to change stay open until she sends the review back.
  const [opened, setOpened] = useState<string[]>([]);
  const questions = sheet.sections.flatMap(section => section.questions);
  // A pending placeholder ("A Inês vai rever…") is not feedback; it must never be approved as hers.
  const feedbackOf = (mark?: HomeworkMark) => !mark || mark.source === "pending" ? "" : mark.feedback;
  const unresolvedMark = (mark?: HomeworkMark) => !mark || mark.status === "review" || !feedbackOf(mark).trim();
  const open = questions.filter(question => unresolvedMark(marks[question.id])).length;
  const unmarked = questions.some(question => (marks[question.id]?.status ?? "review") === "review");
  const right = questions.filter(question => !unresolvedMark(marks[question.id]) && marks[question.id].status === "correct").length;
  const retry = questions.length - open - right;
  return <div className="homework-review">
    <div className="homework-review__intro">
      <h4>Homework to review</h4>
      {marking ? <div className="homework-review__marking" role="status"><span>Checking answers…</span><span className="homework-working__bar" aria-hidden="true"><span /></span></div> : <ul className="homework-review__tally" aria-label="Marks so far">
        <li className="homework-review__count homework-review__count--correct">{right} correct</li>
        <li className="homework-review__count homework-review__count--retry">{retry} to try again</li>
        {open ? <li className="homework-review__count homework-review__count--open">{open} {open === 1 ? "needs" : "need"} you</li> : null}
      </ul>}
      {note ? <p className="homework-review__note">{note}</p> : null}
    </div>
    <fieldset className="homework-review__sheet" disabled={busy || marking}>
      {sheet.sections.map((section, index) => <section key={index}>
        <h5 lang={LANGUAGE_CODE}><HomeworkSplat seed={sheet.title} offset={index + 1} className="homework-section-mark" /><span className="homework-num" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span className="homework-section-title">{section.title}</span></h5>
        <p className="homework-review__instruction" lang={LANGUAGE_CODE}>{section.instruction}</p>
        {section.questions.map((question, qi) => {
          const mark = marks[question.id] ?? { status: "review", feedback: "", source: "pending" };
          const feedback = feedbackOf(mark);
          const edit = (value: Partial<HomeworkMark>) => { setOpened(list => list.includes(question.id) ? list : [...list, question.id]); onChange({ ...marks, [question.id]: { ...mark, feedback, source: "teacher", ...value } }); };
          const name = `${id}-${question.id}`;
          const unresolved = unresolvedMark(mark);
          const prompt = <p className="homework-review__prompt" lang={LANGUAGE_CODE}><span className="homework-dab" aria-hidden="true">{qi + 1}</span><span className="visually-hidden">{qi + 1}. </span>{question.prompt}</p>;
          const answer = <p className="homework-review__answer" lang={LANGUAGE_CODE}>{answerText(question, answers[question.id]) || <em lang="en">No answer</em>}</p>;
          if (!unresolved && !opened.includes(question.id)) return <div className={`homework-review__question homework-review__question--folded homework-review__question--${mark.status}`} key={question.id}>
            <div className="homework-review__work">{prompt}{answer}</div>
            <div className="homework-review__verdict">
              <span className="homework-review__status">{mark.status === "correct" ? <><CheckCircle2 size={15} aria-hidden="true" />Correct</> : <><RotateCcw size={15} aria-hidden="true" />Try again</>}</span>
              <p lang={LANGUAGE_CODE}>{feedback}</p>
              <button type="button" className="homework-link" aria-label={`Change mark for ${section.title}, question ${qi + 1}`} onClick={() => setOpened(list => [...list, question.id])}>Change</button>
            </div>
          </div>;
          // While the answers are being checked, none of them is waiting for her.
          const needsHer = unresolved && !marking;
          return <div className={`homework-review__question${needsHer ? " is-open" : ""}`} key={question.id}>
            <div className="homework-review__work">
              {prompt}{answer}
              <details className="homework-guide"><summary className="teacher-quiet"><ChevronDown size={15} aria-hidden="true" />Answer guide</summary><p lang={LANGUAGE_CODE}>{keyText(question)}</p>{question.explanation ? <p lang={LANGUAGE_CODE}>{question.explanation}</p> : null}</details>
            </div>
            <div className="homework-review__mark">
              <fieldset className="homework-review__choice">
                <legend>Mark {needsHer ? <span className="homework-tag">Needs you</span> : null}</legend>
                <div className={`segmented homework-mark${mark.status === "retry" ? " segmented--second" : ""}${mark.status === "review" ? " homework-mark--unset" : ""}`}>
                  <span aria-hidden="true" className="segmented__thumb" />
                  {([["correct", "Correct"], ["retry", "Try again"]] as const).map(([value, label]) => <label key={value} className={mark.status === value ? "is-active" : ""}>
                    <input type="radio" name={name} value={value} checked={mark.status === value} onChange={() => edit({ status: value })} />{label}
                  </label>)}
                </div>
              </fieldset>
              <label className="homework-review__feedback">Feedback <small>In {LANGUAGE_VARIETY}</small>
                <textarea lang={LANGUAGE_CODE} rows={2} maxLength={800} value={feedback} placeholder="Ex.: Muito bem! O teu pedido está claro." onChange={event => edit({ feedback: event.target.value })} /></label>
            </div>
          </div>;
        })}
      </section>)}
    </fieldset>
    <div className="homework-publish homework-publish--review">
      <p className="homework-help">{marking ? "" : !open ? "All marked" : unmarked ? `${open} left to mark` : "Add a few words of feedback"}</p>
      <button type="button" className="button button--blue button--compact" disabled={busy || marking || Boolean(open)} onClick={onApprove}>{busy ? "Sending…" : "Approve & send back"}</button>
    </div>
  </div>;
}
