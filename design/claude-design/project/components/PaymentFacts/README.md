# PaymentFacts

What payment means, as four short facts, each led by a dab of paint.

**Markup:** `<ul class="booking-payment-facts" id="booking-payment-summary"><li>No payment is taken now</li><li>Your card is charged at the end of each lesson</li><li><strong class="is-free">Free to change or cancel</strong> a lesson up to 14&nbsp;hours before</li><li><strong>€5</strong> to move or cancel later, or if you don’t show up</li></ul>`

- Each bullet is the FAQ dab (`--payment-dab`) as a mask, in turn `blue-deep`, `lavender`, `coral` and `lavender-ink`; text `ink` at 0.82rem.
- The fee’s words are the same in every such list: the free part first, `Free to change or cancel` bold in `ink` (coral is for a charge), then the €5 in `coral-action`.
- With no fee: `No fee to change or cancel, or for a missed lesson`. Where a missed lesson costs something else, the last fact names both amounts.
- When lessons are charged follows the charge window through `CHARGED_EACH`: `at the end of each lesson` while that window is nothing, as now, and `after each lesson` if it runs on.
- The full rules stay behind the Terms & privacy link; never a paragraph here.

## Write

```tsx
<FeeFacts feeCents={lateFeeCents} noShowFeeCents={noShowFeeCents} noticeHours={noticeHours} />
```

The fee’s two facts, as `BookingCalendar` writes them at the confirm step; the list is `<ul className="booking-payment-facts">`.

## Source

- `src/components/FeeFacts.tsx#FeeFacts`
- `src/components/FeeFacts.tsx#CHARGED_EACH`
- `src/components/BookingCalendar.tsx`, find `booking-payment-facts`
