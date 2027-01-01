# Accounts and tools, 10 rounds: register (2026-12-29)

Plan: `~/.config/resumebooster/accounts-tools-10-rounds-2026-12-29.md`. Audit (round 1):
`~/.config/resumebooster/accounts-tools-1229/audit.md`. One entry per round, newest last.

## Round 2: account core (branch feat/1229-account-erase-export)

Builder: round-2 builder, 2026-12-29. Independent review: pending.

### Commit A bb9759abe (privacy-critical; ship with or right after the analytics deploy)

| Item | What was wrong | What changed | Proof |
|---|---|---|---|
| H1 | Deleting an account left its analytics_events and analytics_visitors rows keyed to the old user id; Privacy says events are kept "until you delete your account". | Migration `20261229100000_a_deleted_account_takes_its_activity_record.sql` re-issues `account_erase_personal_data` with every earlier step, and also deletes: the account's events; the anonymous events of browsers whose visitor row names the account (an event of that browser naming another account stays); `analytics_daily_actors` rows of the same actors, when 20261228100000 has made that table; the account's visitor rows. Each step checks its table with `to_regclass` at call time, so either apply order works. Self-check probe (rolled back) runs wherever the analytics tables exist. | `src/test/a-deleted-account-takes-its-activity-record.test.ts` (pglite: real analytics migration + its own `analytics_ingest` stitching, then every eraser in order) |
| R2-8 (cross-branch review) | The erase deleted events without telling the analytics rollup, so its self-check would read rollup ≠ raw for those days, and the next rebuild would drop the totals. | Before the deletes, the eraser collects one instant per hour of the events it will erase and calls `analytics_mark_days` on them, only when `to_regproc('public.analytics_mark_days')` finds it (it arrives with 20261228100000); absent, skipped. Folded into commit A. | same test, "marks the days of the erased events changed" (stand-in with 20261228100000's body) |
| M1 (erase) | `lifecycle_reads` and `api_key_agent_mints` were never erased. | Same migration: the account's closure reads go; agent-key mints older than a day go, and newer ones are unlinked to the nil id so the per-network and daily mint limits still count them (deleting them would let a delete-and-resign-up mint again at once). | same test |
| H2 | "Download all my data" held none of the activity record. | `get-account-data` 2026-12-29.1: `activityEvents` (the account's and its browsers' anonymous events, newest first, capped at 10,000 with `activityEventsCapped` saying how many are in the file) and `activityBrowsers`. The data card says when the file holds only the newest events. | `src/test/download-all-my-data-holds-the-activity-record.test.ts`, `src/test/the-delete-card-names-the-activity-record.test.tsx` |
| M1 (export) | The export left out eight tables. | Adds `proSubscriptionRecords`, `agentSubscriptionRecords`, `autoRenewConsents`, `jobAlerts` and `mailSentToYou` (proven address only), `trackerClosureReads`, `agentKeyMints`, `passwordClears`. Confirm-token and network hashes are never exported. | same test |
| found | `exportGaps` never looked inside `serverRecords`, so a failed server table still read "your file is ready". | It counts a failed table inside `serverRecords`. | same test |
| L5 | The delete card's "Deleted" list said nothing of the activity record. | One more sentence, new key `accountActivity.deletedActivity`, 9 locales (new shard `src/i18n/shards/account-activity/`). | `the-delete-card-names-the-activity-record.test.tsx` |

Ledger: `migrationOrder["20261229100000"]` (after 20261227100000) and `absentTolerant`
`get-account-data:analytics_events` / `:analytics_visitors` (a missing table is no rows).

### Commit B

| Item | What was wrong | What changed | Proof |
|---|---|---|---|
| L2 | Signing out inside a tracker delete's 6 s Undo window failed the delete after sign-out, with an error toast. | `SignOutChoice` takes `beforeSignOut`; the account page passes `flushPendingDeletes`, which sends every waiting delete and waits. A failure never stops the sign-out. | `src/test/signing-out-sends-the-deletes-still-waiting-and-the-consent-page-says-what-failed.test.tsx` |
| M24 | OAuth consent `decide()` had no catch (a network drop left the person stuck, silent); a refusal printed the server's English; "unknown" and "no redirect" were shown raw. | A sentence for each case (unreached, refused, no way back, unreadable request), 9 locales (new shard `src/i18n/shards/oauth-consent/`), in `role=alert`; the buttons stay. | same test |
| F23 (feature) | Privacy says searches and clicks are recorded and joined to the account; the member could not see them. | "My activity" card on /account, above the data card. Reads nothing until **Show my activity** is pressed (load). Reader: migration `20261229110000_a_member_reads_their_own_activity_record.sql`, `account_my_activity(p_limit)`, a definer with an empty search_path that filters every row by `auth.uid()`, refuses a caller with no session, takes no account argument, closed to anon. Shows totals, the commonest kinds (21 named in 9 locales, others as stored), the 20 newest searches, the newest 50 events, and the browsers; past 50 it says the full record is in the download. | `src/test/my-activity-reads-only-the-members-own-record.test.ts` (pglite), `src/test/my-activity-shows-what-we-recorded-about-you.test.tsx` |

Coordination: the reader is not an `analytics_*` name and touches no function or table the
analytics branch (20261228100000) defines; it only reads `analytics_events` and `analytics_visitors`.

### Render check (empty, one, huge, failed)

Rendered in jsdom, not in a browser (no dev server this round, for load; the browser tab cap is
still held by other builders):
- My activity: closed (no read), loading, empty, one event, huge (1,234,567 total, 200 newest rows
  in one scrolling list, 30 browsers, 200-character searches), failed (alert + Try again reads
  again), network failure, not available yet.
- Data card: capped export (newest 10,000), uncapped, failed export (no cap line), delete terms.
- Consent page: unreached, refused, no way back, unreadable request.

### Deferred, and why

- **Erase my activity without deleting the account.** F23 in the audit says "see and erase". Erasing on
  request reduces what is kept, against the owner's 2026-11-21 "keep data longer" direction, so it is
  an owner decision. The card says deleting the account deletes the record.
- Tracker deletes on a tab close (M4) and saved-search deletes (M5) stay with rounds 3 and 4.
- The header's sign-out (outside /account) does not flush the tracker's deletes: they live on the
  account page only, and its unmount still sends them, as before.
- A still-open tab of a deleted account may send events for up to the JWT's lifetime; they would carry the
  deleted user id. Not fixed here (track-event belongs to the analytics workstream).

### Owner steps

1. Apply `20261229100000` with or right after the analytics migrations (20261227100000, 20261228100000),
   before any account is deleted, then `20261229110000`. Both apply in either order against the
   analytics files.
2. Deploy `get-account-data` (2026-12-29.1). `delete-account` is unchanged.
3. Decide whether members may erase their activity record without deleting the account.

## Round 2 review (independent bug gate, 2026-12-29)

Verdict: **pass after fixes**. Commits bb9759abe and 5252a2a17 do what the register says; no HIGH finding.
Checked by reading every changed line, diffing the eraser against 20261112101000 statement by statement
(every earlier step is byte-identical and in place; only new declarations, the new block and six counts
were added), reading 20261227100000 (indexes, `analytics_ingest` stitching) and 20261228100000 on
feat/1227-analytics-andata (`analytics_daily_actors`, `analytics_mark_days(timestamptz[])`).

What holds:
- The eraser deletes only `user_id = p_user_id` rows, and `user_id IS NULL` rows of browsers whose visitor
  row names the account; another account's event on a shared browser stays. A NULL account raises before
  any statement; an empty browser list is guarded by `cardinality(...) > 0` and `= ANY('{}')` is false.
- Event deletes use `analytics_events_user_at` and `analytics_events_visitor_at`; visitor rows use
  `analytics_visitors_user`; mints use `api_key_agent_mints_user_idx`. Every mint limit reads 24 hours only,
  so deleting older mints breaks none.
- Export: anonymous events are read with `user_id IS NULL`, so another account's events never enter the
  file; job alerts and mail are read only for a proven address, with explicit columns (no `confirm_token_hash`,
  `ip_hash`, `alert_key`, `message_id`, `metadata`); mints without `mint_net`. Auth is the same
  `requireWebsiteSession` + `isAuthUserId` gate as before the change.
- `account_my_activity`: definer, `search_path = ''`, `auth.uid()` on every branch, no account argument,
  anon revoked, `p_limit` clamped 1..200 (null → 50). The card reads nothing until pressed; every state has
  its own sentence; 9 locales complete for both new shards (43 and 4 keys, placeholders match).
- Migration order: both new files check tables/functions with `to_regclass`/`to_regproc` at call time;
  self-checks roll back. `deploy-ledger --against origin/main`: 0 violations; `--overlap HEAD
  feat/1227-analytics-andata`: no shared files or functions.

| Sev | Finding | Fix |
|---|---|---|
| MEDIUM | Unlinked agent-key mints (nil id + keyed network hash) were kept forever: nothing deletes `api_key_agent_mints` rows, so "unlinked for the limit" meant "kept indefinitely". | The eraser also deletes every nil-id mint older than 24 hours at each erase (indexed). Test: "an unlinked mint past its day goes at the next erase". |
| MEDIUM | The sign-out flush awaited the tracker deletes with no limit: a stalled request held the person signed in with a disabled button. | `SignOutChoice` waits for `beforeSignOut` at most 5 s (`BEFORE_SIGN_OUT_MS`), a late rejection is caught. Test: "a beforeSignOut that never answers holds the sign-out five seconds at most". |
| MEDIUM | `analytics_daily_actors` (20261228100000) is indexed by day only, so the eraser's delete by member/browser scans the whole table inside delete-account. | Where the table exists when 20261229100000 applies, it creates `analytics_daily_actors_user` and `analytics_daily_actors_visitor` (partial). If andata applies after, the erase still works by scan: **the analytics branch should add the same two indexes**. |
| MEDIUM (not fixed: analytics lane) | Shared-browser stitching: `analytics_ingest` hands every earlier anonymous row of a browser to whoever signs in next, with no time or session bound. On a shared computer, person X's signed-out searches become member Y's, and Y now sees them in My activity and the download (and Y's delete erases them). Pre-existing in ingest; F23 and H2 newly show it to a member. | Not changed here (track-event/`analytics_ingest` are the analytics workstream's files). Suggest: stitch only rows of the signing-in session, or since the browser's last sign-out. |
| LOW (fixed) | Export cap: own events filled the cap first, so a newer anonymous event could be left out while the note said "the newest N". | Each source is read to the cap, merged, sorted, cut. Test: "past the cap, the newest are kept across…". |
| LOW (fixed) | `account_my_activity` materialized every event's `props` (up to 8 kB each) though only searches' are shown. | Props are carried for `board_search` rows only. |
| LOW | My activity's "The full record is in Download all my data" is untrue past 10,000 events (the file holds the newest 10,000 and says so). | Not fixed; word it when an account nears the cap. |
| LOW | track-event caches a token's member for 5 minutes per isolate, so events can still carry a deleted id for that window (the register's "JWT lifetime" is wider than the real window, since `userOf` re-checks after it). | Not fixed (analytics lane). |
| LOW | OAuth consent's read path still shows `err.message` (server English) when the server gives one; only the no-message case is translated. | Not fixed. |
| LOW | `my activity` reads all of a member's rows per press with no per-member rate limit; bounded by the authenticated statement timeout and the card's 15 s wait. | Not fixed. |

