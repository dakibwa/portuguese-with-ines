# Students

Inês's Students tab: find a student, filter by chip (`All`, `Active`, `Weekly`, `Needs attention`, `Dormant`), add one, see how many are all set, and work side by side on desktop in a master-detail split (or stacked cards on a phone).

**Markup:** `<section class="teacher-students">`: the search field and coral `Add a student`, `.teacher-filter-chips`, the progress line (`1 of 3 students are all set` over a coral bar), then `.teacher-students-split` pairing `.teacher-students-master` (`.teacher-master-row` compact rows showing avatar, name, tags and taught glance line) with `.teacher-students-detail` holding the open `li.teacher-student` card. On `< 960px`, `.teacher-students__stacked` stacks full-width student cards.

- Each student row and open card shows the compact taught glance line (`X lessons · Yh taught`) once they have completed lessons.
- Filter chips (`All`, `Active`, `Weekly`, `Needs attention`, plus `Dormant` when any exist) sit on `raised` (`squiggle-chip`) and fill `blue-deep` with `paper-light` text when active.
- Cards are `sheet` with 1px `rule`, `squiggle-panel`, flat with no shadows.
- The Students badge counts only real to-dos; a student with no email is set up, not unfinished.

## Write

Inês’s Students tab: `StudentList` (`src/components/teacher/StudentList.tsx`), rendering `StudentSetupRow` for each student, in `TeacherSchedule`. Change it there.

## Source

- `src/components/teacher/StudentList.tsx#StudentList`
- `src/components/teacher/StudentList.tsx`, find `<StudentSetupRow`
