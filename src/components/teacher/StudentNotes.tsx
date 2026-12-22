"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { flushSync } from "react-dom";
import { Camera, ChevronDown, Keyboard, Mic, Trash2 } from "lucide-react";
import { AskFirst, EditActions, EditValue } from "@/components/teacher/EditControls";
import {
  AdminApiError,
  addStudentNote,
  deleteStudentNote,
  editStudentNote,
  fetchNotePhoto,
  fetchStudentNotes,
  organiseStudent,
  undoOrganise,
  type NewStudentNote,
  type StudentNote,
  type StudentNotes as Notes,
} from "@/lib/admin-api";
import { readSession } from "@/lib/auth-api";
import { prepareNotePhoto } from "@/lib/homework-api";
import { useLeaveGuard } from "@/lib/leave-guard";
import { dateKey, dateLabel } from "@/lib/teacher-calendar";
import { VOICE_SECONDS, canRecord, recordVoice, type Recording } from "@/lib/voice-note";

const NOTE_LIMIT = 6000;
const SPLAT = "/visuals/v2-splats/one-to-one-splat-v2.svg";
const said = (caught: unknown) => caught instanceof Error ? caught.message : "That couldn’t be saved. Try again.";
/** Organise and Undo go on if she opens someone else meanwhile, and are found again when she is back. */
const running = new Map<string, { kind: "organise" | "undo"; work: Promise<Notes> }>();
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function Problem({ children }: { children: string }) {
  return children ? <p className="teacher-inline-error" role="alert">{children}</p> : null;
}

function Working({ children }: { children: string }) {
  return <p className="student-notes__voice" role="status">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img alt="" className="student-notes__meter teacher-week-loading__splat" src={SPLAT} />
    {children}
  </p>;
}

/** Asked where it was pressed, before anything goes. */
function Ask({ busy, children, onNo, onYes, yes }: { busy?: string; children: ReactNode; onNo: () => void; onYes: () => void; yes: string }) {
  const id = useId();
  return <div className="student-note__ask">
    <p id={id}>{children}</p>
    <AskFirst busy={busy} id={id} onNo={onNo} onYes={onYes} yes={yes} />
  </div>;
}

/** Her words in a box that opens where they read: the tick saves, and the cross and Escape ask before they lose any. */
function NoteForm({ busy, hidden, id, label, optional, placeholder, start, onClose, onDelete, onEdited, onSave }: {
  busy: boolean;
  /** Out of sight with her words in it, while deleting is asked about. */
  hidden?: boolean;
  id: string;
  label: string;
  /** A photo needs no words. */
  optional?: boolean;
  placeholder?: string;
  start: string;
  onClose: () => void;
  onDelete?: () => void;
  /** The notes whose words here aren't the ones kept. */
  onEdited: Dispatch<SetStateAction<string[]>>;
  /** Resolves to what went wrong, or to nothing once it is kept. */
  onSave: (text: string) => Promise<string>;
}) {
  const [text, setText] = useState(start);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.setSelectionRange(field.current.value.length, field.current.value.length); }, []);
  const changed = text.trim() !== start.trim();
  const unchanged = !changed || (!optional && !text.trim());
  useEffect(() => {
    if (!changed) return;
    onEdited((ids) => [...ids, id]);
    return () => onEdited((ids) => ids.filter((other) => other !== id));
  }, [changed, id, onEdited]);
  async function save() {
    if (unchanged || busy) return;
    const problem = await onSave(text.trim());
    if (!problem) return onClose();
    setError(problem);
    field.current?.focus({ preventScroll: true });
  }
  const leave = () => { if (!changed || window.confirm("Leave without saving this note?")) onClose(); };
  return <form className="student-note__form" hidden={hidden}
    onKeyDown={(event) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); event.stopPropagation(); leave(); }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void save(); }
    }}
    onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <textarea aria-label={label} autoFocus className="teacher-settings__textarea" maxLength={NOTE_LIMIT} onChange={(event) => setText(event.target.value)}
      placeholder={placeholder} readOnly={busy} ref={field} rows={3} value={text} />
    <Problem>{error || (text.length >= NOTE_LIMIT ? "That’s as much as one note holds. Put the rest in another." : "")}</Problem>
    <span className="student-note__actions">
      {onDelete ? <button className="teacher-quiet" disabled={busy} onClick={onDelete} type="button">Delete</button> : null}
      <EditActions busy={busy} onCancel={leave} saveDisabled={unchanged} saveLabel="Save note" />
    </span>
  </form>;
}

