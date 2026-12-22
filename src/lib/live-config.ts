"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  BOOKING_CONFIGURED,
  BOOKING_HORIZON_DAYS_FALLBACK,
  CONTACT_WHATSAPP_NUMBER,
  DEFAULT_CONTACT_EMAIL,
  DEFAULT_PORTO_ADDRESS,
  NO_SHOW_FEE_CENTS,
  NOTICE_HOURS,
  SAME_DAY_RESCHEDULE_FEE_CENTS,
  whatsappUrlFor,
} from "@/lib/config";

export { whatsappUrlFor };
import { listLessonTypes, type BookingTerms, type ExpressionOfTheWeek, type LessonType, type LessonTypesResponse } from "@/lib/lesson-types-api";
import { staticLessonTypes } from "@/lib/lesson-products";
import type { AdminLessonType, AdminSettings } from "@/lib/admin-api";

export type LiveSiteConfig = {
  lessonTypes: LessonType[];
  minimumNoticeHours: number;
  bookingHorizonDays: number;
  slotIntervalMinutes: number;
  lessonBufferMinutes: number;
  sameDayFeeCents: number;
  noShowFeeCents: number;
  contactWhatsapp: string;
  contactEmail: string;
  portoAddress: string;
  expressionsOpenToStudents?: boolean;
  /** Homework, and what she knows about each student: off until she turns it on in Settings. */
  homeworkOn?: boolean;
  expressionOfTheWeek?: ExpressionOfTheWeek | null;
};

export const STATIC_SITE_CONFIG: LiveSiteConfig = {
  lessonTypes: staticLessonTypes,
  minimumNoticeHours: NOTICE_HOURS,
  bookingHorizonDays: BOOKING_HORIZON_DAYS_FALLBACK,
  slotIntervalMinutes: 30,
  lessonBufferMinutes: 15,
  sameDayFeeCents: SAME_DAY_RESCHEDULE_FEE_CENTS,
  noShowFeeCents: NO_SHOW_FEE_CENTS,
  contactWhatsapp: CONTACT_WHATSAPP_NUMBER,
  contactEmail: DEFAULT_CONTACT_EMAIL,
  portoAddress: DEFAULT_PORTO_ADDRESS,
};

let currentConfig: LiveSiteConfig = STATIC_SITE_CONFIG;
let loadedAt = 0;
let inflight: Promise<LessonTypesResponse> | null = null;
const listeners = new Set<() => void>();
const CACHE_MS = 60_000;

function publish(next: LiveSiteConfig) {
  if (JSON.stringify(currentConfig) === JSON.stringify(next)) return;
  currentConfig = next;
  for (const listener of listeners) listener();
}

/** Keep an open Terms & privacy dialog on the same rules as confirmation. */
export function applyBookingTerms(reply: Partial<BookingTerms>) {
  publish({
    ...currentConfig,
    minimumNoticeHours: reply.minimumNoticeHours ?? currentConfig.minimumNoticeHours,
    sameDayFeeCents: reply.sameDayFeeCents ?? currentConfig.sameDayFeeCents,
    noShowFeeCents: reply.noShowFeeCents ?? currentConfig.noShowFeeCents
  });
}

function mergeFromPublicReply(reply: LessonTypesResponse): LiveSiteConfig {
  const next: LiveSiteConfig = {
    lessonTypes: reply.lessonTypes.length ? reply.lessonTypes : currentConfig.lessonTypes,
    minimumNoticeHours: reply.minimumNoticeHours ?? currentConfig.minimumNoticeHours,
    bookingHorizonDays: reply.bookingHorizonDays ?? currentConfig.bookingHorizonDays,
    slotIntervalMinutes: reply.slotIntervalMinutes ?? currentConfig.slotIntervalMinutes,
    lessonBufferMinutes: reply.lessonBufferMinutes ?? currentConfig.lessonBufferMinutes,
    sameDayFeeCents: reply.sameDayFeeCents ?? currentConfig.sameDayFeeCents,
    noShowFeeCents: reply.noShowFeeCents ?? currentConfig.noShowFeeCents,
    contactWhatsapp: reply.contactWhatsapp?.trim() || currentConfig.contactWhatsapp,
    contactEmail: reply.contactEmail?.trim() || currentConfig.contactEmail,
    portoAddress: reply.portoAddress?.trim() || currentConfig.portoAddress,
    expressionsOpenToStudents: reply.expressionsOpenToStudents ?? currentConfig.expressionsOpenToStudents,
    homeworkOn: reply.homeworkOn ?? currentConfig.homeworkOn,
    expressionOfTheWeek:
      reply.expressionOfTheWeek !== undefined ? reply.expressionOfTheWeek : currentConfig.expressionOfTheWeek,
  };
  return next;
}

