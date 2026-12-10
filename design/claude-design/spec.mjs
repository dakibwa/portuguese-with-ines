/* What the measured site is called and what each value is for. Every value
   itself comes from the site: colours, spacing, shapes, shadows and motion
   from its own :root, type from getComputedStyle on the element named in
   `at`. make.mjs fails if a name here is missing from the site. */

export const NAME = 'Português com a Inês';
export const TAGLINE = 'One to one, at your pace. Online or in person.';

/* Colours in the order the site declares them, with what each is for. */
export const COLORS = [
  ['blue-deep', 'The one brand blue: footer, account bar, Booking pill, wordmark, what is chosen. Paper text on it 8.63:1.'],
  ['blue', 'The same blue under a second name, still written across the stylesheets.'],
  ['green', 'An old name for the blue, kept because the stylesheets still write it. Never a green; write blue.'],
  ['green-deep', 'An old name for the blue, kept because the stylesheets still write it. Never a green; write blue-deep.'],
  ['lavender', 'Her second colour: the title bands of How I teach, Lessons and the FAQ (ink on it 5.4:1), the script word, editorial rules, splats. On blue only as display type (4.42:1).'],
  ['lavender-soft', 'The principles column, the trial lesson card and, from 821px wide, the rails of How I teach and the FAQ index (ink on it 9.00:1); second lines on blue (7.33:1 on blue-deep).'],
  ['lavender-ink', 'Principle titles, card labels, durations: lavender deep enough for text, 6.14:1 on paper.'],
  ['paper', 'The ground of every page, always under the paper grain.'],
  ['paper-light', 'Raised paper: lesson cards, Inês’s tabs, the calendar’s free days; text on blue (9.25:1) and on coral-action (5.36:1).'],
  ['coral', 'Paint only: splats and the focus outline. 2.84:1 on paper, so never text.'],
  ['coral-action', 'The Book a lesson fill and coral links on paper, 5.00:1.'],
  ['ink', 'All text on paper: 10.60:1, a shade deeper than blue-deep so it clears AA on lavender too.'],
  ['rule', 'Hairlines and the dialog’s edge. Decorative (2.06:1), never the only edge of a control.'],
  ['rule-soft', 'The fainter hairline: the lesson cards’ edge.'],
  ['sheet', 'Lavender laid thinly over the paper: the booking cards and dialogs, grain still showing.'],
  ['raised', 'What sits on the sheet to be pressed or read: a free day, a time, Inês’s tabs.'],
  ['booked', 'A calendar day with a lesson booked: coral 15% over paper-light.'],
  ['weekly', 'A day with a weekly lesson: lavender 50% over paper-light.'],
  ['online-only', 'Time that can only be booked online, always beside the globe so it never rests on colour alone.'],
  ['coral-pressed', 'Coral under the pointer or pressed. Paper-light on it 7.05:1.'],
  ['lilac-pressed', 'A lilac button under the pointer; Inês’s profile menu.'],
  ['warning-ink', 'Words that warn: a Meet problem, a homework answer to retry. 5.63:1 on paper.'],
  ['outline-edge', 'An outline button’s edge on paper: 3.14:1.'],
  ['outline-light-edge', 'An outline button’s edge on blue: 4.35:1.'],
  ['hover-wash', 'The wash a quiet control takes under the pointer.'],
  ['lilac-on-blue', 'The 1px edge of the calendar’s blue lesson tips: 4.62:1 on blue-deep. Never text.'],
];

export const SPACING = [
  ['gap-hair', 'Declared on :root; no rule uses it yet.'], ['gap-label', 'Declared on :root; no rule uses it yet.'], ['gap-chip', 'Declared on :root; no rule uses it yet.'],
  ['gap-row', 'The head of Inês’s translations list.'], ['gap-pair', 'A filter beside its label in Inês’s translations.'],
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
  ['squiggle-panel', 'Dialogs, the schedule’s panels and loading states, the Lessons closing band from 561px wide, the phone menu’s blue card.'],
  ['squiggle-button', 'Every button, the Meet link, Inês’s Join button.'],
  ['squiggle-button-alt', 'The second drawing: outline buttons and every second choice, so two buttons side by side differ.'],
  ['squiggle-button-shift', 'A button under the pointer or the keyboard: its corners shift as it lifts.'],
  ['squiggle-button-alt-shift', 'An outline button under the pointer or the keyboard.'],
  ['squiggle-tile', 'Homework questions and photos, the booking prompt’s lesson.'],
  ['squiggle-tabs', 'Tab strips: Inês’s tabs, the sign-in tabs, segmented choices.'],
  ['squiggle-field', 'Inputs, inline notices, the slot menu.'], ['squiggle-thumb', 'A tab and its sliding thumb, small toggles.'],
  ['squiggle-pill', 'The Booking pill, the duration tag, today’s date, dialog close buttons.'], ['squiggle-chip', 'Chips and counts in the schedule.'],
];

