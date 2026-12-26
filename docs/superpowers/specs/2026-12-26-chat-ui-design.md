# Chat UI redesign

**Why:** make the chatbot comfortable for everyday use, on par with mainstream chat apps.

## Approaches
1. **Plain HTML/CSS/JS, single chat, streamed replies (chosen).** Fits the current project; no build step.
2. Same, plus a sidebar of saved chats. Better for revisiting topics, but more to build and manage.
3. Rewrite in React. Richer ecosystem, but adds a build step to a tiny app.

The user was shown 1 and 2 with 1 recommended, and replied by granting internet access for the work; taken as a go-ahead.

## Behaviour
- Neutral look, one accent, light/dark themes (follows the system until toggled), full-screen on phones.
- Empty state with starter prompts. Header shows the live model, New chat, theme toggle.
- Replies stream, with typing indicator and Stop. Partial text is kept when stopped.
- Safe Markdown: headings, lists, tables, quotes, links, code blocks with Copy. Model output is never inserted as raw HTML.
- Copy and Regenerate on replies. Enter sends, Shift+Enter adds a line, input auto-grows.
- Auto-scroll only while the reader is at the bottom; otherwise a jump-to-latest button.
- Plain-language errors with Retry. Failed turns are not sent as history.
- Chat persists in localStorage; New chat clears it.
- Accessible: labels, focus rings, contrast, reduced motion, one announcement per finished reply.

## Backend
- Load `.env` before settings are read. `POST /api/chat/stream` (NDJSON: delta, done, error), `GET /api/info`.
- `/api/chat` stays compatible. History excludes the current message. Reply limit raised from 300 via `MAX_OUTPUT_TOKENS` (2048).
- Local model sends its reply as one chunk.

## Out of scope
Accounts, uploads, in-page model switching.

## Revision: orb style and saved chats (requested by the user, with a reference image)
Where this differs from the text above, this section wins.
- Look: plum-to-navy dark theme (now the default), pink and lavender light theme, orb, gradient greeting, icon cards, pill composer.
- Sidebar of saved chats: switch, rename, delete with Undo. Collapsible on desktop, a drawer on small screens.
- Each chat has its own localStorage key, so open tabs don't overwrite each other. The earlier single chat is migrated.
- Replies continue in the background when switching chats.
- The greeting uses a name typed in the sidebar, or "there".

## Revision: attachments (requested by the user)
- Text files and PDFs by paperclip, drop or paste. Up to 5 files, 10 MB each.
- The server extracts text and stores nothing. Text is kept with the message, so follow-ups and Regenerate still see it.
- `MAX_ATTACHMENT_CHARS` (8000) caps file text per request, newest files first. Measured: Ollama's 4096-token default silently drops longer prompts.
- Cut files are labelled. Scans, locked, damaged and binary files get a plain error on the file.
