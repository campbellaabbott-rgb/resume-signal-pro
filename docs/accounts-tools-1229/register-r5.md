# Round 5: free scan and full analysis (branch feat/1230-accounts-r5, off origin/main)

This round's section of the programme register. It is a file of its own because
`docs/accounts-tools-1229/register.md` is claimed by round 4 (feat/1230-accounts-r4,
not merged). Fold it into the register under "Round 5" once round 4 merges.

Everything here is client-side. No edge function, migration or server copy
changed, so nothing needs deploying beyond the frontend publish. The two scanners
(`free-keyword-scan`, `free-keyword-scan-stream`) are claimed by the lane
`bugfix:free-scan-engine` (fix/1119-free-scan-engine). The page now reads both
scanners' answers as they are deployed today.

## First: the "free-scan 429"

What the visitor saw before this round, from the deployed scanners:

| Answer | Before | Now |
|---|---|---|
| Model gateway 429, `{error:"Service busy. Please try again in a moment."}`, no code | "Too many requests" + the English sentence (the 429 title reads as a reached limit) | "The analyzers are busy / Our analyzers are busy right now. Try again in a minute. Your résumé is still on the page." + **Try again** button |
| Limiter unreadable 503 "… Please try again shortly." | "Service busy" + English sentence | the same busy copy (mapped in edge-function-errors as busyShort, so every caller gets it) |
| Network hourly budget 429 `rate_limited_budget` (100/hour per address) | "Too busy for now / This tool has had too many requests" (no time) | "Too many requests right now / … from your connection this hour. Try again in about 60 min. This is not your daily limit. Meanwhile the job board and job alerts stay free." (the fork's own seconds when it sends them) |
| Daily limit 429 `rateLimited` (7 signed out, 15 signed in) | the server's English sentence in every language, plus the dialog | "You've used all 7 free scans for today. They come back in about N h. A free account gets 15 scans a day. Meanwhile the job board and job alerts stay free." Signed in, there is no account line (and the unproven-address note if `mailboxUnproven`). The dialog opens as before and now has a "Still free while you wait" box linking /jobs and /job-alerts |
| Too-short résumé 400 (< 120 characters) | English server sentence, titled "Invalid request" | "That looks too short for a whole résumé / A scan needs at least 120 characters, and this has N…" |
| Region 403 | "Access denied" + English | "The free scan isn't available in your region" |
| Page timeout (CLIENT_TIMEOUT) / 504 | "Taking too long" (English literal) | "The scan took too long / Try again: a second try usually works. Your résumé is still on the page." + Try again |
| No connection / relay | "Connection error …" | "The connection dropped / We couldn't reach the scanner…" + Try again |
| 5xx, open circuit, a report-less answer, a thrown error | "Analysis Failed" + `error.message` (code English) | "The scanner hit a problem / Something went wrong on our side, not with your résumé. Try again in a minute. Your résumé is still on the page." + Try again |

Signing in is offered at the daily limit only to a signed-out visitor, because a
free account really scans more (`FREE_SCANS_PER_DAY` 7 against `SIGNED_IN_SCANS_PER_DAY`
15, which are the same numbers in both scanners). "Paste your text" is **not** offered
at a scan limit, since a paste is a scan too. It is offered where it helps: when a
file can't be read.

Both forks: the primary's answer (status, body, parser code) and the streaming
fork's error event (body only: `daily_scan_limit`, `rate_limited_budget`, `busy`,
`too_short`, `deadline_passed`, `geo_blocked`) go through one module,
`src/lib/scan-refusal.ts`. The "Try again" button calls the page's latest scan
handler, so it scans the résumé on the page now.

## The scan's failure states (audit)

| State | What it says now | Input kept | Next step |
|---|---|---|---|
| File too big (> 10 MB) | "File too large" (existing key), before anything is cleared | yes, the page's résumé and report are untouched | smaller file or paste |
| Wrong type (.doc/.rtf/.pages, any case) | "Unsupported file type", before anything is cleared (L19). `CV.DOCX` / `cv.Pdf` / `.TXT` with no MIME are read (L18, `src/lib/upload-file-kind.ts`). The picker checks too | yes | .pdf/.docx/.txt or paste |
| Unreadable / damaged / locked / scanned PDF, garbled font | the parser's coded copy (existing ingestParsers keys) | **yes: the previous résumé text is put back**, and the toast says "Your previous résumé is still on the page." | paste / .docx |
| Image-only PDF | `scanned_or_empty` copy; an answer with no text and no code: "We couldn't find text in that file… paste your résumé text instead" (L20, was English "Failed to parse PDF") | yes | paste |
| Empty .txt | the same no-text copy (was read as an empty résumé) | yes | paste |
| Network drop mid-upload | "The upload didn't get through… or paste your résumé text instead" | yes | retry / paste |
| Upload timeout | "Reading the file took too long…" | yes | retry / paste |
| Parser busy / 5xx / 413 | busy, failed or too-large copy | yes | retry / paste |
| Scan timeout, model error, outage | see the table above | yes, the résumé is never cleared by a failed scan | Try again |
| Partial result | the existing `PartialResultsNotice` above the report (unchanged); the Markdown file starts with a "part of this report is missing" line | — | rescan |