function NoteRow({ note, busy, held, onDelete, onEdited, onPhoto, onSave }: {
  note: StudentNote;
  busy: boolean;
  held: boolean;
  onDelete: () => Promise<string>;
  onEdited: Dispatch<SetStateAction<string[]>>;
  onPhoto: () => Promise<string>;
  onSave: (text: string) => Promise<string>;
}) {
  const row = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState<"" | "edit" | "delete">("");
  const [photo, setPhoto] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const day = dateLabel(dateKey(new Date(note.createdAt)), { day: "numeric", month: "short" });
  function close() {
    flushSync(() => { setOpen(""); setError(""); });
    row.current?.querySelector<HTMLElement>(".teacher-edit")?.focus({ preventScroll: true });
  }
  async function look() {
    setError("");
    if (photo) return setPhoto("");
    setLoading(true);
    try { setPhoto(await onPhoto()); }
    catch (caught) { setError(said(caught)); }
    setLoading(false);
  }
  return <li className="student-note" ref={row}>
    {note.thumb ? <button aria-expanded={Boolean(photo)} aria-label={`${photo ? "Close" : "Open"} the photo from ${day}`} className="student-note__thumb" disabled={loading} onClick={() => void look()} type="button">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={note.thumb} />
    </button> : <span className="student-note__kind">
      {note.kind === "voice" ? <Mic size={15} aria-hidden="true" /> : <Keyboard size={16} aria-hidden="true" />}
      <span className="visually-hidden">{note.kind === "voice" ? "Spoken" : "Typed"}</span>
    </span>}
    {open ? <NoteForm busy={busy} hidden={open === "delete"} id={note.id} label={note.thumb ? "What the photo shows" : "Note"} onClose={close} onDelete={() => setOpen("delete")}
      onEdited={onEdited} onSave={onSave} optional={Boolean(note.thumb)} start={note.text} />
      : <EditValue disabled={held} empty={!note.text} label={note.text ? "Change this note" : "Say what the photo shows"} onEdit={() => setOpen("edit")}>
        <span className="student-note__text">{note.text || "Add a few words"}</span>
        <small>{day}</small>
      </EditValue>}
    {open === "delete" ? <Ask busy={busy ? "Deleting…" : ""} onNo={() => { setError(""); setOpen("edit"); }} onYes={() => void onDelete().then(setError)} yes={note.thumb ? "Delete photo" : "Delete note"}>
      Delete this {note.thumb ? "photo" : "note"}?{note.organised ? " What the profile says stays." : ""}
    </Ask> : null}
    <Problem>{error}</Problem>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {photo ? <img alt={note.text || `The photo from ${day}`} className="student-note__photo" src={photo} /> : null}
  </li>;
}

/**
 * What she knows about a student, told however is easiest (22 December 2026,
 * Dan: "can she also voice dictate the information she knows about her
 * student … to build their profile"). She speaks, snaps or types; each note is
 * kept as she gave it, and Organise has Claude sort the new ones into the
 * profile above. What is sorted folds away, still hers to read or delete.
 */
