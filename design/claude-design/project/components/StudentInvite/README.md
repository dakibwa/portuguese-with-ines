# StudentInvite

A student’s card opened to invite them: one WhatsApp link that signs them in once, within 14 days, in a message she can edit, sent with Copy or Send on WhatsApp.

**Markup:** the open `li.teacher-student`: `Send Nora their link` beside the dab `Signs them in once, within 14 days.`, then `.teacher-form.teacher-invite` with the Message field, `--outline` `Copy` and blue `Send on WhatsApp`, both `--compact`. A student who still owes for lessons is asked to tick them first.

- Nothing is ticked to start (many were paid in cash). The action names the total: `Make link with €45 to pay`, or `Make link, nothing to pay`; the panel then says `Asks them to pay €45 for 3 lessons. Nothing is charged until they agree.`
- The message is hers to edit and short (`Olá Nora! From now on you can book, move or cancel your lessons with me here:`), the link on its own line after her words. With lessons ticked it names their total and says that agreeing puts future lessons on their card. The site does the teaching.
- `Send on WhatsApp` opens WhatsApp to their number only when it is certain (`+` or `00`, or a nine-digit Portuguese mobile), otherwise WhatsApp’s own chooser. Nothing is sent until she presses Send there. A student with an email can have `Email instead` when the link asks for no money.

## Write

Drawn by `WhatsAppInvite` (`src/components/teacher/WhatsAppInvite.tsx`) inside a student’s row (`StudentSetupRow`); the message itself is `inviteMessage` there. Change it there.

## Source

- `src/components/teacher/WhatsAppInvite.tsx#WhatsAppInvite`
- `src/components/teacher/WhatsAppInvite.tsx#inviteMessage`
