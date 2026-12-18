# ScheduleTabs

The five tabs of Inês's schedule on one cream track, the chosen tab a blue thumb.

**Markup:** `<div class="teacher-tabs" role="tablist" style="--tab-left:198px;--tab-width:197px"><span class="teacher-tabs__thumb"></span><button role="tab" aria-selected="true">Timetable</button>…</div>` inside `.teacher-tools-header`.

- Track: `raised`, 1px `blue-deep` edge, `squiggle-tabs`, 4px inset; the thumb `blue-deep` cut `squiggle-thumb`, sliding 260ms on `motion-ease` to the measured tab.
- On desktop show Students, Timetable, Receipts, Expressions and Settings. Teachers who also take lessons can switch to My lessons alongside the tabs.
- On a phone keep Today, Students, Receipts and More within thumb reach. Highlight the current tab with colour. Group Expressions, Settings and the optional My lessons switch in the same More menu.
- The coral Students badge counts outstanding tasks.

## Write

Drawn by `TeacherTabs` (`src/components/teacher/TeacherTabs.tsx`) at the top of `TeacherSchedule`: change it there; a new tab is a new entry in its list.

## Source

- `src/components/teacher/TeacherTabs.tsx#TeacherTabs`
- `src/components/TeacherSchedule.tsx`, find `<TeacherTabs`
