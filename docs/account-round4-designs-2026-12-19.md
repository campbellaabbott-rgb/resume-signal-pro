# Account round 4: two designs for the owner (2026-12-19)

DESIGN ONLY. Nothing here is built, migrated or mailed. Each part ends with the questions the owner answers before any build.

North star: "a platform that helps people get jobs." Both designs are judged by one test: does the job seeker send a better application, or send one sooner, because of it?

---

## (a) Résumé versions per role

### What exists today

- `user_scans` is the version store: each saved scan has a `label`, a score, a fix plan and, when the user clicked "Save this version", the résumé text (`20260707100000_versions_outcomes.sql`).
- `user_applications.scan_id` records which version an application was sent with (`20260705120000_application_resume_version.sql`). The tracker row has a "Resume version sent" picker, and the score-history rows show "N sent" per version.
- `user_profiles.matching_scan_id` / `matching_resume_text` hold one "matching résumé". Jobs for you, Your market, interview prep, the board's fit ranking and the match emails all read it.
- Saving a job to the tracker (`lib/account-job-actions.ts saveJobToTracker`) stamps the **latest** scan as the version sent, whatever the role.

### The problem

A nurse applying to ICU and to outpatient roles, or an accountant applying to staff and to senior roles, keeps two résumés. Today:

- Only one of them drives matching.
- The tracker stamps the newest scan on every save, so "which version gets interviews" is measured on the wrong version.

### What the user sees

1. **Each version names the role it is for.** On every saved version in Score history there is one short field, "For roles like…", e.g. "ICU nurse". It is pre-filled from that version's own fit-terms role (`terms[0]`, the same read Jobs for you uses), and the user can edit it. Nothing else is asked.
2. **Auto-pick when saving or applying.** When a job is saved to the tracker (from Jobs for you, the board or the scan card), the version sent is the one whose role best matches the posting title. "Best match" uses the same deterministic rule as the board's title search:
   - the version's role terms against the posting title;
   - a tie goes to the version used most recently;
   - no match falls back to the matching résumé, which is today's behaviour minus the "latest scan" guess.

   The row then says "Sent with: ICU nurse résumé · change". It is one line, and it is the existing picker.
3. **Jobs for you per version.** When two or more versions name different roles, Jobs for you gets a small switch above its list: "Showing jobs for: ICU nurse ▾". Each choice runs the same `findResumeMatches` on that version's text. The card stays one card, with no second list.
4. **What we never do:**
   - We never write or rewrite a version. Tailoring stays in the builder or the co-pilot, as today.
   - We never pick a version for an application that was already logged, so history is never rewritten.

### Data and migration

One additive migration, staged as SQL for Lovable like the others:

```sql
alter table public.user_scans
  add column if not exists target_role text
    check (target_role is null or char_length(target_role) <= 80);
-- owner-only RLS already covers user_scans; no new grant.
```

- `target_role` null means "not set". The client then falls back to fit-terms' read of the version text, so old rows work with no backfill.
- No new table. `user_applications.scan_id` already records the pick.
- The `authenticated` grant is unchanged. The column inherits the table's owner-only policies.
- Check the Supabase default-grant note: this adds a column, not a table, so there is no new grant to revoke.
- No edge function changes. The pick happens in `saveJobToTracker` and the board's own save, from data the client already holds (the scans list and the posting title).
- `pages/Jobs.tsx`'s save needs the same pick. That file is currently held by `board/1219-long-open`.

### How we know it works

Today we measure only whether `scan_id` equals the latest scan. After the build we would measure:

- the share of tracker rows whose version's role matches the posting title (target: most rows with two or more versions);
- "N sent" per version spreading across versions instead of piling on the newest.

This is all from the user's own rows. Nothing new is collected.

### Owner decisions

1. Build it? (It matters only for accounts with two or more saved versions. Today we do not know how many there are; a count of `user_scans` with text, grouped by user, would tell us before we build.)
2. Should the Jobs for you switch ship in the first cut, or only the auto-pick?
3. When no version matches, should the fallback be the matching résumé (proposed) or the latest scan (today)?

---

## (b) A weekly progress email

### What it is for

The tracker and Jobs for you work only when the person comes back. A Monday email gives the week's three facts and one next step, and brings them back to act. It says nothing we cannot back from their own rows.

### What it says (only the person's own tracker and Jobs for you)

