# ScheduleProfile

Inês's Profile tab: her name, sign-in email and password, each a raised row, beside Google Meet.

**Markup:** `.teacher-account.my-lessons__details` card holding `.my-lessons__facts`: the same `.my-lessons__fact` rows as a student's Your details. `Sign-in email` is a `button.teacher-edit` with its pencil at the row's end; `Password` holds the lilac `button.teacher-quiet` (`Send reset link`). `Sign out` is the small outline button at the card's top right.

- One `sheet` card; each row is `raised`, `squiggle-field`, `gap-row` apart, its name in `legend-label` `lavender-ink` (rule `details-are-rows`).
- Pressed, the email row lies flat and its field opens in the value's place with `Send confirmation link` and a cross: the address changes once she opens the link sent to the new one.
- Errors here use `warning-ink`.

## Write

Drawn by `TeacherAccountProfile` (`src/components/teacher/TeacherAccountProfile.tsx`) on Inês’s Profile tab: change it there.

## Source

- `src/components/teacher/TeacherAccountProfile.tsx#TeacherAccountProfile`
