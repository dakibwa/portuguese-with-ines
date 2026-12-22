# Students

One list of students: from 960px it sits beside the open profile; narrower, a row opens the profile in its place and `Students` returns to the same list and filter.

**Markup:** `section.teacher-students`: `.teacher-students__bar` (`.teacher-students__search` and the blue `Add a student`), `.teacher-students__controls` (`.teacher-filter-chips` of `button.teacher-filter-chip`, then `.teacher-students__progress`), then `.teacher-students-split` with `.teacher-students-master` (`li.teacher-master-row`, `is-selected`) beside `.teacher-students-detail`.

- Lead with search and `Add a student` (`button--blue button--compact`; `Add` on a phone).
- The filter is one `raised` track, `squiggle-tabs`, the chosen part `blue-deep`: `All`, `Active`, `Weekly` and `To do`, each with its count. `Dormant` joins them when there is one, and that filter offers `Default come-back email`. Up to 759px one field (`All · 7`, drawn as Choice) opens the groups, with the setup bar beside it.
- A row is the splat, the name (`student-name`), `Weekly` or `Paused` at its end, and one line beneath: what waits on her at 600, `coral-pressed` when it is money (`Card declined`, `€50 open`) and `ink` when it isn’t (`Invite to send`), otherwise, in `lavender-ink`, the lessons and hours taught or their stage (`Dormant`). The open student is `lavender-soft`. Put the full checks, notes and actions in the open profile.
- The Students badge counts what needs her now, once a student; an invite still to send is not in it. The progress bar shows account setup.

## Write

`StudentList` renders the same rows at each width and mounts `StudentSetupRow` for the selected profile.

## Source

- `src/components/teacher/StudentList.tsx#StudentList`
- `src/components/teacher/StudentList.tsx`, find `<StudentSetupRow`
