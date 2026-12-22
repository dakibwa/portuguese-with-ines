"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Camera, ChevronDown, Keyboard, Mic, Trash2 } from "lucide-react";
import { AskFirst, EditActions, EditValue } from "@/components/teacher/EditControls";
import {
  AdminApiError,
  addStudentNote,
  deleteStudentNote,
  editStudentNote,
  fetchNotePhoto,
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

/** Her words in a box that opens where they read: the tick saves, the cross and Escape change nothing. */
function NoteForm({ busy, label, optional, placeholder, start, onClose, onDelete, onSave }: {
  busy: boolean;
  label: string;
  /** A photo needs no words. */
  optional?: boolean;
  placeholder?: string;
  start: string;
  onClose: () => void;
  onDelete?: () => void;
  /** Resolves to what went wrong, or to nothing once it is kept. */
  onSave: (text: string) => Promise<string>;
}) {
  const [text, setText] = useState(start);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.setSelectionRange(field.current.value.length, field.current.value.length); }, []);
  const unchanged = text.trim() === start.trim() || (!optional && !text.trim());
  async function save() {
    if (unchanged || busy) return;
    const problem = await onSave(text.trim());
    if (!problem) return onClose();
    setError(problem);
    field.current?.focus({ preventScroll: true });
  }
  return <form className="student-note__form"
    onKeyDown={(event) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void save(); }
    }}
    onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <textarea aria-label={label} autoFocus className="teacher-settings__textarea" maxLength={NOTE_LIMIT} onChange={(event) => setText(event.target.value)}
      placeholder={placeholder} readOnly={busy} ref={field} rows={3} value={text} />
    <Problem>{error}</Problem>
    <span className="student-note__actions">
      {onDelete ? <button className="teacher-quiet" disabled={busy} onClick={onDelete} type="button">Delete</button> : null}
      <EditActions busy={busy} onCancel={onClose} saveDisabled={unchanged} saveLabel="Save note" />
    </span>
  </form>;
}

