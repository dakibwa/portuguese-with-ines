/* What the measured site is called and what each value is for. Every value
   itself comes from the site: colours, spacing, shapes, shadows and motion
   from its own :root, type from getComputedStyle on the element named in
   `at`. make.mjs fails if a name here is missing from the site. */

export const NAME = 'Português com a Inês';
export const TAGLINE = 'European Portuguese, one to one. Online or in Cedofeita, Porto.';

/* Colours in the order the site declares them, with what each is for. */
export const COLORS = [
  ['blue-deep', 'The main ink for the wordmark, text and panels; every main button that does not book; what is chosen, from a day to a slider’s blob. Paper text on it has 10.60:1 contrast.'],
  ['blue-hover', 'Brighter blue for feedback on dark buttons and painted highlights.'],
  ['blue', 'The same blue under a second name, written across the stylesheets.'],
  ['lavender', 'Her second colour: the title bands of How I teach, Lessons and the FAQ (ink on it 5.4:1), the script word, editorial rules, splats. On deep blue it has 5.43:1 contrast.'],
  ['lavender-soft', 'The principles column, the trial lesson card, the second button of a pair and, from 821px wide, the rails of How I teach and the FAQ (ink on it 9.00:1); second lines on blue (9.00:1 on blue-deep).'],
  ['lavender-ink', 'Card labels, the names of fields and facts, second lines, and the words of a button that cannot be pressed yet: lavender deep enough for text, 6.14:1 on paper.'],
  ['paper', 'The ground of every page, always under the paper grain.'],
  ['paper-light', 'Raised paper: lesson cards, Inês’s tabs, the calendar’s free days; text on blue (11.36:1) and on coral-action (5.36:1).'],
  ['coral', 'Paint only: splats and the focus outline. 2.84:1 on paper, so never text.'],
  ['coral-action', 'The fill of a button that books, charges or confirms a loss, and coral words on paper, 5.00:1.'],
  ['ink', 'The same dark blue for reading on cream and lavender.'],
  ['rule', 'Hairlines and the dialog’s edge. Decorative (2.06:1), never the only edge of a control.'],
  ['rule-soft', 'The fainter hairline: the lesson cards’ edge.'],
  ['sheet', 'Lavender laid thinly over the paper: the booking cards and dialogs, grain still showing.'],
  ['raised', 'What sits on the sheet to be pressed or read: a free day, a time, a field, an open list, Inês’s tabs.'],
  ['booked', 'A calendar day with a lesson booked: coral 15% over paper-light.'],
  ['weekly', 'A day with a weekly lesson: lavender 50% over paper-light.'],
  ['online-only', 'Time that can only be booked online, always beside the globe so it never rests on colour alone.'],
  ['coral-pressed', 'Coral under the pointer or pressed, and words that warn on lavender-soft (5.58:1). Paper-light on it 7.05:1.'],
  ['lilac-pressed', 'A lilac button under the pointer.'],
  ['warning-ink', 'Words that warn: a Meet problem, a homework answer to retry. 5.63:1 on paper.'],
  ['outline-edge', 'The edge of a control that has no other on paper: the FAQ’s search field. 3.14:1.'],
  ['outline-light-edge', 'A line on blue, such as the one before the account bar’s title: 5.06:1.'],
  ['hover-wash', 'The wash a row or a quiet control takes under the pointer, and the fill of a button that cannot be pressed yet.'],
  ['lilac-on-blue', 'The 1px edge of the calendar’s blue lesson tips: 5.45:1 on blue-deep. Never text.'],
];

export const SPACING = [
  ['gap-hair', 'Declared on :root; no rule uses it yet.'], ['gap-label', 'Declared on :root; no rule uses it yet.'], ['gap-chip', 'Declared on :root; no rule uses it yet.'],
  ['gap-row', 'Between the rows of a list: Your details, Inês’s settings and a student’s facts; the head of her translations list.'], ['gap-pair', 'A filter beside its label in Inês’s translations.'],
  ['gap-actions', 'Declared on :root; no rule uses it yet.'], ['gap-list', 'The account bar on a phone: its title and controls.'], ['gap-card', 'Declared on :root; no rule uses it yet.'],
  ['gap-block', 'Inês’s account; the account bar’s title and controls.'], ['gap-panel', 'The head of Inês’s tools and her account layout.'],
  ['gap-wide', 'The account bar’s title and controls at 1280.'], ['gap-section', 'Declared on :root; no rule uses it yet.'],
];