export function StudentNotes({ studentId, name, token, record, page, disabled, onBusy, onForget, onHold, onRecord, onRewritten, profileReady }: {
  studentId: string;
  name: string;
  token: string;
  record: Notes;
  /** Their whole card: only what is marked as closing it takes these notes away. */
  page: RefObject<HTMLElement | null>;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  /** She left what wasn't kept, so this starts again. */
  onForget: () => void;
  /** Claude is writing the profile, so it can't be typed in meanwhile. */
  onHold: (held: boolean) => void;
  onRecord: (record: Notes) => void;
  /** The profile reads differently now: she is taken to it. */
  onRewritten: () => void;
  /** Saves what she has typed in the profile, and says which version stands. */
  profileReady: () => Promise<string | null>;
}) {
  const id = useId();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [typing, setTyping] = useState("");
  const [edited, setEdited] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "asking" | "photo" | "voice" | "save" | "organise" | "undo">("");
  const [asking, setAsking] = useState<"" | "discard" | "undo">("");
  const [error, setError] = useState("");
  const [organiseError, setOrganiseError] = useState("");
  const [news, setNews] = useState("");
  const [showSorted, setShowSorted] = useState(false);
  // Spoken and snapped notes go one at a time. One that couldn't be sent waits
  // here for Try again, or for the next one to take it along.
  const queue = useRef<NewStudentNote[]>([]);
  const [unsent, setUnsent] = useState(0);
  const [photos, setPhotos] = useState(0);
  const alive = useRef(true);
  const meter = useRef<HTMLImageElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLDivElement>(null);
  const live = () => alive.current && readSession() === token;
  const notes = record.notes ?? [];
  const waiting = notes.filter((note) => !note.organised);
  const sorted = notes.filter((note) => note.organised);
  const held = disabled || Boolean(busy);
  // Words still in a box would be left out, or lost as the notes move.
  const unready = held || Boolean(recording || edited.length);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  // The splat swells with her voice, so she can see that it hears her.
  useEffect(() => {
    if (!recording) return;
    let frame = requestAnimationFrame(function draw() {
      setSeconds(Math.min(VOICE_SECONDS, Math.floor((Date.now() - recording.startedAt) / 1000)));
      meter.current?.style.setProperty("--level", recording.level().toFixed(2));
      frame = requestAnimationFrame(draw);
    });
    return () => { cancelAnimationFrame(frame); recording.cancel(); };
  }, [recording]);
  useLeaveGuard(page, {
    unsaved: Boolean(recording || unsent || edited.length) || busy === "photo", busy: busy === "voice" || busy === "photo" || busy === "save",
    question: unsent + edited.length + (recording ? 1 : 0) > 1 ? "Leave without saving these notes?" : "Leave without saving this note?",
    onLeave: onForget,
  });

  function keepWaiting(notes: NewStudentNote[]) {
    queue.current = notes;
    setUnsent(notes.length);
    setPhotos(notes.filter((note) => "photo" in note).length);
  }
  /** What she pressed is back once its note is kept, so she can go straight on to the next. */
  function backTo(way: "speak" | "photo" | "type", first = () => {}) {
    flushSync(first);
    add.current?.querySelector<HTMLElement>(`[data-add="${way}"]`)?.focus({ preventScroll: true });
  }

  /** One change at a time, each answered with the whole page. Resolves to what went wrong, if anything did. */
  async function change(kind: "save" | "organise" | "undo", work: () => Promise<Notes>, done: string) {
    const holds = kind === "save" ? onBusy : onHold;
    setBusy(kind); setNews(""); setError(""); setOrganiseError(""); holds(true);
    try {
      const next = await work();
      if (live()) { onRecord(next); setNews(done); }
      return "";
    } catch (caught) {
      // Out of date: trying again starts from what is there now.
      const now = caught instanceof AdminApiError && caught.status === 409 ? await fetchStudentNotes(token, studentId).catch(() => null) : null;
      if (now && live()) onRecord(now);
      return said(caught);
    } finally {
      flushSync(() => { holds(false); setBusy(""); });
    }
  }

  async function send(more: NewStudentNote[], first = "") {
    const problems = new Set(first ? [first] : []);
    keepWaiting([...queue.current, ...more]);
    const way = queue.current.some((note) => "audio" in note) ? "speak" : "photo";
    setError(first); setNews(""); setAsking(""); onBusy(true);
    for (let at = 0; at < queue.current.length;) {
      const note = queue.current[at];
      setBusy("audio" in note ? "voice" : "photo");
      try {
        const next = await addStudentNote(token, studentId, note);
        if (!live()) break;
        onRecord(next); setNews("Added to their notes.");
      } catch (caught) {
        problems.add(said(caught));
        // No answer at all: the others would only meet the same.
        if (!live() || !(caught instanceof AdminApiError)) break;
        // Refused for now, it waits and the next goes ahead of it. With no words in it, or too big, it would only be refused again.
        if (![400, 413, 422].includes(caught.status)) { at += 1; continue; }
      }
      keepWaiting(queue.current.filter((other) => other !== note));
    }
    flushSync(() => { setError([...problems].join(" ")); setBusy(""); onBusy(false); });
    if (!queue.current.length) backTo(way);
  }

  async function speak() {
    setBusy("asking"); setError(""); setNews(""); setSeconds(0);
    try {
      const started = await recordVoice((audio, full) => {
        setRecording(null);
        if (audio) void send([{ id: crypto.randomUUID(), audio }], full ? "That’s three minutes, so this note ends there. Speak another for the rest." : "");
        else setError("Nothing was recorded. Try again.");
      });
      if (live()) setRecording(started);
      else started.cancel();
    } catch (caught) {
      setError(said(caught));
    }
    setBusy("");
  }

  async function addPhotos(chosen: File[]) {
    if (!chosen.length) return;
    setBusy("photo"); setPhotos(chosen.length); setError(""); onBusy(true);
    const ready: NewStudentNote[] = [];
    let problem = "";
    for (const file of chosen) {
      try { ready.push({ id: crypto.randomUUID(), ...await prepareNotePhoto(file) }); }
      catch (caught) { problem = said(caught); }
    }
    const missed = chosen.length - ready.length;
    await send(ready, missed && chosen.length > 1 ? `${missed} of ${chosen.length} photos ${missed === 1 ? "wasn’t" : "weren’t"} added. ${problem}` : problem);
  }

  function begin(kind: "organise" | "undo") {
    const work = profileReady().then(async (from) => {
      try { return await (kind === "organise" ? organiseStudent : undoOrganise)(token, studentId, from); }
      catch (caught) {
        // Only the answer may be lost, as when her phone locks: then the new profile is there already.
        const now = caught instanceof AdminApiError ? null : await fetchStudentNotes(token, studentId).catch(() => null);
        if (!now || now.planUpdatedAt === from) throw caught;
        return now;
      }
    }).finally(() => running.delete(studentId));
    running.set(studentId, { kind, work });
    return work;
  }
  async function rewrite(kind: "organise" | "undo") {
    setAsking("");
    const work = running.get(studentId)?.work ?? begin(kind);
    const problem = await change(kind, () => work, kind === "organise" ? "Sorted into their profile." : "Their profile is back as it was.");
    if (problem) setOrganiseError(problem);
    // She may be writing somewhere else by now.
    else if (live() && document.activeElement?.contains(files.current)) onRewritten();
  }
  const pickUp = useEffectEvent(() => { const found = running.get(studentId); if (found) void rewrite(found.kind); });
  useEffect(() => pickUp(), []);

  const row = (note: StudentNote) => <NoteRow busy={busy === "save"} held={held} key={note.id} note={note} onEdited={setEdited}
    onDelete={async () => {
      const problem = await change("save", () => deleteStudentNote(token, studentId, note.id), "Deleted.");
      if (!problem) backTo("type");
      return problem;
    }}
    onPhoto={() => fetchNotePhoto(token, studentId, note.id)}
    onSave={(text) => change("save", () => editStudentNote(token, studentId, note, text), "Saved.")} />;

  return <section aria-labelledby={`${id}-title`} className="student-notes">
    <h3 className="teacher-history__legend" id={`${id}-title`}>Notes<span className="visually-hidden"> about {name}</span></h3>
    <p className="visually-hidden" role="status">{news}</p>
    {recording ? <div aria-label="Recording" className="student-notes__voice" role="group">
      <button aria-label="Throw this recording away" className="teacher-pencil" onClick={() => backTo("speak", () => setRecording(null))} type="button"><Trash2 size={17} aria-hidden="true" /></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" className="student-notes__meter" ref={meter} src={SPLAT} />
      <span className="student-notes__clock"><span className="visually-hidden">Recording, </span>{clock(seconds)}<small> / {clock(VOICE_SECONDS)}</small></span>
      <button autoFocus className="button button--blue button--small" onClick={recording.stop} type="button">Done</button>
    </div> : busy === "voice" ? <Working>Writing it down…</Working>
      : busy === "photo" ? <Working>{photos > 1 ? `Adding ${photos} photos…` : "Adding the photo…"}</Working>
      : typing ? null : <div className="student-notes__add" ref={add}>
        {record.speech && canRecord() ? <button className="button button--outline button--small" data-add="speak" disabled={held} onClick={() => void speak()} type="button"><Mic size={15} aria-hidden="true" />Speak</button> : null}
        <button className="button button--outline button--small" data-add="photo" disabled={held} onClick={() => files.current?.click()} type="button"><Camera size={15} aria-hidden="true" />Photo</button>
        <button className="button button--outline button--small" data-add="type" disabled={held} onClick={() => setTyping(crypto.randomUUID())} type="button"><Keyboard size={16} aria-hidden="true" />Type</button>
      </div>}
    <input accept="image/*" aria-label="Photos to add" hidden multiple ref={files} type="file"
      onChange={(event) => { const chosen = [...event.target.files ?? []]; event.target.value = ""; void addPhotos(chosen); }} />
    {typing ? <NoteForm busy={busy === "save"} id={typing} label={`Note about ${name}`} onClose={() => backTo("type", () => setTyping(""))} onEdited={setEdited}
      onSave={(text) => change("save", () => {
        // Kept already, with only its answer lost: saving again changes that note.
        const kept = notes.find((note) => note.id === typing);
        return kept ? editStudentNote(token, studentId, kept, text) : addStudentNote(token, studentId, { id: typing, text });
      }, "Added to their notes.")} placeholder="Anything worth remembering for next time" start="" /> : null}
    {unsent && !recording && busy !== "voice" && busy !== "photo" ? <div className="teacher-inline-error" role="alert">
      <p>{error ? `${error} ` : ""}{unsent === 1 ? "This note is only here until it’s sent, so keep this page open." : `These ${unsent} notes are only here until they’re sent, so keep this page open.`}</p>
      <button autoFocus className="button button--outline button--small" disabled={held} hidden={asking === "discard"} onClick={() => void send([])} type="button">Try again</button>
      <button className="teacher-quiet" disabled={held} hidden={asking === "discard"} onClick={() => setAsking("discard")} type="button">Discard</button>
      {asking === "discard" ? <Ask onNo={() => setAsking("")} onYes={() => backTo("type", () => { keepWaiting([]); setError(""); setAsking(""); })} yes={unsent === 1 ? "Discard note" : `Discard ${unsent} notes`}>
        {unsent === 1 ? "Discard this note?" : `Discard these ${unsent} notes?`}
      </Ask> : null}
    </div> : <Problem>{error}</Problem>}
    {waiting.length ? <ul className="student-notes__list">{waiting.map(row)}</ul> : null}
    {busy === "organise" ? <Working>Organising their profile…</Working>
      : record.canOrganise ? <div className="student-notes__organise">
        <button className="button button--blue button--small" disabled={unready} onClick={() => void rewrite("organise")} type="button">Organise into their profile</button>
      </div> : null}
    <Problem>{organiseError}</Problem>
    {sorted.length || record.canUndo ? <div className="student-notes__sorted">
      {sorted.length ? <button aria-controls={`${id}-sorted`} aria-expanded={showSorted} className="teacher-quiet teacher-exact-toggle" disabled={sorted.some((note) => edited.includes(note.id))}
        onClick={() => setShowSorted(!showSorted)} type="button">
        <ChevronDown size={15} aria-hidden="true" />{sorted.length} {sorted.length === 1 ? "note" : "notes"} in the profile</button> : null}
      {record.canUndo ? <button className="teacher-quiet" disabled={unready} hidden={asking === "undo"} onClick={() => setAsking("undo")} type="button">Undo organising</button> : null}
    </div> : null}
    {asking === "undo" ? <Ask onNo={() => setAsking("")} onYes={() => void rewrite("undo")} yes="Yes, put it back">
      Put the profile back as it was? Anything you’ve changed in it since goes too, and notes you’ve deleted stay deleted.
    </Ask> : null}
    {sorted.length && showSorted ? <ul className="student-notes__list" id={`${id}-sorted`}>{sorted.map(row)}</ul> : null}
  </section>;
}
