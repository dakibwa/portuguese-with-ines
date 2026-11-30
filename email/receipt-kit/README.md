# Receipt emails for Inês

This kit gives the email that carries each receipt the same design as the
booking emails. Inês's receipts task, a scheduled task in her own Claude app
(Dan's brief of 30 November 2026), issues the document in Faturas e Recibos
and sends this email with the original PDF attached. The kit does not create
or replace that document.

## Start here

Open `example.html` to see the design, or `example-mobile.png` for the phone
preview. The example uses fictional details and is not a receipt. No customer
PDF is included in this kit.

The assistant fills `receipt-template.html` and `receipt-template.txt` from the
issued PDF and the customer's record, attaches the matching original PDF
unchanged and sends both versions from `aprenderportugues.ines@gmail.com`. It
shows Inês one completed email, with its recipient, subject and attachment,
before sending any to a student.

## Template fields

Replace every `{{field}}` in both templates. `fields-example.json` shows their
format using fictional data. Read the actual document type and values from the
issued PDF; don't infer them from a booking or a successful Stripe charge.

| Field | Value |
| --- | --- |
| `first_name` | Customer's first name; use `Olá,` if unknown, not a guessed name |
| `document_label` | `receipt` for a Fatura-Recibo or a Recibo; `invoice` for a Fatura |
| `document_number` | Exact number on the issued PDF |
| `document_date` | Issue date on the PDF, written clearly, e.g. `14 September 2026` |
| `total` | Total and currency as stated on the PDF, e.g. `€25.00` |

Subject: `Your Portuguese lesson {{document_label}} — {{document_number}}`

For HTML substitutions escape `&`, `<`, `>`, double and single quotes. Preserve
accents. Plain-text substitutions should remain plain text. Reject unresolved
`{{...}}` fields. The example field values must never be used for a real customer.

## Sending

- From `aprenderportugues.ines@gmail.com` only. If that account isn't the one
  connected, have Inês connect it; never change the sender some other way.
- To the student's verified email on their Receipts line, and no one else: no
  CC or BCC, and never an address guessed from a file name. A student with no
  email gets no email; the assistant lists them for Inês to send herself.
- One message with a plain-text and an HTML version (`multipart/alternative`)
  and the original PDF attached unchanged under its own file name. Never paste
  HTML source into a normal compose box; if Gmail's web page is the only way,
  paste the rendered email and check the saved draft before sending.
- The HTML template loads the banner from
  https://portuguesewithines.com/email/banner.png. `banner.png` is included for
  offline previews or an inline-image implementation. Don't replace its URL with
  a local path in a customer email. If remote images are blocked, the receipt
  details and message remain readable as real text.
- Record the document number, recipient and Gmail message ID only after a
  confirmed send. If sending times out, check Sent before retrying. A draft is
  not a send. This kit adds styling; it does not grant permission to issue
  documents or email customers.

## Files

- receipt-template.html / receipt-template.txt — customer email templates
- example.html — local rendered example with fictional details
- example-desktop.png / example-mobile.png — example previews
- banner.png — matching brand header, 1120 × 264 pixels
- fields-example.json — fictional field examples

Editable design and generator live in the Portuguese with Inês website
repository. Regenerate with `node scripts/build-receipt-email-kit.mjs OUTPUT_DIR`.