export const LAYOUT = [
  ['page-pad', 'The side margin of every page: 4.4% of the width, at least 24px and at most 80px; 20px under 560px wide.'],
  ['pad-card', 'Inside the schedule’s cards: Meet, the month, receipts, expressions, the account.'],
  ['pad-dialog', 'Inside dialogs: a lesson, Terms & privacy, the booking prompt.'],
  ['header-height', 'The public header at 1280, with a hairline of ink at 10% under it (84px under 560px wide); the home hero is set from it.'],
];

export const SQUIGGLE = [
  ['squiggle-card', 'The sign-in panel, the homework capture, and the Lessons closing band under 560px wide.'],
  ['squiggle-panel', 'Dialogs, the schedule’s panels and loading states, the Lessons closing band from 561px wide.'],
  ['squiggle-button', 'Every button, the Meet link, Inês’s Join button.'],
  ['squiggle-button-alt', 'A mirrored shape for secondary actions.'],
  ['squiggle-button-shift', 'The corners shift in place on hover or keyboard focus.'],
  ['squiggle-button-alt-shift', 'A secondary button on hover or keyboard focus.'],
  ['squiggle-tile', 'Homework questions and photos, the booking prompt’s lesson.'],
  ['squiggle-tabs', 'Tab strips: Inês’s tabs, the sign-in tabs, segmented choices.'],
  ['squiggle-field', 'Inputs, inline notices, the slot menu.'], ['squiggle-thumb', 'A tab and its sliding thumb, small toggles.'],
  ['squiggle-pill', 'The Booking pill, today’s date, the FAQ’s current group, dialog close buttons.'], ['squiggle-chip', 'Chips and counts in the schedule.'],
];

export const SHADOW = [
  ['shadow-dialog', 'Under dialogs and the printed homework sheet preview on screen.'], ['shadow-menu', 'Under what floats over the page: an open list, the account menu, Inês’s slot menu, a calendar’s lesson tip.'],
  ['shadow-raised', 'The thumb of the schedule’s day toggle.'],
];

export const EASING = [
  ['motion-ease', 'The default for nearly every transition: fast out, long settle.'], ['motion-ease-out', 'Small details arriving, such as avatars landing.'],
  ['motion-ease-in-out', 'The booking calendar changing its columns, a toggle’s thumb crossing.'], ['motion-pen', 'Editorial rules drawn in like a pen stroke.'],
  ['motion-spring', 'A splat landing or a button changing shape in place (520ms).'], ['motion-spring-firm', 'A short spring for small control changes.'],
];

export const DURATION = [
  ['motion-surface', 'Colour and background changes on links, toggles and surfaces.'], ['motion-route', 'A page fading in on a new route.'],
  ['motion-dialog', 'A dialog and its backdrop fading in.'], ['motion-page', 'Time for the next page to appear under the header.'], ['motion-land', 'A splat or an avatar landing.'],
];

