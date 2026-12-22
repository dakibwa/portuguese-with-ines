import { withBookingReadDeadline, type PrimedRead } from "@/lib/booking-read";
import { BOOKING_API_BASE_URL } from "@/lib/config";
import { BOOKING_REPLY_ERROR, isApiAmount, isApiRecord as isRecord, validBookingTerms } from "@/lib/api-response";

export type LessonType = {
  id: string;
  slug: string;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
};

export type BookingTerms = { minimumNoticeHours: number; sameDayFeeCents: number; noShowFeeCents: number };

export type ExpressionOfTheWeek = {
  id: string;
  expression: string;
  meaningPt: string;
  meaningEn: string;
  literalEn: string;
};

export type LessonTypesResponse = {
  lessonTypes: LessonType[];
  paymentMode?: "off" | "prepay" | "postpay";
  /** True when students save a card and the lesson charges after it ends. */
  postpay: boolean;
  paymentReady?: boolean;
  /** Live booking policy & contact settings; absent from an older Worker. */
  minimumNoticeHours?: number;
  bookingHorizonDays?: number;
  slotIntervalMinutes?: number;
  lessonBufferMinutes?: number;
  sameDayFeeCents?: number;
  noShowFeeCents?: number;
  contactWhatsapp?: string;
  contactEmail?: string;
  portoAddress?: string;
  expressionsOpenToStudents?: boolean;
  homeworkOn?: boolean;
  expressionOfTheWeek?: ExpressionOfTheWeek | null;
};

export class BookingApiError extends Error {
  status: number;
  review?: string;

  constructor(message: string, status: number, review?: string) {
    super(message);
    this.name = "BookingApiError";
    this.status = status;
    this.review = review;
  }
}

declare global {
  interface Window {
    /** Set by the inline script on /book, before React exists. */
    __inesLessonTypes?: PrimedRead | null;
    /** The first calendar's free times, asked for by the same script. */
    __inesAvailability?: PrimedRead | null;
  }
}

function validateLessonTypes(data: LessonTypesResponse) {
  if (!isRecord(data) || typeof data.postpay !== "boolean" ||
    (data.paymentReady !== undefined && typeof data.paymentReady !== "boolean") ||
    (data.paymentMode !== undefined && !["off", "prepay", "postpay"].includes(data.paymentMode)) ||
    (data.paymentMode !== undefined && data.paymentReady !== false && data.postpay !== (data.paymentMode === "postpay")) ||
    !validBookingTerms(data) ||
    (data.bookingHorizonDays !== undefined && !isApiAmount(data.bookingHorizonDays)) ||
    (data.slotIntervalMinutes !== undefined && !isApiAmount(data.slotIntervalMinutes)) ||
    (data.lessonBufferMinutes !== undefined && !isApiAmount(data.lessonBufferMinutes)) ||
    (data.contactWhatsapp !== undefined && typeof data.contactWhatsapp !== "string") ||
    (data.contactEmail !== undefined && typeof data.contactEmail !== "string") ||
    (data.portoAddress !== undefined && typeof data.portoAddress !== "string") ||
    (data.expressionsOpenToStudents !== undefined && typeof data.expressionsOpenToStudents !== "boolean") ||
    (data.homeworkOn !== undefined && typeof data.homeworkOn !== "boolean") ||
    (data.expressionOfTheWeek !== undefined && data.expressionOfTheWeek !== null && (
      !isRecord(data.expressionOfTheWeek) ||
      typeof data.expressionOfTheWeek.id !== "string" ||
      typeof data.expressionOfTheWeek.expression !== "string" ||
      typeof data.expressionOfTheWeek.meaningPt !== "string" ||
      typeof data.expressionOfTheWeek.meaningEn !== "string" ||
      typeof data.expressionOfTheWeek.literalEn !== "string"
    )) ||
    !Array.isArray(data.lessonTypes) || !data.lessonTypes.every((type) =>
    isRecord(type) && typeof type.id === "string" && typeof type.name === "string" &&
    typeof type.duration_minutes === "number" && Number.isFinite(type.duration_minutes) && type.duration_minutes > 0 &&
    typeof type.price_cents === "number" && Number.isFinite(type.price_cents) && type.price_cents >= 0
  )) throw new BookingApiError(BOOKING_REPLY_ERROR, 502);
  return data;
}

export function listLessonTypes() {
  // Use the request the document already started, if there was one. Cleared on
  // read so a later call goes to the network rather than replaying a stale list.
  const early = typeof window !== "undefined" ? window.__inesLessonTypes : null;
  if (early) window.__inesLessonTypes = null;
  return withBookingReadDeadline(early, async (signal) => {
    if (!BOOKING_API_BASE_URL) {
      throw new BookingApiError("Booking is not connected yet.", 503);
    }
    let response: Response;
    try {
      response = await (early?.response ?? fetch(`${BOOKING_API_BASE_URL}/lesson-types`, {
        signal,
        headers: { Accept: "application/json" }
      }));
    } catch {
      if (signal.aborted) {
        throw new BookingApiError("Checking lesson prices and payment terms took too long. Please try again.", 0);
      }
      throw new BookingApiError("We couldn’t reach the booking system. Please check your connection and try again.", 0);
    }

    const data: unknown = await response.json().catch(() => null);
    if (signal.aborted) {
      throw new BookingApiError("Checking lesson prices and payment terms took too long. Please try again.", 0);
    }
    if (!response.ok) {
      const error = isRecord(data) && typeof data.error === "string" ? data.error : "";
      const review = isRecord(data) && typeof data.review === "string" ? data.review : undefined;
      throw new BookingApiError(error || "Something went wrong. Please try again.", response.status, review);
    }
    if (!isRecord(data)) throw new BookingApiError(BOOKING_REPLY_ERROR, response.status);
    return data as LessonTypesResponse;
  }).then(validateLessonTypes);
}
