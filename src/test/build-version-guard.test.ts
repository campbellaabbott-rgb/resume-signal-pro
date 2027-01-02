import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import {
  CATALOG,
  MIN_EXPECTED_BOARDS,
  SOURCES_PATH,
} from "./helpers/catalog";
import { codeOf } from "./helpers/strip-comments";

/**
 * sources.ts and BUILD_VERSION must change together.
 *
 * WHAT THIS PREVENTS, learned the expensive way on 2026-08-01. 22 verified
 * Pinpoint boards were merged into sources.ts and deployed. The catalog grew by
 * exactly 22, the tokens were present, and not one posting appeared on the
 * board for hours.
 *
 * The cause: brand-new boards are jumped ahead of the ~28,000-board cold
 * rotation by a bootstrap lane, and that lane is keyed on BUILD_VERSION. With
 * the constant unchanged it never recomputed, so the new boards took their
 * place at the back of a queue that takes days to come round. Catalog correct,
 * board empty — nothing errored, nothing looked wrong, and the only symptom was
 * an absence.
 *
 * The comment in index.ts said to bump BUILD_VERSION when a SHARED MODULE
 * changed. It did not mention sources.ts. A rule that lives only in a comment
 * fails exactly when someone edits the one file the comment forgot to name, so
 * this asserts it instead.
 *
 * WHEN THIS TEST FAILS, that is it working. Bump BUILD_VERSION in
 * supabase/functions/job-board/index.ts, then paste the new hash it prints
 * below. Two deliberate edits, which is the point — the second is the receipt
 * for the first.
 *
 * TWO PINS, BECAUSE THE FILE AND THE CATALOG ARE NOT THE SAME THING (added
 * 2026-09-06 under .62). `sourcesHash` pins the BYTES of sources.ts. That is
 * the right net for "somebody touched the catalog file", but it cannot tell a
 * board being added from the file being re-formatted — and this repo has now
 * re-formatted that file wholesale TWICE (.27 s()-helper conversion, .62
 * repack) with zero catalog change both times. On each occasion the byte hash
 * fired and the entry-for-entry proof that nothing moved was done BY HAND, in
 * a script, and recorded in prose. Prose is not a guard.
 *
 * So `catalogHash`/`catalogSize` pin what the bootstrap-lane hazard is actually
 * about: the parsed catalog — name, vendor, token, page budget, agency flag,
 * and POSITION, because the refresh cursor is positional and a reordered
 * catalog is a re-crawled catalog. Parsed through src/test/helpers/catalog.ts,
 * the one reader, so a syntax change to sources.ts can never quietly shrink
 * what this guard compares.
 *
 * The two pins fail with different meanings, and the messages say which:
 *   - both move  -> boards changed. BUILD_VERSION must be bumped or the new
 *                   ones queue behind ~28,000 cold-rotation boards.
 *   - bytes only -> a re-format or a comment edit. Re-pin sourcesHash; no
 *                   board is waiting on anything.
 *   - catalog only (bytes unchanged) -> impossible, and if it ever happens the
 *                   reader changed under the pin, not the data.
 */
const ROOT = resolve(__dirname, "../../supabase/functions/job-board");

