export type LessonProduct = {
  id: "trial" | "single" | "long";
  title: string;
  price: string;
  duration: string;
  description: string;
  /** What the card's button says; it opens booking with this lesson chosen. */
  bookingLabel: string;
  /** The same two numbers the Worker's lesson_types table holds. */
  durationMinutes: number;
  priceCents: number;
};

/**
 * Approved editorial product copy for the lessons page.
 *
 * One entry per bookable lesson, matching the booking Worker's `lesson_types`
 * table. Public labels and descriptions stay in place when live prices arrive.
 */
export const lessonProducts: LessonProduct[] = [
  {
    id: "trial",
    durationMinutes: 60,
    priceCents: 2000,
    title: "Trial lesson",
    price: "\u20ac20",
    duration: "60 mins",
    description: "A full hour together. We’ll start with what you know and what you’d like to say.",
    bookingLabel: "Book a trial lesson"
  },
  {
    id: "single",
    durationMinutes: 60,
    priceCents: 2500,
    title: "Single lesson",
    price: "\u20ac25",
    duration: "60 mins",
    description: "An hour to practise something you’d like to do in Portuguese.",
    bookingLabel: "Book a 60-minute lesson"
  },
  {
    id: "long",
    durationMinutes: 90,
    priceCents: 3500,
    title: "Longer lesson",
    price: "\u20ac35",
    duration: "90 mins",
    description: "A little more time to talk, ask questions and try things again.",
    bookingLabel: "Book a 90-minute lesson"
  }
];

/**
 * The same lessons in the shape the booking API returns them.
 *
 * Used to draw the first step in the static HTML, so the three cards are on
 * screen at first paint rather than after the whole bundle has hydrated and a
 * round trip has come back — which on a slow phone was four seconds of an empty
 * panel. The API answer replaces this the moment it lands, so the live table
 * still has the last word on names and prices.
 */
export const staticLessonTypes = lessonProducts.map((product) => ({
  id: product.id,
  slug: product.id,
  name: product.title,
  description: product.description,
  duration_minutes: product.durationMinutes,
  price_cents: product.priceCents
}));