Tests (targeted only, load-gated): the five round-2 files, 43 tests (4 added by this review), pass; the
eight earlier eraser and migration-guard files (46 tests) pass; `deno check get-account-data/index.ts` passes.

## Round 3: saved jobs and the tracker (branch feat/1230-accounts-r3, off feat/1229-account-erase-export)

Builder: round-3 builder, 2026-12-30. Independent review: done 2026-12-30, findings fixed (see "Round 3 review" below).

### First: R4-04, a shared computer (commit f96779da5; privacy, MEDIUM)

| Item | What was wrong | What changed | Proof |
|---|---|---|---|
| R4-04 | `account_my_activity`, the export (`get-account-data`) and `account_erase_personal_data` read or erased every `user_id IS NULL` row of every browser whose `analytics_visitors.user_id` named the account. On a library computer, X's signed-out searches showed in Y's My activity and file, and Y's delete erased them. | All three by `user_id` only (the analytics stitch of 20261228100000, round 4, now puts a member's own same-visit signed-out rows on their id). Delete **unlinks** (`user_id = NULL`) the browser rows naming the account instead of deleting them; `analytics_daily_actors` loses only the rows naming the account; the days marked dirty are the account's own events'. The export lists a browser without `first_touch`, `last_touch` and `events` (they describe everyone who used it). Count key `analytics_visitors_deleted` is now `analytics_visitors_unlinked`. The delete card's sentence ("…and those of the browsers you signed in on") was untrue after the change: rewritten in 9 locales. Both migrations edited in place (unapplied); `get-account-data` 2026-12-30.1. The `analytics_daily_actors_user` / `_visitor` index definitions are unchanged and identical to 82e8aef34's. | `src/test/a-shared-browser-never-hands-one-person-anothers-activity.test.ts` (pglite + the shipped edge function): X signed out, Y signs in later; Y's My activity, file and delete never include X's rows; the export asks for events by Y's id only. The four round-2 files updated. |

