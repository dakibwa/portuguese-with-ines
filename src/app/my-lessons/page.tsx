import type { Metadata } from "next";
import "../workspace.css";
import { BookingFlow } from "@/components/BookingFlow";
import { PolicyNoscriptFallback } from "@/components/PolicyInformationBody";
import { preconnectBookingApi, primeBookingScript } from "@/lib/prime-booking";

export const metadata: Metadata = {
  title: "Your lessons · Português com a Inês",
  description: "See, change or cancel your booked Portuguese lessons.",
  robots: { index: false, follow: false }
};

const primeLessons = primeBookingScript({ availability: false });

/**
 * Kept for old bookmarks. Booking and lesson management now share /book; the
 * client normalises this address without a second navigation or page design.
 */
export default function MyLessonsPage() {
  preconnectBookingApi();

  return (
    <>
      {primeLessons ? <script dangerouslySetInnerHTML={{ __html: primeLessons }} /> : null}
      <BookingFlow initialView="lessons" />
      <PolicyNoscriptFallback />
    </>
  );
}