function NoteRow({ note, busy, held, onDelete, onPhoto, onSave }: {
  note: StudentNote;
  busy: boolean;
  held: boolean;
  onDelete: () => Promise<string>;
  onPhoto: () => Promise<string>;
  onSave: (text: string) => Promise<string>;
}) {
  const id = useId();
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
    {open === "edit" ? <NoteForm busy={busy} label={note.thumb ? "What the photo shows" : "Note"} onClose={close} onDelete={() => setOpen("delete")} onSave={onSave} optional={Boolean(note.thumb)} start={note.text} />
      : open === "delete" ? <div className="student-note__ask">
        <p id={`${id}-ask`}>Delete this {note.thumb ? "photo" : "note"}?{note.organised ? " What the profile says stays." : ""}</p>
        <AskFirst busy={busy ? "Deleting…" : ""} id={`${id}-ask`} onNo={close} onYes={() => void onDelete().then(setError)} yes={note.thumb ? "Delete photo" : "Delete note"} />
      </div>
      : <EditValue disabled={held} empty={!note.text} label={note.text ? "Change this note" : "Say what the photo shows"} onEdit={() => setOpen("edit")}>
        <span className="student-note__text">{note.text || "Add a few words"}</span>
        <small>{day}</small>
      </EditValue>}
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
export function StudentNotes({ studentId, name, token, record, page, disabled, onBusy, onHold, onRecord, onOrganised, profileReady }: {
  studentId: string;
  name: string;
  token: string;
  record: Notes;
  /** Their whole page: nothing pressed on it takes these notes away. */
  page: RefObject<HTMLElement | null>;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  /** Claude is writing the profile, so it can't be typed in meanwhile. */
  onHold: (held: boolean) => void;
  onRecord: (record: Notes) => void;
  onOrganised: () => void;
  /** Saves what she has typed in the profile, and says which version stands. */
  profileReady: () => Promise<string | null>;
}) {
  const id = useId();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [typing, setTyping] = useState("");
  const [busy, setBusy] = useState<"" | "asking" | "photo" | "voice" | "save" | "organise" | "undo">("");
  const [error, setError] = useState("");
  const [organiseError, setOrganiseError] = useState("");
  const [news, setNews] = useState("");
  const [showSorted, setShowSorted] = useState(false);
  // Spoken and snapped notes go one at a time. One that couldn't be sent waits
  // here for Try again, or for the next one to take it along.
  const queue = useRef<NewStudentNote[]>([]);
  const [unsent, setUnsent] = useState(0);
  const alive = useRef(true);
  const meter = useRef<HTMLImageElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLDivElement>(null);
  const live = () => alive.current && readSession() === token;
  const notes = record.notes ?? [];
  const waiting = notes.filter((note) => !note.organised);
  const sorted = notes.filter((note) => note.organised);
  const held = disabled || Boolean(busy);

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
    unsaved: Boolean(recording || unsent || typing), busy: busy === "voice" || busy === "photo" || busy === "save",
    question: "Leave without saving this note?",
    onLeave: () => { setRecording(null); setTyping(""); forgetUnsent(); },
  });

  function forgetUnsent() { queue.current = []; setUnsent(0); setError(""); }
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
      return said(caught);
    } finally {
      flushSync(() => { holds(false); setBusy(""); });
    }
  }

  async function send(more: NewStudentNote[], problem = "") {
    queue.current = [...queue.current, ...more];
    setUnsent(queue.current.length); setError(""); setNews("");
    setBusy(queue.current.some((note) => "audio" in note) ? "voice" : "photo"); onBusy(true);
    while (queue.current.length) {
      try {
        const next = await addStudentNote(token, studentId, queue.current[0]);
        if (!live()) break;
        onRecord(next); setNews("Added to their notes.");
      } catch (caught) {
        problem = said(caught);
        // No words in it, or too big: sending it again would only fail again.
        if (!(caught instanceof AdminApiError && [400, 413, 422].includes(caught.status))) break;
      }
      queue.current = queue.current.slice(1);
      setUnsent(queue.current.length);
    }
    flushSync(() => { setError(problem); setBusy(""); onBusy(false); });
  }

  async function speak() {
    setBusy("asking"); setError(""); setNews(""); setSeconds(0);
    try {
      const started = await recordVoice((audio) => {
        setRecording(null);
        if (audio) void send([{ id: crypto.randomUUID(), audio }]).then(() => backTo("speak"));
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
    setBusy("photo"); setError("");
    const ready: NewStudentNote[] = [];
    let problem = "";
    for (const file of chosen) {
      try { ready.push({ id: crypto.randomUUID(), ...await prepareNotePhoto(file) }); }
      catch (caught) { problem = said(caught); }
    }
    await send(ready, problem);
    backTo("photo");
  }

  async function organise() {
    const problem = await change("organise", async () => organiseStudent(token, studentId, await profileReady()), "Their profile is up to date.");
    if (problem) setOrganiseError(problem);
    else onOrganised();
  }

  const row = (note: StudentNote) => <NoteRow busy={busy === "save"} held={held} key={note.id} note={note}
    onDelete={async () => {
      const problem = await change("save", () => deleteStudentNote(token, studentId, note.id), "Deleted.");
      if (!problem) backTo("type");
      return problem;
    }}
    onPhoto={() => fetchNotePhoto(token, studentId, note.id)}
    onSave={(text) => change("save", () => editStudentNote(token, studentId, note, text), "Saved.")} />;

  return <section aria-label={`Notes about ${name}`} className="student-notes">
    <p className="visually-hidden" role="status">{news}</p>
    {recording ? <div aria-label="Recording" className="student-notes__voice" role="group">
      <button aria-label="Throw this recording away" className="teacher-pencil" onClick={() => backTo("speak", () => setRecording(null))} type="button"><Trash2 size={17} aria-hidden="true" /></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" className="student-notes__meter" ref={meter} src={SPLAT} />
      <span className="student-notes__clock"><span className="visually-hidden">Recording, </span>{clock(seconds)}<small> / {clock(VOICE_SECONDS)}</small></span>
      <button autoFocus className="button button--blue button--small" onClick={recording.stop} type="button">Done</button>
    </div> : busy === "voice" ? <Working>Writing it down…</Working>
      : busy === "photo" ? <Working>{unsent > 1 ? `Adding ${unsent} photos…` : "Adding the photo…"}</Working>
      : typing ? null : <div className="student-notes__add" ref={add}>
        {record.speech && canRecord() ? <button className="button button--outline button--small" data-add="speak" disabled={held} onClick={() => void speak()} type="button"><Mic size={15} aria-hidden="true" />Speak</button> : null}
        <button className="button button--outline button--small" data-add="photo" disabled={held} onClick={() => files.current?.click()} type="button"><Camera size={15} aria-hidden="true" />Photo</button>
        <button className="button button--outline button--small" data-add="type" disabled={held} onClick={() => setTyping(crypto.randomUUID())} type="button"><Keyboard size={16} aria-hidden="true" />Type</button>
      </div>}
    <input accept="image/*" aria-label="Photos to add" hidden multiple ref={files} type="file"
      onChange={(event) => { const chosen = [...event.target.files ?? []]; event.target.value = ""; void addPhotos(chosen); }} />
    {typing ? <NoteForm busy={busy === "save"} label={`Note about ${name}`} onClose={() => backTo("type", () => setTyping(""))}
      onSave={(text) => change("save", () => addStudentNote(token, studentId, { id: typing, text }), "Added to their notes.")} placeholder="Anything worth remembering for next time" start="" /> : null}
    {unsent && !recording && busy !== "voice" && busy !== "photo" ? <div className="teacher-inline-error" role="alert">
      <p>{error || `${unsent === 1 ? "One note isn’t" : `${unsent} notes aren’t`} saved yet.`}</p>
      <button className="button button--outline button--small" disabled={held} onClick={() => void send([])} type="button">Try again</button>
      <button className="teacher-quiet" disabled={held} onClick={() => backTo("type", forgetUnsent)} type="button">Discard</button>
    </div> : <Problem>{error}</Problem>}
    {waiting.length ? <ul className="student-notes__list">{waiting.map(row)}</ul> : null}
    {busy === "organise" ? <Working>Organising their profile…</Working>
      : record.canOrganise ? <div className="student-notes__organise">
        <button className="button button--blue button--small" disabled={held || Boolean(recording)} onClick={() => void organise()} type="button">Organise into their profile</button>
      </div> : null}
    <Problem>{organiseError}</Problem>
    {sorted.length || record.canUndo ? <div className="student-notes__sorted">
      {sorted.length ? <button aria-controls={`${id}-sorted`} aria-expanded={showSorted} className="teacher-quiet teacher-exact-toggle" onClick={() => setShowSorted(!showSorted)} type="button">
        <ChevronDown size={15} aria-hidden="true" />{sorted.length} {sorted.length === 1 ? "note" : "notes"} in the profile</button> : null}
      {record.canUndo ? <button className="teacher-quiet" disabled={held || Boolean(recording)} type="button"
        onClick={() => void change("undo", async () => undoOrganise(token, studentId, await profileReady()), "Their profile is back as it was.").then(setOrganiseError)}>Undo organising</button> : null}
    </div> : null}
    {sorted.length && showSorted ? <ul className="student-notes__list" id={`${id}-sorted`}>{sorted.map(row)}</ul> : null}
  </section>;
}
