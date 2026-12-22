# ScheduleSettings

Inês’s Settings tab: a card each for her sign-in details, Google Meet, lessons and prices, booking rules, contact and notifications, and note snippets, every detail a row she changes where it stands.

**Markup:** `.teacher-settings-page` holding `.teacher-account-layout` (`.teacher-account.my-lessons__details`, then `.teacher-meet`) and `.teacher-settings-stack` (a `.teacher-settings-card.my-lessons__details` for each group). A card is an `h2` in `.teacher-account__heading`, then `.my-lessons__facts` of `.my-lessons__fact` rows: `.my-lessons__fact-label`, then `.my-lessons__fact-value` with a `button.teacher-edit`. `Password` holds `button.teacher-quiet` (`Send reset link`) instead, and what is on or off (`Expressions`, `Homework & notes`, a notification) ends in a `.teacher-day-toggle` switch.

- One `sheet` card per group, in two columns from 720px; each row is `raised`, `squiggle-field`, `gap-row` apart, its name in `legend-label` (rule `details-are-rows`).
- The whole row takes the press, a switch’s too. Pressed, it lies flat and its field opens in the value’s place with `EditActions`: `Notice`, `Open to book`, `Start times` and `Break after` are a `Slider`; prices, fees and a lesson’s minutes are typed.
- `Sign-in email` ends in a blue `Send confirmation link` in place of the tick: the address changes once she opens the link sent to the new one.
- A card’s own action (`Sign out`, `Add a snippet`, `Reconnect`) is a `.teacher-quiet` chip. Only when Google Meet needs connecting, or connecting again, does its card lead with a blue button.
- What goes wrong is said where it happened, `ink` on a coral panel: `.teacher-inline-error` in a row, `.booking-alert--account` under the sign-in details. Google Meet’s own warnings are plain `warning-ink` words.

## Write

Drawn by `TeacherSettings` (`src/components/teacher/TeacherSettings.tsx`), `TeacherAccountProfile` (`src/components/teacher/TeacherAccountProfile.tsx`) and `TeacherMeetConnection` (`src/components/teacher/TeacherMeetConnection.tsx`) on Inês’s Settings tab: change them there.

## Source

- `src/components/teacher/TeacherSettings.tsx#TeacherSettings`
- `src/components/teacher/TeacherAccountProfile.tsx#TeacherAccountProfile`
- `src/components/teacher/TeacherMeetConnection.tsx#TeacherMeetConnection`