Trade-off, said plainly: a member's own signed-out rows that the stitch did not join (another visit, or after their sign-out) are no longer in their file and stay after their delete. They name nobody. This is the analytics branch's stated rule ("same visit"), applied here.

### Round 3 proper

| Item | What was wrong | What changed | Proof |
|---|---|---|---|
| M2, F2 (insights) | Application insights read the first tracker page (100 rows). | The week read (every row past Saved, to the 2,000 cap) now carries the short columns the Today panels need (`lib/tracker-pipeline.ts`, `PIPELINE_COLUMNS`: no notes, no posting, no kit); `pipelineRows` = the page's rows over that read's. Insights, "which résumé gets interviews", the fit-tier stats and the sent count read it. | accounts-r3 page test: "Replies of 130 applications" with 100 on the page |
| M3 | Do next, Upcoming interviews and the follow-up queue read the page: an interview on row 101 never appeared. | They read `pipelineRows`. Marking followed up, an interview date and a stage move patch both copies (`patchRow`), so an off-page row moves too, and its `before` is found off the page. | page test: interview past the page in Do next; 27 queued; Mark followed up on an off-page row writes and leaves the queue |
| L3 | "Interviewing 8" listed 3 rows and said nothing. | A stage chip with more rows than loaded says "Showing 3 of 8 here. The rest are older:" with Load older beside it (`role=status`). | page test |
| M4 | A delete waiting in its 6 s Undo window was sent only on unmount: a closed tab or a phone putting the browser away lost it. | Sent on `pagehide` and on `visibilitychange` to hidden; the Undo toast of a delete sent early is dismissed (its Undo could do nothing). | page test (both events) |
| M6 | After a refused notes save nothing was "waiting", so leaving dropped the text. | Leaving saves whenever the box holds unsaved text; the unsaved text is kept in **session** storage under the row (gone with the tab: a shared computer keeps no private notes) and put back and saved on remount; `beforeunload` asks while text is unsaved; a saved box keeps no copy. | `src/test/accounts-r3/notes-whose-save-failed-are-not-lost.test.tsx` |
| M7 | A refused Undo of No response / Closed "put back" the stale render's stage while the database kept the move. | `updateAppStatus` answers the move it made; a refused Undo returns the row to that move. | page test |
| L1 | Saved → Rejected → Undo left `applied_at` = today. | The Undo restores `applied_at` with the stage. | page test |
| F1 (feature) | Nothing let a person say "remind me about this one on Friday". | Migration `20261230100000_a_tracker_row_can_carry_a_reminder.sql`: `user_applications.remind_on date` + partial index `(user_id, remind_on)`; owner RLS covers it; self-check. **Remind me** on every row (3 days / a week / two weeks / a day / clear); **Reminders** card on Today (overdue and today first, then 7 days; Done, Next week, Open when the row is on the page), fed by its own short read so an old row's reminder shows. A refused write is put back and said. Before the migration: no control, no card, nothing said. **No mail**: `REMINDER_MAIL_ON = false` in `lib/tracker-reminders.ts`, nothing reads an opt-in, and the card says "we don't email them". 34 new `accountView.trk*` keys in 9 locales (account shard; `merge-shards.ts` is held by pr#187, so no new shard). | page test (5 cases), `reminders-and-the-pipeline-count-days-and-rows-exactly.test.ts` |
| device saves | The plan names "device-saves move-in". | Checked, nothing to move: a signed-out board save goes through `requireAuth` with the pending save (Jobs.tsx `saveJob`), so no save lives only on the device. | read only |

