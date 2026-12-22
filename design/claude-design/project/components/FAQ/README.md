# FAQ

Quick answers covers prices, where to meet, starting out, the lesson, paying and moving a lesson.
Search looks across all seven topics, including common words students use for those questions.

**Markup:** `.faq-hero` (the title, `.faq-hero__mark`), then `.faq-reference`: `nav.faq-index` (`.faq-search`, `.faq-picker`, the topics in an `<ol>`) and `.faq-groups` (each topic a `section.faq-group` of `details.faq-row`, then `.faq-contact`).

- On a phone, put a topic picker below the search field. It names the topic, so the topic’s own heading is not drawn. From 821px, show the topics beside the answers on a `lavender-soft` rail, the current one on `paper-light`.
- Open the first answer. Each row’s plus folds into a minus as it opens. Keep each answer short and in Inês’s voice. Give each next step one `button--outline button--small`, without an arrow.
- Use current lesson prices and notice periods. Give the neighbourhood for an in-person lesson.
- With JavaScript off, keep all groups readable. End with a blue `WhatsApp me` and a coral `Book a lesson`.

## Write

```tsx
<FaqSections />
```

## Source

- `src/components/FaqSections.tsx#FaqSections`
- `src/app/faq/page.tsx`, find `<FaqSections`
- `src/lib/questions.ts`, find `function topics`
