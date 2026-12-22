import { deferred } from "@/lib/deferred";

/*
 * Her homework comes with its own code and stylesheet, fetched only when a
 * lesson's homework opens. Nothing opens it while homework is switched off.
 */
export const { Component: TeacherHomework } = deferred(() => import("./TeacherHomework").then((m) => m.TeacherHomework), { waiting: "Loading…" });