export const SHADOW = [
  ['shadow-dialog', 'Under dialogs: a lesson, the managed calendar, Terms & privacy.'], ['shadow-menu', 'Under the calendar’s lesson tips.'],
  ['shadow-lift-coral', 'Under a coral button under the pointer.'], ['shadow-lift-blue', 'Under a blue button and the Meet link under the pointer.'],
  ['shadow-lift-lilac', 'Under a lilac button under the pointer.'], ['shadow-raised', 'The thumb of the schedule’s day toggle.'],
];

export const EASING = [
  ['motion-ease', 'The default for nearly every transition: fast out, long settle.'], ['motion-ease-out', 'Things arriving: the page drifting in, avatars landing.'],
  ['motion-ease-in-out', 'The booking calendar changing its columns.'], ['motion-pen', 'Editorial rules drawn in like a pen stroke.'],
  ['motion-spring', 'A splat landing; a button’s corners settling (640ms). A small overshoot.'], ['motion-spring-firm', 'A button lifting (420ms).'],
];

export const DURATION = [
  ['motion-surface', 'Colour and background changes on links, toggles and surfaces.'], ['motion-route', 'A page fading in on a new route.'],
  ['motion-dialog', 'A dialog and its backdrop fading in.'], ['motion-page', 'The page drifting in during a page turn.'], ['motion-land', 'A splat or an avatar landing.'],
];