The uploader's other failures:

- **M16:** a failed spreadsheet or Google Sheets import no longer writes "Error: …" (or the
  failure sentence) into the job-description box. It is a toast, and the box keeps what the
  person wrote. "No jobs found" is said too.
- **M17:** a LinkedIn file that is not a PDF, a refused read and an answer with no text each
  give a translated toast. Before, they ended in silence.
- **M23:** a pasted résumé under 120 characters is no longer called "ready". The box says
  "A scan needs at least 120 characters; this has N", linked to it by aria-describedby, and
  the buttons stay disabled until the floor.
- **L25:** the backup scanner's validation title is translated.
- **M14:** the landing FAQ heading follows the page's language ("Preguntas frecuentes" on
  the Spanish landing).

## The report: render check

`src/test/the-free-report-renders-empty-one-and-huge.test.tsx` mounts the real
`FreeKeywordResults` with fixtures at three sizes:

- empty: a score, no lists;
- one: one item in every list;
- huge: 120 red flags, 400 keywords, 80 quick wins, 90 weak phrases, 70 rewrites and 60 fix
  steps.

All three render and show their score.

## New feature: download the report as Markdown (and copy as text)

The report, built on the device from the report the page holds, with no server call
and nothing stored: `src/lib/report-markdown.ts` and
`src/components/DownloadReportButton.tsx`, shown above the report.

- **Contents:** the score with its likely range and projection, the format grade, the top
  strength, "fix these first", the fix plan, quick wins, keywords, weak phrases, rewrites
  (deduplicated) and missing sections.
- **Lists:** each is capped at 50, with "…and N more".
- **Fix-plan points:** each step's points are the difference between its projections, so
  they add up near the clamp (M15's arithmetic, in the file).
- **File name:** `resume-report-YYYY-MM-DD.md`, never the person's name.
- **Feedback:** a live region says "Saved as …". A copy the browser refused says so, never
  "Copied".
- **Copy:** the hint names only Claude and ChatGPT. Every string is in 9 locales.

Why this feature: the register's round-5 candidates F9 ("fix this first" + honest
teaser) and F10 (rescan diff) both live in `src/components/FreeKeywordResults.tsx`, which
is claimed by `analytics-data` (feat/1227-analytics-andata, PR #196 merged, lane still
open). The rescan diff's core (score before → after, flag counts) already exists in the
report. So the brief's named fallback was built.

## Round 5 review (independent bug gate, 2026-12-30)

One general-purpose reviewer read the diff only. It found no HIGH issues, 3 MEDIUM and 5 LOW. All three MEDIUMs are fixed, and so are LOWs 1-4:

- **M1:** spreadsheet and Google Sheets failures were mapped through the résumé-upload copy. A 429 (parse-spreadsheet's hourly limit) read as "busy… paste your résumé". The importer now has its own mapping: a 429 or `rate_limited_*` gives "Too many spreadsheet imports this hour… or paste one job posting", and anything else gives the sheet-failed copy. LinkedIn failures use the parser's coded copy or the LinkedIn copy.
- **M2:** a failed file read could put an older résumé back over text pasted while the file was being read. Now the restore (and its "still on the page" sentence) happens only if `resumeSeqRef` has not moved since the pick.
- **M3:** the streaming fork's code-only error events (`busy`, `deadline_passed`, `too_short`, `geo_blocked`) came back as `null`, so the page said the primary's outage. The hook now returns every error event's body, and the page says each one for what it is.
- **L1:** an unknown answer used to fall back to the parser's (possibly English) words. It now gets the outage copy, with no retry.
- **L2:** a refused file no longer cancels a read that is already running. The read number is taken after the size and kind checks.
- **L3:** "Try again" does nothing while a scan is running.
- **L4:** names like "Jane.Doe" or "CV.v2" fall back to the MIME type. A refuse-list (.doc, .rtf, .pages, .odt, images, spreadsheets) is still refused.
- **Not changed:** L5 is the paste hint, which is aria-describedby rather than a live region (on purpose: no announcement on every keystroke). A few short strings such as "~N min" and "+N pts" stay the same in some locales.

## Deferred, and why

- **H4** (the teaser sells rewrites it shows), **H5** (the report's hard-coded English) and
  **M15** in the card itself: these are in `FreeKeywordResults.tsx`, held by `analytics-data`.
  The next round to hold that file should do H5 first (the 9-locale string job), then H4.
- **The server's own copy and codes:** the model 429 should send `code: "model_busy"`, the
  limiter 503s `limiter_unavailable`, and the budget 429 `retryAfterSeconds`. These are in
  `free-keyword-scan` and its fork, held by `bugfix:free-scan-engine`. The page no longer
  needs them, because it reads today's sentences.
- **M21, M22** (the paid analysis page, `Success.tsx`): outside this claim. That is round 6/8
  territory.
- **L23** (`user_scans.ats_score` stores 0 for a missing score): the column is NOT NULL, so
  the fix needs a migration.

## Owner steps

- None for the server. Publish the frontend when the branch merges. No function to deploy, no
  migration.