/* Type, measured. `at` is page/size:key in capture MEASURE; `phone` where it changes. */
export const TYPE = [
  { name: 'Display', family: 'display', note: 'Beth Ellen, her hand: every title, never body text, never capitals.', styles: [
    { name: 'page-title', at: 'approach/desktop:title', phone: 'approach/phone:title', sample: 'No class. No rush.', usage: 'How I teach, in four short lines.' },
    { name: 'hero-title', at: 'home/desktop:title-word', phone: 'home/phone:title-word', sample: 'Olá, sou', usage: 'The home title, paper on blue, as wide as its column allows.' },
    { name: 'hero-script', at: 'home/desktop:title-script', phone: 'home/phone:title-script', sample: 'a Inês.', usage: 'The second line of the home title: lavender, italic, tighter.' },
    { name: 'missing-title', at: 'notfound/desktop:title', phone: 'notfound/phone:title', sample: 'This page could not be found.', usage: 'The missing page.' },
    { name: 'questions-title', at: 'faq/desktop:title', phone: 'faq/phone:title', sample: 'Questions before booking?', usage: 'The FAQ title.' },
    { name: 'callout-title', at: 'approach/desktop:callout-title', phone: 'approach/phone:callout-title', sample: 'Beginners welcome.', usage: 'A closing line before its action.' },
    { name: 'lessons-title', at: 'lessons/desktop:title', phone: 'lessons/phone:title', sample: 'Lessons and prices', usage: 'The lessons title.' },
    { name: 'price', at: 'lessons/desktop:price', phone: 'lessons/phone:price', sample: '€25', usage: 'A lesson’s price.' },
    { name: 'contact-title', at: 'faq/desktop:contact-title', phone: 'faq/phone:contact-title', sample: 'Ask me before you book.', usage: 'The FAQ’s last word.' },
    { name: 'band-title', at: 'approach/desktop:teacher-title', phone: 'approach/phone:teacher-title', sample: 'Meet Inês', usage: 'A title on the blue band.' },
    { name: 'group-title', at: 'faq/desktop:group-title', phone: 'faq/phone:group-title', sample: 'Quick answers', usage: 'A group of questions.' },
    { name: 'bar-title', at: 'book/desktop:bar-title', phone: 'book/phone:bar-title', sample: 'Your schedule', usage: 'The account bar: booking, Your lessons, the schedule.' },
    { name: 'principle-title', at: 'home/desktop:principle-title', phone: 'home/phone:principle-title', sample: 'Slow is fine', usage: 'A principle on lilac, in ink.' },
  ] },
  { name: 'Text', family: 'body', note: 'Montserrat for everything read: sentence case, never justified.', styles: [
    { name: 'lead-text', at: 'home/desktop:lead', phone: 'home/phone:lead', sample: 'I teach European Portuguese one to one.', usage: 'The line under the home title.' },
    { name: 'dialog-title', at: 'terms/desktop:heading', sample: 'Terms & privacy', usage: 'A dialog’s heading.' },
    { name: 'intro-text', at: 'approach/desktop:intro', phone: 'approach/phone:intro', sample: 'We start from what you can already say.', usage: 'An introduction under a page title.' },
    { name: 'item-title', at: 'approach/desktop:item-title', phone: 'approach/phone:item-title', sample: 'Talk first', usage: 'One of the three points of How I teach.' },
    { name: 'body-text', at: 'home/desktop:body', phone: 'home/phone:body', sample: 'If you’ve never said a word of Portuguese, we can start there.', usage: 'Body text.' },
    { name: 'answer-text', at: 'faq/desktop:answer', phone: 'faq/phone:answer', sample: 'Your first hour is €20.', usage: 'An answer.' },
    { name: 'item-text', at: 'approach/desktop:item-text', phone: 'approach/phone:item-text', sample: 'I correct you as we go.', usage: 'Under a point’s title.' },
    { name: 'principle-text', at: 'home/desktop:principle-text', phone: 'home/phone:principle-text', sample: 'Ask me to say it again.', usage: 'Under a principle: tighter than body.' },
    { name: 'month-title', at: 'book/desktop:month-title', sample: 'December 2026', usage: 'A calendar month.' },
    { name: 'card-text', at: 'lessons/desktop:description', phone: 'lessons/phone:description', sample: 'More time to talk, ask questions and try again.', usage: 'A lesson card’s copy.' },
    { name: 'duration-text', at: 'lessons/desktop:duration', phone: 'lessons/phone:duration', sample: '60 mins', usage: 'A lesson’s length, beside its price.' },
    { name: 'closing-title', at: 'lessons/desktop:closing-title', phone: 'lessons/phone:closing-title', sample: 'Online or in Cedofeita, Porto', usage: 'The title of a band on blue.' },
    { name: 'question-text', at: 'faq/desktop:question', phone: 'faq/phone:question', sample: 'What happens in a lesson?', usage: 'A question.' },
    { name: 'dialog-text', at: 'terms/desktop:text', sample: 'Book at least 14 hours ahead.', usage: 'Terms and long dialog copy.' },
  ] },
  { name: 'Controls', family: 'ui', note: 'What is pressed: Montserrat in sentence case, no tracking, always on a fill. A place may set a button’s width, never its type.', styles: [
    { name: 'button-label', at: 'home/desktop:button-coral', phone: 'home/phone:button-coral', sample: 'Book a lesson', usage: 'The main button, 56px tall.' },
    { name: 'compact-label', at: 'home/desktop:button-outline-light', phone: 'home/phone:button-outline-light', sample: 'All prices', usage: 'A compact button, 48px tall: beside the main one, in booking and in the schedule.' },
    { name: 'small-label', at: 'faq/desktop:button-small', phone: 'faq/phone:button-small', sample: 'See lessons and prices', usage: 'A small button, 40px tall and 44px under a finger: a tool among rows.' },
    { name: 'tab-label', at: 'schedule/desktop:tab', phone: 'schedule/phone:tab', sample: 'Students', usage: 'The schedule’s tabs, and every toggle.' },
    { name: 'index-label', at: 'faq/desktop:index-link', phone: 'faq/phone:index-link', sample: 'Getting started', usage: 'The FAQ’s groups, in ink; the current one raised in paper-light.' },
  ] },
  { name: 'Labels', family: 'ui', note: 'Montserrat in full capitals, tracked out: the small words that name something. Never more than a few words, and outside the menu never pressed.', styles: [
    { name: 'field-label', at: 'book/desktop:legend', phone: 'book/phone:legend', sample: 'WHERE', usage: 'The name of a field, a choice or a fact, in lavender-ink.' },
    { name: 'nav-label', at: 'home/desktop:nav-link', sample: 'APPROACH', usage: 'The nav and the Booking pill.' },
    { name: 'eyebrow-label', at: 'lessons/desktop:card-label', sample: 'TRIAL LESSON', usage: 'An eyebrow over a heading or in a card, in lavender-ink.' },
    { name: 'footer-label', at: 'home/desktop:footer-link', sample: 'LESSONS', usage: 'Footer links.' },
    { name: 'legal-label', at: 'home/desktop:footer-legal', sample: 'Terms & privacy', usage: 'The footer’s legal link: not capitals.' },
  ] },
];

