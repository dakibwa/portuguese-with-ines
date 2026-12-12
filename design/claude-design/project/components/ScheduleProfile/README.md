# ScheduleProfile

Inês's Settings tab: standard lessons & prices, booking rules, contact & notification toggles, note snippets, her own sign-in details (name, email and password), and Google Meet — all using the same raised-row pattern.

**Markup:** `.teacher-settings-page` holding `.teacher-settings-stack` of `.teacher-settings-card.my-lessons__details` cards and `.teacher-account-layout` (`.teacher-account.my-lessons__details` beside `.teacher-meet`), each holding `.my-lessons__facts` of `.my-lessons__fact` rows. `Sign-in email` and editable settings use `button.teacher-edit` with its pencil at the row's end; `Password` holds `button.teacher-quiet` (`Send reset link`), and toggles use `.teacher-day-toggle`. `Sign out` is the small outline button at the account card's top right.

- One `sheet` card per group; each row is `raised`, `squiggle-field`, `gap-row` apart, its name in `legend-label` `lavender-ink` (rule `details-are-rows`).
- Pressed, an editable row lies flat and its field opens in the value's place with `EditActions` (or `Send confirmation link` for email): the address changes once she opens the link sent to the new one.
- Errors here use `warning-ink`.

## Write

Drawn by `TeacherSettings` (`src/components/teacher/TeacherSettings.tsx`) and `TeacherAccountProfile` (`src/components/teacher/TeacherAccountProfile.tsx`) on Inês’s Settings tab: change them there.

## Source

- `src/components/teacher/TeacherSettings.tsx#TeacherSettings`
- `src/components/teacher/TeacherAccountProfile.tsx#TeacherAccountProfile`
