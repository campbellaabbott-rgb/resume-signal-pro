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
