"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { AskFirst, CancelEdit, EditValue } from "@/components/teacher/EditControls";
import { confirmEmailChange, readSession, requestEmailChange, requestPasswordReset, type Student } from "@/lib/auth-api";

/** Her sign-in details use the same verified email and reset links as an account. */
export function TeacherAccountProfile({ token, student, disabled, unsavedHours, onBusyChange, onStudentChange, onSignOut }: {
  token: string;
  student: Student;
  disabled: boolean;
  /** Weekly hours she has changed and not saved, which signing out would lose. */
  unsavedHours: boolean;
  onBusyChange: (busy: boolean) => void;
  onStudentChange: (student: Student) => void;
  onSignOut: () => void;
}) {
  const [editingEmail, setEditingEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [emailPending, setEmailPending] = useState("");
  const [busy, setBusy] = useState<"email" | "password" | "confirm" | "">("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [leaving, setLeaving] = useState(false);
  const request = useRef(0);
  const confirmation = useRef<ReturnType<typeof confirmEmailChange> | null>(null);
  useEffect(() => () => {
    request.current += 1;
    onBusyChange(false);
  }, [onBusyChange]);

  useEffect(() => {
    if (!confirmation.current) {
      const url = new URL(window.location.href);
      const changeToken = url.searchParams.get("emailToken");
      if (!changeToken || readSession() !== token) return;
      // Keep the one-use token out of later URLs and screenshots.
      url.searchParams.delete("emailToken");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      confirmation.current = confirmEmailChange(token, changeToken);
    }
    let active = true;
    setBusy("confirm");
    onBusyChange(true);
    setError("");
    confirmation.current
      .then(result => {
        if (!active || readSession() !== (result.session ?? token)) return;
        if (result.student.id !== student.id || result.student.role !== "teacher") throw new Error("Your account changed while confirming this email. Please sign in again.");
        onStudentChange(result.student);
        setEmailPending("");
        setEditingEmail(false);
        setNote("Your sign-in email has been updated.");
      })
      .catch(caught => {
        if (active) setError(caught instanceof Error ? caught.message : "That link couldn’t be used. Please request a new one.");
      })
      .finally(() => {
        if (active) {
          setBusy("");
          onBusyChange(false);
        }
      });
    return () => { active = false; };
    // Only the arrival link starts confirmation. A verified reply renews the
    // token while this same form stays open; that must not consume it twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeEmail(event: FormEvent) {
    event.preventDefault();
    if (busy || disabled) return;
    const current = ++request.current;
    setBusy("email");
    onBusyChange(true);
    setError("");
    setNote("");
    try {
      const result = await requestEmailChange(token, email.trim());
      if (current !== request.current || readSession() !== token) return;
      setEmailPending(result.pending);
      setEditingEmail(false);
      setEmail("");
    } catch (caught) {
      if (current === request.current && readSession() === token) setError(caught instanceof Error ? caught.message : "The confirmation email couldn’t be sent. Please try again.");
    } finally {
      if (current === request.current) {
        setBusy("");
        onBusyChange(false);
      }
    }
  }

  async function changePassword() {
    if (busy || disabled) return;
    const current = ++request.current;
    setBusy("password");
    onBusyChange(true);
    setError("");
    setNote("");
    try {
      await requestPasswordReset(student.email);
      if (current !== request.current || readSession() !== token) return;
      setNote(`Check ${student.email} for a link to choose a new password. It works for one hour.`);
    } catch (caught) {
      if (current === request.current && readSession() === token) setError(caught instanceof Error ? caught.message : "The password reset link couldn’t be sent. Please try again.");
    } finally {
      if (current === request.current) {
        setBusy("");
        onBusyChange(false);
      }
    }
  }

  // Closed again, focus goes back to the value that opened the field.
  const card = useRef<HTMLElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editingEmail && (document.activeElement === document.body || !document.activeElement))
      card.current?.querySelector<HTMLElement>('[data-field="email"] [data-edit]')?.focus({ preventScroll: true });
    wasEditing.current = editingEmail;
  }, [editingEmail]);

  const locked = disabled || Boolean(busy);
  const problem = error ? <p className="teacher-inline-error" role="alert">{error}</p> : null;
  const asking = leaving && unsavedHours;
  const at = student.email.indexOf("@");
  return (
    <section className="teacher-account my-lessons__details" aria-labelledby="teacher-account-title" ref={card}>
      {/* Use the same editable rows as student account details. */}
      <div className="teacher-account__heading">
        <div>
          <h2 id="teacher-account-title">Your profile</h2>
          <p>{student.name}</p>
        </div>
        <button className="teacher-quiet" disabled={locked} hidden={asking} onClick={() => unsavedHours ? setLeaving(true) : onSignOut()} type="button">Sign out</button>
      </div>
      {asking ? (
        <div className="teacher-ask">
          <p id="teacher-sign-out">Sign out and lose the weekly hours you haven’t saved?</p>
          <AskFirst id="teacher-sign-out" onNo={() => setLeaving(false)} onYes={onSignOut} yes="Yes, sign out" />
        </div>
      ) : null}
      <div className="my-lessons__facts">
        <div className="my-lessons__fact" data-field="email">
          <span className="my-lessons__fact-label">Sign-in email</span>
          {editingEmail ? (
            <form className="my-lessons__edit" onSubmit={changeEmail}
              onKeyDown={event => { if (event.key === "Escape" && !locked) { event.preventDefault(); event.stopPropagation(); setEditingEmail(false); } }}>
              <input aria-label="Sign-in email" autoCapitalize="none" autoComplete="email" autoCorrect="off" autoFocus disabled={locked} onChange={event => { setEmail(event.target.value); setError(""); }} required spellCheck={false} type="email" value={email} />
              <span className="teacher-edit-actions">
                <button className="button button--blue button--small" disabled={locked || !email.trim() || email.trim().toLowerCase() === student.email.toLowerCase()} type="submit">{busy === "email" ? "Sending…" : "Send confirmation link"}</button>
                <CancelEdit disabled={locked} onCancel={() => setEditingEmail(false)} />
              </span>
              {problem}
              <p className="my-lessons__details-note">It changes once you open the link we send to the new address.</p>
            </form>
          ) : (
            <span className="my-lessons__fact-value">
              {/* A long address breaks after its @, never mid-word. */}
              <EditValue disabled={locked} field="email" label="Change email" onEdit={() => { setEditingEmail(true); setEmail(student.email); setError(""); setNote(""); }}>
                <span>{at < 0 ? student.email : <>{student.email.slice(0, at)}@<wbr />{student.email.slice(at + 1)}</>}</span>
              </EditValue>
              {emailPending ? <small className="my-lessons__details-note" role="status">Waiting for you to confirm <strong>{emailPending}</strong> from the link we sent.</small> : null}
            </span>
          )}
        </div>
        <div className="my-lessons__fact" data-field="password">
          {/* Nothing to show for a password: its quiet button, where the value
              would be, says what happens. */}
          <span className="my-lessons__fact-label">Password</span>
          <button className="teacher-quiet" disabled={locked} onClick={() => void changePassword()} type="button">{busy === "password" ? "Sending…" : "Send reset link"}</button>
        </div>
      </div>
      {busy === "confirm" ? <p className="my-lessons__details-note" role="status">Confirming your sign-in email…</p> : null}
      {note ? (
        <div className="booking-outcome my-lessons__details-outcome" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <p>{note}</p>
        </div>
      ) : null}
      {editingEmail ? null : problem}
    </section>
  );
}
