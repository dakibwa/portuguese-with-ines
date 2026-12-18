# Students

Use one list of students. On desktop it sits beside the open profile. On phones, tap a row to see the profile and use Students to return to the same list and filter.

- Lead with search and Add a student. On smaller screens the filled filter button reveals the groups and their counts. The setup bar stays beside it.
- Show All, Active, Weekly and Needs attention. Include Dormant if needed and offer the default come-back email in that filter.
- Use the splat, name, relevant status and regular lesson pattern. A phone row prioritises a change, first lesson or payment over the hours taught. Put the full checks, notes and actions in the open profile.
- The Students badge counts tasks. The progress bar shows account setup.

## Write

`StudentList` renders the same rows at each width and mounts `StudentSetupRow` for the selected profile.

## Source

- `src/components/teacher/StudentList.tsx#StudentList`
- `src/components/teacher/StudentList.tsx`, find `<StudentSetupRow`