/* Where a rule of the system and the measured site still disagree. All six rows
   from the 10 Dec 2026 audit (shadows, contrast, targets, Beth Ellen floor, focus
   ring, accidental white) are now fixed on the site; the student account menu
   button's #fff on hover/open stays as a documented exception (9 Nov 2026). */
export const DRIFT = [];

/* The site's own image files the system carries, by group. */
export const ASSETS = {
  Logos: ['/visuals/wordmark-cream.webp', '/icon.png', '/og.png'],
  Splats: ['/visuals/v2-splats/one-to-one-splat-v2.svg', '/visuals/v2-splats/build-confidence-splat-generated-v2.webp', '/visuals/v2-splats/real-life-splat-v2.svg',
    '/visuals/v2-splats/european-portuguese-splat-v2.svg', '/visuals/v2-splats/built-around-you-splat-v2.svg', '/visuals/v2-splats/conversation-splat-generated-v2.webp',
    '/visuals/v2-splats/in-porto-or-online-splat-v2.svg', '/visuals/v2-splats/lesson-format-splat-v2.svg', '/visuals/v2-splats/flexible-rescheduling-splat-v2.svg',
    '/visuals/v2-splats/booking-availability-splat-v2.svg', '/visuals/v2-splats/faq-answers-splat-v2.svg', '/visuals/v2-splats/relaxed-practical-blob.webp'],
  Fields: ['/visuals/generated-splats/cream-blue-fan-splat.webp', '/visuals/generated-splats/cream-blue-fan-splat-mobile.webp',
    '/visuals/generated-splats/open-centre-lavender-splat.webp', '/visuals/generated-splats/open-centre-lavender-splat-mobile.webp', '/visuals/paper-grain.svg'],
  Email: ['/email/banner.png', '/email/dab-blue.png', '/email/dab-lavender.png', '/email/dab-coral.png', '/email/dab-ink.png', '/email/google-meet.png'],
};

/* The ground each picture stands on where the site draws it; the rest stand on raised paper.
   The fan is cream and blue paint on the lavender column of How I teach; the open-centre
   splat is lavender paint on the blue column beside the Lessons title. */
export const ASSET_GROUNDS = {
  blue: ['wordmark-cream.webp', 'banner.png', 'open-centre-lavender-splat.webp', 'open-centre-lavender-splat-mobile.webp'],
  lavender: ['cream-blue-fan-splat.webp', 'cream-blue-fan-splat-mobile.webp'],
};

export const ASSET_NOTES = {
  Logos: 'Her lettering is one cream artwork, `wordmark-cream.webp` (760 × 236). The site never shows it as a picture: it is a mask filled with the text colour, blue-deep on the paper header and paper on the blue footer, with the two circumflexes as their own layers so they can move. `icon.png` is the browser icon and `og.png` the card a shared link shows.',
  Splats: 'Her paint marks, one per idea: each sits beside the thing it names (a principle, a point of How I teach, a menu row, a lesson card, the FAQ title). Paint, never an icon: no outline, no fill swap, no recolouring, never cropped to a circle. The SVGs are her colours as drawn; the WebPs are the two generated splats and the booking calendar’s blob.',
  Fields: 'The two painted fields by the page titles, each with a phone cut: the cream and blue fan behind How I teach’s title, and the open-centre lavender splat on the blue column beside the Lessons title. With them, `paper-grain.svg`, the grain laid over every paper and blue ground (`--paper-texture`). The site serves each field as AVIF with this WebP as its fallback; the system keeps the WebP.',
  Email: 'The booking emails: the banner over every message, the four paint dabs used as bullets (blue, lavender, coral, ink) and the Google Meet mark beside a lesson’s link.',
  Screens: 'portuguesewithines.com as built from the repository and drawn in Chromium on 22 December 2026: each page at 1280 × 800 (2x) and 390 × 844 (3x), the public pages again in full at 1280, the phone menu open, the Terms & privacy dialog, and the Book a lesson button under the pointer and with the keyboard on it. Booking and the schedule read made-up lessons and students; nothing real is shown.',
};
