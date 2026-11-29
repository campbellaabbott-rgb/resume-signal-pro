# Deploy ledger: how parallel work reaches production without mistakes

Several workstreams run at once (fix waves, audits, sweeps, feature builds).
Only Lovable deploys, one session at a time, from GitHub main. These rules keep
what is on main, what is deployed, and what each workstream is building from
drifting apart.

## 1. The ledger is the only source of a deploy list

Never write a deploy message by hand. Run:

    node scripts/deploy-ledger.mjs --message

It compares every edge function's build stamp on main with the `x-fn-build`
production answers, and every migration on main with the ones Lovable's staged
runner recorded (`drizzle/migrations`), and prints the Lovable message that
closes the gap. Policy lives in `docs/deploy-ledger.json`:

- `neverApply`: files no Lovable message may carry: superseded ones (applying
  them would revert a later one), and since 2026-11-06 any file that reads the
  vault, which Lovable's agent refuses ("Agent access to secrets is not
  allowed"; 20261103120000 and 20261103221000). Each names its reason in
  `neverApplyWhy` (stamp -> reason; a file with no entry reads "superseded"),
  which the message's one NEVER apply line and section 49's INFO line print
  beside the file. A file the owner later applies by hand moves to
  `appliedOutsideDrizzle`.
- `holdUntilVerified`: migrations that start scheduled work; they go out in a
  second message only after the first one verifies live. Each names
  `releaseWhen`, the `fn:<name>@<YYYY-MM-DD.N>` builds the ledger reads from
  the preflights, and `until`, what only the owner can check (S12-032: all
  three of wave 3's holds were met while every message still said "Do NOT
  apply yet"). When every condition is live the hold is RELEASABLE: the
  message says so instead of "Do NOT apply", and section 49 FAILs until the
  owner releases it. A hold with no `releaseWhen` the ledger can read stops
  the message (exit 6). Until then the message says "Do NOT apply in this
  session, even once the builds it waits for serve", with `until` as what
  the later message waits for: a hold usually waits for builds the same
  message deploys, and "Do NOT apply yet ... (waits for ...)" came true
  mid-session (land/all final recheck, 2026-10-31).
- `appliedByBehaviour`: a migration with no staged-runner stub that
  production shows applied, per stamp the `cronJobs` it schedules, each
  listed active by get_cron_health (anon, read with a GET). Unreadable or
  missing, it stays pending with the reason (S12-162: four of wave 3's
  eleven FAILs were stub-less migrations that were live). A job that another
  applied file also schedules proves nothing by being active, so such an
  entry names `cronTimeouts`, `{ "<job>": "<timeout>" }`: the
  statement_timeout only its own command begins with, which get_cron_health
  reports as ch_timeout (2026-10-31: 20261014120000 re-schedules
  20261014100000's rb-auth-mail-drain, and only its command begins with
  '10s'). Prefer it to `appliedOutsideDrizzle`, which nothing re-checks.
  It proves a job by its name, not its command. A file proved this way whose
  job is later unscheduled or paused reads as not applied again, so its
  rollback adds it to `neverApply` in the same change.
- `retypedRead`: per migration stamp, what a person found on reading the
  diff when Lovable's stub ran another text than the repo file. Lovable's
  agent retypes migration SQL and does not pipe the file, and its stub of
  20261103100000 (drizzle 0208, 2026-11-06) carries a condition twice that
  the file has once. The ledger compares every stub it matches by stamped
  name or title with its file, comments and whitespace aside (a stub that
  only runs SQL staged under a name holds no text, and a file older than
  `drizzleBaseline` is not compared). Section 49 FAILs a difference with no
  entry and prints one with an entry as INFO.
- `rollbacks`: a rollback on purpose, `"<fn>": { "from": "<live build>" }`.
  That function is deployed at main's build by the next message and FAILs
  section 49 until it answers it; any other function live ahead of main
  stays exit 8 (S12-161: a revert on main read "live-ahead" and no message
  could deploy it).
- `drizzleBaseline`: the staged-runner record is complete from this stamp on.
  A stub that runs SQL staged under a name applies the repo file of that
  whole name, with or without its `.sql` (the stubs of 2026-11-15, drizzle
  0221-0225, drop the suffix); a stage named by a file's stamp and another
  title applies nothing.
- `migrationOrder`: per migration stamp, `after` is `fn:<name>@<YYYY-MM-DD.N>`
  (apply once that function answers that build or later),
  `slice:job-board@<YYYY-MM-DD.N>` (apply once the job-board status action's
  `sliceStats.build` reads that build or later: the build's first slice
  writes it, minutes after an OPTIONS request answers it, so the message names
  the status action and says a refusing file is re-applied unedited after the
  next slice; it orders exactly like `fn:job-board@...`; land/all recheck,
  2026-10-27; the OPTIONS clause names the build main carries when it is
  later than the rule's, and the note says to stop and send the error after
  an hour of refusals; final recheck, 2026-10-31) or `frontend`
  (apply once the frontend is published), and `before` lists `fn:<name>`
  the migration must precede. `afterMigrations` lists the stamps it must
  follow (2026-10-31: 20261030100000 re-arms the name-sync lane and refuses
  until 20261025100000 and 20261026100000 are applied): each must sort
  earlier, since inside a step files go in filename order, and one pending in
  a later step, held or never to apply stops the message (exit 6), and so does
  a stamp no migration file carries (the report hands the rule every file on
  disk); the note names those still pending and, with no other rule, says the
  file waits for nothing else. A `before` whose function already answers
  main's build (or a later one) deployed first, so this message has no step
  for it to precede: that stops the message (exit 6) unless the entry names
  `repairedBy`, the pending migration that repairs it, whose afterMigrations
  names this one, and then the note says the function already answers that
  build, went first, and which file repairs that (2026-10-31: job-board .96
  went out without 20261025100000 and 20261026100000, the next message still
  said "before job-board", and 20261030100000 is their repair). An entry
  that names `repairedBy` records that its function went first at a deploy
  the ledger recorded, so it still has while the function's live build
  reaches the build the newest `verifiedDeploys` entry lists for it, whatever
  later build main carries: with job-board .98 in the repo over the live .96
  (fix/post-deploy), the two name migrations read "before job-board" again
  and their missing repair stopped nothing. A function this message deploys
  (with no repair recorded, or a live build short of that record), or one
  whose build could not be read, keeps "before <fn>". The message prints five steps: migrations
  before the functions, the functions, migrations after the function each
  waits for, the frontend, migrations after the frontend. A rule that cannot
  be met (main carries an earlier build, or no such function) stops the
  message (exit 6). A migration with no entry goes before the functions.
- `reservations`: the migration-timestamp day and job-board version each
  workstream may use, so two branches never collide, and the order they
  deploy in (`deployOrder`, §3).
- `sharedFiles`: the owner of each file that two parallel branches both
  change (§6; checked by `--overlap`).
- `datedAtDeploy`: constants that name the day a change goes live, each
  `{ file, constant, whenDeploying: "fn:<name>@<YYYY-MM-DD.N>", why }`. While
  that function answers an earlier build, the constant must read the day the
  message is made (UTC): `--message` refuses another day (exit 9) and
  `--draft` says, in its header, to set it on the merge day. Once the
  function answers the build the date is history and is not checked. An
  entry the ledger cannot read refuses the message too. (Land/all final
  recheck, 2026-10-31: the Privacy page said "after this policy's last
  update" under a date three weeks before the build that made it true.)

MERGING INTO MAIN PUBLISHES THE FRONTEND (land/all final recheck,
2026-10-31): production served main's newest pages hours after the last
driven Lovable session while every function still answered its old build.
So a draft tells the owner to merge only when the message can go to Lovable
at once, every message tells Lovable to work straight through because the
new pages may already be serving in front of the old functions, and one line
says a failing migration is sent back, never edited, renamed or re-staged
(Lovable edits failing migrations and stages them under other names, and the
title matching here would count such a copy as applied). The frontend step
says the merge has usually published it already. Changelog entries never
ride in the deploy's merge: they wait in `docs/changelog-pending/` and
`scripts/apply-pending-changelog.mjs` applies them after the deploy verifies
and is recorded, dated the day its functions went live.

`--message` runs `git fetch origin main` and refuses (exit 5) unless HEAD is
origin/main: Lovable pulls main, and a stale checkout re-lists migrations
already applied. It also refuses, naming the paths, when any input it reads
from the working tree (supabase/functions, supabase/migrations,
drizzle/migrations, docs/deploy-ledger.json, the script itself) differs from
that commit: an untracked migration would otherwise be listed under main's
commit. `--draft` prints the same message from any checkout, headed
as a draft that is not a deploy message. A function whose preflight does not
answer, twice, is "could not check": the report lists it, the message opens
with a STOP naming it, section 49 FAILs it, and the script exits 4.

The script exits 2 when a function's own code changed after a stamp that is
ALREADY LIVE ("MUST BUMP"): such a deploy could not be told apart from what is
live. It also lists "CHECK" functions whose `_shared` imports changed after their
live stamp; bump them unless the change cannot reach their behaviour (an added
export, a comment).

Two more exits come from the order a stamp does not show (wave-4 review,
2026-10-12; spec 2026-10-11 §3.2-3.3). Exit 7: an unapplied migration
defines, alters or drops an object that an APPLIED migration with a later
stamp defines (wave 4's 20261011* deploys after profiles' 20261012*), so
applying it would put the older definition back; the report names both files
and the objects, and the message is refused. Exit 8: a function answers a
build LATER than the one main carries, so main is behind production and a
deploy from it would roll that function back.

`scripts/verify-deploy.d/49-deploy-ledger.sh` runs the same comparison after
every deploy: anything main has that production does not is a FAIL line, and
so is a late stamp or a function live ahead of main.

## 2. One deploy at a time, main frozen in between

1. A workstream lands on main only through an integration PR whose full test
   suite passed. An integration branch must pass `--against origin/main` and
   `--against` each merged branch's tip before it merges:

       node scripts/deploy-ledger.mjs --against origin/main --against wave3/job-board --against ...

   For every function whose folder or `_shared` imports differ between the
   ref and HEAD, HEAD's build must sort at or after the ref's (`buildAtLeast`:
   date first, then the numeric sequence) and be a different string. The
   same string on different code is the class wave 3 hit:
   send-search-digest.2026-10-09.1 on three branches, eleven functions'
   .2026-10-09.1 on two. Any violation exits 3 (exit 2 stays MUST BUMP).
   The mode is read-only and makes no network call. A relabel is not moved
   code: every changed line carries the function's own build marker, and with
   the marker masked the removed and added lines are the same lines. A line
   that changes anything beside the marker is code. A build whose sequence
   has a leading zero (`.04`) is unreadable, never "later".
   One string may be shared: the job-board version reserved to a workstream
   (`reservations`), between a ref and HEAD that both belong to that
   workstream, while main carries neither that version nor a later one. A
   branch belongs to the workstream whose `branches` list names it (an entry
   ending in `/` is a prefix). A commit id, an unnamed branch or another
   workstream's branch shares nothing. `--main` names the deployable ref and
   `--head` judges another commit (by its branch name, so a commit id gets no
   allowance).
2. After it merges, main is FROZEN: nothing else merges until the owner has run
   the Lovable message generated from that exact commit and the verifier (plus
   the ledger) shows no gap.
3. When it verifies, record it in `docs/deploy-ledger.json` `verifiedDeploys`:
   the commit the message named and every function it deployed, with its
   build. Generate the entry, never type it:
   `node scripts/deploy-ledger.mjs --record-deploy` prints it from GitHub
   main, and refuses (exit 5) while any function still answers a build other
   than main's. Lovable deploys a function as main holds it, so code changed after a
   stamp was written but before that commit is live; from then on the ledger
   asks for a bump only for changes after the recorded deploy (without the
   record, all seven functions fixed during wave 2's integration read MUST
   BUMP the moment their stamps went live). Then release the held migrations
   the ledger reads RELEASABLE (empty their `holdUntilVerified` entries, keep
   the condition as a `migrationOrder` after-rule) and send them in a second
   message.
4. CHANGELOG: once the deploy verifies, the user-visible changes it shipped get
   changelog entries (src/data/changelog.ts + all nine src/i18n/changelog
   files, through `node scripts/apply-pending-changelog.mjs`), every claim
   re-checked against production, dated by the day they went live. They ship
   in the next frontend publish. Nothing not yet live gets an entry.
5. Then the next integration may merge.

Branches keep working while main is frozen; they merge when it thaws, against
the new main, and the ledger is re-run.

## 3. Reserved ranges

The deploy order from 2026-10-11 is the order of the rows after the done ones.
Each row is a `reservations` key in `docs/deploy-ledger.json`, which carries
the order as `deployOrder`.

| deploy | workstream (`reservations` key; branches) | migrations | job-board BUILD_VERSION | other FN_BUILD date |
|---|---|---|---|---|
| done | wave 2 (`wave2`; PR #24, verified 2026-10-11) | 20261008* | 2026-09-09.91 | 2026-10-08 |
| done | ledger repair (PR #25) | none | none | 2026-10-10 |
| 1 | wave 3 (`wave3`; wave3/, the S11 round's w31/, post-wave3/). Deployed 2026-10-11. Its closeout is the post-wave-3 tooling PR, then the three released migrations | 20261009* | 2026-09-09.92 | 2026-10-09 |
| 2 | company profiles phases 0-2 (`company-profiles`; profiles/) | 20261012* | none: no job-board change | 2026-10-12 |
| 3 | wave 4 (`wave4`; wave4/, the builders' w4/, connect-apply/): the S12 sweep fixes, the connect-search-apply build and the profiles MCP and /v1 tools, built and integrated as ONE wave. Until 2026-10-11 this was the connect-and-apply reservation | 20261011* | 2026-09-09.93 | 2026-10-11 |
| 3.5 | Oracle hosts with no region: JPMorgan Chase (`oracle-regionless`; oh/, and trust/pages, trust/spa-gate and trust/census-tools for the trusted-pages fix that rides the same deploy). Deploys before phase 3, so phase 3 takes a job-board build after .95 when it merges | 20261025* (trust/pages only) | 2026-09-09.95 | 2026-10-15 |
| 3.75 | trust round 3: catalogue names, agency labels, iCIMS scope, US towns, Oracle pool sites (`trust-round-3`; trust/round3, on trust/pages). Ships after 3.5 and the homepage switch-over (a frontend publish), before phase 3, so it took .96 and phase 3 moved to .97 on 2026-10-26 | 20261026* | 2026-09-09.96 | 2026-10-26 |
| 4 | company profiles phase 3, vendor benefits capture (`company-profiles-phase3`; profiles-p3/). Reserved .94 until 2026-10-25, .96 until 2026-10-26, .97 until 2026-11-01 and .99 until 2026-11-15; none is used, because the builds after them deployed first, so it reserves no version until its branch is cut | 20261013* | none reserved: the next free version when its branch is cut | 2026-10-13 |
| 4.1 | upkeep hotfix (`upkeep-hotfix`; fix/upkeep-vault-free): the dead-chain kick on the database's clock, after audit-rest's 2026-11-06 deploy left its two vault files refused | 20261107* | none | none |
| 4.15 | S14 hotfix (`hotfix-2026-11-10`; hotfix/, fix/hotfix-2026-11-10): the S14 merge's H1-H7 and the critic's hotfix gaps in four lanes (pro, paid, spend, privacy). Deploys before seo-connect and the cost wave, so a later branch that changes any of its 26 functions stamps it above the build it carries here (23 at 2026-11-10.1; analyze-resume, create-checkout and generate-apply-package at 2026-11-10.2, merged from two lanes each) | 20261110* | none | 2026-11-10 |
| 4.3 | cost wave (`cost-wave`; cost/, fix/cost-wave, and fix/pay-rewrite-build-gate's three test-only commits): the 2026-11-08 cost and latency audit's items outside job-board, built in five lanes (db-cadence, db-heavy, ai, heartbeat, ci-edge). Deploys after seo-connect (4.2), whose combined message is the one before it. A function the hotfix stamped 2026-11-10.N takes 2026-11-10.N+1, and the integration gives the next sequence to the 16 functions two lanes stamped with one build (agent-mcp, free-keyword-scan, generate-cover-letter, generate-tailored-resume and parse-resume-structured at 2026-11-09.2; nine writers and test-ai-fallback at 2026-11-10.3; analyze-resume and generate-apply-package at 2026-11-10.4) | 20261109* | none: job-board is the board wave's | 2026-11-09 |
| 4.4 | board-102 (`board-102`; board/: board/102-core, board/102-normalize and board/102-catalogue merged on board/102-integration, then board/102-changelog; board/w2-census and board/102-names ship on their own): job-board 2026-09-09.102 reads the 35 oversize boards, closes USAJOBS on its stated date, retires 25 boards, labels six agencies, repoints thirteen, renames four and appends Convergint (44,499 boards), and fixes three of the four job-board verifier FAILs. Deploys after the cost wave (4.3), once get_cron_health lists no oneshot-drop-* job. fix/pay-rewrite-build-gate stays the cost wave's | 20261111* (100000 and 130000 before the functions; 110000 and 120000 after a slice of job-board .102; 150000-159000 held for board/102-names) | 2026-09-09.102 | 2026-11-11 (layoff-filings 2026-11-11.1 only) |
| 4.5 | bug round (`bug-round`; bugs/: 23 part-A lanes on `bugs/a-<lane>` and 12 part-B lanes on `bugs/b-<lane>`, cut from bugs/base (board/102-integration 72bfc4f9) and merged on bugs/integration; each owner-gated half waits on `bugs/a-<lane>-owner` until the reservation's `ownerDecided` names its key): the bug register of 2026-11-08 under plan revision 2, with the 15 November additions. Deploys last in the queue, after board-102 (4.4), as two messages: part A, then part B once A verifies. Changes no job-board file and none of the 13 `_shared` modules job-board imports. A function main already carries at a later build takes that day with a higher sequence | 20261112* (part A; thirteen lane sub-ranges in 100000-229999, connector's 220000 held for its owner-gated file; stamped 2026-11-16: 29 files in twelve sub-ranges, in apply order, the affiliate three after the functions; with the owner merges of 2026-11-16 32, three of the five owner-gated files merged with their keys (S14X-012's queue purge after send-scan-report, NB-5, S14X-073's delete and purge before shortlist-evaluate) and two waiting on their owner branches) and 20261113* (part B; three lane sub-ranges in 100000-129999; stamped 2026-11-17: 4 files in three sub-ranges, all before the functions: data-pages-b 20261113100000 and 20261113101000 (CW2-SC5, from data-pages-b's side branch, after 20261112191000 and 20261112192500), layoff-filings-b 20261113110000, ops-alerts-b 20261113120000; CW2-SC2's 20261113102000 and CW2-HO1's 20261113121000 wait on their owner branches; on 2026-11-17 all 37 files were re-headed so line 1 is the `-- lovable-cron-fallback-reviewed: <reason>` line Lovable's tool reads, bodies unchanged, part A's 33 in a commit of their own for bugs/integration to take) | none | 2026-11-12 (part A, 2026-11-12.1 on 60 functions (send-scan-report, save-lead and notify-owner added by the owner merges) and, after the review of 2026-11-16, 2026-11-12.2 on affiliate-account, job-fit and agent-mcp, whose 2026-11-12.1 a merged lane tip carries on earlier code; free-keyword-scan 2026-11-15.2, above the NB-1 hotfix it carries) and 2026-11-13 (part B, 2026-11-13.1 on free-keyword-scan-stream, get-analytics, get-error-telemetry, send-scan-report, shortlist-evaluate and test-ai-fallback; free-keyword-scan 2026-11-15.3, above part A's 2026-11-15.2) |
| 4.7 | board-103 (`board-103`; grow/103-integration and its lanes grow/103-db, grow/103-catalogue, grow/103-core-lap, grow/103-core-search-pay, then grow/103-changelog): job-board 2026-09-09.103, the CLEAR-jobs program's first build: the lap fix's no-owner core (bootstrap, pass-end self-chain, re-kick, crash stamps, names clock, breadcrumb throttle), stated Crawl-delays across lanes (_shared/host-gate.ts), the held boards read by no lane, compound role words in every spelling, Greenhouse stated pay and the probe label. Deploys after the bug round (4.5) verifies and after cost-wave-2 (4.6 on cost2/db), whose nightly size ring the board's DS1 line reads. The catalogue lane merged in a second pass (d787a4f36): 336 dead boards pruned, 4 repointed to Greenhouse (the lane's 30 onto Ashby held for OD14(b) on review), usasurveyjob retired, the held boards out, Distro labelled and row A's six AI-startup boards appended (44,163 boards) | 20261117* (110000 after a slice of job-board .103) | 2026-09-09.103 | 2026-11-17 (layoff-filings 2026-11-17.2, its byte-identical catalogue copies; the lane's own tip stamped .1) |
| 4.8 | the fix-1119 ship (`fix-1119`; fix/1129-ship and the nineteen fix/1119-<lane> branches it merges, from db-guards to ci-tooling; fix/1119-apply-questions and fix/1119-free-scan-engine are not in it): the bug reconcile of 2026-11-19, merged on fix/1129-ship from origin/main 875168d03 with no conflict. Deploys after board-103 (4.7). Thirteen functions change; create-checkout takes 2026-11-21.2 because lane money stamped .1 on code without payments-webhook's _shared/checkout-resume-ref.ts. free-keyword-scan and free-keyword-scan-stream do not change: both resume-structure.ts copies are origin/main's, so the scanners keep the builds they serve, and scan-report's SCAN-06 (their phone rule) ships with free-scan-engine's two build bumps | 20261207* (thirteen files restamped from their 20261121* placeholders after main's last, 20261206130000: 120000 and 121000 before stripe-webhook, 150000 after the frontend publish, 151000 after 150900, 153000 after 20261113102000, 170000 after 20261113121000) | none: no job-board change | 2026-11-21 |
| after | next | 20261015* onwards, one day each; taken: 2026-10-15 (oracle-regionless's function day), 20261016* (resume-match's), 20261017* (the disk-plan migration's), 20261025* (oracle-regionless's, for trust/pages), 20261026* (trust-round-3's), 2026-10-27 (land/all's function day: sales stay on, no migration), 2026-10-31 (land/all's second: the territory refusal removed, create-checkout, create-subscription-checkout and create-product-checkout at 2026-10-31.1; home-pricing stamps free-keyword-scan and its stream 2026-10-31.1 too, different functions, so hp/switch-over's merge must stamp the three checkouts above 2026-10-31.1), 20261107* (upkeep-hotfix's; no function), 20261110* and 2026-11-10 (hotfix-2026-11-10's: 26 functions at 2026-11-10.1 and .2, three migrations), 20261109* and 2026-11-09 (cost-wave's: fourteen migrations, 72 functions), 20261111* and 2026-11-11 (board-102's: four migrations, 20261111150000-20261111159000 held for board/102-names; layoff-filings 2026-11-11.1), 20261112* and 2026-11-12 (bug-round's part A), 20261113* and 2026-11-13 (bug-round's part B), 20261117* (board-103's) | 2026-09-09.104+ | that day |

A migration stamp need not sort in deploy order. Wave 4's 20261011* deploys
after profiles' 20261012*, and the ledger lists whatever the staged runner has
not recorded, whatever sorts first. Function stamps follow the rule below:
wave 4 may not stamp 2026-10-11 on a function profiles already stamped
2026-10-12.

When two branches bump the same function, the integration keeps BOTH changes
and gives the function a new stamp later than either. Every function whose code
the integration changed gets a stamp later than main's and later than, and
different from, every merged branch's. A function main last stamped on a later
day (PR #25's 2026-10-10.1) takes that day with a higher sequence. The
`--against` checks in §2 enforce this.

## 4. Findings go to one backlog, fixes to one wave

Audits and sweeps never edit code. Their registers live privately under
`~/.config/resumebooster/` and are merged into the next fix wave's input, with
items already fixed or in flight removed. A fix wave owns its files until it
merges; a finding that touches files an in-flight wave owns waits for the next
wave.

## 5. Every function carries a build marker

A function without `x-fn-build` cannot be verified after a deploy, and a
stamp the function never SENDS counts as no marker (layoff-filings carries a
BUILD_VERSION that only reaches a JSON body). Any
workstream that changes such a function adds a marker (`FN_BUILD` in the CORS
headers, as the other functions do). The ledger lists the ones still missing.

## 6. Parallel branches own their files

Branches that run at the same time change disjoint sets of files, or the
ledger names who owns each file they share. A file two branches both edit is
merged by whoever comes second, from memory, and the edits made in the other
branch are what gets lost. A function two branches both change is the same
risk one level up, plus a build-stamp collision (§2).

`docs/deploy-ledger.json` `sharedFiles` maps a path to the workstream (a
`reservations` key) that owns it. A key ending in `/` covers its folder, and
`fn:<name>` covers a function. The owner's version is the base. The other
branch rebases onto it after the owner merges and re-applies only its own
entries. Name an owner only when the overlap cannot be moved to one branch.

    node scripts/deploy-ledger.mjs --overlap <ref> [<ref> ...] [--main <ref>]

For each ref it diffs `merge-base(ref, origin/main)..ref`, so each branch is
judged by its own changes and not by what main gained since it forked. It
lists every file changed by more than one ref, and every function changed by
more than one ref (its own folder, or a `_shared` module it imports at that
ref). It exits 4 when any of them has no owner in `sharedFiles`, or an owner
that no reservation names. Pure git: no network, no fetch (run
`git fetch origin` first).

A branch cut from another in-flight branch (hp/honesty and hp/scanner from
wave4/integration, 2026-10-25) carries every change of the branch under it,
and diffed from main alone each of those reads as its own: 677 overlaps with
wave 4. So when two listed refs share commits main does not have, the one
that went further is BUILT ON the other, and it keeps only the files it holds
differently from what `git merge-tree --write-tree <fork> <its main base>`
makes of them: a file it inherited, or one git merged on its own, is not its
change; a conflict it resolved, and an edit on top of the stack's version,
are. A change two refs share from before they forked is neither's. Each such
ref prints "built on <ref> (fork <commit>)".

Run it on every in-flight branch:

- **before launching parallel builders**, on the branches they will start
  from, and again once each has pushed;
- **before merging any branch while another is in flight**, on all of them,
  the one merging included.

An undeclared overlap is settled before the work continues: move the change to
one branch, or give the file an owner in `sharedFiles` and say in both
branches' notes what the other must keep.
