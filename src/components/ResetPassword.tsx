"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { SITE_BASE_PATH } from "@/lib/paths";
import { AuthApiError, readSession, resetPassword, SessionStorageError, storeSession } from "@/lib/auth-api";
import { deferred } from "@/lib/deferred";
import { holdFocus } from "@/lib/dialog-focus";

const { Component: AuthPanel, load: loadAuthPanel } = deferred(
  () => import("@/components/AuthPanel").then((module) => module.AuthPanel),
  { waiting: "Loading…" }
);

export function ResetPassword() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  // The server turned the link down, so the only way on is a new one.
  const [linkRefused, setLinkRefused] = useState(false);
  const router = useRouter();
  // Nothing here works without a link, so asking for one takes the form's place.
  const [askForLink, setAskForLink] = useState(false);
  const [done, setDone] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [teacher, setTeacher] = useState(false);
  const [storageNote, setStorageNote] = useState("");
  const [busy, setBusy] = useState(false);
  const resetToken = useRef<string | null>(null);
  const resetRequest = useRef(0);
  const fieldId = useId();
  useLayoutEffect(() => () => { resetRequest.current += 1; }, []);

  useEffect(() => {
    const found = new URLSearchParams(window.location.search).get("token") || resetToken.current;
    resetToken.current = found;
    // The form waits for the other panel's code, so nothing stands in between.
    if (!found) void loadAuthPanel().catch(() => {}).then(() => setAskForLink(true));
    setToken(found);
    // Retain it across an effect restart after clearing the address, including
    // Strict Mode's replay. It stays out of history and screenshots.
    if (found) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;

    if (password !== confirm) {
      setError("Those two passwords don’t match.");
      return;
    }

    const request = ++resetRequest.current;
    const session = readSession();
    const giveFocusBack = holdFocus();
    setBusy(true);
    setError("");
    setLinkRefused(false);

    try {
      const result = await resetPassword(token, password);
      if (request !== resetRequest.current) return;
      const canSignIn = readSession() === session;
      let saved = false;
      if (canSignIn) {
        try {
          storeSession(result.session);
          saved = true;
        } catch (caught) {
          if (!(caught instanceof SessionStorageError)) throw caught;
          setStorageNote(caught.message);
        }
      }
      setSignedIn(saved);
      setTeacher(result.student.role === "teacher");
      setDone(true);
    } catch (caught) {
      if (request !== resetRequest.current) return;
      setError(caught instanceof Error ? caught.message : "That didn’t work. Please request a new link.");
      setLinkRefused(caught instanceof AuthApiError);
      // Here before it is pressed for, so the way on opens at once.
      if (caught instanceof AuthApiError) loadAuthPanel().catch(() => {});
    } finally {
      if (request === resetRequest.current) {
        setBusy(false);
        giveFocusBack();
      }
    }
  }

  function openAskForLink() {
    const giveFocusBack = holdFocus();
    setAskForLink(true);
    giveFocusBack(() => document.querySelector<HTMLInputElement>('.auth-panel input[type="email"]'));
  }

  if (done) {
    return (
      <div className="booking-outcome" role="status">
        <CheckCircle2 size={20} aria-hidden="true" />
        <div>
          <strong>Your password has been changed.</strong>
          <p>{signedIn ? "You’re signed in." : storageNote || "You can now sign in with it."}</p>
          <a className="button button--blue button--compact" href={`${SITE_BASE_PATH}${signedIn && teacher ? "/schedule/?tab=profile" : "/book/?view=lessons"}`}>
            {!signedIn ? "Sign in" : teacher ? "Go to your profile" : "Go to your lessons"}
          </a>
        </div>
      </div>
    );
  }

  if (askForLink) {
    return (
      <AuthPanel
        heading="Your account"
        headingLevel={2}
        initialMode="forgot"
        onSignedIn={(account) => router.push(account.role === "teacher" ? "/schedule/" : "/book/?view=lessons")}
      />
    );
  }

  return (
    <div className="auth-panel">
      <form className="auth-panel__form" onSubmit={submit}>
        <label>
          <span>New password</span>
          <input
            aria-describedby={`${fieldId}-hint${error ? ` ${fieldId}-error` : ""}`}
            aria-invalid={Boolean(error) || undefined}
            autoComplete="new-password"
            disabled={!token}
            minLength={8}
            onChange={(event) => { setPassword(event.target.value); if (token && !linkRefused) setError(""); }}
            required
            type="password"
            value={password}
          />
          <small id={`${fieldId}-hint`}>At least 8 characters.</small>
        </label>

        <label>
          <span>New password, again</span>
          <input
            aria-describedby={error ? `${fieldId}-error` : undefined}
            aria-invalid={Boolean(error) || undefined}
            autoComplete="new-password"
            disabled={!token}
            minLength={8}
            onChange={(event) => { setConfirm(event.target.value); if (token && !linkRefused) setError(""); }}
            required
            type="password"
            value={confirm}
          />
        </label>

        {error ? (
          <div className="booking-alert booking-alert--error" id={`${fieldId}-error`} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div className="booking-alert__body">
              <p>{error}</p>
              {linkRefused ? (
                <div className="booking-alert__actions">
                  <button className="button button--outline button--compact" onClick={openAskForLink} type="button">Ask for a new link</button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <button className="button button--blue booking-confirm-button" disabled={!token || busy} type="submit">
          {busy ? "Saving…" : "Save my new password"}
        </button>
      </form>
    </div>
  );
}