Not done this round: L6 (unverified overlap of DidYouApplyPrompt and toasts; needs a phone render, round 10); F3, F4, F24; F2's 8-week funnel (only the whole-tracker part of F2 shipped, through M2).

### Render check

jsdom only (load, and no browser tab free): tracker of 0, 2, 130 rows; reminders empty, one, overdue/today/later, a refused write, the column absent; notes refused, restored, saved.

### Owner decisions

1. F1 reminder **email**: wording and cadence (GR 27/47). Nothing sends until then; a sender would read `remind_on` in the account's zone.
2. Apply `20261230100000` (any order; the page tolerates it absent).

## Round 3 review (independent bug gate, 2026-12-30)

Verdict: **pass after fixes**, no HIGH. The reviewer left three edits uncommitted; the builder checked each
and committed them on their own (first commit below), then fixed the findings (second commit).

Reviewer edits, verified and kept:
- `src/test/helpers/eraser-stand-ins.ts` moved to `src/test/accounts-r3/` (both importers updated; its
  `MIGRATIONS_DIR` is the same depth, so it still resolves). The branch now leaves `src/test/helpers/` and
  `src/test/setup*` exactly as its base de23cb44a, so the pre-push hook does not run the whole suite.
- A sign-out removes the tab's unsaved row notes: `PERSONAL_SESSION_PREFIXES = ["rb:row-notes-draft:"]`,
  swept by `clearThisTabsPersonalData` (sign-out, and other tabs through the mark) and read into the
  handover snapshot (AUTH-RLS-03), so a failed handover puts them back.
