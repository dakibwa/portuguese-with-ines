# Receipts

Inês’s Receipts tab: the month’s payments, which of them are ready for a receipt and which need checking, and Download CSV.

**Markup:** `<section class="teacher-receipts"><div class="teacher-receipts__toolbar"><div class="teacher-month-heading">…the month, its arrows…</div><div class="receipt-filters" role="group">…</div><button class="teacher-quiet">…Download CSV</button></div><ul class="booking-payment-facts teacher-receipts__summary">…</ul><table class="teacher-receipts__table">…</table></section>`

- It lies on the page, not in a card: the month in `week-title`, then the toggle, then the chip `Download CSV`, which always takes the whole month and says so while a filter is on (`Download CSV · full month`).
- The toggle counts and filters at once: `All · 5`, `3 ready €75`, `2 to check €60`.
- Dabs under it: any to check with her accountant first, and the year so far against the limit of her exemption.
- The table is Lesson, Student, NIF, VAT, For, Amount and Status. Its heads are small `lavender-ink` capitals; its rows have no fill, only a `rule-soft` line between them. The lesson, the student and the NIF each open that student. With no NIF it reads `Consumidor final`.
- The status is a tag: `lavender-soft` once paid (`Paid by card`, `Paid by hand`), `booked` with `coral-pressed` words when it needs her (`Payment due`, `Card declined`).
- With nothing in it a month is one line, `Nothing paid or due this month yet.`, and its arrow.
- It opens on last month during the first ten days of a month when last month still has receipts to issue and this one has none.
- The VAT cell is the receipt’s code (`M07`, `M44`); under it, for an online lesson, `Online · United States` in `lavender-ink`, and `Check first` in `coral-action` for a student living elsewhere in the EU (28 November 2026; domestic code updated to `M07` on 2 December 2026).
- In a window under 960px the heads go and each payment is a block under a `rule-soft` line, two to a row where they fit, its VAT last.

## Write

```tsx
<ReceiptsTab
  token={token}
  today={today}
  students={students?.list ?? []}
  onOpenStudent={(student, target, lessonId) => openStudent(student, "history", undefined, target === "details", lessonId)}
/>
```

Inês’s Receipts tab, in `TeacherSchedule`.

## Source

- `src/components/teacher/ReceiptsTab.tsx#ReceiptsTab`
- `src/components/TeacherSchedule.tsx`, find `<ReceiptsTab`
