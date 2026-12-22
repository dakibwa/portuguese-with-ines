"use client";

import { FormEvent, type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { AssetMark } from "@/components/BrandMarks";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { browserTimeZone } from "@/lib/booking-api";
import { holdFocus } from "@/lib/dialog-focus";
import { AuthApiError, SessionStorageError, SIGN_IN_LINK_SENT, login, readSession, register, requestPasswordReset, requestSignInLink, storeSession, type Student } from "@/lib/auth-api";

/** `link` signs in by email, with no password (12 October 2026, Dan). */
type Mode = "signin" | "register" | "forgot" | "link";

/** Said once wherever the student is reading: the forgotten-password intro
    carries it, so the sent notice repeats it only back at signing in. */
const RESET_LINK_LIFETIME = "It works for one hour.";

/** The same, for a sign-in link. */
const SIGN_IN_LINK_LIFETIME = "It works for 30 minutes.";

/**
 * Sign in, create an account, or ask for a reset or sign-in link.
 *
 * Deliberately placed at the end of the booking flow rather than in front of
 * it: a student can see what is free before being asked to make an account,
 * which is the difference between an account being useful and being a toll.
 */
export function AuthPanel({
  initialMode = "signin",
  initialError = "",
  keepCopy = false,
  onSignedIn,
  heading,
  headingLang,
  headingLevel = 3,
  intro,
  signInOnly = false,
  emailLink = !signInOnly
}: {
  initialMode?: Mode;
  /** Why the panel opened, such as a sign-in link that had already been used. */
  initialError?: string;
  /**
   * The last step of a booking: the button keeps the booking's coral, and the
   * caller's intro (and a "Sign in" heading) holds across the two tabs.
   * Without it, the intro follows the tab, and so does a heading that names
   * one of them, or it would contradict it. A heading that names neither,
   * like "Your account" or "Almost there", always stays: the tabs alone name
   * the mode, and a heading repeating the selected tab only doubled it.
   */
  keepCopy?: boolean;
  onSignedIn: (student: Student) => void;
  heading?: string;
  /** The heading's own language, where it is not the page's. */
  headingLang?: string;
  headingLevel?: 2 | 3;
  intro?: string;
  /** Only signing in, with no tabs: Inês's schedule has no accounts to make. */
  signInOnly?: boolean;
  /** Offers a sign-in link by email: every student's way in, never Inês's. */
  emailLink?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const tabsId = useId();
  const tabRefs = useRef<Partial<Record<Mode, HTMLButtonElement | null>>>({});
  const [form, setForm] = useState({ name: "", email: "", password: "", nif: "" });
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");
  // Sign-up refused because the address already has an account: the error then
  // offers to sign in, with the address carried over.
  const [accountExists, setAccountExists] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const authRequest = useRef(0);
  useLayoutEffect(() => () => { authRequest.current += 1; }, []);

  // A stale error never follows the student to another form. The "reset link is
  // on its way" notice does stay when they go back to sign in: that is where
  // they wait for it.
  const [noticeFrom, setNoticeFrom] = useState<Mode>("forgot");
  function switchMode(next: Mode) {
    authRequest.current += 1;
    setBusy(false);
    setError("");
    setAccountExists(false);
    if (next !== "signin") setNotice("");
    setMode(next);
  }
  /** From the small buttons beneath the form, which go as its email takes over. */
  function turnTo(next: Mode) {
    const giveFocusBack = holdFocus();
    switchMode(next);
    giveFocusBack(() => emailRef.current);
  }
  // Asking for a link is its own small task, like a forgotten password, so it
  // leaves the tabs and Google behind.
  const byEmail = mode === "forgot" || mode === "link";
  // The two tabs follow the usual keys: arrows move between them, Home and End
  // go to the first and last, and focus follows the choice.
  function tabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const order: Mode[] = ["register", "signin"];
    const index = Math.max(0, order.indexOf(mode));
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown" ? order[(index + 1) % order.length]
        : event.key === "ArrowLeft" || event.key === "ArrowUp" ? order[(index + order.length - 1) % order.length]
          : event.key === "Home" ? order[0]
            : event.key === "End" ? order[order.length - 1]
              : null;
    if (!next) return;
    event.preventDefault();
    switchMode(next);
    tabRefs.current[next]?.focus();
  }
  const [busy, setBusy] = useState(false);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const headingNamesTab = !heading || heading === "Sign in";
  const introText =
    mode === "forgot"
      ? `You’ll get a link by email to choose a new one. ${RESET_LINK_LIFETIME}`
      : mode === "link"
        ? `You’ll get a link by email that signs you in, no password needed. ${SIGN_IN_LINK_LIFETIME}`
      : mode === "register" && !keepCopy
        ? "Keeps all your lessons in one place, so you can change them yourself."
        : intro;

  function update(patch: Partial<typeof form>) {
    setForm((current) => ({ ...current, ...patch }));
    setError("");
    setAccountExists(false);
  }

  // The address is already filled in, so the password is all that's left.
  function signInInstead() {
    switchMode("signin");
    window.requestAnimationFrame(() => passwordRef.current?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const request = ++authRequest.current;
    const session = readSession();
    const giveFocusBack = holdFocus();
    setBusy(true);
    setError("");
    setAccountExists(false);
    setNotice("");

    try {
      if (mode === "forgot") {
        await requestPasswordReset(form.email.trim());
        if (request !== authRequest.current || readSession() !== session) return;
        setNoticeFrom("forgot");
        setNotice("If that email has an account, a reset link is on its way.");
        return;
      }
      if (mode === "link") {
        await requestSignInLink(form.email.trim());
        if (request !== authRequest.current || readSession() !== session) return;
        setNoticeFrom("link");
        setNotice(SIGN_IN_LINK_SENT);
        return;
      }

      const result =
        mode === "register"
          ? await register({
              name: form.name.trim(),
              email: form.email.trim(),
              password: form.password,
              nif: form.nif.trim(),
              timezone: browserTimeZone()
            })
          : await login({ email: form.email.trim(), password: form.password });

      if (request !== authRequest.current || readSession() !== session) return;
      storeSession(result.session);
      onSignedIn(result.student);
    } catch (caught) {
      if (request !== authRequest.current || readSession() !== session) return;
      setError(mode === "register" && caught instanceof SessionStorageError
        ? `Your account was created. ${caught.message}`
        : caught instanceof Error ? caught.message : "That didn’t work. Please try again.");
      setAccountExists(mode === "register" && (
        caught instanceof SessionStorageError || caught instanceof AuthApiError && caught.status === 409
      ));
    } finally {
      if (request === authRequest.current) {
        setBusy(false);
        giveFocusBack();
      }
    }
  }

  return (
    <div className="auth-panel">
      <AssetMark asset="/visuals/v2-splats/built-around-you-splat-v2.svg" className="auth-panel__mark" />
      {/* A "Sign in" heading follows the mode, or it contradicts the active
          tab. Any other heading, such as "Your account", stays put rather
          than repeating the selected tab above it. Forgotten password is its
          own task, so it overrides the copy either way. */}
      <Heading lang={byEmail ? undefined : headingLang}>
        {mode === "forgot"
          ? "Forgotten password"
          : mode === "link"
            ? "Sign in by email"
          : mode === "register" && !keepCopy && headingNamesTab
            ? "Create an account"
            : heading}
      </Heading>
      {introText ? <p className="auth-panel__intro">{introText}</p> : null}

      {/* Booking terms and privacy share one disclosure on the page,
          so signing up carries no explanatory copy of its own. */}
      {!byEmail ? <GoogleSignInButton
          key={`google-${mode}`}
          onError={(message) => {
            setAccountExists(false);
            setError(message);
          }}
          onSignedIn={onSignedIn}
        /> : null}

      {/* Creating an account leads, because at the end of a booking most people
          have never been here before. Signing in follows it rather than
          fronting it, and the surfaces that are only ever reached by a
          returning student open on it instead. */}
      {!byEmail && !signInOnly ? (
        <div aria-label="Your account" className={`auth-tabs auth-tabs--${mode}`} role="tablist">
          <span aria-hidden="true" className="auth-tabs__thumb" />
          <button
            aria-controls={`${tabsId}-panel`}
            aria-selected={mode === "register"}
            className={mode === "register" ? "is-active" : ""}
            id={`${tabsId}-register`}
            onClick={() => switchMode("register")}
            onKeyDown={tabKey}
            ref={(element) => { tabRefs.current.register = element; }}
            role="tab"
            tabIndex={mode === "register" ? 0 : -1}
            type="button"
          >
            Create account
          </button>
          <button
            aria-controls={`${tabsId}-panel`}
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "is-active" : ""}
            id={`${tabsId}-signin`}
            onClick={() => switchMode("signin")}
            onKeyDown={tabKey}
            ref={(element) => { tabRefs.current.signin = element; }}
            role="tab"
            tabIndex={mode === "signin" ? 0 : -1}
            type="button"
          >
            Sign in
          </button>
        </div>
      ) : null}

      <form
        aria-labelledby={!byEmail && !signInOnly ? `${tabsId}-${mode}` : undefined}
        className="auth-panel__form"
        id={`${tabsId}-panel`}
        key={mode}
        onSubmit={submit}
        role={!byEmail && !signInOnly ? "tabpanel" : undefined}
      >
        {mode === "register" ? (
          <label>
            <span>Your name</span>
            <input
              autoComplete="name"
              onChange={(event) => update({ name: event.target.value })}
              required
              value={form.name}
            />
          </label>
        ) : null}

        <label>
          <span>Email</span>
          <input
            aria-describedby={error ? `${tabsId}-error` : undefined}
            aria-invalid={Boolean(error) || undefined}
            autoCapitalize="none"
            autoComplete="email"
            onChange={(event) => update({ email: event.target.value })}
            ref={emailRef}
            required
            spellCheck={false}
            type="email"
            value={form.email}
          />
        </label>

        {!byEmail ? (
          <label>
            <span>Password</span>
            <input
              aria-describedby={[mode === "register" ? `${tabsId}-hint` : "", error ? `${tabsId}-error` : ""].filter(Boolean).join(" ") || undefined}
              aria-invalid={Boolean(error) || undefined}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              minLength={mode === "register" ? 8 : undefined}
              onChange={(event) => update({ password: event.target.value })}
              ref={passwordRef}
              required
              type="password"
              value={form.password}
            />
            {mode === "register" ? <small id={`${tabsId}-hint`}>At least 8 characters.</small> : null}
          </label>
        ) : null}

        {mode === "register" ? (
          <label>
            <span>NIF</span>
            {/* What it is for is its placeholder, as in Your details. */}
            <input
              aria-label="NIF (optional, for your receipts)"
              autoComplete="off"
              inputMode="numeric"
              maxLength={20}
              onChange={(event) => update({ nif: event.target.value })}
              placeholder="Optional, for receipts"
              value={form.nif}
            />
          </label>
        ) : null}

        {error ? (
          <div className="booking-alert booking-alert--error" id={`${tabsId}-error`} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div className="booking-alert__body">
              <p>{error}</p>
              {accountExists ? (
                <div className="booking-alert__actions">
                  <button className="button button--outline button--compact" onClick={signInInstead} type="button">
                    Sign in
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Good news, so it reads as the site's calm success panel rather
            than a coral warning. */}
        {notice ? (
          <div className="booking-outcome" role="status">
            <CheckCircle2 size={20} aria-hidden="true" />
            <p>{byEmail ? notice : `${notice} ${noticeFrom === "link" ? SIGN_IN_LINK_LIFETIME : RESET_LINK_LIFETIME}`}</p>
          </div>
        ) : null}

        <button className={`button ${keepCopy ? "button--coral" : "button--blue"} booking-confirm-button`} disabled={busy} type="submit">
          {busy
            ? mode === "register" ? "Creating your account…" : byEmail ? "Sending…" : "Signing in…"
            : mode === "register"
              ? "Create my account"
              : mode === "forgot"
                ? "Email me a reset link"
                : mode === "link"
                  ? "Email me a sign-in link"
                  : "Sign in"}
        </button>
      </form>

      {/* Only someone signing in has a password to forget, so creating an
          account carries no recovery link. */}
      {mode !== "register" ? (
        <p className="auth-panel__aside" key={`aside-${mode}`}>
          {byEmail ? (
            <button className="teacher-quiet" onClick={() => turnTo("signin")} type="button">
              Back to signing in
            </button>
          ) : (
            <>
              {/* Students Inês brought may never have chosen a password;
                  her own schedule signs in with one, or with Google. Two
                  short labels, so they share a row on a phone (27 October
                  2026, Dan). */}
              {emailLink ? (
                <button className="teacher-quiet" onClick={() => turnTo("link")} type="button">
                  Email a link
                </button>
              ) : null}
              <button className="teacher-quiet" onClick={() => turnTo("forgot")} type="button">
                Forgot password
              </button>
            </>
          )}
        </p>
      ) : null}
    </div>
  );
}