- Tagalog's plural "one" covers 1, 2, 3, 5, 7, 8…, so a `_one` form must carry the count: the three reminder
  keys, and (builder) `pageTitleToDo_one`, `fuqTitle_one`.

| Sev | Finding | Fix |
|---|---|---|
| MEDIUM | The whole-pipeline read, the reminders read and the tracked-ids read asked `.limit(2000)`, but PostgREST answers at most 1,000 rows per response: past 1,000 sent rows Today, the insights and the reminders silently stopped. | `readUpToCap` (Account.tsx) reads `.range(0, 999)` then `.range(1000, 1999)` only when the first came back full, ordered with the id as the last key (pipeline `applied_at desc, id desc`; reminders `remind_on, id`; job ids `id`), and says `capped` when it stopped at 2,000. Today then says "These counts read your 2,000 newest applications, the tracker's limit. Older ones are not counted." (`accountView.pipelineCapped`, 9 locales). Assumes the project's max-rows is Supabase's default 1,000; a lower setting would under-read. |
| MEDIUM | A delete waiting in its Undo window was sent on `pagehide` through supabase-js, which awaits the session before fetch: a desktop tab close tore the page down first. And `visibilitychange` → hidden sent it at once, so a desktop tab switch ended the Undo window. Same gap for RowNotes' save on leave. | `lib/leave-write.ts`: `writeOnLeave` is a `fetch(..., { keepalive: true })` to `/rest/v1/user_applications?id=eq.<id>` with the access token the page already holds (`setLeaveToken`, kept current from the session, cleared on sign-out and unmount), called inside the event with no await before it. Hidden counts as leaving only when `(pointer: coarse)` matches (a phone: hidden is the last reliable event); a desktop sends on `pagehide` only. RowNotes saves on hidden everywhere (a save has no Undo window to keep) and sends both leave paths through `writeOnLeave`. No token or URL: the old supabase-js path. |
| MEDIUM (test gap) | Nothing proved a sign-out clears a `rb:row-notes-draft:*` key, or that a failed handover keeps it. | `src/test/accounts-r3/a-sign-out-takes-a-rows-unsaved-notes.test.tsx`. |
| LOW | RemindersCard's "N more this week" counted overdue and today's reminders past the five shown. | Said apart: "N more due" (`trkRemindersMoreDue`, 9 locales) and "N more this week" for the later ones only. |
| LOW | After a save found the notes column missing, the box went but the leave prompt stayed for its unsaved text. | `goneRef`: unsaved is false once gone; the tab copy is removed. |
| LOW | A tab copy kept after a failed save was put back and auto-saved over notes changed since on another device. | The copy now records the saved text it was typed over (`{t, b}`); when the row's saved notes are no longer that text, the newer saved notes stay on screen, nothing is saved, and the box says so with "Use this tab's text" / "Keep the saved notes" (3 keys, 9 locales). An older plain-text copy is restored as before. |
| LOW | Do next's "Prep sheet" / "Add the date" and Upcoming interviews' "Prep sheet" linked to a row the page had not loaded (it lives on the row). | Shown only for rows on the page (`pageIds`; InterviewsHub `onPage`). |
| LOW | `updateAppStatus` answered `applied_at: ""` for a row with no copy on the page, which a refused Undo then wrote onto the row. | `applied_at` is left out when unknown. |
| LOW | `pipelineRowOf`'s fallback to `created_at` gave a timestamp where a day is expected. | `dayOf`: the reader's calendar day. |

