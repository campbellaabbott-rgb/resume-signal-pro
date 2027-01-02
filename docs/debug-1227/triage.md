# Debug round 1 — triage, 2026-12-27

Read-only triage of the whole platform. No product code was changed.

## What was read

- **The verify run.** `~/.config/resumebooster/verify-1227c.txt` (2,835 PASS, 50 FAIL, 714 INFO, 234 sections). I read every FAIL line together with its section header and the check that produced it in `scripts/verify-deploy.sh` and `scripts/verify-deploy.d/`.
- **Watchers.** Everything that mails the owner or opens a GitHub issue: `supabase/functions/mail-watch`, `scan-heartbeat`, `check-alerts`, `check-error-spikes`, `reconcile-stripe`, `notify-owner`, `.github/workflows/board-health.yml` and `posting-closure.yml`.
- **GitHub.** The open issues, plus the latest runs of every workflow and the failed-step logs of the red ones.
- **The flaky test** reported today in CI.
- **Live checks, 2026-12-28 about 00:20–00:45Z.** All read-only, one reader at a time, at least 3 s apart:
  - job-board `status` and `list` with `x-rb-budget: probe`
  - curls of `/jobs/company/*` and `/pricing` with a Googlebot and a browser user agent
  - `/v1/openapi.json`
  - the published JS chunks
  - one GET to each employer host involved (State Farm, Reyes, ZS, JPMorgan's Oracle host). Workday answered 429 to one GET and was not read again.
  - DNS lookups with `dig`

The rows below use these terms:
- **Class:**
  - **REAL BUG**: our code is wrong.
  - **STALE CHECK**: the check is wrong or outdated; the product is fine.
  - **DATA**: the employer's own data, not our bug.
  - **RATE-LIMITED**: our own run, or the vendor, tripped a 429 or a challenge.
  - **OWNER STEP**: needs DNS, a dashboard, secrets or an owner SQL run.
  - **FLAKY TEST**: a test or check that fails depending on timing.
- **Priority:**
  - **P0**: users can't search, apply, sign in or pay, or data is wrong in a way they act on.
  - **P1**: a misleading or broken feature.
  - **P2**: internal only.
- **Round** (which later debug round owns the fix): 2 first visit · 3 search · 4 posting+apply · 5 auth · 6 account · 7 mail · 8 money · 9 connector/API · 10 ops.

## Counts

38 distinct rows: 26 cover the 50 FAIL lines (grouped by shared root cause), 12 cover the watchers, alarms, CI and verify INFO lines.

| Class | Rows |
|---|---|
| REAL BUG | 10 |
| STALE CHECK | 13 |
| DATA | 3 |
| RATE-LIMITED | 2 |
| OWNER STEP | 7 |
| FLAKY TEST | 3 |

| Priority | Rows |
|---|---|
| P0 confirmed | 0 |
| P0 candidate (unconfirmed, needs one owner read) | 1 (I01) |
| P1 | 9 |
| P2 | 28 |

How the 50 FAIL lines split by class:

| Class | FAIL lines |
|---|---|
| RATE-LIMITED (Cloudflare 429s against our own run) | 14 |
| REAL BUG | 13 |
| STALE CHECK | 12 |
| DATA | 7 |
| OWNER STEP | 3 |
| FLAKY TEST | 1 |

**Bottom line:** most of today's red is the verify run tripping Cloudflare's rate limit on our own site (V02), or checks that no longer read the build the way it is shipped. The real user-facing defects are eight:
- the Remote filter (V01, already fixed on main but not deployed)
- the missing marquee employers: Comcast, State Farm, Reyes, ZS, QXO, Ring Power (V03, V07, V09, V09b)
- a search that drops "13485" as a ZIP (V16)
- scan-report mails that promise a click records the answer (V21)
- the broken SPF record (V10)

One alarm, the scan heartbeat (I01), may hide a P0 and needs one owner read to settle.

---

## A. The 50 FAIL lines of verify-1227c.txt

### V01 — The Remote filter serves jobs whose titles say NON-REMOTE
- **Source:** §2 "the Remote filter returns no negated titles" (line 13) and §49 "deploy ledger" (line 620). 2 FAIL lines.
- **Message:** `negated-remote titles under workMode=remote: 3 of 10 read`, and `job-board: code changed after its live stamp job-board.2026-09-09.119`.
- **Class:** REAL BUG. It is already fixed on main and waits for a deploy.
- **Root cause:**
  - I reproduced it live 00:25Z. `list q=non-remote workMode=remote` serves three Amynta rows: "Member Guide - Central Monmouth County, New Jersey (NON-REMOTE)" at "NJ - Remote", filed `remote`.
  - The fix is commit 9a32f0f8e (job-board .120): `partOnlyNegates` in "supabase/functions/job-board/normalize.ts":206-220 lets a title that negates remote beat a location that says Remote.
  - Production still runs .119, hence the §49 line.
- **Impact:** P1. A seeker who filters Remote is shown on-site jobs.
- **Fix:** S, an owner step. Deploy job-board .120 through Lovable (deploy-ledger `--message`), run verify §2 and §49 again, then write the changelog. Rows already stored are re-filed the next time the Amynta board is read.
- **Round:** 3.

### V02 — Our own verify run tripped Cloudflare's 429 limit on resumebooster.work
- **Source:** §76 (line 1525); §81j (1684, where 4 of the last 8 samples were 429s, lines 1686-1689); §83 C4/C6 (1721, 1722); §98-r2 G2 (2169); §98 P1, P2, P3, C1, C2 ×2, C3, G1 (2186-2188, 2193-2196, 2198); §98zzzz B5 (2260). 14 FAIL lines.
- **Message:** `answered 429` on posting, company and field pages. P2 found `"Access denied | resumebooster.work used Cloudflare to restrict access"` as the title of 484 pages.
- **Class:** RATE-LIMITED.
- **Root cause:**
  - §76 alone reads 2,108 posting URLs back to back, and §98 and §81 read hundreds more. Cloudflare's rate limit then blocks the runner's address.
  - Live 00:24Z, the same pages answer 200 with real content to both a Googlebot and a browser user agent:
    - `/jobs/company/dominos` (49,992 B, links field landers, so B5 holds)
    - `/jobs/company/pwc~wd3~Global_Experienced_Careers` ("PwC jobs: 2,088 open roles across 4 hiring-system boards", index, so C2 holds)
- **Impact:** P2 for users today. The open risk is whether verified Googlebot ever meets the same limit while crawling the roughly 3,800 baked pages. Cloudflare's logs showed it 403'd Googlebot before 12-06 (memory note "SEO program state").
- **Fix:** M.
  - **Check:** give the crawl-heavy sections (76, 81, 83, 98, 98-r2, 98zzzz) one shared paced reader: at least 1 s apart, stop at the first 429, and report the rest as INCONCLUSIVE instead of FAIL. Sample 200 posting URLs, not 2,108.
  - **Owner step:** in the Cloudflare dashboard, confirm the rate-limiting rule has a "Skip: verified bots" exception above it.
- **Round:** 10 (2 for the SEO reading).

### V03 — Comcast is not carried; its once-published page is a stub with no canonical
- **Source:** §83 C4 (line 1721, the part that is not a 429).
- **Message:** `/jobs/company/comcast~wd5~Comcast_Careers is out of the sitemap but robots "noindex, follow", canonical "none"`. 10kbi and Quantix have the same stub.
- **Class:** REAL BUG (a coverage gap).
- **Root cause:**
  - Comcast's board was removed from "supabase/functions/job-board/sources.ts" on 2026-08-24 by commit beb283b77 ("A board that answers 404 is not a board"). "supabase/functions/job-board/employer-aliases.ts":159 still maps `comcast` to that token.
  - Live, `list companies:["Comcast"]` returns total 0 and `unknownCompanies:["Comcast"]`, and the page title is "No longer a page on this site".
  - The generic "gone" stub writes no `<link rel=canonical>`; the employer stubs do.
- **Impact:** P1. Comcast is a household-name employer. The board and the AI connector say it is not carried. This matters for the owner's "most known companies first" companies page.
- **Fix:** M.
  - Find Comcast's current careers endpoint. It is probably still Workday, under a renamed site id; Workday challenges us, so probe it once and politely.
  - Re-add it to the catalogue, or remove the alias.
  - Give the gone stub a self canonical.
- **Round:** 3.

### V04 — The Trade Desk layoff filing has aged out of the window the check expects
- **Source:** §5s (line 155).
- **Message:** `thetradedesk -> NULL ROW: mirror empty or matcher not run`
- **Class:** STALE CHECK.
- **Root cause:** the 8-K Item 2.05 was dated 2026-09-03 (memory note "Layoff filings"). `get_employer_layoff_filings` shows a filing for 90 days only: "supabase/migrations/20261207152000_a_temporary_layoff_is_read_as_temporary.sql":104 and :128 (`event_date >= current_date - 90`). It expired on 2026-12-02. The reader is correct.
- **Impact:** P2.
- **Fix:** S. Pin the check to a filing inside the window, or accept a null row for a filing older than 90 days ("scripts/verify-deploy.sh":494).
- **Round:** 10.

### V05 — chainKick answered 546 once; the chain is healthy
- **Source:** §7i (line 308).
- **Message:** `chainKick.status = 546 (http_error, ageMin 1)`
- **Class:** STALE CHECK. The check judges one snapshot of a chain that heals itself.
- **Root cause:**
  - 546 is the worker resource limit ("supabase/functions/job-board/index.ts":869). The chain re-kicks after one (index.ts:2495).
  - Live 00:25Z, `chainKick` is `{"outcome":"continued","status":200}` and `chainWatchdog.decision` is `within_window`.
- **Impact:** P2.
- **Fix:** S. FAIL only if two readings a minute apart both show http_error, or if `chainWatchdog` kicked.
- **Round:** 10.

### V07 — Three iCIMS boards serve nothing because page 1 is over 4 MB
- **Source:** §89 (lines 1816-1818). 3 FAIL lines.
- **Message:** `icims:jobs.zs.com / jobs.qxo.com / careers.ringpower.com serves 0 (page 1 over 4 MB at 100 rows; retried at 50/25 since .89)`
- **Class:** REAL BUG.
- **Root cause:**
  - The iCIMS reader holds a whole page in memory. Even at 25 rows these boards' pages pass the 4 MB guard.
  - Live status lists 17 `oversizeBoards`, including icims:jobs.sheetz.com and many Workable boards (cxg 1,587 roles, pavago 2,626).
- **Impact:** P1. ZS, QXO, Ring Power and Sheetz roles cannot be found.
- **Fix:** M. Stream-parse the iCIMS page, or page at 10 rows and drop descriptions on the list read. The oversize registry already exists ("supabase/functions/job-board/oversize-registry.ts").
- **Round:** 3.

### V08 — llms.txt counts 503 employer pages; /companies links 508
- **Source:** §91 (line 1871).
- **Message:** `llms.txt says 503 employers have a page of their own; /companies links 508`
- **Class:** REAL BUG (two bake outputs count from different snapshots).
- **Root cause:** llms.txt states its count from a different list than the /companies page uses (`scripts/prerender-seo.mjs`).
- **Impact:** P2. An AI engine reads a count that is slightly off.
- **Fix:** S. Both lines should read one list.
- **Round:** 2.

### V09 — State Farm, Reyes and Martin Brower: carried iCIMS boards serve 0 rows
- **Source:** §92 recheck 3 (line 2091) and §99zz D7 (lines 2326, 2327, 2334, 2338). 5 FAIL lines.
- **Messages:**
  - `job-board companies:["State Farm"] serves 0 rows, and names State Farm in unknownCompanies`
  - `/jobs/company/talent.reyesholdings.com/ ... robots "noindex, follow"` (Martin Brower the same)
  - `neither Reyes board serves a row`
  - `the two Reyes company pages still print the same open count (null)`
- **Class:** DATA, or an upstream block. A reader bug is not yet ruled out.
- **Root cause:**
  - State Farm is in the catalogue: `{ name: "State Farm", source: "icims", token: "jobs.statefarm.com" }` in "supabase/functions/job-board/sources.ts", added by d5d93ef99. Status `pacing` shows 445 reads of jobs.statefarm.com and 403 of talent.reyesholdings.com.
  - Live 00:26Z, `list companies:["State Farm"]` and `["Reyes Beverage Group"]` both return total 0, listed in unknownCompanies.
  - One plain GET each to `https://jobs.statefarm.com/jobs/search` and `https://talent.reyesholdings.com/jobs/search` got no answer at all (HTTP 000 after the timeout). The same request to `jobs.zs.com` answered 200. These custom-domain iCIMS hosts are either refusing our network or down.
  - With no rows, the bake writes the "no longer has a page of its own" noindex stub.
- **Impact:** P1. State Farm and Reyes are well-known employers: unsearchable, their pages taken out of the index, and the AI told they are not carried.
- **Fix:** M.
  - Read each board's raw response from the function's own region (the iCIMS host may block cloud address ranges).
  - Try the tenant's `careers-<tenant>.icims.com` host as a fallback endpoint.
  - Do not switch clients to get past a challenge (memory note "Bot challenge = stop").
- **Round:** 3.

### V09b — A carried employer with an empty board is named "not carried"
- **Source:** the same line, 2091.
- **Class:** REAL BUG.
- **Root cause:** name resolution runs only over boards with live rows, so a carried board with no rows falls into `unknownCompanies`. The connector defines that list as employers this board does not carry ("docs/wave4/README.md":975-985 records the same class of bug fixed for held names).
- **Impact:** P1. The AI tells a seeker "State Farm is not on this board" when it is carried and only empty right now.
- **Fix:** S. A catalogued board that resolves by name but has 0 live rows should answer in `companies` with `open: 0`, never in `unknownCompanies`.
- **Round:** 9 (the connector words) and 3.

### V10 — The SPF record for send.resumebooster.work is broken (Mail watch R6)
- **Source:** §94 (line 2115) and mail-watch R6 ("supabase/functions/mail-watch/index.ts":298-329, the SPF test at :318-324).
- **Message:** `SPF includes a name with no SPF record: dc-fd741b8612._spfm.send.resumebooster.work (a permerror)`
- **Class:** OWNER STEP.
- **Root cause:** dig on 12-28 reads `send.resumebooster.work TXT "v=spf1 include:dc-fd741b8612._spfm.send.resumebooster.work ~all"`, and the included name is NXDOMAIN.
- **Impact:** P1.
  - Every Resend mail fails SPF with a permerror. Delivery so far rides on the DKIM signature, which passes, while the sender's reputation suffers.
  - mail-watch repeats a rule with no members every 6 hours ("supabase/functions/mail-watch/index.ts":66-69). That is the mail the owner keeps getting.
- **Fix:** S, an owner step. In DNS, set the TXT record on `send` to `v=spf1 include:amazonses.com ~all`, then press Verify in Resend.
- **Round:** 7.

### V11 — The bake can't see Workday closures because Workday challenges it
- **Source:** §98-r2 G1b (lines 2166-2168). 3 FAIL lines.
- **Message:** `G1b workday: 299 of 299 posting pages unknown ... vendor challenged 294, challenge 5`. Paylocity had 2 of 8 "other"; Workable had 2 of 2 "no plan".
- **Class:** DATA (the vendor's bot challenge). We do not work around it, by rule.
- **Root cause:**
  - Workday answers the bake's employer reads with a challenge (memory, 12-14: "Workday 98% challenged (stop rule)").
  - Workable has no employer-read plan in the bake ("no plan").
- **Impact:** P2. JobPosting markup is off (`JOB_POSTING_MARKUP = false`, "src/config/seo-switches.ts":31), so Google is not fed closed jobs. A visitor can still land on a baked Workday posting that has since closed. The board's own ingest marks closures, so search results are right.
- **Fix:** S.
  - Check: while the stop rule holds, report a challenged vendor as INFO with its count.
  - Code: add a Workable read plan.
- **Round:** 4.

### V12 — The font check counts the local Arial fallback face
- **Source:** §98 SEO speed (line 2213).
- **Message:** `the font head: ... 7 inline Inter face(s), not all optional, not all hashed /assets/ files`
- **Class:** STALE CHECK.
- **Root cause:**
  - Live, all 14 webfont faces are `font-display: optional` on hashed `/assets/*.woff2` files.
  - The 15th face is `@font-face{font-family:Inter Fallback;src:local("Arial");size-adjust:...}`, which has no `font-display` and no URL.
  - The check's `optional` and `hashed` tests cover every face ("scripts/verify-deploy.d/98-seo-speed.sh":69-73).
- **Impact:** P2.
- **Fix:** S. Drop faces whose src is only `local(...)` before those two tests.
- **Round:** 2.

### V13 — JPMorgan requisition 210820044: the apply link redirects and the description is empty
- **Source:** §99z (lines 2315-2317). 3 FAIL lines.
- **Messages:**
  - `the JPMorgan apply link answers HTTP 302 (want 200)`
  - `the employer detail endpoint answered no readable JSON`
  - `the board reads a 0-character description for oracle:jpmc~~CX_1001:210820044`
- **Class:** DATA, and a stale check pinned to one requisition.
- **Root cause:** live, `jpmc.fa.oraclecloud.com/.../job/210820044` answers 302 with no Location header to a plain request. The requisition has most likely closed. The check pins this one id.
- **Impact:** P2. If a live JPMorgan row shows an empty description, that row is wrong for seekers; round 4 should sample current JPMorgan rows.
- **Fix:** S. Pick a live JPMorgan requisition from `list` at run time instead of a fixed id.
- **Round:** 4.

### V14 — Migration 20261103120000 (cron secret names) is not applied
- **Source:** §99zzzz audit-rest money (lines 2478, 2479). 2 FAIL lines.
- **Message:** `cron_command_secret_names does not exist`, and the same for `cron_disarmed_jobs`.
- **Class:** OWNER STEP.
- **Root cause:** the migration reads the vault, so no Lovable message can carry it (it is marked neverApply). Until it is applied, mail-watch R10 cannot judge a disarmed cron job.
- **Impact:** P2. One watcher blind spot.
- **Fix:** S. The owner runs that migration's SQL in the Supabase SQL editor.
- **Round:** 10.

### V15 — The Austin ZIP check expects the old spellings
- **Source:** §99zzzz board-stream MCP (line 2530).
- **Message:** `P1 location "Austin, TX 78701" searched as ["Austin","Round Rock",...] total 145 (want every one of ["Austin, TX","Austin, Texas","Austin,TX"])`
- **Class:** STALE CHECK.
- **Root cause:**
  - Live, "Austin, TX" and "Austin, TX 78701" both return total 144 with the identical `locationSearched` list, so the ZIP is handled.
  - The metro expansion (job-board .117, "A metro searched with its state…") replaced the state-suffixed spellings with the bare city plus its metro towns.
  - The check's expected list is in "scripts/verify-deploy.d/99zzzz-board-mcp.sh":69.
- **Impact:** P2.
- **Fix:** S. Expect `locationSearched` to include "Austin", and expect the total to equal the total without the ZIP.
- **Round:** 3.

### V16 — "quality engineer iso 13485" drops 13485 as if it were a ZIP
- **Source:** §99zzzz "the search reads what was typed" (line 2566).
- **Message:** `quality engineer iso 13485 drops 13485 as a ZIP (droppedTerms ["13485"]), though stored titles hold it`
- **Class:** REAL BUG.
- **Root cause:**
  - `withoutZips` in "supabase/functions/job-board/index.ts":6449-6461 treats any 5-digit token as a ZIP. It drops the token when a single `title_tsv` probe (limit 1, 1.5 s) finds no title holding it. Only unit words *after* the number protect it (lbs, sq, ft…), never a standard's prefix *before* it (iso, iec, en, as, din, astm).
  - Live, the search returns total 1: "Quality Engineer - ISO 17065", in Ancona, Italy.
- **Impact:** P1. Medical-device and quality seekers search by ISO 13485 and get an almost empty, wrong answer.
- **Fix:** S. Never drop a 5-digit token that follows a standards prefix (`iso|iec|en|din|astm|as|bs|ansi`). Also treat a probe timeout or error as "held" (it already does) and a probe that finds nothing as a reason to keep the term.
- **Round:** 3.

### V17 — The English account strings ship as inline defaults, which the check doesn't read
- **Source:** §99zzzzzzz-bugs-account S1 (line 2902).
- **Message:** `S14X-254 ... neither the Account chunk (Account-AIHmD_c5.js), a chunk it imports nor the entry carries the English strings: en:followUpDraft ...`
- **Class:** STALE CHECK.
- **Root cause:**
  - The live `Account-AIHmD_c5.js` calls `t("accountView.followUpDraft", "Subject: Following up on my {{role}} application…")` and `t("accountView.ivOutcomeQ","How did the interview go?")`. The English text ships as the default argument, so English readers see it.
  - The check greps for `followUpDraft:` as an object key ("scripts/verify-deploy.d/99zzzzzzz-bugs-account.sh":225-254).
- **Impact:** P2.
- **Fix:** S. Accept either `key:"…"` or `"accountView.key","…"`, the second being a default argument.
- **Round:** 6.

### V18 — The bundled ChatGPT egress list is 7 weeks old
- **Source:** §99zzzzzzz-bugs-connector NB-31 (line 3039).
- **Message:** `OpenAI's list of 2026-12-20 names 400 IPv4 prefixes; the bundled copy of 2026-11-06 holds all but 136`
- **Class:** REAL BUG (stale data in code).
- **Root cause:** "supabase/functions/agent-mcp/chatgpt-egress.ts":20 (`BUNDLED_CHATGPT_EGRESS_AT = "2026-11-06T18:26:55"`). The copy is used only when the live read of openai.com/chatgpt-connectors.json fails (lines 1-17).
- **Impact:** P2. ChatGPT users on the 136 new prefixes are counted against the general keyless allowance whenever the live read fails. It decides only who pays the allowance, not whether a search is logged.
- **Fix:** S. Refresh the file from the URL and bump agent-mcp.
- **Round:** 9.

### V19 — /pricing's first element is Cloudflare's hidden AI Labyrinth link, not the skip link
- **Source:** §99zzzzzzz-bugs-site-shell-b H1 (line 3420).
- **Message:** `/pricing does not open <body> with the shell skip link (it opens "<a href=\"https://resumebooster.work/cdn-cgi/content?id=…")`
- **Class:** STALE CHECK. Cloudflare injects the link; it is not in our markup.
- **Root cause:** live, with every user agent tried, `<body>` begins with `<a href="…/cdn-cgi/content?id=…" aria-hidden="true" rel="nofollow noopener" style="display: none !important; visibility: hidden !important">`. That is Cloudflare's AI Labyrinth decoy. It is display:none, so it is not focusable, and the skip link is still the first focusable element.
- **Impact:** P2.
- **Fix:** S. The check should skip `a[href*="/cdn-cgi/content"]`. Optionally the owner can turn off AI Labyrinth if they don't want it.
- **Round:** 2.

### V20 — /build.json names no commit
- **Source:** §99zzzzzzz-fix1119-ci-tooling B1 (line 3483).
- **Message:** `S11-124 the site's /build.json names no commit (no git checkout and no commit in the build environment)`
- **Class:** STALE CHECK. Lovable's build host has neither git nor a commit environment variable.
- **Impact:** P2. Internal traceability only.
- **Fix:** S. Write the commit into a tracked file at merge time (the ledger already knows it), or downgrade the line to INFO.
- **Round:** 10.

### V21 — Scan-report mails promise that "one anonymous click" records the answer
- **Source:** §99zzzzzzz-fix1119-home-scan S10-153m (line 3542).
- **Message:** `send-scan-report is still build send-scan-report.2026-11-13.1: the scan-report mails ... still promise one anonymous click, and a click now only picks the answer`
- **Class:** REAL BUG. The copy change never landed, even on main.
- **Root cause:**
  - "supabase/functions/send-scan-report/copy.ts":153 still reads `outcomeAsk: "Applied with this resume? One anonymous click helps us study…"`, and :199 has the same for en-GB, with 7 more languages after them.
  - `FN_BUILD` ("supabase/functions/send-scan-report/index.ts":85) is unchanged since 11-13.
  - Since S10-153, the page records the answer only when the person presses confirm.
- **Impact:** P1. A person who clicks and closes the tab believes they answered; nothing is recorded, and the outcome study loses data.
- **Fix:** M. Rewrite outcomeAsk, day6Outcome and day14Intro in all 9 languages to "pick your answer, then press Confirm", bump FN_BUILD, then the owner deploys.
- **Round:** 7.

### V22 — The new phone pattern is shipped, but the check looks for it in the wrong form
- **Source:** §99zzzzzzz-fix1119-scan-report P (line 3611).
- **Message:** `the published simulator ... still holds the North-American-only phone pattern ... or lacks the scanners' phone-run pattern`
- **Class:** STALE CHECK.
- **Root cause:**
  - The live `ATSParseSimulator-CHyA_cOJ.js` carries `new RegExp("(?<![\\p{L}\\p{N}+])(?:\\+|00)?[ \\t]?\\(?\\d[\\d \\t.()\\-]{6,22}\\d(?!\\d)","gu")`, which is `PHONE_RUN` from "src/lib/ats-parse-simulator.ts":205. The minifier turned the regex literal into an escaped string.
  - The check greps the literal with `grep -F` ("scripts/verify-deploy.d/99zzzzzzz-fix1119-scan-report.sh":39-40).
- **Impact:** P2.
- **Fix:** S. Also accept the RegExp-string form, with backslashes doubled.
- **Round:** 2.

### V23 — The Shortlist "too little text" sentence is the English string, not a hard-coded literal
- **Source:** §99zzzzzzz-fix1119-shortlist U1 (line 3627).
- **Message:** `Shortlist-5VD4I5nl.js ... upload handler still prints the too-little-text sentence as a literal`
- **Class:** STALE CHECK.
- **Root cause:**
  - The sentence in the chunk is the bundled English string: `"tooLittleText":"Couldn't extract enough text from that file — try DOCX…"`.
  - The handler reads the refusal first ("src/pages/Shortlist.tsx":295-300, `uploadRefusalText`), and the chunk carries `rate_limited_function`.
  - The check treats any occurrence of the sentence as the old literal ("scripts/verify-deploy.d/99zzzzzzz-fix1119-shortlist.sh":66).
- **Impact:** P2.
- **Fix:** S. Look for the sentence outside a `"tooLittleText":` value.
- **Round:** 6.

### V24 — "devops engineer" and "customer success" are under their November floors
- **Source:** §99zzzzzzzz job-board .103 SR (lines 3660, 3665). 2 FAIL lines.
- **Message:** `devops engineer: total 799 ... live before .103: 1117: under the floor 838`. Customer success: 1,722 against a floor of 1,756.
- **Class:** STALE CHECK (probable).
- **Root cause:** the baselines are fixed numbers measured in November ("scripts/verify-deploy.d/99zzzzzzzz-board-103.sh":233). Inventory has turned over since (796,131 postings now; Workday is challenged, V11), and both are within 5–30% of the floor. A regression in ranked search is not ruled out.
- **Impact:** P2, unless round 3 finds a regression.
- **Fix:** S. Judge reach against a same-day control, such as the unranked total of the same query, not a November number.
- **Round:** 3.

### V25 — "Teller Washington": a pinned row is not in the top three
- **Source:** §99zzzzzzzzz SP4 (line 3754).
- **Message:** `the typed row workday:fib~wd1~FIBCareers:2026-16089 is not among the first three`
- **Class:** STALE CHECK (probable). The check pins one posting id, and other Washington teller rows (KeyBank, PNC, ADP) now rank first.
- **Impact:** P2.
- **Fix:** S. Assert that the top three are tellers in Washington, not one specific id.
- **Round:** 3.

### V26 — /v1/openapi.json didn't parse during the run
- **Source:** §99zzzzzzzzzzzz connector round 2, R2-7 (line 3813).
- **Message:** `R2-7 GET /v1/openapi.json answered HTTP 200 "{"openapi":"3.1.0",…" ..., so none of its four claims is judged`
- **Class:** FLAKY (in the check).
- **Root cause:**
  - Live 00:40Z the document is 82,739 B and parses, with all 13 top-level keys.
  - During the run the saved copy did not parse. The likely causes are a body cut short by `curl -m 60`, or another section overwriting the shared file in `/tmp` (it writes `/tmp/vd_r2_doc.json`; section 99zzzzzzzzzzz writes `/tmp/vd_ce_doc.json`).
- **Impact:** P2.
- **Fix:** S. Use a per-section temporary directory (`mktemp -d`), retry once on a parse error, and report the byte count.
- **Round:** 9.

---

## B. Watchers, alarms, CI and INFO lines

### I01 — scan-heartbeat is degraded; no visitor scan has succeeded since 12-23 (P0 candidate)
- **Source:** scan-heartbeat ("supabase/functions/scan-heartbeat/index.ts"; it mails on down or unhealthy) and verify INFO lines 1168-1170 and 2063.
- **Message:**
  - `status degraded ... issues ["Last heartbeat: degraded"]`
  - `last_successful_scan 2026-12-23T14:43:58Z, scans_last_hour 0`
  - `get_today_scan_count = 0 at 18:17 UTC`
- **Class:** an owner read is needed before this can be classed. It may be a REAL BUG.
- **Root cause:**
  - `last_successful_scan` counts completed scans without `MODEL_FALLBACK` ("supabase/migrations/20261112170000_…sql":279-320 and "20261113120000_…sql":57).
  - Either no visitor has scanned since 12-23 (traffic is small, about 37 referred visits a month) or every visitor scan since then fell back or failed. The degraded check's name is not readable without the service key.
  - The heartbeat's own scans take 36.3 s at p50. The degraded bar is 60 s (index.ts:59).
- **Impact:** P0 if visitors' free scans fail, otherwise P2.
- **Fix:** S, an owner read. In the SQL editor:

  ```sql
  SELECT status, error_code, count(*)
  FROM scan_metrics
  WHERE created_at > now() - interval '5 days'
  GROUP BY 1, 2;
  ```

  and read the latest heartbeat row's failed check names. Round 2 then runs one real scan in a browser.
- **Round:** 2, then 10.

### I02 — Rippling is marked OUT behind a vendor challenge
- **Source:** job-board status `vendorOutage`, live 00:25Z.
- **Message:** `rippling since 2026-12-27T09:35Z, forMin 891, kind challenge, lastProbe "failed: challenge (HTTP 403)"`
- **Class:** RATE-LIMITED (the vendor's challenge).
- **Root cause:** the vendor-outage rule ("supabase/functions/job-board/vendor-outage.ts") sends 1 sample board a slice and comes back on the first read that works. `hideAfterMs` is null, so rows stay up.
- **Impact:** P2. Rippling rows stop refreshing and may go stale. Watch it; do not work around it.
- **Fix:** none now. Round 10 watches the outage length.
- **Round:** 10.

### I04 — Email confirmation is off for password sign-ups
- **Source:** verify INFO line 617.
- **Message:** `auth settings: mailer_autoconfirm=true -- sign-ups are auto-confirmed`
- **Class:** OWNER STEP.
- **Impact:** P2. An unproven address unlocks no address-pooled credits, by design. Anyone can register any address.
- **Fix:** S. In Supabase Auth, turn on email confirmation, then run `UPDATE public.mailbox_proof_settings SET confirmation_required_since = now()`.
- **Round:** 5.

### W2 — The DMARC record on notify.resumebooster.work is p=none
- **Source:** verify INFO line 3269 (S14X-234) and dig.
- **Message:** `_dmarc.notify.resumebooster.work 'v=DMARC1; p=none'`, which overrides the apex policy.
- **Class:** OWNER STEP.
- **Impact:** P2. Mail forged from the notify subdomain is delivered.
- **Fix:** S. Ask Lovable to set `p=quarantine` with a report address, or remove the record.
- **Round:** 7.

### W3 — CI on main is red from a midnight-UTC test
- **Source:** CI on main, run 52191534892 (23:58Z, the latest).
- **Message:** "src/test/the-board-104-section-can-fail-what-it-claims-and-never-writes.test.ts", the cases "HA1 is INFO, never FAIL…" (:748) and "honours a stop discovery recorded today…" (:800).
- **Class:** FLAKY TEST.
- **Root cause:**
  - The test fixes `NOW = Date.now()` once at module load (:151) and stamps a stop 10 minutes earlier (:360).
  - The script keeps only stops from today's UTC day ("scripts/verify-deploy.d/99zzzzzzzz-board-104.sh":585).
  - The suite started at 23:59:09Z and these tests ran after midnight, so the stop counted as yesterday's.
- **Impact:** P2. It blocks the green gate only.
- **Fix:** S. Give the script a clock the test can pin (a `VD104_NOW` env), or stamp the stop at `min(10 min, time since UTC midnight - 1 s)`.
- **Round:** 10.

### W4 — The flaky posting-age test
- **Source:** "src/test/a-posting-age-with-nothing-to-measure-it-against.test.tsx"; CI run 52180391695, 22:21Z.
- **What failed today:** the line at :377. The panel was expected to show the field line but was still at "Loading the description…".
- **Class:** FLAKY TEST.
- **Root cause:**
  - Lines 376 and 362 wait only for the company sentinel, then lines 377 and 363 check the field line immediately. The field-curve answer can arrive later.
  - The "Posted 14 days ago" case (:421-423) is pinned on main:
    - `PINNED_NOW = 2026-12-01T12:00Z`, set before each test (:123-124, :266-267)
    - whole UTC calendar days ("src/lib/listing/age.ts":90-104)
  - None of the 7 failed CI logs pulled today contains "Posted 14 days ago". If it fails again, it is a branch that lacks the clock pin, so read that run's log first.
- **Impact:** P2.
- **Fix:** S. Wrap the field-line checks at :363 and :377 in `await waitFor(…, SLOW)`.
- **Round:** 10.

### W5 — The unmerged analytics branch exposes owner-only analytics readers
- **Source:** CI on feat/1227-user-analytics, runs 52181303900 and 52148950430.
- **Message:** 10 new `public.analytics_*` owner-rights functions are callable by anon. They are created in "20261227100000_every_touch_the_site_records_is_one_row_only_the_owner_reads.sql" with the default grants. The earlier run also failed:
  - the public-access check
  - the build-string test
  - the entry's 220 KB gzip budget
  - the font-preload test
- **Class:** REAL BUG, on the branch only.
- **Impact:** P0 if merged as it is (anyone could read the owner-only analytics). P1 now, because CI is blocking it.
- **Fix:** S. In that migration, `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated` by name, and allowlist only `analytics_ingest`.
- **Round:** 6 and 10; owned by that branch's builder.

### W6 — job-board is 192 bytes under the upload limit
- **Source:** the CI upload-trigger test.
- **Message:** job-board plus `_shared` is 4,439,808 bytes against the 4,440,000 the test enforces (`git ls-tree -r -l HEAD`).
- **Class:** REAL BUG (build headroom).
- **Impact:** P2 by definition. In practice, nearly any job-board fix (V07, V09b, V16) will fail CI until room is made.
- **Fix:** M. Move dead catalogue entries or code out of job-board's `_shared` imports, or split the function.
- **Round:** 10, and it must happen before round 3's job-board fixes.

### W7 — GitHub issue #91 stays open after its fix shipped
- **Source:** GitHub issue #91, "Posting closure: the daily check needs attention" (37 comments).
- **Class:** STALE CHECK.
- **Root cause:** markup is off ("src/config/seo-switches.ts":31). Today's posting-closure run 52182461559 checked 202 pages, found 0 closed and 4 unknown (2.0%), and raised nothing.
- **Impact:** P2.
- **Fix:** S. Close #91 (the workflow reopens it if needed). #89 is an older copy and can be closed too.
- **Round:** 10.

### W8 — GitHub Actions may not open pull requests (issue #90)
- **Source:** GitHub issue #90.
- **Message:** `GitHub Actions is not permitted to create or approve pull requests`. The proposal sits on branch `posting-closure/next-publish` (50bcf63b4).
- **Class:** OWNER STEP.
- **Impact:** P2. Postings closed at the employer stay baked until someone merges that branch by hand.
- **Fix:** S. In the repo, go to Settings → Actions → General and allow GitHub Actions to create and approve pull requests. Otherwise merge the branch by hand before each publish.
- **Round:** 10.

### W9 — board-health runs about 5 times a day, not every 30 minutes
- **Source:** "board-health.yml":59.
- **Class:** STALE CHECK. GitHub drops scheduled runs under load.
- **Impact:** P2. An outage is seen hours late. If the healthchecks.io check behind `BOARD_HEALTH_PING_URL` has a short period, the owner gets false "down" mails.
- **Fix:** S. Set that check's period and grace to at least 6 hours each, or move the probe to a Supabase cron.
- **Round:** 10.

### W11 — mail-watch has blind spots
- **Source:** "supabase/functions/mail-watch/index.ts":17-63; verify lines 2087-2088, 2064 and 2478-2479.
- **What is blind:**
  - R7 always reads "unknown" because `CANARY_EMAIL` is not set.
  - The healthchecks.io ping URLs (`HC_PING_URL`, `HC_HEARTBEAT_PING_URL`) are not set.
  - R10 needs migration 20261103120000 (V14).
- **Class:** OWNER STEP.
- **Impact:** P2.
- **Fix:** S for each.
- **Round:** 7 and 10.

Healthy, and needing nothing: the Deploy, E2E purchase, Bot-wall sweep, posting-closure and board-health workflows passed their latest runs. check-error-spikes ran 192 times in 48 h with 0 failures. The Apply worker's schedule was removed on purpose ("apply-worker.yml":49).

---

## C. Ranked fix list

1. **I01** (P0 candidate). The owner runs the `scan_metrics` read above. If visitor scans are failing, round 2 drops everything else.
2. **V01** (P1). Deploy job-board .120 (the Remote filter fix). It is already on main.
3. **V10** (P1). Fix the `send` SPF record, an owner DNS step. This stops the R6 alarm mails every 6 hours.
4. **V16** (P1, S). A number after "ISO" is never a ZIP. Needs job-board room first (W6).
5. **V09 + V09b** (P1). Bring State Farm and Reyes back: read their iCIMS hosts from the function's region and try the `careers-<tenant>.icims.com` fallback. A carried board with no rows is never "not carried".
6. **V07** (P1, M). Stream or page iCIMS lists so ZS, QXO, Ring Power and Sheetz serve again.
7. **V03** (P1, M). Re-find Comcast's careers endpoint and re-add it. Give the gone stub a canonical.
8. **V21** (P1, M). Rewrite the scan-report outcome copy in 9 languages and deploy send-scan-report.
9. **W5** (P1, P0 if merged). Revoke anon EXECUTE on the analytics_* functions before that branch merges.
10. **W6** (P2, but it blocks items 4–6). Free job-board upload room.
11. **V02** (P2). Pace the crawl sections of verify, and the owner confirms the Cloudflare rate limit skips verified bots.
12. **V11, V13, V18, V08** (P2). Add a Workable bake plan, sample a live JPMorgan requisition, refresh the ChatGPT egress list, use one count for llms.txt and /companies.
13. **Stale checks** (P2, all S): V04, V05, V12, V15, V17, V19, V20, V22, V23, V24, V25, V26, W3, W4, W7, W9. One check-hygiene pass in round 10 takes them all, and the next verify run's FAIL count drops by about 20.

## D. Owner steps

1. **Check the free scan.** In the Supabase SQL editor, run:

   ```sql
   SELECT status, error_code, count(*)
   FROM scan_metrics
   WHERE created_at > now() - interval '5 days'
   GROUP BY 1, 2;
   ```

   Send the result back. It tells us whether visitors' free scans have failed since 23 December.
2. **Deploy the waiting job-board build (.120).** Send Lovable the generated deploy message (`node scripts/deploy-ledger.mjs --message`). It stops the Remote filter showing on-site jobs.
3. **Fix the mail SPF record.** In DNS, change the TXT record on `send` to `v=spf1 include:amazonses.com ~all`, then press Verify in Resend. This ends the "Mail watch R6" mails.
4. **Cloudflare.** Confirm the rate-limiting rule that blocked today's check run has a "Skip: verified bots" rule above it, so Googlebot is never 429'd.
5. **Apply migration 20261103120000** by pasting its SQL into the Supabase SQL editor. It lets mail-watch see disarmed cron jobs.
6. **Let GitHub Actions open pull requests.** In the repo, go to Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests". Or tell us to merge the closure branch by hand.
7. **Tighten the notify subdomain's DMARC.** Ask Lovable to set `_dmarc.notify` to `p=quarantine` with a report address, or remove it.
8. **Set the missing watcher secrets:**
   - `CANARY_EMAIL`, a mailbox you read, with an account registered at that address
   - `HC_HEARTBEAT_PING_URL`, from a second healthchecks.io check with a 10 min period and 20 min grace
   - the board-health check's period and grace, at least 6 h each
9. **Optional:**
   - turn on email confirmation in Supabase Auth, then run the one-line UPDATE in I04
   - decide whether Cloudflare's AI Labyrinth should stay on (it is harmless to users)
