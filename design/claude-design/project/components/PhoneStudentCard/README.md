# PhoneStudentCard

The chosen student on their own screen, below 960px: the way back to Students, their name and lessons taught, anything to check, their next lesson, then each part folded.

**Markup:** `.teacher-setup__header.profile-head` (`.profile-tools` with the `Students` and `Edit details` chips, then the name), `.profile-balance` (`€25 to check`, blue `Review payments`), `.profile-tools` (`Next lesson` beside `Add a lesson`), `button.profile-line.profile-next`, then a `.profile-line` for each part.

- Put any payment to check above the next lesson. When none is owed but a next step waits (`Invite`, `Ask for card`), it stands under the name with the checks; otherwise the checks are in `Prices & payment`.
- Keep `Add a lesson` beside the `Next lesson` heading. The lesson’s date is a small `paper-light` tile.
- A `.profile-line` is 600, 0.91rem, over a `rule-soft` line, a chevron at its end: `Teaching plan & notes` (`Profile & notes` once `StudentNotes` is on), `Prices & payment`, `Contact details` and any `Paintings` open in place, `Monthly receipt` opens its dialog. Keep the controls for each task with its details.
- `Upcoming` and `Past & cancelled` follow, as on the wide card.

## Write

`StudentSetupRow` opens the selected profile. `StudentDashboard` handles the lesson and payment details.

## Source

- `src/components/teacher/StudentDashboard.tsx#StudentDashboard`
- `src/components/teacher/StudentSetupRow.tsx`, find `<StudentDashboard`