Tests (targeted only, load-gated, through heavy.sh): batch 1, 15 files, 402 tests: 401 passed, 1 failed
(`the-tracker-counts-every-application…`: the paged pipeline read went out ahead of the tracker's own page,
because an async read sends its builder at once; `readUpToCap` now waits a tick first, as
`readTrackedJobIds` does). Batch 2, 15 files (that file again, the round-3 page test again, rounds 5/7/8,
the two eraser files on the moved stand-ins, the sign-out files and five more tracker files): 154 passed.
The four round-3 files hold 42 tests (page 18, notes 10, reminders/pipeline 9, sign-out 5).
`git diff --stat de23cb44a -- src/test/helpers src/test/setup*` is empty.


## Round 4: alerts and saved searches (branch feat/1230-accounts-r4, off feat/1230-accounts-r3)

Builder: round-4 builder, 2026-12-30. Independent review: see "Round 4 review" at the end of this section.

| Item | What was wrong | What changed | Proof |
|---|---|---|---|
| M10, F5 (feature) | An email-only job alert (`job_alerts`: made signed out on /jobs, a field, company or posting page, /job-alerts, or from Claude or ChatGPT) was invisible to the account holding that address; the card said "not listed here" and only a link in one of its mails stopped it. | `account-settings` 2026-12-30.1: `read` also answers `jobAlerts` (the live alerts under the **proven** address, newest 50: id, label, filters, pending/confirmed, dates, `pausedUntil`, `cadence`; never the address, a token or a hash), `jobAlertsFailed`, `jobAlertControls`. New action `job_alert` {id, op}: `pause` (7/14/30 days) and `resume` and `cadence` (daily/weekly) on confirmed alerts, `rename` (through `_shared/mail-text.ts`'s `mailSafeText`: no link or address in a name printed in mail), `stop` (as the mail's own link). Every write filters `id` AND the proven address AND not stopped, so another address's alert, a stopped one or a made-up id is 404 (same answer). 403 `address_unproven`; 409 `not_ready` for pause/rhythm before the migration. **No action sends mail.** Page: `EmailAlertsList` inside the email card (under a proven address only): each alert with its filters, pending ones say they wait for confirmation, rhythm, pause/Resume, rename in place, stop with a 6 s Undo (sent on `pagehide`, and on hidden on a phone, through a keepalive POST, `lib/leave-write.ts` `invokeOnLeave`). Refused change → row put back and said; 404 → row leaves; 409 → controls hidden. Empty, failed (with Try again) and 50 (capped note) each say so. | `accounts-r4/the-account-lists-and-changes-only-its-own-email-alerts.test.ts` (12), `accounts-r4/the-email-card-lists-a-members-alerts-and-a-visitor-can-fix-their-address.test.tsx` (11) |
| F6 (feature) | A saved search's email was on or off; nothing paused it for a while. | Migration `20261230130000`: `user_job_searches.digest_paused_until` (authenticated may write it, beside 20261112162000's eight columns; owner RLS scopes it); `search_digest_claim_batch` re-issued from 20261009144000 with one added condition (skip while paused). Page: "Pause email… for 7/14/30 days", "Email paused until {date} · Resume now". The shared read (`lib/saved-searches-read.ts`) asks for the column and, on 42703, reads without it and the card offers no pause (never a failed list). | `accounts-r4/a-saved-search-says-its-filters-renames-pauses-and-leaves-on-a-closed-tab.test.tsx`, `accounts-r4/a-paused-search-or-alert-is-not-claimed-and-a-weekly-alert-waits-its-week.test.ts` |
| alert rhythm and pause | An email alert mailed daily (20261212100000) with no weekly choice and no pause. | Same migration: `job_alerts.paused_until`, `cadence` ('daily' default: every existing alert unchanged; CHECK daily/weekly); `job_alert_claim_batch` re-issued from 20261212100000: skips a paused alert, a weekly one is due 6 days 12 hours after its last claim. Both claims can only hand out fewer rows. | pglite test above |
| filters shown | A row showed its name only; a name can now be renamed, so what the mail asks the board for was nowhere. | `lib/saved-search-filters.ts`: one chip per filter (words, field, unsorted, place, countries, modes, employers, level, years, pay floor/ceiling, basis, stated pay, unstated widening, type, department, hiring system, no agencies, freshness), "Every job on the board" for none; used by saved searches and email alerts. | both page tests; `every-round-4-string-is-in-nine-languages.test.ts` |
| rename | Nothing renamed a saved search. | Pencil → inline box (Enter saves, Escape cancels); empty refused; a name already on the list refused before the write; 23505 from the table's UNIQUE(user, name) and any refusal put the old name back and say so. | page test |
| M5 | A saved-search delete waiting for its Undo went only on unmount: a closed tab kept it mailing. | Sent on `pagehide` (and hidden on a coarse pointer) through `writeOnLeave("user_job_searches", id, "DELETE")` (keepalive, the member's token); without a token, the ordinary delete. | page test (2 cases) |
| every filter on /jobs (behind a switch, OFF) | A signed-out alert kept six filters; the dialog named the rest "can't include" (review H1, 12-28). | `job-alerts/all-filters-switch.ts` `JOB_ALERT_ALL_FILTERS_ON = false`. On: `alert.ts` keeps every filter the saved-search digest forwards (level, years, pay floor/ceiling, basis, stated pay, unstated widening, type, department, hiring system, no agencies, freshness, several countries or modes, unsorted), keys them, links them (a field or company lander is not used when one is set), and the send forwards them (`alertBoardFilters`); /jobs sends them and names only Actively hiring as left out. Off: kept, keyed and mailed exactly as before (an existing test pins the six). | `accounts-r4/an-email-alert-keeps-its-first-link-and-can-carry-every-filter.test.ts` |
| M8 | A resent confirmation overwrote the first mail's token: the first link said "not valid". | `job_alerts.confirm_token_hash_prev` (same migration); a resend keeps the previous hash; confirm accepts either; confirm and stop clear both. Each write/read of the column falls back without it (PGRST204/42703) before the migration. `job-alerts` 2026-12-30.1. | same test (4 cases) |
| L17 | Two tabs signing up for one search: the second hit the unique index and answered 503. | A 23505 on the insert answers "check your inbox" and mails nothing (the first request mails the one confirmation). | same test |
| L7 | The "sent" state did not show the address and could not be corrected. | "Sent to {email}. Wrong address?" brings the box back holding the address, focused. 2 keys, 9 locales (job-alerts shard). | page test (signed out) |

Strings: 72 new `accountView.*` keys (account shard) and 2 `jobAlerts.*` keys, 9 locales; plurals carry `{{count}}` in both forms (Tagalog's `_one` covers 1, 2, 3, 5, 7…). Seeker copy names AI only as Claude or ChatGPT. The email card's "every other email" line now says the alerts are listed above under a proven address (`accountView.alertsOtherLine`).

Ledger: `migrationOrder["20261230130000"]` after 20261009144000, 20261112162000, 20261212100000. No new table, no new RPC (only re-issued service-role claims), so no `absentTolerant` or census row is needed. Builds: `account-settings.2026-12-30.1`, `job-alerts.2026-12-30.1`. `src/test/helpers/` untouched.

Tests changed because they pinned source text: `w4b-an-account-lists…` (build stamp), `a-visitor-can-get-new-jobs…` (confirm's token check), `a-reader-can-ask-for-alerts…` (build date range), `acct-r4-1219/email-me-watches-the-place-searched` (the send's filter list now comes from `alertBoardFilters`).

### Render check (jsdom; no browser this round, for load)

Saved searches: 0, 2, 100 (cap note, 100 filter lists), a failed read, no pause column, paused / pause passed / email off. Email alerts: 0, 1 confirmed + 1 pending, 50 (capped note), failed read, controls off, unproven address, older server (no `jobAlerts`).

### Deferred, and why

- **M9** ("already on" mail on a repeat sign-up): it sends mail, and GR 12 owns the alert mail; not started here.
- **L12** (gone posting's alert link keeps the role): `/job-alerts` reads no `?q=` yet (JobAlertsPage), so the link alone would do nothing.
- **M25 / L13** (market pulse confirm dead end; unsubscribe result announcements): not alerts or saved searches; round 10's a11y sweep.
- A header sign-out (outside /account) inside a stop's or a delete's Undo window still sends it on unmount, after the session is gone (as round 2 noted for the tracker).
- `get-account-data`'s export of `job_alerts` does not yet carry `paused_until` / `cadence` (explicit column list; adding them needs the migration first).
- The connector's `create_job_alert` (agent-mcp) is unchanged; with the switch on it would keep what it already sends.

### Owner steps

1. Apply `20261230130000` (any order against the two functions and the site; each falls back without it).
2. Deploy `account-settings` (2026-12-30.1) and `job-alerts` (2026-12-30.1). No mail behaviour changes while `JOB_ALERT_ALL_FILTERS_ON` is false, except that the first confirmation link keeps working after a resend.
3. Decide on `JOB_ALERT_ALL_FILTERS_ON` (a commit flipping it, then deploy `job-alerts` and publish the site): alerts made after it keep every filter on screen and mail only roles that match all of them.

### Round 4 review (one independent reviewer, on 2c4492a54)

No HIGH. Fixed in the review commit:

| # | Sev | Finding | Fix | Proof |
|---|---|---|---|---|
| 1 | MEDIUM | A stop or delete sent before its timer by an unmount (a failed re-read swapping the card, SPA navigation) left its Undo toast up; Undo then did nothing. | Every early send (unmount, pagehide, hidden) dismisses the toast; only the timer's own send leaves it to close. Both cards. | email-card test "a stop sent early…" |
| 2 | MEDIUM | The pause control was a `<select>` acting on change: ArrowDown on a closed select (Chrome/Firefox on Windows) paused at once, then focus fell to the body. | `PauseChooser` (shared): a length select that does nothing by itself and a "Pause email" button; focus moves to Resume after a pause. 2 new keys, 9 locales. | both page tests now pick a length (no write) then press the button |
| 3 | LOW | The rhythm select was disabled while its write ran (blurring it); rename closing lost focus. | `aria-disabled` and ignored input while busy; Save/Cancel/Escape put focus back on the pencil. | — |
| 4 | LOW | A resend whose mail Resend refused moved the delivered hash out of `confirm_token_hash_prev`, so the next resend lost the first link. | A resend keeps `prev` unless the last mail was delivered (`confirm_sent_at` set). | job-alerts test "a resend Resend refused…" (also: another alert's token confirms nothing) |
| 5 | LOW | A rename submitted while the row's rhythm change was in flight closed the form and dropped the name. | Save waits (form stays open, Save marked busy). | email-card test "a rhythm change in flight…" |
| 6 | LOW | A re-read begun before a stop landed brought the stopped row back. | Stopped ids are remembered and filtered from later reads. | email-card test "a read that started before…" |
| 8 | LOW | de `alertNotSentYet` capital "Sie"; awkward singular `ssFFresh_one` in de/es/pt/nl/fr. | Reworded. | strings test |
| 9 | LOW | The selects were ~22 px tall. | `min-h-8`. | — |

Not changed: **7** (a saved-search name is not link-stripped like an alert's; it is printed only in the member's own digest, and send-search-digest already passes it through `mailSafeText` before printing, line 581) and **11** (after a 30-day pause the first mail reaches back to the last one; the claims' `job_alert_sent` stops repeats and this is the same as a member switching email off and on) are recorded, not fixed. **10** (keepalive POST needs a CORS preflight; the 7200 s max-age covers a page that already called the function) is the same exposure round 3's `writeOnLeave` has; a browser check is listed for the deploy verification.
