"use client";

import { studentMark } from "@/lib/student-marks";

/**
 * The student's splat when they have chosen one, otherwise their initial in a
 * blue circle: the same mark in the menu button and in Your details.
 */
export function AccountAvatar({ className = "", mark, name }: { className?: string; mark?: string; name: string }) {
  const splat = studentMark(mark);
  // The first character as written, whole even outside the Basic Latin.
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";
  if (splat) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" aria-hidden="true" className={`account-avatar account-avatar--splat ${className}`} src={splat.src} />;
  }
  return initial ? <span aria-hidden="true" className={`account-avatar ${className}`}>{initial}</span> : null;
}