/** Updated together with BUILD_VERSION, never on its own. */
const PINNED = {
  // 2026-08-10.1: +11 of the 14 HELD Workable boards (~1,786 postings), finally
  // given a real verdict — Workable stopped throttling, so the description
  // screen could actually read them. Three were confirmed mills and stay out:
  // solution-sft (597p, hospital nurse placement), gotham-enterprises (563p,
  // near-identical therapist ads + on-behalf language), ubteam (122p, 6/12
  // recruiting-on-behalf). Two lessons paid for in this batch: rimkus's 8/12
  // "our client" hits were a CONSULTANCY describing its own service work
  // (context read, kept), and 4chain's Schwertfels-shaped salary-band titles
  // carried zero placement language in two languages across 40 ads (kept).
  // Evidence convicts; names alone do not.
  // 2026-08-10.2: +Domino's (smartrecruiters:dominos, 24,566 postings) — the
  // hold from 2026-08-07 released on the middle path: merged into the board
  // and search, excluded from EDITORIAL stats via showcase_excluded, and kept
  // out of the hot tier through both doors (velocity RPC and size ranking).
  // Same commit: +11 of the held Workable boards.
  // 2026-08-10.3: SR_CAP 800 -> 2,000. sources.ts is UNCHANGED by that (the
  // hash below still pins the Domino's + Workable merge); the bump is for the
  // fetcher itself, so the deployed bundle is identifiable when checking
  // whether the larger window actually landed.
  // 2026-08-11.1: 29 boards renamed in sources.ts. Most were the slug
  // title-cased and rendered that way on company cards — "Thehartford",
  // "Hdsupply", "Nyp", "Umd", "Ummh", "Ncsecu". Four were worse than cosmetic:
  // Fabletics, Savage X Fenty and JustFab all sat under the parent slug
  // "Justfab", and PHP Agency / Ritter / Connexion Point under
  // "Integritymarketing" — and get_size_segments merges boards BY DISPLAY NAME,
  // so those distinct employers were being counted as one company.
  // Ships with NAME_SYNC_VERSION 2, because the refresh is insert-only and a
  // rename reaches stored rows through that sweep or not at all.
  // 2026-08-11.2: 9 more board renames (8 employers; Embry-Riddle has two
  // boards). These became visible only AFTER the Explore migrations landed —
  // "Transparent about pay" rendered for the first time and the size bands
  // re-cut on served counts, surfacing cards that had never been on screen.
  // Every name was verified against the employer's own board or careers site;
  // two differed from the obvious guess (Alignment Health, not Healthcare;
  // AnewHealth, not ExactCare). Ships with NAME_SYNC_VERSION 3.
  // 2026-08-11.3: name-sync repair only — sources.ts is UNCHANGED (the hash
  // below still pins the v3 renames). Measured after the v2 sweep ran: tokens
  // 1-14 renamed, 15-29 untouched, and the run would have stamped itself
  // complete over its own failures. The sweep now skips already-correct boards,
  // narrows each UPDATE to rows that differ, and refuses to stamp its version
  // when any board failed. Bumped so the deploy is externally identifiable.
  // 2026-08-12.1: +18 iCIMS employers / 9,282 postings (round 2, two-hop CDX
  // discovery — see the block comment above the iCIMS entries in sources.ts).
  // This test is the reason they will actually appear: the bootstrap lane is
  // keyed on BUILD_VERSION, and 18 new boards behind a 28,000-board cold
  // rotation would have been days of "catalog correct, board empty" — the exact
  // Pinpoint failure this guard was written for, reproduced at 18x the size.
  //
  // Same bump also carries the structured-sweep lane, which is index.ts-only.
  // 2026-08-12.2: structured-sweep kick MOVED out of the starved tail of
  // maybeKickMaintenance up to the independent-track block. sources.ts is
  // UNCHANGED (the hash below still pins the iCIMS round-2 merge); the bump is
  // so the fix is externally identifiable. The lane had deployed and never run
  // — four status polls over 13 minutes, structuredSweep all-null — because two
  // branches above it return after kicking.
  // 2026-08-12.3: the lane still never ran after .2, and the reorder was not
  // the whole bug. `id` is source:token:externalId, so ordering by id orders by
  // VENDOR, and every vendor sorts before "workday" — an empty cursor made hop
  // one scan ~300k non-matching rows and time out. Every later hop would have
  // been fine, so it could only fail at the one hop it could never get past.
  // Cursor now seeds to `workday:`, the walk is bounded above at `workday;`,
  // and the progress row is stamped BEFORE the work so a dead hop stops looking
  // identical to a hop that was never kicked. sources.ts UNCHANGED.
  // 2026-08-12.5 (.4 was minted and reverted with the backlog-policy change):
  // structured-sweep totals become CUMULATIVE through the chain and the
  // done-stamp reports {doneAt, scanned, filled} instead of erasing the pass's
  // evidence — the first real pass finished in ~7 minutes and left a bare
  // {doneAt}, making "small eligible set" and "early termination"
  // indistinguishable. sources.ts UNCHANGED.
  // 2026-08-12.6: the sweep's progress stamp gains firstId/lastId/pageLen —
  // the id window each hop actually visited. The 17:50 pass "completed"
  // against 148,776 eligible rows with the id-prefix assumption verified
  // correct, so the only remaining way to see where the walk went is for the
  // walk to report it. sources.ts UNCHANGED.
  // 2026-08-12.7: the sweep's upper-bound sentinel ";" -> "~". The semicolon
  // is truncated in the REST query string (proven live: lt.workday; matches
  // zero rows, lt.workday~ matches), so the bounded window was empty and two
  // passes stamped doneAt over 148,776 untouched rows. sources.ts UNCHANGED.
  // 2026-08-12.8: structured-sweep hop 120 -> 24 (id-ordered hops cluster on
  // one tenant; a hanging board = 15 waves x 20s = past the wall clock — two
  // passes died mid-hop), and the start-stamp carries its cursor so a dead
  // hop resumes in place instead of from the range start. sources.ts UNCHANGED.
  // 2026-08-13.1: +795 boards / ~6,392 postings across the FOUR SENDABLE
  // vendors (breezy +186, teamtailor +33, pinpoint +288, personio +288) —
  // direct apply-agent inventory, ~19% on top of its 34.5k. Wayback CDX
  // round, every board probed live, names from the employer's own payload or
  // careers-page title (skip-on-doubt), 7 staffing-named boards held out, 52
  // exact-name duplicates skipped. The bump is what puts these into the
  // bootstrap lane instead of a days-long cold rotation.
  // 2026-08-13.2: round 2 of the sendable census. Common Crawl 504s on
  // wildcard host queries (recorded so it is not retried blind); a deeper
  // Wayback pull found breezy/teamtailor already saturated by round 1 and
  // added 19 personio boards. Small by design — the namespaces are close to
  // exhausted, which is itself the finding.
  // 2026-08-17.1: the data-integrity round. sources.ts is UNCHANGED (the hash
  // below still pins the round-2 sendable census); this bump is so the fixes
  // are externally identifiable, and because POSTED_BACKFILL_VERSION 6 -> 7
  // re-arms a sweep that must not run on the old code. Five defects, all
  // measured live: (1) the backfill's draw ran with an EMPTY cursor, so it
  // could not use the primary key and timed out at 3.1-3.3s against a ~3s
  // statement timeout — seeded to `${phase}:` it returns in 0.23s; (2) a draw
  // timeout was read as "phase exhausted" and, on the terminal phase, wrote an
  // unconditional completion stamp recording backlogAtSweep 43,118 rows that
  // nothing had touched — poisoning the growth re-arm into a ratchet; (3) the
  // Workday work-mode classifier tested five substrings against a
  // TENANT-AUTHORED free-text field and matched 0 of 154 sampled postings, so
  // the structured sweep reported 154,003 scanned / 0 filled; (4) `filled`
  // counted update ATTEMPTS, since PostgREST returns no error on a zero-row
  // match; (5) pinpoint sat at exactly 0% dated because a note concluded "no
  // sweep can fix them" from inspecting one endpoint — postings.json has no
  // date, but every posting PAGE carries an employer-stated datePosted in its
  // JSON-LD, and the list already hands us the URL.
  // 2026-08-19.1: +PetSmart (icims, 10,911 postings measured — the census
  // find that also exposed the windowing bug: the global 12-page cap would
  // have served 1,200 of them, so JobSource gained a per-tenant `pages`
  // budget) and +USAJOBS, the first SINGLE-SOURCE vendor on the board (one
  // national federal feed, agency-as-employer, never agent-sendable).
  // 2026-08-21.1: index.ts only — sources.ts is UNCHANGED (the hash below still
  // pins the PetSmart + USAJOBS merge), so no board is waiting on the bootstrap
  // lane and this bump carries no catalog risk. Three search fixes ride on it,
  // all measured live before and after:
  //   - the PGRST203 overload drop, which had left every ranked search falling
  //     through to the recency path with the fuzzy and semantic tiers dead;
  //   - close matches reordered above description-only rows, after "maneger"
  //     was measured putting 7 Dutch care postings above 39 Managers;
  //   - a pay figure typed alone ("120000", "80k") now filters instead of being
  //     searched as text — it returned 0 against a floor that counts 13,381.
  // The bump was applied by the deploy rather than by hand, which is exactly
  // the case this guard exists to catch: the version moved and its receipt did
  // not, so the failure is the test working.
  // 2026-08-21.2: index.ts only — sources.ts UNCHANGED, so no board is waiting
  // on the bootstrap lane. Bumped for a reason this guard did not anticipate:
  // NOT to make a change work, but to make a deploy IDENTIFIABLE. Three commits
  // (intent-to-filter, filter coverage, the servable headline) sat undeployed
  // while the version string read the same as the build that was live, so
  // "is it deployed?" could only be answered by probing behaviour — the exact
  // rung-2 pain the version exists to remove. A version that does not move
  // across a deploy boundary cannot answer the one question it is for.
  // 2026-08-21.3: index.ts only, sources.ts UNCHANGED. Carries the exact-word
  // tier's company half, the possessive variant, and the deadline raise. Bumped
  // as a matter of course this time — the .2 bump had to be made retroactively
  // after three commits shipped undeployed behind an unchanged version string,
  // and "is it live?" cost six behavioural probes to answer.
  // 2026-08-30.27: sources.ts REWRITTEN IN FORM, NOT CONTENT — the 32,158
  // plain `{ name, source, token }` object literals were converted to the
  // s(...) helper the census tooling already expects, shrinking the file
  // 3.35MB -> 2.65MB because the catalog's growth had pushed the function's
  // deploy bundle past the ~4.5MB cap and .27 could not deploy at all.
  // Verified entry-for-entry identical (44,039 triples, sorted compare)
  // before re-pinning; no board was added, removed, or re-keyed.
  // 2026-08-30.36: JazzHR joins as vendor #20 (supabase/functions/job-board/
  // vendors/jazzhr.ts). sources.ts gains its first tranche — 43 boards from a
  // live-verified census sample — so the bump is load-bearing: without it the
  // new boards queue behind the full cold rotation (the 2026-08-01 lesson).
  // 2026-09-06.62: sources.ts REPACKED — form only, no catalog change. 44,081
  // of the s(...) call lines became 406 packed string literals expanded at
  // module load (records \n-separated, fields \v-separated, the vendor a
  // numeric INDEX into `V`); the 463 object-literal entries carrying `pages`
  // or `agency` were left as they were.
  //
  // WHY, and this is the second time the same cost has been paid (see the .27
  // entry above): the job-board bundle sits against a ~4.5MB deploy cap, and a
  // bundle over that cap deploys SUCCESSFULLY and then keeps serving the OLD
  // version. Nothing errors, nothing warns, and the deployed code simply does
  // not change. .60 failed that way FOUR TIMES in one day before size was
  // suspected — four "successful" deploys, four unchanged behaviours, an
  // afternoon spent reasoning about code that was never running. The repack is
  // the reason .62 finally landed.
  //
  // The catalog is unchanged in MEANING: 44,544 entries, same order (the
  // refresh cursor is positional), same name/vendor/token on every one; the
  // deployed function reports catalogSize: 44544 as before. Last time that
  // claim was made it was made by hand, in a throwaway script, and recorded
  // here as prose. This time catalogHash below pins it.
  //
  // NOT a bootstrap-lane event: no board was added, so nothing is queued
  // behind the cold rotation waiting on a bump. .62 was already minted for the
  // slice-sizing measurement and the collection pass; the repack rides it.
  // 2026-09-09.68: 44,519, DOWN 23 ON PURPOSE (Oracle sub-site dedupe, the
  // oracle-subsite-dedupe test). 19 tokens on 8 Oracle DEV/TEST tenants
  // (eodr-dev5 x4, fa-exrr-dev2 x8, efzu-dev8, hdbt-dev1, iaasbk-dev1,
  // iazmqy-dev2 x2, ibwsjb-dev2, fa-exdu-dev2) — vendor sandboxes, not
  // employers' boards; three of them were an employer's ONLY board (Hayat
  // National Hospital, KFH, KP GCC) and are gone with it, said out loud
  // rather than silently. Plus 4 sub-sites measured live as EXACT mirrors of
  // a sibling (0 unique requisitions): Clean Harbors FR (epyc CX_3, 200/200
  // identical, 703 = 703), Hearst CX_1 and CX_14001 (148/148 each), Tremco
  // French (hcwx CX_5001, 66/66). Every other sub-site stays fetched — the
  // ingest now stores one row per tenant requisition under the best-ranked
  // site, so a sub-site-only requisition survives and a mirror costs a fetch,
  // not a row. The removed tokens' stored rows leave through the orphan
  // prune as 'untracked' once migration 20260909216000 lowers the mark.
  // 2026-09-09.69: index.ts, dormancy.ts and two new pure modules —
  // sources.ts UNCHANGED (the hash below still pins the .68 dedupe; no
  // board waits on the bootstrap lane). Bumped so the deploy is externally
  // identifiable, and because four of the five live Object.prototype traps
  // close in the fetch path: deepCursors is a Map bridged by token-map.ts,
  // the companiesOpen facet read is hasOwn-guarded, dormancy.ts reads its
  // three token-keyed maps through own(). 'constructor' — a catalogued
  // ashby board skipped as dormant on every cold slice since 2026-07-14 —
  // fetches again. Rides along: the stale lane wired (stale-lane.ts, cold
  // slices only, get_stalest_boards once per hop, staleLane on status), the
  // dead-chain watchdog (chain-watchdog.ts, from maybeKickMaintenance AND
  // status, chain_watchdog stamp), and status publishing the freshness
  // rollup's dark_boards bucket (migration 20260909221000).
  // 2026-09-09.70: index.ts only — sources.ts UNCHANGED (the hash below
  // still pins the .68 dedupe; no board waits on the bootstrap lane). The
  // head row carries sourcesFacet and the facets action forwards it as
  // `sources` + `sourcesAt` for the vendor dropdown's inventory; the coverage
  // disclosure emits workMode for the legacy remote=1 binding as well.
  // 2026-09-09.71: index.ts + stale-lane.ts — sources.ts UNCHANGED (the hash
  // below still pins the .68 dedupe; no board waits on the bootstrap lane).
  // The stale lane's window was 59 oversize boards + 'constructor' on every
  // pass; it now sends p_exclude (prototype names ∪ OVERSIZE_BOARDS ∪
  // unresolved, ≤ 400) to get_stalest_boards as revised by migration
  // 20260909222000, which filters inside its capped scan and drops the
  // (integer, integer) signature so the .70 bundle's two-argument call
  // resolves to one candidate across the deploy gap.
  // 2026-09-09.80: sources.ts REPACKED A THIRD TIME, FORM ONLY. The 88,112
  // field separators were the six-character escape `\u000b`; they are now
  // the two-character `\v` (same code point, 352KB less deploy source —
  // the .79 redeploy was refused at 4.6MB against the 4.5MB cap). The
  // catalog pins below are UNCHANGED, which is the proof no entry moved.
  // 2026-09-09.93 (the merge recheck, 2026-10-25): one agency flag. The
  // SmartRecruiters board named "Meta" (Meta1, a staffing firm whose roles
  // the AI was handed as Meta's) leaves its packed line as an object literal
  // with agency: true, at the same position; no board is added, removed or
  // moved, so catalogSize holds and only the content hash moves. .93 has
  // never deployed, so the build that ships this is already a new
  // BUILD_VERSION against live .92 and the bootstrap lane recomputes.
  // 2026-09-09.93 (recheck 3, 2026-10-26): twelve agency flags come off
  // employers' own boards (State Farm, Principal, Goodwill of Colorado and
  // nine Oracle and UKG tenants named "... Recruitment"); each stays an
  // object literal at its position, so catalogSize holds and only the content
  // hash moves, inside the same undeployed .93.
  // 2026-09-09.95: +JPMorgan Chase (oracle jpmc~~CX_1001, the region-less
  // host jpmc.fa.oraclecloud.com), appended as the last entry, so no carried
  // board's catalogue index moves. The cold cursor walks a vendor-interleaved
  // list instead, where it lands mid-list and moves about half of it one
  // place: at most one board read again once, none skipped (n1384). The pin
  // moved with the catalogue.
  // 2026-09-09.95, trust/pages (it rides the JPMorgan deploy, so the build
  // string stays): Martin Brower and Reyes Beverage Group gain an iCIMS
  // `brand` in place, and three Reyes brand boards are appended after
  // JPMorgan Chase, so again no carried board's index moves.
  // Merged with wave 4 at f4ccfeae: every change above, one pin over the merged file.
  // 2026-09-09.96, trust round 3: 64 boards renamed in place (a packed record's
  // name, or an object line's), 20 agency flags off employers' own boards and
  // 3 on Jobandtalent's (each split out of its packed literal in place), the
  // iCIMS `org` field and six scoped entries (in place), four duplicate iCIMS
  // hosts' positions (38669, 38698, 38760, 41040) repointed to the Exelon brand
  // boards, and ORACLE_POOL_SITES with eexs's canonical. No index moves, so
  // catalogSize holds. Re-taken in the same unreleased build after the review
  // of 4efea332: 14 staffing companies' boards gain agency: true (each split
  // out of its packed literal in place) and careers.pepco.com is named
  // Potomac Electric Power Co (brand PEPCO kept).
  // 2026-09-09.102 (board-102, the catalogue lane merged with core and
  // normalize): 25 boards retired, six agency boards split out in place,
  // thirteen repointed, four renamed and Convergint's Workday board appended.
  // layoff-filings carries the byte-identical copy as 2026-11-11.1.
  // 2026-09-09.103 (board-103, catalogue lane on grow/103-catalogue): 336
  // dead boards pruned, lever:usasurveyjob retired, five held Workable boards
  // out, 34 repointed in place, Distro split out as an agency and CardFlight's
  // board named SwipeSimple. BUILD_VERSION .103 is grow/103-integration's,
  // which this lane merges into. layoff-filings carries the copy as
  // 2026-11-17.1. Same build, row A: six AI-startup boards appended after
  // Convergint (src/test/fixtures/board-103-row-a-2026-11-17.json). On the
  // integration's review, the thirty repoints onto Ashby went back to their
  // .102 records for OD14(b) (CardFlight's name with them) and DroneShield
  // took the case its board prints; layoff-filings ships that as 2026-11-17.2.
  // 2026-09-09.104 (board-104, grow/104-board on .103's tip 7bd623258; the
  // M-104 manifest, src/test/fixtures/board-104-manifest.json): the thirty
  // held repoints and Whoop and Qonto move onto Ashby in place, ApexFocusGroup's
  // Workable twin and Kraken's old Lever board leave, four boards take their
  // employers' names, and 29 boards are appended after row A (the five
  // Workable recruitment firms back as agencies, Lyzr, Opplane and Sharegain
  // with a Teamtailor host). layoff-filings carries the copy as 2026-11-19.1.
  // 2026-09-09.126: sources.ts REPACKED A FOURTH TIME, FORM ONLY. The 451 packed literals are template literals,
  // one board a line: a raw line break ends a record and a raw U+000B ends a field, where .125 wrote the
  // escapes \n and \v (131,758 bytes less source; src/test/board-1230/the-catalogue-packs-its-separators-raw.test.ts),
  // and `u` refuses a record that is not three fields. catalogSize and catalogHash below are UNCHANGED from .125's
  // (c30d951302ced3b2 was .125's sourcesHash), the proof no board moved.
  // 2026-09-09.127: 356 boards appended in that form (free jobs search R6; 4211cc34c797066e was .126's sourcesHash).
  // 2026-09-09.128: JobSource gains `board` and 16 boards are appended (free jobs search R7; 654a550bb68b43fd was .127's).
  // 2026-09-09.135: FORM ONLY again. Every field separator is the escape \v, record line breaks stay raw
  // (scripts/catalogue-respell.mjs): Lovable refused .130's upload, whose raw U+000B separators cost its escaped
  // measure six bytes each (scripts/job-board-upload-size.mjs). catalogSize and catalogHash UNCHANGED from .128's
  // (07bde8138d93e80d was .128/.130's sourcesHash), the proof no board moved.
  // 2026-09-09.137: 204 boards appended in .135's \v form (free jobs search R12, was .133 on .128; cd95720188de24a5
  // was .135/.136's sourcesHash).
  // 2026-09-09.138: 69 boards appended (free jobs search R13; 9091273c791dffa3 was .137's sourcesHash).
  // 2026-09-09.139: 117 boards appended (free jobs search R14; 3a8e2dbb47f7574b was .138's sourcesHash).
  sourcesHash: "fb535889633ac609",
  // The PARSED catalog behind that hash — 44,081 packed + 463 object-literal
  // entries — pinned separately so a re-format is distinguishable from a real
  // catalog change (see the two-pins note at the top of this file). Read
  // through src/test/helpers/catalog.ts, never grepped. catalogSize is also
  // the figure the deployed function publishes, so this pin is checkable
  // against production without reading a line of source.
  //
  // 44,542 SINCE 2026-09-06.63, DOWN TWO ON PURPOSE. Two of Lever's OWN demo
  // tenants were registered as employers and both sat in HOT_TOKENS, the
  // ~10-minute lane: lever:leverdemo ("Lever Demo 2", 12 postings) and
  // lever:leverdemo-8 ("Lever Implementation Training Environment", 429 —
  // "[TEMPLATE] Customer Experience Specialist", "King of Rohan"). 441
  // fictional postings on a board whose header promises none. They were
  // invisible twice over: the demo screen anchors on (^|[-_])(demo|test|…)
  // to protect real employers called Sandboxx and Testlio, and "leverdemo"
  // welds the words together — and the scanner could only see 1% of the
  // catalog until it learned the packed form. Removing them shifts every
  // later index by two and the refresh cursor is positional, so this costs
  // one transient partial rotation, the same as a census merge.
  // 44,520 since 2026-09-09.95: +1, JPMorgan Chase. 44,523 in the same build:
  // +3, Reyes Coca-Cola Bottling, Reyes Fleet Management and Reyes Holdings
  // (trust/pages). Not yet deployed, so .95's bootstrap lane takes all four.
  // 44,523 still at 2026-09-09.96: names, flags and four repointed positions,
  // nothing added or removed.
  // 44,499 since 2026-09-09.102, DOWN 24 ON PURPOSE: 25 boards retired (OD1's
  // six, BB-05's nine twins, the ten pruned on 2026-10-24) and Convergint's
  // Workday board appended last. Every later index moves back, so the
  // positional cursor re-crawls once, as after a census merge. Six packed
  // agency boards were split out in place (agency: true), thirteen were
  // repointed in place under the vendor their employer now uses, and four
  // were renamed. Migration 20261111120000 lowers the high-water to the same
  // figure after the function serves.
  // 44,157 since 2026-09-09.103, DOWN 342 ON PURPOSE: 336 boards dead on two
  // reads ten days apart that served no row, lever:usasurveyjob (a paid-survey
  // ad feed, OD1(a)) and the five Workable boards held for the owner's OD1
  // ruling (src/test/fixtures/board-103-catalogue-2026-11-17.json). Four
  // were repointed in place to Greenhouse (the thirty onto Ashby wait for
  // OD14(b) under their .102 records), Distro was split out as an agency and
  // DroneShield took the case its board prints, so the content hash moves
  // too. Then +6 in the same build, row A:
  // Castelion Corporation, Aidoc, Dropzone AI, SiPearl, Upscale AI and Mythic,
  // appended after Convergint so no board's place moves. 44,163. Migration
  // 20261117110000 lowers the high-water to the same figure after .103 slices.
  // 44,190 since 2026-09-09.104, UP 27: 29 boards appended after row A's last
  // (Mythic), so no board's place moves, less workable:afg (OD1(a); its token
  // stays on bamboohr:afg) and lever:kraken123 (Kraken is carried as
  // ashby:kraken.com), which shift every later index back by up to two. The
  // thirty-two repoints onto Ashby and four renames move the content hash.
  // The high-water rises with the catalogue, so no migration lowers it.
  // 44,190 still at 2026-09-09.106: 42 boards renamed in place from their own
  // postings (logo captions, file names, slugs; n1840), nothing added, removed
  // or moved, so only the content hash moves.
  // 44,191 since 2026-09-09.111, UP 1: demand adds where seekers search
  // (src/test/fixtures/board-1219-demand-adds.json). SpotHero appended last,
  // so no board's place moves; Arrive Logistics (Lever to Greenhouse) and
  // Ibotta (Workday to Ashby) follow their employer in place.
  // 44,328 since 2026-09-09.113, UP 137: more employers on CLEAR vendors
  // (src/test/fixtures/board-1219-more-employers.json). 137 appended after
  // SpotHero, so no board's place moves; seven boards follow their employer
  // in place. sources.ts also lost 30 comment runs to the notes doc (trim).
  // 44,592 since 2026-09-09.115, UP 264: more real jobs (src/test/fixtures/board-1221-more-jobs.json).
  // Appended after Whittier Health Network, so no board's place moves and nothing else changes.
  // 44,623 since 2026-09-09.119, UP 31: employers where seekers' searches were thin
  // (src/test/fixtures/board-1227-jobs-from-searches.json). Appended last; no board's place moves.
  // 44,627 since 2026-09-09.121, UP 4: free jobs round 2 (src/test/fixtures/board-1229-free-jobs.json).
  // Appended after .119's last board; no board's place moves.
  // 44,628 since 2026-09-09.122, UP 1: free jobs round 4, Parkland Health on its own career site (vendor appvault;
  // src/test/board-1230/). Appended after .121's last board; no board's place moves.
  // 44,634 since 2026-09-09.123, UP 6: startup + corporate R2 (src/test/fixtures/board-1230-startup-corporate.json).
  // 11 dead boards leave (each board after the first of them moves up at most 11 places), five boards follow their employer in place,
  // three namesakes are renamed, and 17 boards are appended after Parkland Health.
  // 44,775 since 2026-09-09.124, UP 141: startup + corporate R3 (src/test/fixtures/board-1230-startup-corporate-r3.json).
  // Squire Technologies follows its employer in place (lever -> ashby getsquire) and 141 boards are appended after
  // .123's last; no board's place moves.
  // 44,823 since 2026-09-09.125, UP 48: free jobs search R3 (src/test/fixtures/board-1230-free-jobs-search-r3.json).
  // 48 boards from the UK register of licensed sponsors are appended after EAB (Metric Search last, with the agency
  // label); no board's place moves. Essensys takes its feed's name (f34d2b73b) before .125 ships.
  // 44,823 still at 2026-09-09.126 (free jobs search R4): the same boards re-spelled with raw separators.
  // 45,179 since 2026-09-09.127, UP 356: free jobs search R6 (src/test/fixtures/board-1230-free-jobs-search-r6.json).
  // 356 boards of H-1B LCA / PERM filers on cleared vendors are appended after Metric Search (E-gineering and Techstra
  // Solutions last, with the agency label); no board's place moves (4be904129e963e68 was .125/.126's catalogHash).
  // 45,195 since 2026-09-09.128, UP 16: free jobs search R7 (src/test/fixtures/board-1230-free-jobs-search-r7.json).
  // 12 boards whose vendor name another entry carries join under source-scoped company keys (`${board}-${source}`, with
  // `board` as an object row) and 4 spaced Ashby boards as a new packed literal, all after Techstra Solutions; no board's
  // place, token or field moves (b49f9f81d1022129 was .127's catalogHash; this fingerprint does not read `board`, which
  // src/test/board-1230/a-board-another-system-names-joins-under-its-own-company-key.test.ts pins).
  // 45,399 since 2026-09-09.133, UP 204: free jobs search R12 (src/test/fixtures/board-1230-free-jobs-search-r12.json).
  // 204 boards of the rest of the H-1B LCA / PERM filers on cleared vendors are appended after Verto Education (seven
  // agencies last, with the label); no board's place moves (0a7831ed750db61d was .128-.132's catalogHash).
  // 45,468 since 2026-09-09.138, UP 69: free jobs search R13 (src/test/fixtures/board-1230-free-jobs-search-r13.json).
  // 67 Teamtailor / Personio / Recruitee boards employers' own sites named (the agency last), two source-scoped boards are
  // appended after Cloudywing Technologies; no board's place moves (bbccef0924d9af9c was .133/.137's catalogHash).
  // 45,585 since 2026-09-09.139, UP 117: free jobs search R14 (src/test/fixtures/board-1230-free-jobs-search-r14.json).
  // 117 boards of the non-tech tail of the H-1B LCA / PERM filers on cleared vendors are appended after International
  // Recruiting (one staffing firm last, with the label); no board's place moves (7ba2512aeebc15c3 was .138's catalogHash).
  catalogSize: 45_585,
  catalogHash: "bbb60838a8783884",
  // 2026-08-21.4: disables the exact-word tier's company matcher, whose index
  // never built. Bumped so the mitigation is externally identifiable.
  // 2026-08-21.5: routed retrieval. index.ts + two new modules; sources.ts
  // UNCHANGED, so nothing waits on the bootstrap lane.
  // 2026-08-25.19: the at-cap fast lane. index.ts only, sources.ts UNCHANGED,
  // so no board is waiting on the bootstrap lane. Cadence only — the deep
  // cursor plumbing from .16 is untouched. .18 made the rotation observable
  // and what it showed was boards 66 / sumOffset 33,000, exactly 66 x 500: not
  // one capped board had ever reached a second window, because the cold
  // rotation revisits a board only every ~11.4h. The deep_cursor map is now
  // fed back into the slice as a fourth source, capped at 25 and rotated.
  // Judge this bump ONLY by deepCursor.maxOffset exceeding 500.
  // 2026-08-25.20: ranked search was DOWN and silent. index.ts only,
  // sources.ts UNCHANGED. `facetHead` hoists (it is a function declaration) but
  // closes over `const FACET_COMPANY_LIMIT`, which sat ~300 lines BELOW the
  // ranked return — so the ranked path read it from the temporal dead zone,
  // threw ReferenceError, and the enclosing catch served the recency fallback
  // without a word. Measured live on .19: `ranked: true` appeared on NO query,
  // and title-tier-empty searches served 0 rows against 741 real description
  // matches. The const moves above the ranked path, the catch now logs and
  // publishes `rankedFellBack`, and a guard pins the declaration order.
  // 2026-08-25.21: DEEP_PER_SLICE 25 -> 8. index.ts only, sources.ts UNCHANGED.
  // The fast lane worked (CVS 630 -> 2,499 stored, boards-still-filling 123 ->
  // 44) but at four times the rotation cost: measured live, 46.0 boards/min
  // before the lane against 11.4 with it, i.e. an 11.4h cold cycle stretched to
  // 46.2h. A deep board is a 500-posting Workday window with descriptions, not
  // a cheap bootstrap probe, so 25 of them tripled a slice.
  // 2026-08-25.22: the headline count refreshes every 15 min instead of once
  // per rotation pass. index.ts only, sources.ts UNCHANGED. Bumped for the
  // reason this guard's .2 entry records — a version that does not move across
  // a deploy boundary cannot answer "is it live?", and the behaviour here is
  // otherwise invisible from outside except as a timestamp moving sooner.
  // 2026-08-25.23: publishes coverage.tracked — the corpus INCLUDING closed
  // postings — beside the servable headline. index.ts only, sources.ts
  // UNCHANGED. The headline itself does not move: tracked is a second figure
  // with its own label, never a replacement, and it is omitted rather than
  // defaulted when the count has not been taken.
  // 2026-08-25.24: deep pages are scored. Past the 200-row seam the tail was
  // served in raw ts_rank_cd order, which rewards repetition — the ordering
  // that buries a posting titled exactly "Sales Associate". index.ts only,
  // sources.ts UNCHANGED.
  // 2026-08-25.25: the vector tier reaches THIN pages, not only empty ones —
  // a query landing three weak matches got no help before. Retrieval is now a
  // single shared helper used by both entry points, so the four properties
  // that make it safe (bounded, filter-safe, lexically anchored, anchored on
  // surviving rows) cannot drift between two copies. index.ts only,
  // sources.ts UNCHANGED.
  // 2026-08-25.26: the retry lane. A failed fetch cost a board a FULL rotation
  // (8.2h measured) before anything tried again, which is what put the
  // freshness p95 at 20.7h against a healthy p50 of 4.9h — the tail was never
  // rotation speed, it was boards waiting a lap for a second chance. Retries
  // now start at 15 min and back off per streak into dormancy. Capped at 5,
  // deliberately the smallest lane on the slice. index.ts + dormancy.ts;
  // sources.ts UNCHANGED.
  // 2026-08-25.27: chain liveness. `cursor` and `lastSliceAgeMin` read
  // identically whether slices come from a self-sustaining chain or from one
  // cron kick every ten minutes — a 5-8x throughput difference reported as the
  // same numbers, which cost an hour of cursor sampling to resolve and gave the
  // wrong answer first. status.chainKick now says what happened to the last
  // kick. index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.28: the count deadline stops escalating. Missing the 1.5s race
  // fell back to the UNBOUNDED inline exact count and re-fetched the page,
  // so a 190ms overrun cost 5.4s instead of 0.4s (reproduced live). A timeout
  // now means "no count", which the client already renders honestly.
  // index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.29: the bare word "remote" becomes a filter. It was ANDed
  // against the job title, so q="remote python" found 3 postings where the
  // remote filter finds 200. The exclusion was deliberate but rested on a
  // figure about a different column; measured, the ambiguity it feared is
  // 2.7% (168 of 6,119 "remote"-titled jobs are not work_mode=remote).
  // remote/hybrid/onsite lift, and every remote phrase moves off the narrower
  // `remote` boolean onto workMode. index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.30: the semantic rescue tier could not report its own failure.
  // search_jobs_semantic is answering 57014 on real embeddings; the tier's 5s
  // deadline wins the race first, so withDeadline hands back { data: null }
  // with NO error and the tier returned [] — identical to "looked, found
  // nothing". The page then claimed the corpus had no answer. semanticDegraded
  // now names the four infrastructure failures and is surfaced on the response
  // like rankedFellBack. index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.31: the request clock started after the 1.3-1.6MB facet read, so
  // a median ~958ms of every list request was outside tookMs/phaseMs entirely.
  // Split in two rather than moved: reqStart also fed budgetLeft(), which sizes
  // six downstream deadlines, and moving it earlier would have silently
  // shortened all six. Reporting now counts the meta read; the budget still
  // starts where the work does. The head-term ring is also issued before
  // search_jobs instead of after it (~473ms of the pair), catching at creation
  // so an early rejection is not unhandled. index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.32: work mode becomes a list ("remote or hybrid" was unaskable —
  // 5,241 postings in GB against the 1,476 a searcher could reach), and a pay
  // ceiling stops cancelling includeUnstatedPay (design at a $100k floor: 3,375
  // with the toggle, 404 once a ceiling is added — the pay-floor NULL discard
  // re-armed by a second predicate). index.ts + filters.ts; sources.ts UNCHANGED.
  // 2026-08-25.33: the routed window follows the page (everything past row 400
  // was unreachable — 84.9% of "cdl", 92.4% of "sales rep"); re-ranking scores
  // against alias expansions instead of sorting the rows they fetched to the
  // bottom; the facet row is cached in-isolate for 60s (median 863ms, ~47% of a
  // plain browse); the semantic tier stands down for 10 min after a failure
  // instead of paying 5.0s per search; a resolved rankErr is reported; and every
  // phase mark carries an outcome. index.ts + search-routing.ts, sources.ts UNCHANGED.
  // 2026-08-25.34: exclusions. "engineer not manager" returned managers — the
  // words were dropped from the tsquery and the rest re-read as a conjunction,
  // giving the opposite of the request. Split before anything is searched and
  // applied at attachRecheckedAt, the one function every posting path already
  // calls, as an EXPLICIT parameter (module state would leak one visitor's
  // exclusions into another's results). index.ts + search-routing.ts, sources.ts UNCHANGED.
  // 2026-08-25.35: filterCoverage stops going dark. A failed count returned
  // null and null publishes as "no figure", so a timed-out count DELETED a
  // disclosure instead of reporting a problem — live it was publishing one of
  // its four figures, leaving a pay-floor searcher (~20% of the board) and a
  // work-mode searcher (~28%) told nothing at all. Errors are logged, the
  // previous figure is carried forward, and staleParts names what is stale.
  // index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.36: the serving path stops reading the 1.3-1.6MB facet row — the
  // refresh pass now writes a small `refresh_head` row carrying exactly what it
  // uses. The 60s in-isolate cache shipped in .33 was INERT (module state does
  // not survive between requests here: 14 consecutive requests, zero hits), and
  // so was the semantic cooldown; both are removed rather than left reading as
  // protection. index.ts only, sources.ts UNCHANGED.
  // 2026-08-25.37: no job-board change; version moved with the batch that fixed
  // check-alerts, send-scan-report and the multi-select "Clear all".
  // 2026-08-27.38: the location-split tier — a zero-title-count query whose
  // tail names a place ("nurse london") is split and re-run as q+location,
  // disclosed as locationSplit. The eighth list exit.
  // 2026-08-27.39: salaryCeiling/payBasis/maxYears/department/vendors moved
  // out of the blind set — extraFilterParams beside every payParams spread,
  // vendors merged into p_sources. Pairs with 20260827210000.
  // 2026-08-27.40: the split gate fires on a THIN title segment (total < 30,
  // acceptance 2x + floor 15) — the total===0 gate was verified dead on
  // "nurse london" the day .39 went live: the company name carried the city.
  // 2026-08-27.41: coverage from get_filter_coverage() (one scan, nine
  // figures — three of four separate counts were dying of timeouts), the five
  // pinned constants demoted to deploy-window fallbacks, and the wrap writer
  // stamps wrapMin so the freshness SLA can anchor on measurement.
  // 2026-08-27.42: census CC-MAIN-2026-34 merged — 1,031 boards (~34k visible
  // postings) after blocklist/collision/mill screening; three titles-only
  // "clears" (Gotham, Symicor, UBT) were convicted by reading real posting
  // text and excluded. The bump is load-bearing: without it the new boards
  // queue invisibly behind the full cold rotation (2026-08-01).
  // 2026-08-27.43: the homepage said "200 companies" — two response sites
  // published the head row's truncated facet length as the employer count,
  // and the head row lacked coverage.tracked so trackedTotal vanished. Pairs
  // with 20260828001000 (the headline patcher now patches both rows).
  // 2026-08-28.44: Oracle tranche 1 — 38 boards / ~80k postings behind names
  // resolved from each tenant's own recruitingCESites branding (Kroger,
  // AutoZone, Providence, Quest Diagnostics...), gov/mill-screened on real
  // posting text, tranche-capped to the ceiling raise (750k -> 800k on
  // remeasured 9.4KB/row bytes at the 12GB plan).
  // 2026-08-28.45: earned did-you-mean (thin exact pools, trigram-supported
  // corrections within two edits, curated map keeps precedence) + slice_stats
  // EMA instrumentation exposed on status.
  // 2026-08-28.46: the .45 did-you-mean was DEAD ON ARRIVAL — gated on the
  // RPC's total_rows, which its own LIMIT caps below the gate; proven by an
  // adversarial review and a live probe in the same hour. Now derived from
  // the augmentation's already-fetched rows (zero extra RPCs), Unicode-safe,
  // keyed to the emitter; slice timing moved to terminal returns.
  // 2026-08-28.47: employment-type filter end-to-end — nine vendors' 
  // structured fields captured at normalize, all three RPCs re-issued with
  // p_employment_type (the one-function-one-signature guard caught that a
  // verbatim body copy dropped only the PRE-210000 overloads), coverage,
  // UI toggles/chips/URL/zero-help, saved searches and the digest.
  // 2026-08-28.48: "part time nurse" lifts into the employment-type filter —
  // but ONLY once cached coverage crosses 0.25 (against a thin corpus the
  // lift would replace a working literal search with a near-empty filter);
  // and the did-you-mean presence veto became a 3x support ratio, which
  // generalises the curated "manger" employer-typo entry.
  // 2026-08-28.49: the prev-row select gains employment_type — without it
  // put() compared against undefined and re-patched every typed row on every
  // visit, an eternal write amplification measured live as DB pressure.
  // 2026-08-29.50: corrections capped at 1,000 per board visit — the
  // employment-type first-fill wave saturated writes (slices 23s->99s, the
  // facets cron 8 ticks behind); the remainder patches on the next rotation
  // visit, so the wave completes gently instead of all at once.
  // 2026-08-29.51: the six-lens accuracy sweep — the ring-merged seam moves to
  // RING_WINDOW with deep pages deduping the ring (no duplicate past offset
  // 200, no unreachable top-200 row), the routed blockFull nextOffset lands on
  // the block boundary, the six employment-type lifts trade literal 0x08 bytes
  // for real \b anchors, filterViolations learns multi-select and
  // employmentType/postedAfter, counts withdraw under exclusions, facet counts
  // bind every list filter, and the fuzzy total is tested against the RPC's
  // own 60-row cap.
  // 2026-08-29.52: the pass-end no longer returns early when the facets
  // aggregate fails — the freshness sweep, date hygiene, capacity governor and
  // refresh stamps run regardless (facet fields carried forward; orphan prune
  // alone stays gated on FRESH facets). Live incident: facets timing out from
  // ~09:52Z silently switched off all maintenance for 4+ hours and tripped
  // {facets_cache, freshness_cap} together — that pairing was this return.
  // 2026-08-29.53: `explain: true` returns a read-only decision trace (route,
  // filters applied vs ignored, ranking regime, seam) before any SQL runs —
  // the board explaining its own reasoning, exposed as the debug_search MCP
  // tool and the /v1/explain endpoint.
  // 2026-08-30.1: adaptive load shedding. The rotation reads the slice EMA it
  // already records and, while the database is distressed, takes fewer boards
  // per hop, runs fewer workers and stops paying for the deep lane — lifting
  // the levels itself as the EMA recovers. Shipped beside the autovacuum
  // tuning migration during a live 30-second-browse incident.
  // 2026-08-30.2: attachRecheckedAt is bounded (it was 15,104ms of a 30,728ms
  // response for a single-token primary-key probe), and the bootstrap/retry
  // lanes shed alongside the slice so shedding cannot invert the hop.
  // 2026-08-30.3: the job_board_meta read — the only unmarked awaited I/O on
  // the cheapest path, and the home of the 13.6s that no phase accounted for —
  // is deadlined and published as phaseMs.meta_read; the first-boot seed no
  // longer runs a full refresh inline on a visitor's request; includeUnstatedPay
  // stops making the bare board count itself; a null count publishes null.
  // 2026-08-30.4: .3 regressed the board. Its 800ms meta deadline sat BELOW the
  // ~958ms median this file already published for that read, so it expired on
  // healthy requests — stripping the headline, employer count, categories and
  // refreshedAt — and the "no meta = first boot" branch then fired a FORCED
  // refresh on each one, turning traffic into load. Budget is 3s, a timeout is
  // told apart from an absent row, and a timeout never seeds.
  // 2026-08-30.5: shedding fails CLOSED. Its signal read returned "healthy" on
  // error/timeout, so at peak distress the shedder switched itself off —
  // measured as browse latency rising 27s->42s->66s with it deployed. Ships
  // beside the emergency ingest-pause migration (resume held as .sql.hold).
  // 2026-08-30.6: every decoration on the serving path is bounded (fuzzy
  // augment gate+deadline, fuzzy rescue on the ladder budget, browse top-up
  // bounded+marked); the past-the-end exit stops answering filtered requests
  // with the bare board's total; sort=newest stops issuing cursors its own
  // reader refuses.
  //
  // 2026-08-30.7: sources.ts CHANGED — +360 Oracle boards / 42,773 postings
  // (the corporate tranche of the round-3 census, screened inside
  // merge-oracle's own expand=requisitionList sampler; 9 gov boards, 22 name
  // collisions, 7 blocked names, 4 mill-unreadable dropped and logged). They
  // enter via the bootstrap lane this hash exists to arm — which is exactly
  // why the bump and the merge share a commit. Rode along: sweep-3 rotation
  // hardening in index.ts (hot-phase shed lever, stale shed signal fails
  // closed, mid-hot death resumes instead of restarting, raceMeta reads a
  // resolved-with-error as META_TIMEOUT so a flaky read cannot fire a forced
  // seed, chain kicks stamped before the fetch, isIngestPaused bounded +
  // retried + loud) and four ranking-core fixes in search-routing.ts (the
  // one-letter scorer hang, 16 place-name/common-word alias keys guarded,
  // "not" claims exactly one token with a stopword veto, scoreTitle splits
  // query tokens the way titles are split and folds diacritics).
  //
  // 2026-08-30.8: sources.ts CHANGED twice over. +166 boards from the round-3
  // census tail (the >=100p candidates all went through the description
  // screen; four staffing operations and one returning placement agency were
  // convicted and now live in merge-all's MILL_BLOCK, so a titles-only screen
  // degradation can never re-admit them), MINUS unitedplacementgroup (merged
  // back in error the same day it was flagged — NAME_BLOCK now knows the word
  // "placement"). And the union type gained "paylocity": the 17th source's
  // adapter landed (embedded window.pageData extraction, an HTML shell is a
  // FAILED fetch and never an empty board, IsInternal postings excluded,
  // detail-page JSON-LD feeds the description sweep, two live-verified
  // canaries). No paylocity boards ride this bump — the census sweep runs
  // separately and its tranche will force the next one.
  //
  // 2026-08-30.9: the biggest single catalog step since launch — sources.ts
  // gained 2,590 boards in one bump. +732 Oracle boards (~122k postings) from
  // the per-site split of multi-brand tenants: resolve-oracle-sites.mjs reads
  // each ambiguous tenant's recruitingCESites and emits one candidate per
  // BRANDED ACTIVE site (the token's third segment is the site), which is how
  // Macy's/Bloomingdale's/bluemercury stop hiding behind one unnameable
  // tenant. +1,858 Paylocity boards (~40k postings), the 17th source's first
  // tranche, every >=100p board description-screened (61 cleared, 3 franchise
  // operators excluded). Seven windowed giants (Kroger 12,350 advertised,
  // AutoZone, JCPenney, UHS, Foot Locker, Landry's, Lifepoint) get per-board
  // pages overrides — fetchOracle honors s.pages now, same contract as the
  // icims/PetSmart precedent. The corpus governor steps 800k -> 1M (disk grew
  // 12 -> 20GB; migration 20260830260000 tells the storage alarm). The
  // bootstrap lane this hash arms is about to swallow ~2,600 boards — the
  // shed system is what keeps that survivable.
  //
  // 2026-08-30.10: the crawl-waves 25/21 harvest. Older Common Crawl waves
  // see boards the newest wave missed: 16.5k net-new candidates verified
  // overnight became +2,657 catalog boards (~43k postings) — 2,397 more
  // Paylocity (the vendor's cross-wave footprint keeps growing), 81 Oracle
  // via the same resolve-then-split pipeline as .9, and 179 across ten other
  // vendors. Screens stayed honest: Fosad Consulting, IOTA GROUP, TechBiz
  // Global and a tobacco chain posting one title 114 times were convicted on
  // evidence and now live in MILL_BLOCK; an unreadable Paylocity board HOLDs
  // out rather than riding in on a thin sample.
  //
  // 2026-08-30.11: the iCIMS unlock ships. The CNAME census (customer career
  // domains point at career.page / jibeapply.com — the vendor's fetchable
  // front door, unlike its own 404ing subdomains) yielded 190 clean boards
  // (~99k postings; Costco 19.8k, Ulta 10k) after 23 alias kills, three
  // evidence convictions (CTG staffing, and the State Farm / Principal
  // agent-office pattern), and a mill-screen precision fix: the phrases now
  // demand RECRUITMENT SYNTAX, because "foster our client's success" and
  // "offsites on behalf of the MD" convicted Booking.com, Tufts and S&P
  // Global on service prose while the singular "position for our client"
  // still convicts CTG at 10/12. +231 teamtailor tenants resolved from
  // custom domains rode along. In index.ts, fetchOracle's page walk went
  // chunked: the .9 pages overrides made Kroger a 160-second serial hot
  // slice that pinned the shed at L2 and stalled the bootstrap drain — the
  // reviewer called this exact cost when the override landed.
  //
  // 2026-08-30.12: two vendors' worth of reach in one bump. EU-hosted
  // greenhouse/lever tenants fetch from the EU hosts via an eu~ token prefix
  // (the workday compound-token pattern; hostname derivation has exactly one
  // seam, in normalize.ts — the API host is boards.eu.greenhouse.io, and the
  // context that said boards-api.eu was refuted live). ADP Workforce Now
  // lands as the 18th source with its full census pipeline; its boards merge
  // in the next bump. sources.ts grew ~1,700 boards: the waves-17/12 harvest
  // (Paylocity 1,464 more; an 83-site Oracle DEMO instance and the Quess
  // staffing conglomerate were caught and killed — dev tokens are blocked
  // now, and a tenant whose "brands" all report one identical count is a
  // shared requisition pool, not employers), plus 142 EU tenants (184 EU
  // arms of carried employers deduped away). Giants round 2: Costco 208
  // pages (~18.6k standing gap), Ulta 105, JCPenney 65 -> 72.
  //
  // 2026-08-30.13: ADP's first boards. 1,082 verified live; 463 merged with
  // real employer names, all 20 >=100-posting boards cleared by the
  // full-text detail screen. The 606 "blockedName" drops are NOT mills —
  // they are boards whose welcome-text carries no employer name at all
  // (measured: only 3 of 1,082 verified names actually match the agency
  // regexes). They are recoverable by a per-board name resolver reading the
  // posting payload, the same move that unlocked Oracle — until then,
  // nameless stays unmerged, because an employer name comes from the
  // employer.
  //
  // 2026-08-30.14: THE CHARTER WIDENS. The operator reversed the
  // corporate-only bar: staffing agencies and government employers are
  // carried now. The screens did not die — they changed jobs: phrase
  // evidence prints (clear~, and rides the cleared entry for a future
  // disclosure badge) but no longer excludes; MILL_BLOCK shrank to the junk
  // ledger (duplicate-title spam, double-counting boards, demo tenants) —
  // junk is junk under any charter, and Great Clips' 6,913 copies of two
  // titles stayed out while Collabera, CTG, Quess, EXL, the health
  // authorities and the school districts came in (220 boards re-admitted
  // across every retained census round). +352 ADP boards named from their
  // employers' own JD prose (City Barbeque, Jeni's, Fresh Del Monte — the
  // resolver reads what the employer wrote, 3 contradiction flags held out
  // rather than guessed) and +42 prefix-sweep custom domains. The corpus
  // governor steps 1M -> 1.2M on the SAME disk: 69% of plan, inside the 75%
  // alarm — the "needs a resize" belief was arithmetic timidity.
  //
  // 2026-08-30.15: the Workday deep unlock. The fetcher pages in 4-concurrent
  // chunks and honors per-board pages overrides; instead of hand-picking
  // giants, a measured sweep probed all 3,698 carried tenants' advertised
  // totals and widened every board past its window — 305 overrides in all
  // (Dollar Tree 24,251 advertised vs the 500 default window; CVS Health
  // 19,192 vs 678 stored; O'Reilly 18,283). Roughly 226k postings lived past
  // the old cap. This fills the 1.2M governor: the next inventory beyond it
  // waits on the 1.5M disk step. Overrides cap at 250 pages — beyond 5,000
  // postings/pass the offset rotation still wraps, and the shed system
  // remains the governor of wall-time.
  //
  // 2026-08-30.16: the search-upgrade round, measured end to end. The
  // snapshot harness's very first battery convicted three defects: the
  // routed path's bare 7s deadline let a four-token exclusion query burn
  // 9.4s (now shape-sized: 2.5s for >=3 tokens, 7s kept for the abbreviation
  // shape it was built for); the zero-result rescue ladder paid a cold embed
  // for pages two tiers had already proven empty (it declines now — single-
  // token only, the reviewer's narrowing); and exclusion searches served no
  // figure at all (they publish a labelled totalBeforeExclusions ceiling,
  // rendered in all nine locales). Agency disclosure ships the transparency
  // answer to the charter change: 139 boards tagged (the first draft tagged
  // 226 — "talent"/"workforce" were catching employers' own in-house
  // portals), a badge, an opt-in excludeAgencies filter, and migration
  // 20260831120000 whose malformed-patch guard is a spelling whitelist,
  // because a bad string throws before COALESCE can help. +285 ADP boards
  // named from their employers' own prose rode along.
  //
  // 2026-08-30.17: sources.ts is UNCHANGED (the hash below still pins the
  // .16 catalog); the bump is for the shared modules. Two search upgrades,
  // both measured before and after. (1) excludeAgencies shipped deliberately
  // unbound and it cost ranked retrieval to everyone who used it; migration
  // 20260901090000 binds it in search_jobs and count_jobs_capped, adds
  // p.agency to the ranked projection so the badge finally renders on ranked
  // results, re-issues fuzzy_title_search in lockstep, and re-grants from the
  // catalog — DROP discards grants, and a guard caught that before it became
  // a total search outage. (2) rerankWindow scored only the title, so a query
  // naming an employer tied that employer's own jobs with unrelated
  // description matches at zero; company match is now a tiebreak BELOW title
  // score, which lifts the real jobs without touching occupation searches.
  //
  // 2026-08-30.18: sources.ts UNCHANGED; the bump is search-routing.ts. The
  // related segment was serving benefits boilerplate as job matches — three
  // of the top ten for q="Costco" were a plumbing dispatcher, a CNC machinist
  // and a project manager whose descriptions mention the brand only as a perk
  // ("Costco Membership Reimbursement"), while the one genuinely related row
  // ("regular travel to Costco Wholesale stores") sat among them. The rule
  // reads ts_headline's marked snippet and scopes to the LINE the match sits
  // on, because perks are written one per line and a character window bleeds
  // into the next section.
  //
  // It also corrects .17's employer ordering, which was a tiebreak that could
  // never fire: scoreTitle penalises length, so two irrelevant rows are almost
  // never exactly equal (measured: "Dispatcher" 0, "Brand Ambassador" -15.2)
  // and any key below it is unreachable. Ordering is by relevance CLASS now —
  // title match, then the employer's own job, then no signal, then
  // perks-only — and rows with a title match are untouched, which is what
  // keeps occupation searches at the precision they already had.
  //
  // 2026-08-30.19: sources.ts UNCHANGED; the bump answers a heartbeat alert.
  // The load shedder had been holding the hot phase at level 1 continuously —
  // hot EMA 46.5s against a 40s line, cold 25.7s against the same line — so
  // one phase shed forever and the other never did. Permanent L1 halves the
  // hot slice, concurrency, the deep lane and the bootstrap lane, and the
  // cold tail fell to a 1,595-minute wrap against a 1,392 SLA, taking the
  // published freshness claim false with it and dropping ground-truth
  // accuracy to 96.8%.
  //
  // Nothing was distressed. Hot slices became expensive BY DESIGN when 305
  // giants were given wider fetch windows the day before, and the shed read
  // that deliberate work as an emergency while pages served in 0.4s. The
  // thresholds are per-phase multiples of each phase's own healthy cost now,
  // both still far below the 219s the real 2026-08-30 incident measured.
  //
  // 2026-08-30.20: UKG Pro Recruiting lands as the 19th source. sources.ts
  // changed only in its type union — no boards ride this bump; the census
  // sweep runs separately and its tranche will force the next one.
  //
  // The token is compound (pod~tenant~guid) because none of the three parts
  // is derivable from the others: UKG runs several recruiting pods and a
  // tenant lives on exactly one, and a fabricated board GUID against a real
  // tenant answers 404 — established by probing rather than assumed. The
  // crawled URL carries all three, so a discovered board is fetchable with
  // nothing left to resolve.
  //
  // Verified live 2026-09-01 before any code was written: an unauthenticated
  // POST returns { opportunities[], totalCount } with real ISO dates. The
  // list withholds the JD and the pay, both of which sit on the detail page
  // (4,794 chars and structured compensation on the probed posting), so the
  // summary is deliberately not stored and ukg joins DETAIL_DESC_SOURCES at
  // the tail. Names come from the employer's own logo alt text — no payload
  // on this vendor carries a company name — and an unnamed board stays out.
  //
  // 2026-08-30.21: UKG's first tranche — 1,291 boards, ~74k postings visible,
  // from 2,171 census tokens verified at a 62% live rate. These are larger
  // boards than the vendor's two probe samples suggested (59 postings each on
  // average, against Sub-Zero's 98 and AAM's 30), and 9 carry the agency
  // disclosure flag.
  //
  // Every board over 100 postings was description-screened, and the first
  // screening run is worth recording: it held ALL 193 as unreadable because
  // the sampler called a helper the script does not import, throwing a
  // ReferenceError into its own catch and returning nothing for every board.
  // That is the thin-sample rule working — a screen that cannot read must
  // never issue a clean bill — and it is the reason 1,291 unscreened boards
  // did not merge. Re-run on real detail text: 192 cleared, one restaurant
  // chain excluded for posting a single title 124 times.
  //
  // 2026-08-30.22: status stopped answering a bare 500 while the board was
  // healthy. It gathers ~30 reads under one try, so anything that throws took
  // the whole answer and the generic catch replaced the reason with a fixed
  // string — leaving the one endpoint built for diagnosis undiagnosable, and
  // failing at "did my deploy land?" while the site served 819,374 openings.
  // The deploy identity is a constant in the bundle, so it answers first and
  // separately; a failure below degrades to that skeleton plus the reason, at
  // 200. Users were never affected — the homepage already treated the stat as
  // optional — but Lovable's overlay reported it as a blank screen.
  //
  // sources.ts changed twice over. Catalog names now decode NUMERIC entities
  // in both spellings: the decoder handled decimal (&#39;) and UKG emits hex,
  // so 52 names carried literal "Rudy&#x27;s" onto employer cards. Decoding
  // also exposed four entries that were never names at all — welcome prose
  // scraped as an employer ("include a resume—but it's not required") — which
  // are dropped, and three more where the real employer was buried in front of
  // the prose and is now recovered.
  //
  // 2026-08-30.23: a six-lens bug sweep, 29 findings, 13 surviving adversarial
  // refutation. sources.ts is UNCHANGED. Four fixed here, and three of the four
  // were mine from the previous two days:
  //
  //  * The agency opt-out leaked through both fuzzy rescue tiers. Binding it
  //    into search_jobs put it in RPC_BOUND_FILTERS, which switched OFF the
  //    blind-set gate that had been routing such requests through the one
  //    binder — so a rescue page served exactly the rows the caller asked to
  //    hide, with no agency column for the badge or filterViolations to catch
  //    it. fuzzy now takes the parameter and projects the column.
  //  * The per-company cap ran after the new relevance classes and swallowed
  //    class 1, whose rows are all the same employer by construction — so the
  //    employer fix surfaced two jobs and buried the rest under noise.
  //  * The company lander read a WITHDRAWN count through `?? 0` and printed
  //    the definitive "not hiring" on the page that ranks for "is X hiring?".
  //  * The reverted location fix (see 20260901200000) is restored in the same
  //    migration.
  //
  // .24 — a dropped résumé RETRIEVES instead of re-sorting the loaded window.
  //  * fitRanking only ever re-ordered the postings already on the page, and on
  //    the default browse those are the newest 60 of 814,859 — chosen by
  //    recency, connected to nobody's career. The board reshuffled irrelevant
  //    rows and captioned them as a fit ranking. It now reads the role out of
  //    the CV (new fit-terms action) and searches for it, so the scores rank a
  //    candidate set worth ranking: mean fit 1.4-4.5 -> 11.6-17.1 across four
  //    careers, and an accountant went from 20/20 rows scoring zero to none.
  //
  // .25 — the shed signal is written on the AWAITED path.
  //  * `slice_stats` is not instrumentation: shedSignal READS it, and a row
  //    untouched for 30 min returns `stale`, flooring the whole fleet at L1
  //    (cold slice 80 -> 48, concurrency 8 -> 5, deep 8 -> 4, bootstrap
  //    25 -> 10, hot 10 -> 5). Its only writer sat inside waitUntil — after
  //    the response, where the isolate may be reclaimed first — so a completed
  //    slice could fail to record that it completed, and the throttle could
  //    never lift itself.
  //  * Measured live on .24: the row froze at 11:47:35Z for 2h+ while the
  //    fleet ran at L1 throughout (`drained: 10` and a cold cursor advancing
  //    by exactly 48 are that level's fingerprints) and freshness p50 hit
  //    1312 min against a 480 bound. Every write that landed in that window
  //    was an early awaited one; the deferred one never was.
  //  * Bounded by a 5s race so the rotation can never wedge on its own
  //    bookkeeping, and a DYING slice still records nothing and still sheds —
  //    that survivor-bias protection is deliberately untouched.
  //  * NOT a lever change. At L1 effBootstrapPerSlice is a hardcoded 10 rather
  //    than a fraction of BOOTSTRAP_PER_SLICE, so raising that constant moves
  //    nothing while L1 holds; and the bootstrap drain is optimistic, so a
  //    faster drain under dying slices burns boards without filling them.
  //
  // .26 — liveness and timing are SPLIT across two writers.
  //  * .25 awaited the terminal write and was measurably not enough: post-
  //    deploy, slice_stats stayed frozen at 2089 while the cold cursor kept
  //    advancing 48 at a time. The slices were not losing the write — they
  //    were dying before reaching it, in the TAIL (cursor write, pass-end
  //    facets, dormancy prune, maintenance kicks).
  //  * So the fetch phase stamps its own pulse the moment the last board is
  //    in (stampSliceWork), and recordSliceStats keeps the whole-slice EMA at
  //    the terminal return where its own guard requires it to cover tail work.
  //  * This corrects a mis-aimed throttle: a stale row shed FETCH capacity
  //    (cold 80 -> 48, concurrency 8 -> 5) in response to a TAIL failure, and
  //    cutting the fetch cannot repair the tail — which is why L1 held for
  //    2.5h while freshness climbed at 1.18x wall clock. Measured: 12 slices
  //    started, 0 recorded, over 37 min, with a 41.2h cold cycle and a 22.6h
  //    median proving the fetching itself was landing all along.
  //  * Dying MID-FETCH still touches neither writer, still goes stale, still
  //    sheds — the survivor-bias protection is intact. `works` minus `slices`
  //    is the tail-death rate, previously unobservable.
  //  * Fetch cost is collected under its own key (workHotEmaMs/workColdEmaMs),
  //    never the whole-slice EMAs, because the L1/L2 thresholds are calibrated
  //    against the whole slice. No lever reads it yet — it is there so the next
  //    calibration has data instead of an estimate.
  //
  // .27 — a visit is bounded by POSTINGS, not pages.
  //  * Every paginated fetcher accumulated a whole board into one array before
  //    returning, so per-board memory was O(board), not O(page). Harmless until
  //    the 2026-08-31 `pages` overrides made 315 boards deep-pageable and 77 of
  //    them able to pull 2,000+ postings in a single visit — 20,800 for an
  //    iCIMS giant, 13,000 for Oracle, 5,000 for Workday.
  //  * Measured: slices died INSIDE the fetch loop on WORKER_RESOURCE_LIMIT,
  //    having advanced the cursor and drained the bootstrap queue optimistically
  //    on the way in, so they never reached stampSliceWork. The fleet read its
  //    own row as stale and floored itself at L1 — and could not recover there,
  //    because every shed lever cuts the NUMBER of boards in a slice and none
  //    cuts the SIZE of one. The cold tail fell 3,765 min behind a 1,392 SLA.
  //  * 2,000 is Oracle's own long-tolerated default (20 x 100), so nothing that
  //    was already safe changes. The capped boards RESUME: the break leaves
  //    `exhausted` false, so nextOffset = startOffset + all.length, which the
  //    deep cursor already persists. Coverage is identical, spread over more
  //    visits instead of one that dies.
  //  * UKG, ADP, iCIMS and USAJOBS are deliberately NOT capped — they carry no
  //    offset, so a cap would truncate a board rather than defer it. iCIMS is
  //    the one that most needs offset support next.
  //
  // .28 — the bootstrap queue is taken, appended and stamped SERVER-SIDE.
  //  * Every slice loaded the queue's ENTIRE JSON array from one meta row,
  //    took a few tokens off the front, and wrote the entire remainder back.
  //    After a deploy's version-change re-append that array held 8,453 tokens
  //    — ~500KB parsed and re-serialised per slice, in the same invocation
  //    fetching up to eighty feeds. Measured 2026-09-03: once .27 had capped
  //    the giants, twelve slices completed in the window before that
  //    re-append and none after; `works` froze while the cursor advanced.
  //  * bootstrap_queue_take/append/stamp (migration 20260903150000) do the
  //    same three things inside one row lock and return only what was asked
  //    for. Semantics copied, not improved: take() removes the first n whether
  //    or not they are in the slice and returns the ones that are not;
  //    lastSlice.selected is stamped AFTER resolution so a token resolving to
  //    no board stays visible. Status still reads pending as the array length.
  //    Validated in pglite before shipping: dedupe, back-append, order, version
  //    stamping, and service_role-only execution.
  //  * The legacy in-process path is kept, wrapped in `if (!bootstrapViaRpc)`,
  //    and runs byte-for-byte when the RPCs return PGRST202 — so the function
  //    may deploy ahead of its migration without changing behaviour.
  //  * iCIMS now RESUMES via startOffset/nextOffset (the dispatcher already
  //    persisted nextOffset for any vendor), so it is capped at
  //    MAX_POSTINGS_PER_VISIT like Workday and Oracle. It held the single
  //    largest per-visit fetch on the board — 20,800 postings — and was the one
  //    giant .27 could not touch.
  //
  // .29 — two levers for the thing no lever measured.
  //  * SLICE_POSTING_BUDGET 12,000: the slice stops STARTING fetches once it
  //    has accumulated that many postings. Unstarted boards skip this pass —
  //    one rotation stale, exactly what a death already cost them — and the
  //    slice COMPLETES: stats record, L0 holds, and budgetHit/budgetFetched/
  //    budgetSkipped ride on slice_stats. Every shed lever cut how MANY boards
  //    a slice took and .27 cut how big one VISIT could be; nothing bounded the
  //    sum, and the sum is what died (~10,300 from base giants + 16,000 from the
  //    deep lane in one invocation, measured 2026-09-03).
  //  * The deep lane moves LAST in the slice so the budget protects the
  //    cursor-bearing rotation before the lane's fill rate — the .21 trade,
  //    made deliberately this time.
  //  * DEEP_PER_SLICE 8 -> 2 (L1 4 -> 1), DERIVED from DEEP_VOLUME_PER_SLICE
  //    4,000 / MAX_POSTINGS_PER_VISIT and pinned as arithmetic: every deep
  //    board is exactly 2,000 postings now, so 8 of them was 16,000 — 61% of a
  //    cold slice — which is why the per-board cap redistributed the volume
  //    instead of bounding it.
  //  * Deep-lane ENTRY is deliberately unchanged. Gating capped boards out
  //    would drop their nextOffset and turn .27's cap into a truncation; the
  //    lane is the only thing that resumes them.
  //  * .28's queue RPCs stay: correct engineering, refuted as the killer
  //    (slices died with the RPC path provably live).
  //
  // .30 — a founder's résumé searched the board for "go-to-market".
  //  * Reported as "the drop didn't work". The drop was verified healthy end to
  //    end in a real browser with an engineer's CV; the query it BUILT was the
  //    bug. fit-terms returned go-to-market as the FIRST term for every résumé
  //    that mentioned it — ahead of the real title on the control — and as the
  //    ONLY term for a Founder & CEO or a Chief of Staff. The client searches
  //    terms[0], so the board ran a strategy phrase and fit-ranked garbage.
  //  * Three causes, each pinned behaviourally (the scanner is imported and
  //    run, not grepped): "gtm"/"go-to-market" mis-filed as titles in the sales
  //    list; uncapped repetition (three bullets, 25) beating one headline (24);
  //    and no executive titles in the vocabulary at all. The dictionary is
  //    frozen at v9 and feeds the classifier, so it is untouched — the deny-set
  //    and the GENERAL_TITLES supplement live in fit-score.ts, where the
  //    dictionary becomes search queries. Repetition is capped at two mentions
  //    and the headline outranks the body outright.
  //
  // .31 — "60 postings could not be scored just now." (supersedes the
  //   undeployed .30, which it includes)
  //  * The same reader's drop, traced with a fetch hook in a real browser:
  //    parse 200, fit-terms 200 with the right role, search 200 — then
  //    fit-batch 546 WORKER_RESOURCE_LIMIT. Against the API at the client's
  //    batch of sixty: two of four calls died; at twenty, two of two lived in
  //    ~1.7s. The scorer shares the job-board worker pool with the ingest.
  //  * fit-batch now takes twenty ids per call on both sides (the server cap
  //    protects against an old bundle) and cuts each description to 20,000
  //    chars before the dictionary walk.
  //  * Ranking is enabled AFTER retrieval sets the query. Enabled first, the
  //    effect scored the default page's sixty description-less rows (sixty
  //    nulls) before the real query loaded — a wasted call against a
  //    function that dies under load.
  //
  // .32 — the slice budget counts IN-FLIGHT volume.
  //  * The .29 budget compared only what had LANDED. With concurrency 8 and a
  //    2,000-per-visit cap, up to 16,000 more postings could already be held
  //    past the check. Measured 2026-09-03: three chain deaths in one hour on
  //    WORKER_RESOURCE_LIMIT, budgetHit=false every time, the last completed
  //    slice at 10,402 — "under budget" on paper, up to 26,000 in memory.
  //  * Each started board now reserves MAX_POSTINGS_PER_VISIT until it
  //    returns (released in a finally). The constant did not change; what it
  //    counts did — the rule from .21, applied to the lever that replaced it.
  //
  // .33 — six upgrades in one day, each pinned to its measurement
  //   (the-scorer-in-its-own-isolate.test.ts).
  //  * descCoverage per vendor in status from a new desc_coverage rollup
  //    (migration 20260903210000), and the desc sweep fills the NEWEST
  //    postings first across vendors — the default browse was 0-30% scoreable.
  //  * lastUpsertError rides slice_stats; chainKick exposes `at`.
  //  * Location aliases lifted to _shared/location-terms.ts, behaviour here
  //    unchanged, so /v1's default engine can mean the same place.
  //  * fit-terms/fit-batch kept for older bundles; the scorer now lives in
  //    job-fit, its own isolate, which the site and MCP call.
  //
  // .34 — the .32 reservation emptied cold slices (a-reservation-that-emptied-
  //   the-queue.test.ts). Measured 20:19Z: a cold slice fetched 178 postings
  //   and deferred 111 boards, cursor already past them. Reserve is now per
  //   board (500 cold, the cap for hot-phase and deep boards), and when the
  //   reservation is what fills the budget the worker retires and hands the
  //   board back instead of dropping it. Deferral happens only on LANDED
  //   postings.
  //
  // .35 — where a chain dies is a number (where-a-chain-dies-is-a-number.test.ts).
  //   Three 546 deaths sat at hops 6/7/6 while chains reach hop 9, the last
  //   after a small cold slice. Both slice_stats writers now stamp hop, heapMb
  //   and rssMb so isolate accumulation can be read instead of inferred.
  //
  // .36 — five review findings on .33/.34, each confirmed by three refuters
  //   (a-deferred-board-is-not-a-failed-one.test.ts): budget-deferred boards
  //   no longer count as fetch failures; betterDate keys on the row's vendor;
  //   capped-visit vendors and page-overridden giants reserve the cap in cold
  //   slices; the desc sweep walks a first_seen cursor so permanently failing
  //   rows stop walling off the backlog; locationSplit and exactWordMatch
  //   pages say ranked: true.
  //   Also .36: JazzHR joins as vendor #20 (vendors/jazzhr.ts; 43 verified
  //   boards enter sources.ts, so the bump is load-bearing for the bootstrap lane).
  //
  // .37 — .36's heap stamp took the rotation down
  //   (a-statistic-nobody-reads-took-the-rotation-down.test.ts). Deno.memoryUsage
  //   does not exist in this runtime, so both slice_stats writers threw while
  //   building their payload, inside their own swallow-everything catch. The
  //   row froze at the deploy instant; 30 minutes later shedSignal called it
  //   stale and pinned the fleet at L1 for three hours. The probe is total now,
  //   its fields are spread not called, and a failed stamp reaches status.
  //
  // .38 — a page that cannot be scored is not a personalised page
  //   (a-page-that-could-never-be-scored.test.ts). hasDescription narrows to
  //   rows the scorer can actually read, for the no-query résumé browse whose
  //   newest rows are 5% scoreable; unbound by any RPC on purpose, and
  //   disclosed as describedOnly.
  //
  // .39 — four confirmed by the 47-agent sweep
  //   (four-ways-to-lose-a-board.test.ts): the free-text or() is quoted, so a
  //   title with a comma or bracket stops returning 500; a budget-retired
  //   fetch worker yields instead of exiting, so cold-slice concurrency stops
  //   ratcheting to 1; Oracle and iCIMS report windowed on a resumed read, so
  //   a wrap visit cannot absence-prune a giant employer; and the exact-word
  //   rescue tier no longer claims `ranked: true`.
  //
  // .40 — measure the death instead of guessing at it
  //   (where-the-slice-stopped-saying-anything.test.ts). Breadcrumbs bracket
  //   the fetch loop and overwrite one row as the slice proceeds, so a slice
  //   that dies still says how far it got and what it was holding. No lever
  //   reads them.
  //
  // .41 — the budget counted postings; the isolate runs out of bytes
  //   (the-budget-counted-the-wrong-thing.test.ts). Measured with .40's
  //   breadcrumbs: heap tracks boards processed, not postings, and the slice
  //   that died at 200MB had spent 4.5% of its posting budget. A slice now
  //   stops taking new boards at 150MB and finishes cleanly instead of dying.
  //
  // .42 — the heap theory was wrong; the slice had no clock
  //   (a-slice-with-no-clock.test.ts). On .41 slices kept dying at heap 70 and
  //   132, below the bound, which never fired. Every slice that ever wrote its
  //   stamp finished inside 128s; the death ran 158.3s. A slice now stops
  //   taking new boards at 90s, which lands it around 115s with the stamps and
  //   the chain kick still to come.
  //
  // .43 — two theories, two deploys, both wrong; bound what survives instead
  //   (a-slice-with-no-clock.test.ts). .42 caught a slice dying at 24 boards,
  //   12.3s elapsed and 155MB — too fast for the wall budget, and lower than
  //   the 200MB others survived, so neither duration nor a fixed heap ceiling
  //   explains it. A slice is capped at 24 boards, the size the breadcrumbs
  //   show it reliably reaches, and the cause stays under measurement at
  //   8-board resolution.
  //
  // .44 — bisect: cap 8. On .43 a slice died at 16 boards / 9.2s / 132MB, and
  //   no trace in four versions has ever shown a loop-done mark, so the loop
  //   never ends and the death is inside a board's own work. Halving twice is
  //   an experiment that reads either way.
  //
  // .45 — a hyphen between words is punctuation, not syntax
  //   (every-job-must-be-findable.test.ts). A findability probe over 40 real
  //   postings found 5 unreachable by their own title; 4 of the 5 contained
  //   " - ". Removing the hyphen moved the posting from absent to rank 1.
  //
  // .46 — the legacy fit-batch copy passes min_years too, so a reader on an
  //   old tab gets the same seniority demotion as everyone else.
  //
  // .47 — the slice budget rides the chain and ramps
  //   (a-cap-that-finds-its-own-ceiling.test.ts). 8 boards saved the chain and
  //   then became the bottleneck: 5,500 slices per pass is 18-30 hours against
  //   an 8-hour promise, and freshness climbed 863 -> 997 while the rotation
  //   was healthy. Each completing hop hands the next a bigger budget; a hop
  //   that dies hands on nothing and the cron restarts at the floor.
  //
  // .48 — the alias table reads both ways
  //   (the-table-was-only-ever-read-one-way.test.ts). "rn" always found
  //   "registered nurse"; spelling it out never found a title that says RN.
  //   The reverse index is derived from the same table at module load, so the
  //   two directions cannot drift.
  //
  // .49 — the ramp measured the threshold: 16 lives, 24 dies. The ceiling is
  //   the last value observed to survive, because a ceiling above it leaves
  //   the ramp oscillating into a death that costs the chain and a cron wait.
  //
  // .50 — the cursor must not advance past a board nobody read
  //   (a-cursor-that-outran-the-read.test.ts). The board budget stopped the
  //   loop after N boards while the cold cursor still advanced by the full
  //   composed slice: measured over ten minutes, the cursor passed 1,040
  //   boards while at most ~336 could have been fetched. Every lane is now
  //   sized to fit the budget before the slice is composed.
  //
  // .51 — ~105KB of heap per posting held, measured (the-isolate-was-killed-
  //   by-one-board.test.ts). A slice died at 8 boards / 2,002 postings /
  //   206MB: one board returned the whole per-visit cap. MAX_POSTINGS_PER_VISIT
  //   2000 -> 600 caps a single board near 63MB; it resumes via nextOffset
  //   rather than being truncated.
  //
  // .52 — the posting budget set from the measurement so it can bind (1,400
  //   postings ~= 144MB at ~105KB each, against 12,000 = 1.23GB that never
  //   fired), reserves and concurrency moved with it, and the HOT slice
  //   bounded by budget/cap — .50 fixed the cursor-outran-the-read defect on
  //   the cold lane only, and hot boards are the giants.
  //
  // .53 — the loop was never exiting (a-wait-for-something-that-cannot-happen
  //   .test.ts). The .39 yield waits for an in-flight board to lower the
  //   reservation, but with nothing in flight the condition can never clear,
  //   so workers spun until the platform killed the isolate. That is why
  //   loop-done had never appeared in ANY trace and why six memory fixes
  //   changed nothing.
  //
  // .54 — instrumentation only. .53 fixed a real spin and loop-done still
  //   never appeared, so the death is inside a board's own DB work: 760 lines
  //   run between the fetch mark and the loop exit. Marks now bracket each
  //   board (board-fetched / board-stored) to name which board and which half.
  //
  // .55 — the ceiling of 16 was measured on broken code (the memory blowout
  //   and the never-ending yield were both live), and it throttles a cold
  //   slice to ~9 boards: 4,889 slices a pass, freshness 403 -> 2,291. The
  //   ramp re-finds the real limit; the posting budget is the true bound.
  //
  // .56 — stop shrinking the slice; correct the cursor instead. A
  //   memory-bounded slice always fetches fewer boards than it composes, so
  //   the honest place to fix that is the cursor: full-sized lanes, the
  //   posting budget stops the loop, and the post-loop write advances by the
  //   boards actually attempted.
  //
  // .57 — the live heap contradicts the model that set the budget: 41MB at
  //   board 35, where 105KB-a-posting predicts ~144MB for a full slice. That
  //   first sample was an outlier board. 1,400 postings stops a slice at ~18
  //   boards = 40 hours a pass; 4,000 is still inside the ceiling at the
  //   observed cost, and heap rides every breadcrumb to check it.
  //
  // .58 — REVERT of the slice-sizing work to the .34 values, on the product
  //   owner's call. Freshness went 403 -> 2,366 minutes across a day in which
  //   the rotation became steadily more CORRECT and steadily slower. Every
  //   correctness fix is kept; only the sizing goes back.
  //
  // .59 — memory scales with CONCURRENCY, not slice size. On .58 a full slice
  //   held 2,429 postings across 8 workers at 214MB and died before stamping.
  //   Halving the workers halves the peak and keeps all 80 boards; it costs
  //   wall time per slice and buys a slice that stamps and chains.
  //
  // .60 — concurrency back to 8. Halving it did not halve peak heap (213MB at
  //   board 34 with four workers vs 214MB at board 82 with eight) and cut
  //   throughput from 1,800 boards an hour to 640. The per-worker model was
  //   wrong; this restores the best throughput measured today.
  //
  // .61 — a batch that went dark now says so in the row itself. `windowed`
  //   only catches a TRUNCATED fetch, so a feed that answers 200 with a valid
  //   but nearly empty list is not windowed: every stored posting for that
  //   board vanished in one pass and was ledgered as an employer takedown — a
  //   collection failure recorded as 400 fills, indistinguishable at read time
  //   from 400 real ones. Each closure row now carries its batch (suspect,
  //   batch_removed, batch_live_before) so the cumulative-incidence estimator
  //   can exclude a doubted cohort, and job_board_exits stamps the employer's
  //   own posted_at so a censored observation starts from the employer's date
  //   rather than our first sighting. Rows are still INSERTED, never dropped:
  //   the closure log is the one asset nobody can re-derive.
  //
  // .62 — the slice is now sized from a measurement of the isolate rather
  //   than a guess: heapMb ~= 0.146 x postings_fetched - 10, fitted from five
  //   sampled slices, so the ~256MB ceiling lands near 1,800 postings and the
  //   old 12,000 budget could never bind.
  //   Merged with the collection pass the other branch had numbered .61: the
  //   rotation stopped discarding what it had already computed (field-change
  //   history, lifecycle facets on closures and exits, an append-only board
  //   state, click/search attribution, region_code) and every exit row now
  //   carries origin_basis, so a stored duration says which clock produced it
  //   instead of coalescing the employer's date with our first sighting. One
  //   version line covers both: .61 never shipped on its own.
  //
  // .63 — the response body is bounded before it is read, and the chunked
  //   pagers stopped abandoning the pages they never read: `discardRest`
  //   cancels the tail of a chunk, which is what the 0.146MB-a-posting fit was
  //   actually measuring. Heap p50 176MB -> 36MB.
  //
  // .64 — two things the .63 fixes made possible, and one they made necessary.
  //   (a) checkLive answers THREE states. Its board-membership fallback — the
  //   path fifteen of the twenty vendors take — read `ids.has(externalId)` and
  //   never looked at `r.windowed`, so a posting displaced past a vendor's page
  //   cap was reported to the user as "{{company}} took this one down", stamped
  //   missing_since, and deleted with no closure row. That is a false claim
  //   about a NAMED employer and a hole in the one log that cannot be
  //   re-derived; ~4,348 of 44,542 boards sit on capped fetchers, and 7 of 8
  //   sampled such "closures" were measured still live on 2026-07-21. Absent
  //   from a WINDOWED fetch is now null, which the verify action already treats
  //   as keep-showing, and a guard states the rule for the CLASS: no path may
  //   turn absence into a closure without proving the fetch was exhaustive.
  //   (b) SLICE_POSTING_BUDGET 1,200 -> 2,600 and CONCURRENCY 4 -> 5. The
  //   budget was sized against the leaked-heap coefficient and was the ONLY one
  //   of four bounds firing on the live .63 slice (1,216/1,200, against heap
  //   35/150, wall 51s/120s, boards 24/80). Not the 4,000/8 first proposed: the
  //   byte budget pays for 128MB / (4MB x 6x parse) = 5.33 workers, so six is
  //   already over and eight is 192MB against a 128MB allotment; and at five
  //   workers 2,600 postings is 87s of loop, ~107s with a straggler, inside the
  //   128s every surviving slice has finished in. Expect ~2x, not 3.4x.
  //
  // .66 — the closure fix's own review, and the two fixes that were stranded
  //   outside the tree.
  //   (a) A LAP MAY NOT CERTIFY ITSELF. Every paginated fetcher wraps on
  //   `exhausted || advanced >= feedTotal`, and .65 tested the lap's coverage
  //   against that same feedTotal — numerator and denominator moving together,
  //   so any understated total proved a complete pass over a feed still being
  //   served. The fetchers now report `feedEnded` (a short or empty page: the
  //   feed itself ending) and `endOffset`, the total is PINNED at lap open, and
  //   the tail tolerance is absolute (LAP_TAIL_SLACK) rather than 10% of a
  //   16,000-posting board.
  //   (b) A VISIT THAT CANNOT STAMP NOW DISARMS THE LAP. lapMark 0 suppressed
  //   stamping but left `rec.s` crediting the window, so the one lap straddling
  //   the lap_epoch migration would have written missing_since over every row it
  //   served beforehand — out of the serving fence, on the largest boards, for
  //   up to a lap.
  //   (c) Laps are keyed source:token (139 catalog tokens carry two vendors, and
  //   six pair a windowed rippling board with a non-windowed twin that was
  //   deleting its lap), epochs are monotonic in time rather than a counter that
  //   restarts at 1, and a board read whole in one visit no longer opens a lap
  //   it can never close while rewriting its whole row set every visit.
  //   (d) Light mode admits on the TOKEN's whole catalog, not its first match:
  //   isLight is token-keyed, so enrolling greenhouse `antenna` turned the
  //   WORKABLE `antenna` light too. Plus fix C, so the descriptions a refused
  //   board defers have a lane that fills them.
  //   .73: the employer's own place, out of bytes the detail sweeps already
  //   downloaded — fetchVendorDetail's Workday branch reads the CXS country,
  //   display location and site count through workdayDetailPlace, and both
  //   sweeps write them through one placeWrite rule (country replaces, location
  //   fills a placeholder only, subdivision refused for a one-of-N site). Two
  //   mis-parses fixed alongside it: a country read out of an organisation name
  //   and a region read out of the leftmost of several states.
  //   .76: review corrections to .75 — the employer route now date-sorts and
  //   publishes sortScope matchSet/company, newestTextSort's EMPLOYER and SYMBOL
  //   stand-downs read a classification computed from the query rather than from
  //   a routeDecision that is BROWSE under any filter, the dated keyset walk
  //   crosses the seam into the undated tail instead of reporting the end, the
  //   grouping top-up anchors in the column the order walks, the two-bucket page
  //   discloses its grouping, and filterCoverage carries the stamp of the pass
  //   that counted it (no stamp, no percentage).
  //   .77: index.ts + filters.ts; sources.ts UNCHANGED, so no board waits on the
  //   bootstrap lane and the two catalog pins above are untouched. "States pay"
  //   stopped calling a printed wage silence — the predicate moved from the
  //   annualised figure to the employer's own pay field in the edge builder and,
  //   in the same change, inside the three SQL functions that carry it
  //   (migration 20260927034117), because a count bound to one column under a
  //   page bound to the other is the 2026-07-25 work-mode defect. 33,240
  //   postings board-wide (207,108 with pay text against 173,868 with an annual,
  //   one scan, 2026-09-27T02:07:00Z), and the coverage sentence now reads the
  //   same column the filter tests. The filter-integrity sensor moved with it or
  //   it would have flagged all 33,240 as violations.
  //   DEPLOY ORDER: this bundle first — with public-api and agent-mcp in ONE
  //   publish — then migration 20260927034117. That is the reverse of the usual
  //   order here and cappedCount's stand-down is why it is safe; verify-deploy
  //   5y says which check reads which half and what a failure means.
  //   .79: normalize.ts only; sources.ts UNCHANGED, so no board waits on the
  //   bootstrap lane and the two catalog pins above are untouched. ONE STAMP FOR
  //   ONE BUNDLE: a draft of this change minted .78 and .79 for a single publish,
  //   which contradicts the .73 entry in the constant itself ("a new stamp would
  //   imply a shipped .73 that does not exist") — verify-deploy reads that string
  //   to identify the deployed artifact. Two work-mode reads ship under this one
  //   stamp.
  //   (a) A HEAD OFFICE IS A BUILDING and one vendor arm read that building name
  //   as a work-from-home policy: the Paylocity arm took LocationName over the
  //   City/State in the SAME payload and handed it to the shared work-mode
  //   detector. Census of all 15 tenants in the stratum, 39 of 39 stored rows
  //   re-fetched 2026-09-27: the vendor's structured remote flag is false on
  //   39/39 and 36 carry a real City/State that ingest discarded. After the fix,
  //   measured through the real function: 34 rows gain a place, the mode goes 39
  //   remote -> 35 NULL + 4 remote (one of those four states remote in its own
  //   title), country is unchanged on all 39 and region_code is a GAIN on 34.
  //   The department string is masked for the mode read as well — an employer
  //   naming site labels for the head office names departments the same way, and
  //   that string reached the detector untouched. The residue rule's entity arm
  //   is deliberately UNANCHORED and the docblock now says so: two of the 39
  //   labels put the entity word inside a company name. The shared regex is
  //   deliberately untouched — stripping the token wherever it sits beside a city
  //   was REFUTED, it would delete 114 genuinely-remote rows including every
  //   German one-word posting.
  //   (b) THE EMPLOYER PICKED THE WORK MODE FROM A DROPDOWN and the UKG arm now
  //   reads it: JobLocationType is on every row of the list this lane already
  //   POSTs, present on 33,497 of 33,497 rows in a CENSUS of every UKG board in
  //   JOB_SOURCES (1,291 boards, page 0 each, 2026-09-27), 59.1% carrying a value
  //   and no integer outside 0/1/2/null. Only three values map, through the one
  //   shared vendor-label reader, so an unmapped integer — the vendor's own -1
  //   included — is silence and no default branch can read it as on-site; an
  //   unmapped non-null integer other than that -1 is LOGGED, the way the Workday
  //   classifier logs an unclassified remoteType. The dropdown contradicting the
  //   employer's own words writes NULL rather than the enum, and those words now
  //   include the LABELS THE EMPLOYER GAVE EVERY SITE: 26 census rows were served
  //   on-site under a label carrying an explicit remote word, 0 after the fix.
  //   The head-office phrase is masked out of the place, the category and the
  //   labels and LEFT IN THE TITLE, because unmasked it would have published
  //   remote on 130 rows and deleted the employer's own On-site on 39. The text
  //   answer survives a blank dropdown, which is 501 of the 1,403 text-stated
  //   rows. Zero extra requests on both sides. Reach stated like-with-like and as
  //   a RANGE, because two draws on our own rows the same day disagree: 59.6% of
  //   300 rows sampled down the vendor=ukg slice would gain a stated mode against
  //   45.3% on an independent 143-row draw, so ~15,000-20,000 of the 33,617
  //   no-mode rows. The 65.6% first proposed was a vendor-side page-0 sample
  //   scaled onto our denominator, and the same route run again reproduces it at
  //   65.3% — page 0 is where the enum's coverage is highest.
  //   The 2.1% -> ~45% jump inside one vendor is disclosed rather than left to
  //   look like a default: jobsPage.workModeProvenance, nine locales, at every
  //   surface that prints a posting's own mode — card, detail panel, compare
  //   drawer and the baked posting page. The coverage PERCENTAGE stays dark for
  //   one catalogue lap, because its stamp is written only when the pass
  //   completes and the client withholds a figure with no stamp.
  //   DEPLOY ORDER: migration 20260927113742 with or AFTER this bundle, NEVER
  //   before it. The old bundle re-derives remote from the site label on the next
  //   visit and the corrections path writes non-null values freely, so a
  //   migration that lands first is silently reverted board by board. The
  //   migration is an accelerator, not a prerequisite: the corrections path's
  //   remote-boolean branch re-writes the re-normalised work mode WITH its nulls
  //   whenever the boolean moves, so the bundle alone clears the 35 a lap at a
  //   time. What the migration buys is immediacy plus the rows no lap reaches.
  //   .78: _shared/salary-extract.ts + SALARY_PARSE_VERSION 7->8; index.ts
  //   otherwise unchanged from .77 and sources.ts UNCHANGED, so the two catalog
  //   pins above are untouched and no board waits on the bootstrap lane. A
  //   three-decimal HOURLY rate was being read as a thousands group: P_MONEY's
  //   first alternative matches "23.170" as 23,170, the unlabeled-annual branch
  //   fired at multiplier 1, and Saskatchewan Health Authority's $23.17/hour pay
  //   band was stored as a $23,170 ANNUAL salary — below SK minimum wage for
  //   full-time work. The tenant's own CX API says "RequisitionType": "Hourly"
  //   beside "Salary or Pay Band: Pay Band 12 $23.170 to $24.840 (3 step
  //   range)". Measured live 2026-09-26 over 176,575 rows — complete coverage of
  //   the 12k-120k band for all 20 vendors, where a misread rate necessarily
  //   lands, plus 31,586 rows in 120k-2M where nothing qualifies: 1,404 rows on
  //   FIVE boards and two vendors (oracle HealthCareersInSask.ca 1,294, oracle
  //   DPS 96, workday Scarborough Health Network 11, workday Richmond
  //   University Medical Center 2, oracle Northwell 1), 1,323 holding a wrong
  //   stored annual and 81 storing NULL. salary_rank_usd is GENERATED from
  //   salary_min_annual and is the column the pay floor, ceiling and sort all
  //   compare, so every one of them filtered and sorted at ~half its true pay —
  //   the same column .77 and migration 20260926191137 are about, which is why
  //   this lands after them rather than beside them.
  //   readsDotThreeAsRate re-reads the group as a decimal only when that is the
  //   only plausible reading, and it is conditioned on the posting's LOCALE, not
  //   on the separator — parseMoney's deliberate European reading is untouched
  //   and 385 EUR rows in the same band are unchanged. It also requires: no
  //   comma-grouped figure elsewhere in the string, no stated annual/monthly
  //   basis, every money figure a bare dot-3 group, and no group round to the
  //   hundred — a dot-as-thousands TYPO writes a round annual ("$110.400 TO
  //   $184.000", "$50.000-$100.000"), and without that last test the re-read
  //   fired on 240 measured rows at 2080x. min/max only are rewritten, so
  //   annualisation stays the audited path and the part-time guard still applies.
  //   NO MIGRATION and no deploy-order constraint. SALARY_PARSE_VERSION 7->8
  //   makes the chained backfill-salary sweep re-fill the stored columns on the
  //   next refresh pass; it skips rows already matching the current parse, so it
  //   writes only the ~1,404 corrections.
  //   .80: two halves, one stamp. The vendor-field readers (Personio's
  //   compensation element, the Paylocity/Breezy schema.org node) are described
  //   at the constant itself in index.ts, where their measurements live; the
  //   half that touches this file's other pins is neither of them.
  //   sources.ts is UNCHANGED, so the two catalog pins above are untouched and
  //   no board waits on the bootstrap lane.
  //   The second half is _shared/salary-extract.ts + SALARY_PARSE_VERSION 8->9:
  //   a comma before TWO digits is a decimal point, which is how most of Europe
  //   writes one, and the money pattern read it as a thousands group. Since the
  //   range pattern is two money patterns with a dash between them, the figure
  //   split in half — "€14,61 — €14,61" parsed as a range from 61 down to 14,
  //   which stored NULL when the halves descended (643 of 684 measured rows) and
  //   annualised the WRONG pair when they ascended (41 rows, one of them a
  //   €33k/year Dutch job published at 199,680 with a stated hourly period).
  //   A three-digit tail is genuinely ambiguous and is STILL read as thousands,
  //   so v8's rule above and the European reading are untouched: 1,715 dot-three
  //   rows in the live census, zero changed. Measured 2026-09-27 over 178,591
  //   real stored salary strings — 683 change, 638 NULL to a value, 45 a wrong
  //   value to a right one, zero a value to NULL. NO MIGRATION. The version bump
  //   alone does not re-fill anything: the sweep is kicked from the passDone
  //   branch of runRefresh, so it needs a deploy AND a completed refresh pass.
  //   THE STAMP DOES NOT MOVE FOR THE REVIEW FIXES, and that is the rule rather
  //   than an omission: .80 has not been published, so the review of it is the
  //   same artifact and a second stamp for one publish is what the .79 entry
  //   above was written to stop. The note at the constant in index.ts carries what
  //   changed — the page reader's period labels now all carry a bound (day, week
  //   and month refused, which is the Home Genius weekly-volume node), the version
  //   bump can no longer republish the part-time annual the ingest parse refused,
  //   the demand-weighted detail lane keeps the pay it fetches, a period-only pay
  //   change is logged again, and ~700 first reads of a newly-read vendor field
  //   are not recorded as employer edits.
  // 2026-09-09.81: index.ts only, comments only — 420 comment runs longer than six
  // lines moved to docs/job-board-index-notes.md (483KB of a 1.2MB file; the
  // 4.5MB upload cap counts raw source). Code proven identical line-for-line
  // after comment stripping. sources.ts UNCHANGED (hash below still pins .80).
  // 2026-09-09.84: the light set holds 500 (107 greenhouse boards needed a slot
  // and 50 thrashed), and a lever/ashby board the byte bound refused is re-read
  // a posting at a time through slim-stream.ts. One stamp for the bundle, which
  // also carries the undeployed .82 and .83. sources.ts UNCHANGED.
  // 2026-09-09.85: the anonymous board budget (anon-budget.ts, migration
  // 20261002140000) gates the data-bearing actions per address, plus the
  // uncounted budget-echo action and status.anonBudget. Carries the undeployed
  // .84 (and through it .82/.83). sources.ts UNCHANGED.
  // 2026-09-09.86: the meter's country is looked up from the address (geo-cn.ts
  // over APNIC's China delegations in cn-ranges.ts), because cf-ipcountry never
  // reaches the function on this platform and the .85 country switch was inert.
  // sources.ts UNCHANGED.
  // 2026-09-09.87: the meter sees the caller's network (a /24 or /48, p_net) and
  // a browser's Turnstile board pass (board-pass.ts, the board-pass action,
  // p_pass, and the pass id that meters each pass against passCap), with
  // migration 20261003180000 adding blockedNetworks, requirePass (which also
  // asks unproven declarations, and puts passless tooling headers on one shared
  // row per kind) and the network telemetry; all inert until the owner sets a
  // key, because the harvest is a rotating pool no per-address cap can see.
  // sources.ts UNCHANGED.
  // 2026-09-09.88: anonymous callers cannot steer the ingest or forge the
  // incident record (abuse-guards.ts): the demand lane takes one cold board a
  // slice, twelve an hour, each once a cooldown, and only for a posting the
  // board holds; filter-integrity incidents are one row per field with nothing
  // the caller wrote; company tokens outside the catalogue's alphabet are
  // refused; a list call carries at most 60 rows to anyone without a secret
  // (the public tooling header included); verify takes five ids;
  // verify/report/click/fit-batch have hourly per-address allowances; audit and
  // vendor-health force and searchQuality are maintenance-only; postedAfter is
  // bound as one canonical instant; status, company-suggest and host_sweep
  // cannot be looped into database or outbound work.
  // sources.ts UNCHANGED.
  // 2026-09-09.89: the ingest reads what the employers publish (platform debug
  // sweep 2026-10-04). A Workday visit that resumed mid-feed and saw the
  // tenant's `total: 0` is windowed, not a whole board (read-window.ts; it was
  // deleting live postings and logging them as takedowns), and its lap and
  // stamp carry the offset-0 total; an aged-out id the feed has re-dated
  // walks back in (tombstone.ts; open PR #5's .87, renumbered); USAJOBS reads
  // pages of 100 and resumes; light mode is keyed by board; iCIMS retries an
  // oversize first page smaller; SmartRecruiters visits stop at 250; a broken
  // Rippling page is a window; no prune deletes what its ledger did not
  // record, and verify never deletes; a shared token's boards fail apart;
  // the list never undoes the detail sweep. Migration 20261005100000 marks
  // the Workday mid-feed closures suspect, reversibly.
  // sources.ts UNCHANGED.
  // 2026-09-09.90: the light set and the oversize registry are written back
  // only by a slice that read them, and a slice that could not read the
  // registry writes no freshness-sweep closures (n421). The oversize registry
  // is keyed by board, so a shared token's twin no longer clears it (n422).
  // A greenhouse board enrolled at the byte bound reads its light list in the
  // same visit instead of a rotation later, behind the one start gate (n081,
  // n423); the misaimed cold-cursor decrement is gone (n080). A greenhouse
  // light list over the bound is streamed without its metadata (n424). The
  // deep lane runs ahead of the base rotation, one board a slice out of the
  // bootstrap take, its start mapped from the cold cursor's place (n426).
  // sources.ts UNCHANGED.
  // 2026-09-09.91: wave 2 of the 2026-10-04 sweep (n427-n435). A tombstone
  // dated inside the window lets its id back on a vendor whose stored date
  // never moves; a shared token's boards stamp their own key and the stale
  // lane reads by board (migrations 20261008100000/100100); a state code
  // matches at a boundary on US/CA rows (20261008100200); a filter keeps the
  // route, the pay order never falls to the substring path, a symbol query
  // withholds its count, chips under a text query are withheld, a deep page's
  // floor counts rows; pay figures, OR, quotes, trade terms, the typeahead,
  // ISO country, whole-day ages and the audit's RateLimitError read right;
  // slice_stats.cursorStep records the cursor's two writes.
  // Also in .91 (wave 2 email-ops): newSince, the saved-search digest's
  // discovery window (posted_at OR first_seen after X), RPC-blind, echoed on
  // list and count answers (n306b).
  // sources.ts UNCHANGED.
  // 2026-09-09.92: wave 3 of the platform sweeps (S8 register, 2026-10-08;
  // n437-n447). Workday is asked in en-US (S8-003); a vendor body has a clock
  // (S8-030); Teamtailor reads every page of jobs.rss and a 100-item page
  // proves no absence (S8-002; repair 20261009100300); a replayed lap proof
  // closes nothing it stamped (S8-031); a windowed visit writes aged exits
  // (S8-084); a closure drops its tombstone (S8-085); an empty page inside a
  // lap's total proves nothing and two quick failures keep the cursor
  // (S8-086); USAJOBS stores body, telework, pay period and country (S8-023,
  // S8-083); the stated-pay stand-down is gone (S8-089); the date and pay
  // orders match stemmed titles (S8-027); the cold cursor passes a prefix
  // (S8-087); filler-word employers route and "constructor" is a query
  // (S8-090). Employer display names: 20261009100100; the federal feed's
  // name: 20261009100200.
  // sources.ts UNCHANGED.
  // 2026-09-09.93: wave 4. A search our servers ask not to log writes no
  // search event or miss (the reader proof only), and an AI's search keeps no
  // shown ids; "nurse jobs in Texas" is the location filter and "City, ST"
  // the city in that state (query-place.ts); an employer asked for by name
  // resolves or is named with candidates (company-names.ts); the filter audit
  // calls its own handler in-process; the pass-end tail runs as its own hops
  // with a receipt per step (pass-end.ts, S11-001).
  // sources.ts UNCHANGED.
  // 2026-09-09.95: an Oracle host with no region label. oracleHost(token) in
  // normalize.ts is the one builder the list read, checkLive, the description
  // read and the apply links share; an empty region drops the label
  // (jpmc.fa.oraclecloud.com), any other token builds the byte-identical URL
  // it built before. oracleTenantOf accepts the empty region so the rows are
  // keyed by requisition. sources.ts CHANGED: +JPMorgan Chase, jpmc~~CX_1001
  // (catalogSize 44,520). company-profiles-phase3 reserves .96 since
  // 2026-10-25; .94 is never used, because .95 deploys first. trust/pages
  // rides .95: the country reader (a two-letter region is not a US state
  // where SmartRecruiters places the job abroad; a state code before a closing
  // US is the US; COUNTRY_MAP_VERSION 11), a list visit re-parses stored pay
  // when the country under it moves, NAME_SYNC_VERSION 5, and the Reyes brand
  // boards (catalogSize 44,523).
  // 2026-09-09.96: trust round 3 (ledger trust-round-3; .96 was phase 3's until
  // this round, which ships first, took it on 2026-10-26). sources.ts CHANGED:
  // the renames, agency flags, iCIMS scope and Oracle pool sites above;
  // RENAMED_TOKENS + 64 and NAME_SYNC_VERSION 6; fetchIcims keeps an entry's
  // `org` (icimsOrgScope); rankOracleSites ranks ORACLE_POOL_SITES last;
  // COUNTRY_MAP_VERSION 12 (US towns named after countries). Still .96 after
  // the review of 4efea332 (never deployed): 14 more agency flags, the Pepco
  // name, fetchIcims refuses an org read that is not whole or keeps none
  // (icimsOrgRefusal), and mergeCompanyFacet folds Blueprint's two stems.
  // 2026-09-09.98 (fix/pd-job-board; .97 is never used, profiles-p3 moved to .99): a lone NUL q or
  // location is named in ignoredFilters (textFieldShape), and a visit re-files
  // the board's stored rows it did not read where n1396's US-town reading
  // applies (townRefilePatches, n1399). sources.ts unchanged.
  // 2026-09-09.100 (fix/board-stream, the board-stream round of the
  // 2026-10-31 bug audit; .99 stays profiles-p3's): search reads what was
  // typed (n1410-n1418), vendor fields reach the row and an age is not a years
  // floor (n1420-n1428), Oracle's 10,000 cap, UKG/ADP cursors, iCIMS later-page
  // refusals and Workday's facets page in English (n1430-n1433), a lap reads
  // superseded from the whole lap, the description sweep asks once a rotation
  // and exists answers on detail's predicate (n1440-n1442), and City, ST read
  // as typed (n1460). sources.ts unchanged.
  // 2026-09-09.101 (fix/audit-rest-held-board, the held items of the
  // audit-rest round): no query text reaches a log when the caller asked for
  // none (S13-104), an anonymous status is counted and writes nothing and the
  // scheduler has its own upkeep action (S13-114), and the retired agent-ready
  // flag narrows nothing (S13-118). sources.ts unchanged.
  // 2026-09-09.102 (board-102: the core, normalize and catalogue lanes,
  // merged in board/102-integration): the oversize Recruitee, Pinpoint and
  // Workable boards are read a posting at a time, USAJOBS closes on its stated
  // date, a rate-limited board is deferred, the upkeep route is gone and the
  // wrap is readable from status; the readers file Nigeria, Hong Kong and a
  // Vienna VA street in their own countries; sources.ts CHANGED (catalogSize
  // 44,499, above).
  // 2026-09-09.103 (board-103, grow/103-integration on bug round B's tip
  // 0b9d5dfab: the db, core-lap and core-search-pay lanes): a deploy seeds the
  // bootstrap lane with what is new, a pass end starts the next pass, a hop the
  // platform killed is kicked again, stated Crawl-delays hold across lanes,
  // the held boards are read by no lane, a compound role word is one word in
  // every spelling and a Greenhouse board's stated pay reaches the row.
  // The catalogue lane merged in a second pass (d787a4f36): sources.ts
  // CHANGED (catalogSize 44,163, above: the prune, the repoints, the
  // retirement, the held boards out and row A), and layoff-filings ships the
  // copies as 2026-11-17.2 (the review's revert of the thirty Ashby repoints
  // changed the copy the lane stamped .1). job-board/** + _shared/** measures
  // 4,421,316 B (git ls-tree -r -l), 18,684 under the 4,440,000 trigger, which
  // the-upload-fits-under-the-trigger-before-it-merges.test.ts enforces.
  // 2026-09-09.104 (board-104, grow/104-board on .103's tip and the Lever
  // gate): job-board asks Ashby for no application form and status lists no
  // Ashby questions (ASH-1, ASH-3), a spaced Ashby board name is a company
  // token (TS-1), the held Workable set is empty and a bare read states what
  // it got (WB-INST), each visit counts the listed roles past the window by
  // age band (AGED-INST), the federal board's feed total is its lap's stated
  // count, and a federal posting keeps who may apply (READER_VERSION usajobs
  // 1). sources.ts CHANGED (catalogSize 44,190, above).
  // 2026-09-09.105 (board-105, grow/105-fixes on fix/1122-search-place and
  // grow/105-w5-partition; jobs audit 2026-12-08): a capped Workday board is
  // walked by its facet slices and finishes a lap (workday-walk.ts), the
  // federal feed is read newest first inside thirty days, a Workday 403 closes
  // a posting only when a second read agrees (flag off), a re-posted Paylocity
  // or UKG role keeps the date it was first posted, and status reports
  // Workday's closed share from its own lap reads. sources.ts unchanged.
  // 2026-09-09.106 (board-105-quality, grow/105-quality on grow/105-fixes;
  // result-quality round 2026-12-08): an ungrouped page folds one Workday or
  // ADP requisition two career sites carry, a place naming its country by an
  // alpha-3 lead, an office or HQ label or five served places is filed under
  // it (COUNTRY_MAP_VERSION 14), and 42 boards named by a logo caption, a logo
  // file or a tenant code take the name their own postings use
  // (NAME_SYNC_VERSION 8). sources.ts CHANGED (42 names; catalogSize 44,190
  // holds, only the content hash moves).
  // 2026-09-09.107 (perf-search-speed, perf/1208-search-speed on
  // grow/105-quality; load-time round 2026-12-08): a list call reuses the
  // board's headline row this isolate read in the last fifteen seconds
  // (meta-cache.ts) instead of a fresh 135-343 ms read. sources.ts unchanged.
  // 2026-09-09.108 (plg-alerts-widget-easy, plg/1214-alerts-widget-easy; the
  // connector sweep of 2026-12-14): a place written as its region ("San
  // Francisco Bay Area", "Greater Seattle Area", "Atlanta Metro") is searched as
  // the place inside it (_shared/location-terms.ts regionCore, two Bay Area
  // aliases). sources.ts unchanged.
  // 2026-09-09.109 (mcp-every-call, mcp/1219-every-call): a read-only
  // `resolve` action reads an employer's applyUrl, "<token>:<key>" or
  // "<vendor>:<key>" as the board id it names, by whole primary keys built
  // from the catalogue or an apply_url under at most twenty company_token
  // values (id-resolve.ts); budgeted like exists. sources.ts unchanged.
  // 2026-09-09.110 (breaker-1219, board/1219-vendor-outage-breaker): a vendor
  // whose reads mostly fail the same way (timeouts, 403/429/5xx, a Cloudflare
  // challenge) is OUT: one sample board a slice, no failure of its boards
  // counted, no dormancy, no prune; back on the first sample that reads
  // (vendor-outage.ts). sources.ts unchanged.
  // 2026-09-09.111 (demand-1219, board/1219-demand-adds on land/1219-all):
  // the owner's 30-day search record (Chicago IL, Colorado, Austin TX; nurse,
  // warehouse, customer service) names where the board is thin; two dead
  // boards follow their employer in place and SpotHero joins. sources.ts
  // CHANGED (catalogSize 44,191, above).
  // 2026-09-09.112 (longopen-1219, board/1219-long-open on board/1219-demand-adds):
  // older roles still open -- a CLEAR-vendor role the employer dated 31-90
  // days ago that its board still lists goes to its own table
  // (job_board_long_open, long-open.ts), never job_board_postings, and the
  // long-open action reads it for the employer page, /v1's include_long_open
  // and the MCP's includeLongOpen. sources.ts unchanged.
  // 2026-09-09.113 (more-employers-1219, board/1219-more-employers on board/1219-long-open):
  // every lawful source but Workday, Oracle, BambooHR, SmartRecruiters, UKG,
  // Breezy and ADP (owner, 2026-12-19); 137 JazzHR and Greenhouse boards
  // appended, seven silently moved boards repointed in place, Bastrop, TX in
  // the Austin metro (_shared/location-terms.ts). sources.ts CHANGED
  // (catalogSize 44,328, above).
  // 2026-09-09.114 (debug-1220-jobs-resume): pay that names no period is stored as hourly in US
  // dollars, and pay per visit or point gets no yearly figure. sources.ts and the catalog unchanged.
  // 2026-09-09.115 (more-jobs-1221, board/1221-more-jobs): rationale comments in sources.ts and nine
  // sibling modules moved to docs/job-board-index-notes.md to free upload room. No code changed.
  // Then 264 boards appended; sources.ts CHANGED (catalogSize 44,592, above).
  // 2026-09-09.116 (sweep-1221-jobs): pay per day, class or order is never an hourly wage, and a city
  // is found however the employer spelled it. sources.ts and the catalog unchanged.
  // 2026-09-09.117 (mcp-1222): "Austin, TX" no longer serves a row that names Austin in another
  // state ("Austin, MN", "Austintown, OH"). sources.ts and the catalog unchanged.
  // 2026-09-09.118 (checkfit2-1222): fit-batch's chips leave out the ad's own template words and
  // its location line (_shared/fit-score.ts skillsToName). sources.ts and the catalog unchanged.
  // 2026-09-09.119 (jobs1227, board/1227-jobs-from-searches): 31 boards appended; sources.ts CHANGED
  // (catalogSize 44,623, above). No other job-board file changed.
  // 2026-09-09.120 (remote1227, fix/1227-remote-negated-title): a title that says NON-REMOTE beats a
  // location that says Remote (normalize.ts detectWorkMode). sources.ts and the catalog unchanged.
  // 2026-09-09.121 (freejobs1229, feat/1229-free-jobs-r2): 4 boards appended; sources.ts CHANGED
  // (catalogSize 44,627, above). No other job-board file changed.
  // 2026-09-09.122 (free-jobs round 4, feat/1230-free-jobs-r4): 1,544 comment pointers name only their
  // notes section id (-46,182 bytes, code identical once comments are stripped); then Parkland Health appended on the
  // new appvault reader (vendors/appvault.ts); sources.ts CHANGED (catalogSize 44,628, above).
  // 2026-09-09.123 (startup + corporate R2, feat/1230-startup-corporate-r2): catalogue only (sources.ts CHANGED,
  // catalogSize 44,634, above); index.ts adds three RETIRED_TWIN_KEYS, three RENAMED_TOKENS and NAME_SYNC_VERSION 9.
  // 2026-09-09.124 (startup + corporate R3, feat/1230-startup-corporate-r3): catalogue only (sources.ts CHANGED,
  // catalogSize 44,775, above); index.ts adds one RETIRED_TWIN_KEYS key (lever:getsquire).
  // 2026-09-09.125 (free jobs search R3, feat/1230-free-jobs-search-r3): catalogue only (sources.ts CHANGED,
  // catalogSize 44,823, above); index.ts changes only this constant.
  // 2026-09-09.126 (free jobs search R4, feat/1230-free-jobs-search-r4): room only. sources.ts CHANGED in form (raw
  // separators, above; `u` refuses a record that is not three fields); catalogSize 44,823 and catalogHash hold; index.ts
  // changes this constant and adds status's catalogDigest (sha256 of the decoded catalogue, once an isolate).
  // 2026-09-09.127 (free jobs search R6, feat/1230-free-jobs-search-r6): catalogue only (sources.ts CHANGED,
  // catalogSize 45,179, above); index.ts changes only this constant.
  // 2026-09-09.128 (free jobs search R7, feat/1230-free-jobs-search-r7): source-scoped company keys. sources.ts CHANGED
  // (catalogSize 45,195, above); index.ts asks Greenhouse, Lever, Ashby and BambooHR for vendorBoard(s) (normalize.ts),
  // vendors/jazzhr.ts and id-resolve.ts read `board`; no carried board has one, so every carried read is as it was.
  // 2026-09-09.130 (free jobs search R9-A, feat/1231-free-jobs-search-r9): Recruitee's career-site path (recruitee-page.ts),
  // the keyless API kept until 2027-02-03 or its first 401/410. sources.ts and the catalog unchanged. .129 is held by the
  // full-debug D1 patch (fix/1231-debug-d1-search); whichever lands second takes the next free number.
  // 2026-09-09.135 (fix/0101-job-board-size): Lovable refused .130 as too large (roadmap.md, ef0e22f50), so .130 never
  // deployed; .131-.134 are held (.131 parked JOIN, .132 free jobs R11, .133 R12, .134 window-90 W2). This build drops
  // n1602's dated greenhouse pay entry from OUR_READING_CHANGED (its window closed 2026-12-31) and frees upload room.
  // First commit: sources.ts and the catalog unchanged. Second: sources.ts respelled (\v field separators, sourcesHash
  // above, catalogHash and catalogSize held) and eleven single-user files leave _shared for their function's folder.
  // 2026-09-09.136 (free jobs search R11, feat/1231-free-jobs-search-r11): the application-questions action reads a
  // Recruitee offer's own page first (_shared/recruitee-offer.ts). sources.ts and the catalog unchanged. .131 is the
  // parked JOIN reader (feat/1231-free-jobs-search-r10). Was .132; re-stamped .136 on top of .135.
  // 2026-09-09.137 (free jobs search R12, feat/1231-free-jobs-search-r12; was .133 before .135): catalogue only
  // (sources.ts CHANGED, catalogSize 45,399, above); index.ts changes only this constant.
  // 2026-09-09.138 (free jobs search R13, feat/0101-free-jobs-search-r13): catalogue only (sources.ts CHANGED,
  // catalogSize 45,468, above); index.ts changes only this constant.
  // 2026-09-09.139 (free jobs search R14, feat/0101-free-jobs-search-r14): catalogue only (sources.ts CHANGED,
  // catalogSize 45,585, above); index.ts changes only this constant.
  buildVersion: "2026-09-09.139",
};

