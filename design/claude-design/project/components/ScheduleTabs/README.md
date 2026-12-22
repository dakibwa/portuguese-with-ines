# ScheduleTabs

The five tabs of Inês’s schedule on one cream track, the chosen tab a blue thumb.

**Markup:** `<div class="teacher-tabs" role="tablist" style="--tab-left: 252px; --tab-width: 227px;"><span class="teacher-tabs__thumb"></span>…<button role="tab" aria-selected="true">…<span class="teacher-tab-week-label">Timetable</span><span class="teacher-tab-today-label">Today</span></button>…</div>` in `.teacher-tabs-scroll`, inside `.teacher-tools-header`.

- Track: `raised`, `squiggle-tabs`, 4px inset, no edge; the thumb `blue-deep` cut `squiggle-thumb`, sliding 260ms on `motion-ease` to the measured tab. Up to 1000px there is no thumb and the chosen tab is itself `blue-deep`. The words are `tab-label`, in sentence case.
- On desktop show Students, Timetable, Receipts, Expressions and Settings. Teachers who also take lessons can switch to My lessons alongside the tabs.
- Up to 820px the tabs are a bar fixed to the bottom: keep Today, Students, Receipts and More within thumb reach, each an icon over its word. The current one is `blue-deep`, its icon on a `lavender-soft` dab. Group Expressions, Settings and the optional My lessons switch in the same More menu.
- The coral Students badge counts what needs her now, once a student. An invite still to send is not in it.

## Write

Drawn by `TeacherTabs` (`src/components/teacher/TeacherTabs.tsx`) at the top of `TeacherSchedule`: change it there; a new tab is a new entry in its list.

## Source

- `src/components/teacher/TeacherTabs.tsx#TeacherTabs`
- `src/components/TeacherSchedule.tsx`, find `<TeacherTabs`
