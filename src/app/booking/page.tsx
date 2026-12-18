import type { Metadata } from "next";
import "../workspace.css";
import { BookingFlow } from "@/components/BookingFlow";
import { PolicyNoscriptFallback } from "@/components/PolicyInformationBody";
import { preconnectBookingApi, primeBookingScript } from "@/lib/prime-booking";

export const metadata: Metadata = {
  title: "Your lesson · Português com a Inês",
  description: "Change or cancel your Portuguese lesson.",
  robots: { index: false, follow: false }
};

const primeManage = primeBookingScript({ availability: false });

/**
 * Existing email links point here. They now open the same booking workspace,
 * which immediately keeps the token and normalises the address to /book.
 */
export default function ManageBookingPage() {
  preconnectBookingApi();

  return (
    <>
      {primeManage ? <script dangerouslySetInnerHTML={{ __html: primeManage }} /> : null}
      <BookingFlow initialView="manage" />
      <PolicyNoscriptFallback />
    </>
  );
}
