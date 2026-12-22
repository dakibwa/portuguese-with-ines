# StudentNotes

What Inês knows about a student, told however is easiest: she speaks, snaps or types, and Claude sorts it into their profile.

**Markup:** `.teacher-facts`: the `Profile` row (`.teacher-fact` holding `.profile-text`, an `h4` and its `p` lines for each heading), then `section.student-notes`: `.student-notes__add`, `ul.student-notes__list` of `li.student-note` (`.student-note__kind` or `.student-note__thumb`, the words in an `EditValue`), `.student-notes__organise`, `.student-notes__sorted`.

- Only while `Homework & notes` is on in Settings. The profile leads the column beside the lessons; off, it is the plain `Plan` row, last.
- `Speak`, `Photo` and `Type` share one line as equals, `button--outline button--small`. `Speak` is there only where the browser can record.
- Recording, the line becomes the bin, a splat that swells with her voice, the clock and a blue `Done`. While something is on its way the same line says what is happening (`Writing it down…`, `Adding the photo…`).
- A note is a line under a fine rule: how it came, its words (five lines at most until opened), its day in `lavender-ink` and a pencil. A photo’s thumbnail opens it in place. `Delete` is inside the open note, and asks where it stands.
- `Organise into their profile` is blue and there only when something is new. Afterwards the notes fold into one chip, `3 notes in the profile`, with `Undo organising` at the other end, which says what goes and asks first.
- Words she has typed and notes that couldn’t be sent never go without being asked: the cross, `Escape` and leaving ask first, and what couldn’t be sent waits with `Try again` and `Discard`, which asks where it stands. The bin drops a recording at once. While she records or a box holds unsaved words, `Organise` and `Undo organising` are greyed.

## Write

Drawn by `StudentNotes` (`src/components/teacher/StudentNotes.tsx`) and `ProfileText` (`src/components/teacher/ProfileText.tsx`) inside `StudentDashboard`: change them there.

## Source

- `src/components/teacher/StudentNotes.tsx#StudentNotes`
- `src/components/teacher/ProfileText.tsx#ProfileText`
- `src/components/teacher/StudentDashboard.tsx`, find `<NotesAbout`