export function getLiveSiteConfig(): LiveSiteConfig {
  return currentConfig;
}

/** Sync standard prices and policy rules immediately after Inês saves in Settings. */
export function applyAdminToLiveConfig(
  settings?: Partial<AdminSettings> | null,
  lessonTypes?: AdminLessonType[] | null,
) {
  const nextTypes = lessonTypes
    ? lessonTypes
        .filter((item) => item.active !== 0)
        .map((item) => ({
          id: item.id,
          slug: item.slug,
          name: item.name,
          description: item.description,
          duration_minutes: item.duration_minutes,
          price_cents: item.price_cents,
        }))
    : currentConfig.lessonTypes;

  const next: LiveSiteConfig = {
    lessonTypes: nextTypes.length ? nextTypes : currentConfig.lessonTypes,
    minimumNoticeHours: settings?.minimum_notice_hours ?? currentConfig.minimumNoticeHours,
    bookingHorizonDays: settings?.booking_horizon_days ?? currentConfig.bookingHorizonDays,
    slotIntervalMinutes: settings?.slot_interval_minutes ?? currentConfig.slotIntervalMinutes,
    lessonBufferMinutes: settings?.lesson_buffer_minutes ?? currentConfig.lessonBufferMinutes,
    sameDayFeeCents: settings?.same_day_change_fee_cents ?? currentConfig.sameDayFeeCents,
    noShowFeeCents: settings?.no_show_fee_cents ?? currentConfig.noShowFeeCents,
    contactWhatsapp: settings?.contact_whatsapp?.trim() || currentConfig.contactWhatsapp,
    contactEmail: settings?.contact_email?.trim() || currentConfig.contactEmail,
    portoAddress: settings?.porto_address?.trim() || currentConfig.portoAddress,
    expressionsOpenToStudents: settings?.expressions_for_students ?? currentConfig.expressionsOpenToStudents,
    homeworkOn: settings?.homework_on ?? currentConfig.homeworkOn,
    expressionOfTheWeek:
      settings?.expressions_for_students === false ? null : currentConfig.expressionOfTheWeek,
  };
  loadedAt = Date.now();
  publish(next);
}

/** Booking requires a real reply. A public page can keep its last good copy. */
export function loadLiveLessonTypes() {
  if (inflight) return inflight;
  inflight = listLessonTypes()
    .then((reply) => {
      loadedAt = Date.now();
      publish(mergeFromPublicReply(reply));
      return reply;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Hydrates live lesson prices, booking rules and contact details from
 * `GET /lesson-types` over static fallbacks with zero SSR mismatch or flash.
 */
export function useLiveSiteConfig(enabled = true): LiveSiteConfig {
  const snapshot = useSyncExternalStore(subscribe, getLiveSiteConfig, () => STATIC_SITE_CONFIG);
  useEffect(() => {
    if (!enabled || !BOOKING_CONFIGURED || (loadedAt && Date.now() - loadedAt < CACHE_MS)) return;
    void loadLiveLessonTypes().catch(() => {});
  }, [enabled]);
  return snapshot;
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Plain example for a Tuesday 10:00 lesson given `hours` of notice (e.g. 14 -> "by 20:00 on Monday"). */
export function noticeCutoffExample(hours: number) {
  if (hours <= 0) return "right up to the start";
  // Tuesday = day 2, 10:00 = 10 hours into Tuesday => hour offset from Sunday 00:00 is 2*24 + 10 = 58.
  const total = 58 - hours;
  const dayIndex = ((Math.floor(total / 24) % 7) + 7) % 7;
  const hour = ((total % 24) + 24) % 24;
  const clock = `${String(hour).padStart(2, "0")}:00`;
  return `by ${clock} on ${WEEKDAY_NAMES[dayIndex]}`;
}
