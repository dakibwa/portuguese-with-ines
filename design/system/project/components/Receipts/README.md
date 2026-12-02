# Receipts

Receipts: the month's payments with what still needs a receipt issued, and Download CSV.

**Markup:** `.teacher-receipts` card: the month and pager, a coral dab (`2 receipts to issue · €57`), a dab for any to check first, a dab for the year so far against the limit of her exemption, outline `Download CSV`, then a table (Lesson, Student, NIF, VAT, For, Amount, Status).

- Table heads in `legend-label`; rows are `raised` strips; the status is a small blue pill (`Paid by hand`).
- It opens on last month during the first ten days of a month when last month still has receipts to issue and this one has none.
- The VAT cell is the receipt's code (`M07`, `M44`); under it, for an online lesson, `Online · United States` in `lavender-ink`, and `Check first` in `coral-action` for a student living elsewhere in the EU (28 November 2026; domestic code updated to `M07` on 2 December 2026). On a phone each amount is a small card and its VAT is the card's last line.

## Write

```tsx
<ReceiptsTab token={token} today={today} />
```

Inês’s Receipts tab, in `TeacherSchedule`.

## Source

- `src/components/teacher/ReceiptsTab.tsx#ReceiptsTab`
- `src/components/TeacherSchedule.tsx`, find `<ReceiptsTab`