/* Type, measured. `at` is page/size:key in capture MEASURE; `phone` where it changes. */
export const TYPE = [
  { name: 'Display', family: 'display', note: 'Beth Ellen, her hand: every title, never body text, never capitals.', styles: [
    { name: 'page-title', at: 'approach/desktop:title', phone: 'approach/phone:title', sample: 'No class. No rush.', usage: 'How I teach: the largest title on the site.' },
    { name: 'hero-title', at: 'home/desktop:title-word', phone: 'home/phone:title-word', sample: 'Portuguese', usage: 'The home title, paper on blue.' },
    { name: 'hero-script', at: 'home/desktop:title-script', phone: 'home/phone:title-script', sample: 'Lessons', usage: 'The second word of the home title: lavender, italic, tighter.' },
    { name: 'missing-title', at: 'notfound/desktop:title', phone: 'notfound/phone:title', sample: 'This page could not be found.', usage: 'The missing page.' },
    { name: 'questions-title', at: 'faq/desktop:title', phone: 'faq/phone:title', sample: 'Questions before booking?', usage: 'The FAQ title.' },
    { name: 'callout-title', at: 'approach/desktop:callout-title', phone: 'approach/phone:callout-title', sample: 'Beginners welcome.', usage: 'A closing line before its action.' },
    { name: 'lessons-title', at: 'lessons/desktop:title', phone: 'lessons/phone:title', sample: 'Lessons, and what they cost.', usage: 'The lessons title.' },
    { name: 'price', at: 'lessons/desktop:price', phone: 'lessons/phone:price', sample: '€25', usage: 'A lesson’s price.' },
    { name: 'contact-title', at: 'faq/desktop:contact-title', phone: 'faq/phone:contact-title', sample: 'Ask me before you book.', usage: 'The FAQ’s last word.' },
    { name: 'band-title', at: 'approach/desktop:teacher-title', phone: 'approach/phone:teacher-title', sample: 'Meet Inês', usage: 'A title on the blue band.' },
    { name: 'group-title', at: 'faq/desktop:group-title', phone: 'faq/phone:group-title', sample: 'Feeling nervous', usage: 'A group of questions.' },
    { name: 'bar-title', at: 'book/desktop:bar-title', phone: 'book/phone:bar-title', sample: 'Your schedule', usage: 'The account bar: booking, Your lessons, the schedule. 21.6px on the schedule phone.' },
    { name: 'principle-title', at: 'home/desktop:principle-title', phone: 'home/phone:principle-title', sample: 'Slow is fine', usage: 'A principle on lilac, in lavender-ink.' },
  ] },
  { name: 'Text', family: 'body', note: 'Montserrat for everything read: sentence case, never justified.', styles: [
    { name: 'lead-text', at: 'home/desktop:lead', phone: 'home/phone:lead', sample: 'One to one, at your pace. Online or in person.', usage: 'The line under the home title.' },
    { name: 'dialog-title', at: 'terms/desktop:heading', sample: 'Terms & privacy', usage: 'A dialog’s heading.' },
    { name: 'intro-text', at: 'approach/desktop:intro', phone: 'approach/phone:intro', sample: 'We start from what you can already say.', usage: 'An introduction under a page title.' },
    { name: 'item-title', at: 'approach/desktop:item-title', phone: 'approach/phone:item-title', sample: 'Talk first', usage: 'One of the three points of How I teach.' },
    { name: 'body-text', at: 'home/desktop:body', phone: 'home/phone:body', sample: 'We spend the hour on whatever you need most.', usage: 'Body text: 18px, 17px on a phone.' },
    { name: 'answer-text', at: 'faq/desktop:answer', phone: 'faq/phone:answer', sample: 'Everyone is, at first.', usage: 'An answer.' },
    { name: 'item-text', at: 'approach/desktop:item-text', phone: 'approach/phone:item-text', sample: 'I correct you as we go.', usage: 'Under a point’s title.' },
    { name: 'principle-text', at: 'home/desktop:principle-text', phone: 'home/phone:principle-text', sample: 'Repeat things. Ask the obvious question.', usage: 'Under a principle: tighter than body.' },
    { name: 'month-title', at: 'book/desktop:month-title', sample: 'December 2026', usage: 'A calendar month.' },
    { name: 'card-text', at: 'lessons/desktop:description', phone: 'lessons/phone:description', sample: 'An hour and a half, if you want more time to talk.', usage: 'A lesson card’s copy.' },
    { name: 'question-text', at: 'faq/desktop:question', phone: 'faq/phone:question', sample: 'What happens in a lesson?', usage: 'A question; 16.8px on a phone.' },
    { name: 'dialog-text', at: 'terms/desktop:text', sample: 'Book at least 14 hours ahead.', usage: 'Terms and long dialog copy.' },
  ] },
  { name: 'Labels', family: 'ui', note: 'Montserrat in full capitals, tracked out: nav, buttons, labels. Never more than a few words.', styles: [
    { name: 'closing-label', at: 'lessons/desktop:closing-title', phone: 'lessons/phone:closing-title', sample: 'IN PORTO OR ONLINE', usage: 'A label as a band’s title, on blue.' },
    { name: 'nav-label', at: 'home/desktop:nav-link', sample: 'APPROACH', usage: 'The nav and the Booking pill.' },
    { name: 'button-label', at: 'home/desktop:button-coral', phone: 'home/phone:button-coral', sample: 'BOOK A LESSON', usage: 'The main button.' },
    { name: 'eyebrow-label', at: 'lessons/desktop:card-label', sample: 'TRIAL LESSON', usage: 'An eyebrow over a heading or in a card, in lavender-ink.' },
    { name: 'index-label', at: 'faq/desktop:index-link', phone: 'faq/phone:index-link', sample: 'FEELING NERVOUS', usage: 'The FAQ index, in ink; the current group, and one under the pointer, in coral-action.' },
    { name: 'footer-label', at: 'home/desktop:footer-link', sample: 'LESSONS', usage: 'Footer links.' },
    { name: 'legal-label', at: 'home/desktop:footer-legal', sample: 'Terms & privacy', usage: 'The footer’s legal link: not capitals.' },
    { name: 'duration-label', at: 'lessons/desktop:duration', sample: '60 MINS', usage: 'A duration tag on a squiggle pill.' },
    { name: 'compact-label', at: 'home/desktop:button-outline-light', phone: 'home/phone:button-outline-light', sample: 'HOW I TEACH', usage: 'A compact button.' },
    { name: 'tab-label', at: 'schedule/desktop:tab', phone: 'schedule/phone:tab', sample: 'STUDENTS', usage: 'The schedule’s tabs.' },
  ] },
];

/* Where a rule of the system and the measured site still disagree: each a fault in the site to fix or a rule to change,
   Dan's call. Where design/system/project/ only described the site wrongly, it was corrected (10 Dec 2026), so none is listed. */
