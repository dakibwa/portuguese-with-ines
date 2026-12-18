import type { Metadata } from "next";
import "../workspace.css";
import { pageMetadata } from "@/lib/page-metadata";
import { BookingFlow } from "@/components/BookingFlow";
import { PolicyNoscriptFallback } from "@/components/PolicyInformationBody";
import { preconnectBookingApi, primeBookingScript } from "@/lib/prime-booking";
import { LANGUAGE } from "@/lib/tutor";

/**
 * Kept out of search, like /booking and /my-lessons. Once the calendar draws,
 * the page is dates, times and a price with no sentences, so Google indexed
 * the four content pages and reported this one from the sitemap as a Soft 404
 * (3 December 2026). Those pages carry search and send people here; its own
 * links are still followed.
 */
export const metadata: Metadata = {
  ...pageMetadata({
    title: `Book a ${LANGUAGE} lesson`,
    description: "Choose a lesson, find a time and book online.",
    path: "/book/"
  }),
  robots: { index: false, follow: true }
};

const primeBooking = primeBookingScript({ availability: true });

export default function BookPage() {
  preconnectBookingApi();

  return (
    <>
      {primeBooking ? <script dangerouslySetInnerHTML={{ __html: primeBooking }} /> : null}
      <BookingFlow />
      <PolicyNoscriptFallback />
    </>
  );
}
