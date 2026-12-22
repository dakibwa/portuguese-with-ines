# PastLessons

Lessons already had, newest first, under the calendar in Your lessons.

**Markup:** `<section class="past-lessons"><div class="past-lessons__head"><h3 class="past-lessons__legend">Past lessons</h3><button class="teacher-quiet past-lessons__receipts">…Monthly receipts</button></div><ul class="past-lessons__list"><li class="past-lesson"><div class="past-lesson__line"><strong class="past-lesson__when">Tue 8 Dec, 17:00</strong></div><div class="past-lesson__line past-lesson__facts"><span>60 mins · Online</span></div></li>…</ul></section>`

- A lesson is one line: a `raised` row, `squiggle-field`, 44px, with when it was in `ink` 700 at the start and its length and place in `lavender-ink` at the end. The year is added only when it is not this one.
- A cancelled one says `Cancelled` there instead, in `coral-action` capitals with its mark. While its time can still be booked, a second line holds its length and place, and `Book again`, which opens LessonDialog.
- No row says what was paid: `Monthly receipts` shows that, a month at a time, to print or save.
- As many to a row as fit at 19rem each (three at 1280px), one on a phone. Six show, then a chip opens the rest (`6 earlier lessons`, `Fewer lessons`). With none, nothing is drawn.

## Write

Drawn by `PastLessons` (`src/components/PastLessons.tsx`) in a student’s Your lessons: change it there. The homework at a row’s end is off while `features.homework` is `false` in `tutors/ines/tutor.json` (11 November 2026, Dan: “Hide homework for now”).

## Source

- `src/components/PastLessons.tsx#PastLessons`
- `src/components/MonthlyReceiptModal.tsx#MonthlyReceiptModal`
