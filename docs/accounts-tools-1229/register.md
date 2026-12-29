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