Subject: "Your job search this week: 3 applied, 1 interview" (counts from the tracker). With nothing to report, nothing is sent.

1. **Last week, from the tracker.**
   - Applied N (the weekly-goal count, the same Monday week as `lib/weekly-goal`), against their goal if one is set.
   - Moved to Interviewing N; offers N.
   - These are the same numbers the account's tiles print.
2. **Do next (at most three lines), from the same rules as the account's "Do next".**
   - Interviews in the coming 7 days, with "prep" linking to the row.
   - Applications quiet for 10+ days, with "follow up" linking to the row's draft.
   - Saved jobs not yet applied to whose posting is still up (the tracker's own posting state).
   - A posting that came down after the person applied is not called a rejection.
3. **New jobs for you.**
   - The top three from `findResumeMatches` on the matching résumé, run in the send job: the same place rule (city, then state, then remote in the country), the same reach order, verified live.
   - Each line is title · company · place · fit tier, linking to the board's posting page.
   - If the person already has an "Email me new matches" saved search, this block is replaced by one line pointing at that digest, so the same jobs are not mailed twice.
4. **Footer.**
   - "You get this because you turned on the weekly progress email in your account."
   - One-click unsubscribe (RFC 8058 header plus link).
   - "Change what we email" links to the account's Email preferences card.

It never contains:

- reply rates or "typical wait" (Application insights' floors apply; a 1-of-2 rate is not news);
- pay figures, market claims, or anything about other users;
- an upsell. Mail sent "because you turned this on" stays about them, and a Pro line can come later as its own owner decision.

### Opt-in, default and unsubscribe

- **Default off.** One switch on the Email preferences card: "Weekly progress email (Mondays)". The account round's "Saved searches and emails" section lists it too.
- Proposed nudge: after the person's first tracker row, the tracker shows one dismissible line, "Get a Monday summary of this by email: turn on". That is the only prompt.
- Sent only to a proven mailbox (`mailboxProven`), the same gate as the other account mail.
- **Unsubscribe:**
  - a new `UnsubscribeList` value `"weekly-progress"` in `_shared/unsubscribe-link.ts`, using the existing HMAC link and one-click page;
  - one click turns the switch off, and the account card shows it off.
- Language: the account's mail language (`writeWithDigestLocale` / `i18n/auth/mail-language.ts`). Copy goes in 9 locales (en-GB says CV, German says "Sie", es/fr/pt with `_many`).

### Which existing mail path

- **Sender:** the account's own scheduled digests run `send-search-digest` (saved searches, x-email-cron caller check, claim-before-send so a retried cron never double-mails, HMAC unsubscribe) and `send-agent-digest`. The weekly email should be a new `action: "weekly-progress"` in `send-search-digest`, not a new function, because:
  - it reuses the scheduler gate, the claim pattern, the unsubscribe plumbing, the board list call and the queue hand-off;
  - and the Jobs-for-you block calls the same board `list` and `job-fit` the digest already calls.
- **Delivery:** the existing queue (`process-email-queue`). Memory note: Lovable regenerates that function, so after its deploy, judge it by `x-fn-build`.
- **Schedule:** one weekly pg_cron entry (Monday 13:00 UTC), with `SET statement_timeout` in the cron command, as the field-curve note requires.
- **Storage (migration, staged SQL):**

  ```sql
  alter table public.user_profiles
    add column if not exists weekly_progress_opt_in boolean not null default false,
    add column if not exists weekly_progress_sent_week date;  -- the Monday last mailed: one per week, claim-before-send
  ```

  Owner-only RLS on `user_profiles` already applies, and there is no new table.

### Cost and risk

- Per opted-in user per week: one fit-terms call, two or three board lists and one fit-batch. That is the same cost as one Jobs for you load, with no AI.
- The send skips anyone with no tracker row and no matching résumé.
- The risk is an email that says "0 applied, nothing to do". The rule is that it is not sent unless there is at least one of these:
  - a count above zero;
  - a Do-next line;
  - a new job.

### Owner decisions

1. Build it?
2. Default **off** (proposed), with one in-tracker prompt, or no prompt at all?
3. Should it include the Jobs-for-you block, or tracker only? (The block is the "new jobs" pull; without it the email is a reminder.)
4. Monday morning in the person's time zone (needs the zone; we only have the browser's at visit time), or a fixed UTC hour (proposed for the first cut)?
5. Confirm there is no Pro line in it.
