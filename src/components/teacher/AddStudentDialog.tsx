"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { NewStudentForm } from "@/components/teacher/NewStudentForm";
import type { AdminStudent } from "@/lib/admin-api";
import { readSession } from "@/lib/auth-api";
import { keepDialogFocus, restoreDialogFocus } from "@/lib/dialog-focus";
import { useDialogBackdrop } from "@/lib/dialog-backdrop";
import { lockPageScroll } from "@/lib/scroll-lock";

/** Adds a student; all later work opens in their own card. */
export function AddStudentDialog({ token, onAdded, onClose }: {
  token: string;
  onAdded: (student: AdminStudent, next?: "lessons" | "welcome") => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const added = useRef(false);
  const backdrop = useDialogBackdrop(() => { if (!busy) onClose(); });
  useLayoutEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    const unlock = lockPageScroll();
    return () => {
      element?.close();
      unlock();
      if (!added.current) restoreDialogFocus(previous);
    };
  }, []);
  return <dialog className="teacher-lesson-dialog teacher-profile" ref={dialog} {...backdrop} aria-labelledby="teacher-add-student-title" onKeyDown={keepDialogFocus} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <button className="teacher-dialog-close" aria-label="Close" disabled={busy} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
    <h2 id="teacher-add-student-title">Add a student</h2>
    <NewStudentForm token={token} onBusy={setBusy} onAdded={(student, next) => {
      if (readSession() !== token) return;
      added.current = true;
      onAdded(student, next);
    }} offerNoLessons cancelLabel="Cancel" onCancel={onClose} />
  </dialog>;
}