/**
 * The catalog as one string, in file order, from the shared reader.
 *
 * Every field a board is fetched by (vendor, token, host), rendered by (name), or
 * budgeted by (pages, agency) is in here, and so is POSITION — the index leads
 * each record because the refresh cursor is positional, so a reordered catalog
 * is a re-crawled catalog even when the membership is identical.
 *
 * JSON-encoded per entry rather than joined on a separator, because separator
 * joins are how a fingerprint goes blind: real catalog names carry escaped
 * quotes and trailing tabs, and one name containing whatever byte was chosen
 * as the separator would let two different catalogs hash the same.
 */
const catalogFingerprint = (): string => {
  const h = createHash("sha256");
  for (const e of CATALOG) {
    h.update(
      // A host joins the record only where one is set (board .104's first ones), so every
      // earlier catalogue's fingerprint is unchanged by the field being read.
      JSON.stringify([e.index, e.name, e.source, e.token, e.pages ?? null, e.agency ?? false, ...(e.host ? [e.host] : [])]),
    );
    h.update("\n");
  }
  return h.digest("hex").slice(0, 16);
};

describe("sources.ts and BUILD_VERSION move together", () => {
  it("has a BUILD_VERSION matching the one pinned here", () => {
    const idx = readFileSync(resolve(ROOT, "index.ts"), "utf8");
    // Read the CONSTANT, not the changelog. index.ts carries a dense block of
    // version-history comments immediately above the declaration, and every
    // entry is free to quote a version string. A note that ever wrote
    // `BUILD_VERSION = "..."` inside a comment would be matched ahead of the
    // real constant and this guard would pass against prose while the shipped
    // constant was stale — the trap this repo has now hit seven times.
    //
    // This used to strip comments with two regexes here, line-comments first,
    // and the ORDER was load-bearing: index.ts has a line comment naming
    // `../_shared/*`, whose `/*` opens a block comment that a block-first strip
    // runs to the next `*/` hundreds of lines away, taking the real constant
    // with it.
    //
    // codeOf, the shared stripper, had that exact defect and has been repaired
    // rather than avoided: it is now a single left-to-right pass that is
    // string- AND regex-aware, so the ordering trap cannot exist, a `//`
    // inside a string literal no longer eats the rest of its line, and a quote
    // inside a regex character class no longer desynchronises the scan. That
    // last one is why this guard no longer reads through helpers/catalog's
    // stripTsComments: lacking regex awareness, it comes out of step on THIS
    // file and leaves comment prose standing in what it returns as code —
    // which is precisely the "guard passes against prose" failure the
    // paragraph above is about. One stripper, and it has a guard of its own.
    const CODE = codeOf(idx);
    // Both quote styles, and EXACTLY ONE match. Matching only `"` was the
    // house bug that made a single-quoted `.from('table')` invisible; and
    // taking the FIRST match of several would pin one declaration while the
    // bundle shipped another — the guard would be green about the wrong
    // constant. Two declarations is a defect in itself: the deploy identity
    // has to be a single fact.
    const found = [...CODE.matchAll(/BUILD_VERSION\s*=\s*["']([^"']+)["']/g)];
    expect(
      found.length,
      found.length === 0
        ? "no BUILD_VERSION constant found in job-board/index.ts (it is the key the bootstrap lane recomputes on)"
        : `job-board/index.ts declares BUILD_VERSION ${found.length} times (${found
            .map((f) => f[1])
            .join(", ")}) — the deploy identity must be one constant, not several`,
    ).toBe(1);
    expect(
      found[0][1],
      "BUILD_VERSION changed but PINNED.buildVersion in this test did not — update it",
    ).toBe(PINNED.buildVersion);
  });

  it("fails when sources.ts changes without a BUILD_VERSION bump", () => {
    const hash = createHash("sha256")
      .update(readFileSync(resolve(ROOT, "sources.ts")))
      .digest("hex")
      .slice(0, 16);
    // Deliberately still the raw bytes, comments and all. This pin is not
    // asking "did the catalog change" — catalogHash below asks that. It asks
    // "did anyone touch the file at all", which includes the packing code (`u`,
    // `V`) that turns 406 string literals into 44,081 boards and is now as
    // load-bearing as the data.
    expect(
      hash,
      `sources.ts changed. If any BOARD changed, new boards will NOT enter the ` +
        `bootstrap lane until BUILD_VERSION is bumped — they queue behind ` +
        `~28,000 boards instead.\n` +
        `  1. read the catalog-content result below: if it also failed, boards ` +
        `changed and step 2 is required; if it PASSED, this was a re-format or ` +
        `a comment edit and no board is waiting on anything.\n` +
        `  2. bump BUILD_VERSION in supabase/functions/job-board/index.ts\n` +
        `  3. set PINNED.sourcesHash here to: ${hash}\n` +
        `  4. set PINNED.buildVersion to the new version`,
    ).toBe(PINNED.sourcesHash);
  });

  /**
   * The content pin is worthless if the reader can go blind, so this runs
   * first and separately. On 2026-09-06 four catalog guards read the catalog by
   * running their own /s\("..."/ over the file; the repack left every one of
   * them seeing 465 boards out of 44,544 and cheerfully reporting no
   * duplicates and no demo tenants about the 1% they could still parse.
   *
   * A short parse must never be able to look like a small catalog.
   */
  it("reads the whole catalog, not a fraction of it", () => {
    expect(
      CATALOG.length,
      `the shared catalog reader returned ${CATALOG.length} boards, below the ` +
        `${MIN_EXPECTED_BOARDS} floor. Every assertion below this line is then ` +
        `being made about a fraction of the catalog. Fix the reader; do not ` +
        `lower the floor.\n  source: ${SOURCES_PATH}`,
    ).toBeGreaterThanOrEqual(MIN_EXPECTED_BOARDS);
  });

  it("fails when the CATALOG changes, not merely the file holding it", () => {
    const size = CATALOG.length;
    const hash = catalogFingerprint();
    // Size first: it is the figure the deployed function publishes as
    // catalogSize, so this line is the one that can be checked against
    // production, and a count is a far more readable failure than a hash.
    expect(
      size,
      `the catalog holds ${size} boards; this test pins ${PINNED.catalogSize} ` +
        `(the live deployed catalogSize). ${
          size > PINNED.catalogSize
            ? `${size - PINNED.catalogSize} added — they need a BUILD_VERSION bump or they queue behind the cold rotation`
            : `${PINNED.catalogSize - size} lost — boards do not leave the catalog by accident`
        }.`,
    ).toBe(PINNED.catalogSize);
    expect(
      hash,
      `the catalog CONTENT moved while its size held at ${size}: a board was ` +
        `renamed, re-keyed, re-vendored, given a pages budget or an agency ` +
        `flag, or MOVED — the refresh cursor is positional, so a reorder ` +
        `re-crawls the catalog.\n` +
        `  1. bump BUILD_VERSION in supabase/functions/job-board/index.ts\n` +
        `  2. set PINNED.catalogHash here to: ${hash}\n` +
        `  3. set PINNED.buildVersion to the new version`,
    ).toBe(PINNED.catalogHash);
  });
});
