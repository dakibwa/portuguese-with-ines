"use client";

export const SESSION_KEY = "ines-student-session";
export const SESSION_CHANGE_EVENT = "ines:student-session-change";

/**
 * The session lives in localStorage rather than a cookie: the site and the
 * booking API are on different origins, so a cookie would have to be
 * SameSite=None and would be dropped by any browser blocking third-party
 * cookies. A bearer token sent explicitly avoids that entirely.
 */
export function readSession() {
  try {
    return window.localStorage.getItem(SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

/** For useSyncExternalStore: the session changed here or in another tab. */
export function subscribeToSession(onChange: (event: Event) => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