export const DRIFT = [
  ['Shadows', 'six-shadows and flat-cards: depth comes only from the six shadow tokens; cards lie flat.', 'Six rules cast shadows of their own: the account menu (0 14px 26px), Inês’s slot menu (0 16px 34px), the expression card, a timetable lesson under the pointer (0 3px 0), a lesson card’s button while the card is under the pointer or holds focus (0 6px 14px) and the printed homework sheet.'],
  ['Contrast', 'contrast-aa: text clears 4.5:1 on its ground; coral-action is for words on paper (5.00:1) or a sheet.', 'From 821px wide the FAQ index rail is lavender-soft, and the current group’s label, or one under the pointer, is coral-action on it: 4.25:1 at 12.48px (coral-pressed would read 5.58:1). The booking calendar’s weekday names are ink at 70% opacity, 4.45:1 on its wash; on a phone the chosen day’s name in Inês’s timetable is the same on lavender-soft, 4.23:1.'],
  ['Targets', 'targets-44: buttons, pills, tabs and nav links are at least 44px tall.', 'The account bar’s Sign in pill is 42px tall, and its wordmark link 38px on a phone (42px on the schedule). In Inês’s schedule: the day toggles 22px, the next lesson’s name 25px, the free times 28px (36px on a phone), the Meet pill 18px (34px with its reach), Change email 30px and the quiet buttons (Edit weekly hours, Send reset link, Share your calendar) 32px, both 40px on a touch screen, and View page and Add an expression 40px. The calendar’s 36px pager arrows reach 44px, so they pass.'],
  ['Smallest Beth Ellen', 'her-hand: Beth Ellen never below display-principle (1.35rem, 21.6px).', 'The account bar’s title on a phone: min(1.35rem, 5vw) beside the booking bar’s menu button, 19.5px at 390; 1.25rem or less in both bars at 360px and under. The Expressions tab’s “expressão idiomática” is 20.8px, 16.8px on a phone.'],
  ['Focus ring', 'focus-ring: everything takes the site-wide ring, a 2px coral outline 5px out over a paper-light and blue-deep halo.', 'Inês’s schedule draws a 2px blue-deep outline instead, 1–6px out: with no halo on her tabs and round a student’s card for its profile button, over the halo on the tab panel, Edit weekly hours and the other quiet buttons, the days off coming up and Change email; booking’s Change date does the same. The small `my-lessons__change` buttons (Sign out, Cancel, Try again) ring in ink, and the account bar’s Sign in in paper. A lesson card’s button loses the halo to its lift shadow, so its coral outline stands alone: 2.82:1 on the card, 2.11:1 on the trial, under the 3:1 a focus ring needs.'],
  ['White', 'no-white-no-black: never pure white on screen, but for Google’s sign-in button, Meet’s mark and the printed homework sheet.', 'White still shows in three places: the words of booking’s final button (`.booking-confirm-button`), a student’s account menu button while it is open, under the pointer or focused (#fff; its comment calls it deliberate since the hover wash sank it into its card on 9 Nov 2026), and the skipped-date chips (white at 60%). The tab strips (`.auth-tabs, .segmented`) declare a white track at 55%, but the next rule paints them `raised`, so it never shows: a dead line to delete.'],
];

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

export const ASSET_NOTES = {
  Logos: 'Her lettering is one cream artwork, `wordmark-cream.webp` (760 × 236). The site never shows it as a picture: it is a mask filled with the text colour, blue-deep on the paper header and paper on the blue footer, with the two circumflexes as their own layers so they can move. `icon.png` is the browser icon and `og.png` the card a shared link shows.',
  Splats: 'Her paint marks, one per idea: each sits beside the thing it names (a principle, a point of How I teach, a menu row, a lesson card, the FAQ title). Paint, never an icon: no outline, no fill swap, no recolouring, never cropped to a circle. The SVGs are her colours as drawn; the WebPs are the two generated splats and the booking calendar’s blob.',
  Fields: 'The two painted fields by the page titles, each with a phone cut: the cream and blue fan behind How I teach’s title, and the open-centre lavender splat on the blue column beside the Lessons title. With them, `paper-grain.svg`, the grain laid over every paper and blue ground (`--paper-texture`). The site serves each field as AVIF with this WebP as its fallback; the system keeps the WebP.',
  Email: 'The booking emails: the banner over every message, the four paint dabs used as bullets (blue, lavender, coral, ink) and the Google Meet mark beside a lesson’s link.',
  Screens: 'portuguesewithines.com as built from main and drawn in Chromium on 10 December 2026: each page at 1280 × 800 (2x) and 390 × 844 (3x), the public pages again in full at 1280, the phone menu open, the Terms & privacy dialog, and the Book a lesson button under the pointer and with the keyboard on it. Booking and the schedule read made-up lessons and students; nothing real is shown.',
};
