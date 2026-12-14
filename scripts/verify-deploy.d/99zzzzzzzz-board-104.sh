# shellcheck shell=bash
# ── 99zzzzzzzz-board-104. JOB-BOARD .104: job-board's own Ashby questions call
# stops, the held boards come back labelled, the .104 manifest's repoints and
# adds serve, Lever's second caller takes the gate, oversize boards and every
# board count what they read in five age bands, the federal feed states its
# whole count once a lap and who may apply on every row it reads, and the
# deploy notes name the .104-r rollback (reservation board-104;
# all-jobs-api4-2026-11-18 spec.md section 4.2, jobs-release.md section 3.1;
# the .104 widening of add-all-jobs-2026-11-19, on the owner's 2026-11-19
# answers addAllPermissionFree_2026_11_19 and diskNoGate_2026_11_19).
#
# Named 99zzzzzzzz so it sorts after every 99zzzzzzz- file in byte order and
# under a collating locale (verify-deploy.d/README.md). One file: the 9-z
# name the planner dropped is not used.
#
# THE CLOCK. EVERY line is INFO until job-board's preflight answers
# job-board.2026-09-09.104 or later, and before that nothing past that one
# preflight is read. Once .104 answers, the code lines (BUILD, MAN, AS1, AS2,
# AS3, PV1, R1's manifest half, RB1, ROOM) are judged at once and DK prints
# its INFO; every other line waits for a slice of this build
# (status.sliceStats.build is the serving build) and runs from its buildSince.
# "A lap" is a wrap that began after buildSince (lastWrapAt - lastWrapMin),
# recorded in VD104_STATE across runs; "after the first pass end" is a pass end
# of this build that has finished.
#
# THE MANIFEST. src/test/fixtures/board-104-manifest.json (VD104_FIXTURE), the
# one .104 list the hot lane (grow/104-board) carries (spec 4.0 M-104, 4.2).
# Until that lane merges, a checkout without the file reads M-104's draft,
# ~/.config/resumebooster/all-jobs-api4-2026-11-18/manifest-104/manifest.json
# (VD104_DRAFT), and MAN says so. VD104_MANIFEST names a file outright. Two
# shapes are read, both M-104's:
#   - entries[] (or a top-level array; items[] when no grouped list is
#     present): each entry has key ("vendor:token"; a spaced Ashby token is
#     allowed), item (C1..C9, A1..A3, B1), action, pair (the other key of a
#     repoint), name, inWindow (the board's own in-window count, null when
#     unmeasured), host, condition, agency, evidence or basis, robots
#     ({host, status, allowed});
#   - the grouped fixture: repointed[] {item, from, to, name, inWindow},
#     conditionalRepoint[] {from, to, rule}, appended[] (item C3 there is a
#     re-admit), renamed[], retired[], pruned[], pruneIfDead[], notAdded[],
#     labelIfEvidenced[].
# The action words are mapped exactly, never by pattern: repoint-to (a
# repoint; its pair is the old key), repoint-from (the old key: never read,
# never an add), append, readmit-labelled, display-name, retire, prune,
# prune-if-dead, not-added and label-if-evidenced. A word outside that list,
# a key that is not "vendor:token" (a not-added name M-104 found no vendor
# for carries a null key and is skipped), or a manifest file that yields no entry
# FAILs MAN, and the manifest lines then print INFO, never a vacuous PASS. An
# entry with a condition (Artificial Analysis, the SurveyMonkey repoint) is
# judged only as this checkout's catalogue resolved it. searchedRoles[]
# ({q, before}) are the pre-deploy countOnly readings. A checkout with neither
# the file nor the draft prints INFO on every line that needs one and reads no
# manifest key.
#
# THE STATUS FIELDS .104 ADDS (the contract both lanes pin:
# src/test/fixtures/verify-104-age-bands-and-federal.json):
#   agedInFeed {visited, boards, total, bands, byVendor, top10}: visited is the
#          boards visited since the deploy, boards those whose row states all
#          five bands, total the four dated bands summed, bands and each
#          byVendor[vendor] the roles per band, keyed "31-60", "61-90",
#          "91-180", ">180" and "undated" (the undated / 30+ band, for the
#          vendors that drop or re-stamp dates: never a size for them).
#   usajobs {feedTotal, readThisLap, labelled, readSinceDeploy}: the feed's own
#          whole count (one DatePosted=30 count a lap), the postings this lap
#          read (the search API pages to 10,000), and of the federal rows read
#          since the deploy, those that carry who may apply.
#   dbBand {band, at[, gb]}: cost2's banded database size (null until its ring
#          stamps one).
#
# THE CLAIMS, one tagged line each:
#   ROOM   job-board/** + _shared/** at HEAD is at or under the 4,440,000
#          trigger (VD104_TALLY overrides); INFO the measured number.
#   BUILD  job-board answers 2026-09-09.104 or later, and fetch-job-posting and
#          layoff-filings answer 2026-11-19.1 or later (the stamps a later
#          merge moves set VD104_FJP_STAMP / VD104_LF_STAMP as "DATE N"). No
#          agent-mcp or public-api stamp: lane SH took them.
#   MAN    the manifest file, when present, yields entries in the vocabulary
#          above.
#   AS1    application-questions on a served Ashby posting answers
#          supported:false with no questions (ASH-1). Asked only while
#          status.questionVendors lacks ashby, so this section can never make
#          production read Ashby's form; when it lists ashby, AS2 FAILs.
#   AS2    status.questionVendors lacks ashby (ASH-3).
#   AS3    od14's own lines, re-read on both surfaces: the /v1 index's
#          modes.applicationForm and the connector's apply_myself description
#          (an unmetered tools/list) name no Ashby reader; with
#          RB_API_KEY_FRESH set, and only once each surface names no Ashby
#          reader, /v1's application answer and the connector's apply_myself
#          answer for the served Ashby posting (one metered call each) are
#          not-read-on-this-surface. PASS needs both answers read; without the
#          key the line is INFO.
#   RP4    each C1/A1 repoint: |served - feedNow| <= max(3, 15% of feedNow)
#          48 h after buildSince, and none serves 0 after one lap + 24 h while
#          its feed lists in-window postings. feedNow is this run's re-read.
#   HA1    each add on HA1's list serves a row after one lap + 24 h, unless
#          this run's re-read of its feed lists 0 in the window. The list
#          (2026-11-19): every C2/C4/C5/C6/B1 add, and Radfield Home Care, Vår
#          Omtanke and Lyzr (the Teamtailor boards the permission-free reads of
#          2026-11-19 found live) under whatever item the manifest files them,
#          by key or by name, judged by their default key when the manifest
#          leaves one out; never Lindy or 8090 (both answered 404 then). An add
#          on the list that this checkout's catalogue does not carry FAILs at
#          once, whatever the clock: .104 can never serve it (a named board the
#          manifest leaves out is looked up by its default key, so .104
#          shipping without Radfield, Vår Omtanke or Lyzr FAILs). No feed
#          reader here re-reads Teamtailor, so a named board is held to the
#          2026-11-19 read instead (31, 10 and 5 in-window postings;
#          HA1_READ_1119): one that has served no row in any run at this build
#          (VD104_STATE ha1Served) a lap + 24 h on FAILs, which is how a
#          broken token or host shows. Any other add that serves nothing and
#          was not re-read is unmeasured, INFO, never FAIL; so is a named board
#          that served at this build and serves nothing now (its reader
#          worked; the board may have emptied).
#   AG1    24 h after buildSince, every served row of a C3 board, and of a C9
#          board the manifest labels, carries agency true.
#   AG2    INFO served per C3 board; FAIL only when a board whose
#          oversizeBoards entry states inWindow > 0 serves 0 after two laps.
#   MILL   INFO distinct titles per 100 served rows on each C3 board and the
#          largest same-title city count (the ruling: nothing is held).
#   RT2    workable:afg is not in this checkout's catalogue, and serves no row
#          after the first pass end.
#   N1     no new board's served rows print its slug where the manifest's name
#          (its feed's company field) is another.
#   SM1    when SurveyMonkey was a repoint (the manifest pairs an old key with
#          it, and a conditional pairing counts once the checkout's catalogue
#          no longer carries the old key), the old key serves no row after the
#          first pass end.
#   LV1    status.pacing api.lever.co minGapMs >= 1,000 with reads > 0, and
#          reads > 0 once a lap has ended (else the gate is blind).
#   WB1    24 h after buildSince every status.oversizeBoards entry carries got
#          and inWindow (WB-INST); INFO served / inWindow per board. A bare
#          oversize key is read as its source plus the token.
#   AGE1   status.agedInFeed in five bands (AGED-INST): all five band keys
#          present and numbers in bands; boards stating all five >= 90% of the
#          boards visited since the deploy (agedInFeed.visited, else after a
#          lap the catalogue, which a lap visits); the undated band non-zero
#          only on workday, ukg and paylocity in byVendor. No agedInFeed is
#          INFO before a lap and FAIL after one. INFO totals by vendor and
#          band.
#   UJ1    status.usajobs: readThisLap <= 10,000 at any read, and feedTotal > 0
#          once a lap has ended (INFO before). INFO feedTotal against the
#          federal rows the board carries (one vendor-scoped countOnly).
#   WMA1   status.usajobs.labelled / readSinceDeploy >= 95%, judged from 200
#          rows read or a lap; no federal row read in a whole lap FAILs.
#   UNDER1 Anthropic, OpenAI, Databricks, Cloudflare, Stripe, xAI, Cohere and
#          Mistral AI each serve >= 85% of this run's in-window re-read of
#          their feed, 48 h after buildSince.
#   PV1, ID1, SR1, FD1  the discovery lines. When scripts/verify-deploy.d/lib/
#          board-batch.sh exists (DISC-1; VD104_BATCH_LIB) and defines
#          board_batch_lines, it is called as
#          board_batch_lines MANIFEST SERVING_BUILD and prints the four;
#          otherwise inline: PV1 every add names its provenance (evidence or
#          basis) and none names Common Crawl; ID1 every C4/B1 add (and, a
#          lap + 24 h on, every C7 name) serves under the manifest's name,
#          case-sensitive, legal suffixes allowed; SR1 no searched role's
#          countOnly total is more than 2% under its pre-deploy reading (INFO
#          when a count is unavailable); FD1 INFO the adds' served category
#          shares, for the changelog.
#   B1     the first pending at this build is at most the new boards (adds,
#          re-admits and repoints) + 10 (manifest; VD104_B1_BOUND overrides
#          when there is none), and pending never rises at an unchanged
#          version and catalogue.
#   H1     after the first pass end: catalogSize = catalogHighwater and the
#          orphan prune is not blocked.
#   G2     after two laps, the adds' and repoints' served rows are at least 50%
#          of the manifest's freeze in-window rows (the changelog states it).
#   L      S1 (a lap over max(640, the longest .103 wrap in the ledger;
#          VD104_LAP_BAR overrides)) or S2 (a freshness sample on a lap over
#          p50 300 or p95 600). PASS needs two laps, four samples and FR1.
#   FR1    every status read's freshness.computed_at is at most 35 min old.
#   SMP    INFO: unverified until the T3 one-minute poller runs.
#   R1     no new board's recorded robots read refuses its read path, and no
#          robots.txt this run read refuses one. A new host is one no .103
#          board reads from (a Teamtailor tenant or custom host; the shared
#          Greenhouse, Ashby, Lever and Workable hosts are carried). PASS needs
#          every new host covered by a record that allows its read path or by
#          this run's robots read; otherwise INFO naming the hosts.
#   DK     INFO only, never a verdict: the owner's 2026-11-19 answer
#          (diskNoGate_2026_11_19) is that disk space never gates adding
#          permission-free jobs, so no dated reading is asked for. It prints
#          status.dbBand when status carries one, and names it near 36 GB
#          (band "≥34", or a stated gb of 34 or more), where the disk
#          autoscale changes the bill and the owner hears of it.
#   RB1    the deploy notes' 2026-09-09.104 entry's ROLLBACK names .104-r and
#          never redeploys .103. INFO until the notes carry that entry.
#
# THE FEED RE-READS (RP4, UNDER1, HA1, and R1's robots reads of new hosts).
# From 24 h after buildSince only (before that no line can use them), never
# with VD104_FEEDS=0, and only on the machine discovery's HOME_MACHINE marker
# names: the marker's machineId is compared with the id discovery's reader
# computes (sha256 of "discovery-home:" and the platform id, 24 hex), and a
# missing or unreadable marker means no feed is read. This section keeps
# discovery's own state in VD104_DISCOVERY (default
# ~/.config/resumebooster/discovery), in discovery's formats, so the two never
# read one host at once and each honours the other's stops:
#   - locks/family.<family>.lock and locks/host.<host>.lock, created whole by
#     a hard link; a live holder (or one written on another machine) keeps
#     this run off the host; a dead holder is cleared and logged in
#     locks/cleared.jsonl, as discovery does;
#   - stops.jsonl, keyed by vendor family (greenhouse.io, ashbyhq.com,
#     lever.co, teamtailor.com, jobs.personio.de) or by host: a stop today
#     closes the key for the UTC day, two stops within 7 days of each other
#     close it until an owner {clear} row, and this run's own stops are
#     appended there;
#   - budget/<key>/<day>.json, discovery's daily request budget, and
#     requests/<key>/<day>.jsonl, its request ledger.
# Greenhouse, Ashby and Lever list feeds only; Workable, Recruitee, Common
# Crawl and the web.archive.org CDX are refused by host. Per host: robots.txt
# first (200 obeyed, the board-discovery group else "*", path rules and
# Crawl-delay; 404 or 410 no rule; api.ashbyhq.com's 401 no rule, the .103 R1
# exception; anything else means the host is not read this run), then one GET
# at a time, every request at least max(1.1 s, Lever 1.15 s, Crawl-delay)
# after the last one. The first 429 or challenge (cf-mitigated, Cloudflare
# 1015/1020, Attention Required, DataDome, PerimeterX, Imperva) stops the key.
# Three failures in a row close a host for the run. One client (curl) with
# discovery's user agent; no retry. A board not read is "unmeasured", never a
# verdict.
#
# READ-ONLY. OPTIONS preflights; job-board status, list (one of them the
# vendor-scoped federal countOnly) and application-questions reads with
# x-rb-budget: probe, x-rb-caller: maintenance and noLog on every list; GETs of
# the /v1 index; one unmetered
# agent-mcp tools/list; with RB_API_KEY_FRESH, one keyed /v1 application GET
# and one keyed apply_myself call; vendor list feeds and robots.txt as above.
# No POST that writes, no IndexNow, no vendor write. The only writes are this
# run's /tmp/vd_104_* files, VD104_STATE, and discovery's state files above.
echo "== 99zzzzzzzz. job-board .104: the Ashby stop, the manifest's repoints and adds, the labelled boards, Lever's second caller, what the readers count by age band, the federal count and who may apply, the database size and the rollback =="

rm -f /tmp/vd_104_*
VD104_GUARD=4450000; VD104_TRIGGER=4440000
VD104_TAGS="BUILD MAN AS1 AS2 AS3 RP4 HA1 AG1 AG2 MILL RT2 N1 SM1 LV1 WB1 AGE1 UJ1 WMA1 UNDER1 PV1 ID1 SR1 FD1 B1 H1 G2 L FR1 SMP R1 DK RB1"
VD104_TALLY="${VD104_TALLY:-$(git ls-tree -r -l HEAD -- supabase/functions/job-board supabase/functions/_shared 2>/dev/null | awk '{s+=$4} END {print s+0}')}"

curl -s -m 30 -D /tmp/vd_104_opt.txt -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K"
VD104_H=$(cat /tmp/vd_104_opt.txt 2>/dev/null | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
VD104_LIVE=0
build_ge job-board "$VD104_H" "2026-09-09" "104" && VD104_LIVE=1

VD104_ROOM_V=INFO
if ! [ "${VD104_TALLY:-0}" -gt 0 ] 2>/dev/null; then VD104_ROOM="no checkout here to measure the upload against the 4,440,000 trigger"
elif [ "$VD104_TALLY" -gt "$VD104_TRIGGER" ]; then VD104_ROOM="job-board/** + _shared/** at HEAD is $VD104_TALLY bytes, over the 4,440,000 trigger ($((VD104_GUARD - VD104_TALLY)) under the 4,450,000 guard): a room step comes before this build ships"; VD104_ROOM_V=FAIL
else VD104_ROOM="job-board/** + _shared/** at HEAD is $VD104_TALLY bytes, $((VD104_TRIGGER - VD104_TALLY)) to the 4,440,000 trigger"; fi

if [ "$VD104_LIVE" != 1 ]; then
  echo "INFO  ROOM: $VD104_ROOM (judged once job-board answers .104)"
  for VD104_T in $VD104_TAGS; do echo "INFO  $VD104_T: waits for job-board.2026-09-09.104 (preflight x-fn-build ${VD104_H:-absent})"; done
else
  echo "$VD104_ROOM_V  ROOM: $VD104_ROOM"
  # Every job-board read here declares itself: probe header, maintenance caller, and noLog on every list.
  J104() { curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "Content-Type: application/json" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" -d "$1"; }
  # The connector: tools/list is never counted; tools/call goes out only keyed (below).
  MC104() { curl -s -m 60 -X POST "$B/functions/v1/agent-mcp" -H "Content-Type: application/json" -H "apikey: $K" -H "mcp-protocol-version: 2025-06-18" "$@"; }
  VD104_STATE="${VD104_STATE:-$HOME/.config/resumebooster/verify-state/board-104.json}"
  # The manifest: VD104_MANIFEST when given; else the hot lane's fixture in this checkout; else M-104's draft.
  VD104_FIXTURE="${VD104_FIXTURE:-src/test/fixtures/board-104-manifest.json}"
  VD104_DRAFT="${VD104_DRAFT:-$HOME/.config/resumebooster/all-jobs-api4-2026-11-18/manifest-104/manifest.json}"
  VD104_MFROM=given
  if [ -z "${VD104_MANIFEST:-}" ]; then
    if [ -f "$VD104_FIXTURE" ]; then VD104_MANIFEST="$VD104_FIXTURE"; VD104_MFROM=fixture
    elif [ -f "$VD104_DRAFT" ]; then VD104_MANIFEST="$VD104_DRAFT"; VD104_MFROM=draft
    else VD104_MANIFEST="$VD104_FIXTURE"; VD104_MFROM=none; fi
  fi
  VD104_NOTES="${VD104_NOTES:-docs/job-board-deploy-notes.md}"
  VD104_BATCH_LIB="${VD104_BATCH_LIB:-scripts/verify-deploy.d/lib/board-batch.sh}"

  # BUILD: the two other functions this build stamps.
  VD104_FJP=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/fetch-job-posting" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
  VD104_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
  read -r VD104_FJP_D VD104_FJP_N <<< "${VD104_FJP_STAMP:-2026-11-19 1}"
  read -r VD104_LF_D VD104_LF_N <<< "${VD104_LF_STAMP:-2026-11-19 1}"
  VD104_BEHIND=""
  build_ge fetch-job-posting "$VD104_FJP" "$VD104_FJP_D" "$VD104_FJP_N" || VD104_BEHIND="$VD104_BEHIND fetch-job-posting=${VD104_FJP:-absent} (want $VD104_FJP_D.$VD104_FJP_N or later)"
  build_ge layoff-filings "$VD104_LF" "$VD104_LF_D" "$VD104_LF_N" || VD104_BEHIND="$VD104_BEHIND layoff-filings=${VD104_LF:-absent} (want $VD104_LF_D.$VD104_LF_N or later)"
  if [ -n "$VD104_BEHIND" ]; then echo "FAIL  BUILD: job-board answers $VD104_H, but this build's other stamps are not live:$VD104_BEHIND"
  else echo "PASS  BUILD: $VD104_H, $VD104_FJP, $VD104_LF"; fi

  cat > /tmp/vd_104_lib.js <<'JS'
// Helpers the plan, the feed reader and the judge share.
const fs = require("fs");
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const KEY = /^[a-z]+:[^"\\\t\r\n]+$/;
const vOf = (k) => k.slice(0, k.indexOf(":"));
const tOf = (k) => k.slice(k.indexOf(":") + 1);
const str = (x) => (typeof x === "string" && x.trim() ? x.trim() : null);
// M-104's action words, mapped exactly. A word outside this map is reported by MAN, never guessed.
const ACT = { "repoint-to": "repoint", "repoint-from": "repoint-from", append: "append", "readmit-labelled": "readmit", "display-name": "name", retire: "retire", prune: "prune", "prune-if-dead": "prune-if-dead", "not-added": "not-added", "label-if-evidenced": "label" };
// The grouped fixture's lists, and the action word each one means.
const GROUPS = { appended: "append", renamed: "display-name", retired: "retire", pruned: "prune", pruneIfDead: "prune-if-dead", notAdded: "not-added", labelIfEvidenced: "label-if-evidenced" };
const NEW = ["append", "readmit", "repoint"];
const manifestOf = (file) => {
  const M = { file, present: false, json: false, shape: null, ents: [], unknown: [], badKeys: [], keyless: 0 };
  let txt; try { txt = fs.readFileSync(file, "utf8"); } catch { return M; }
  M.present = true;
  let m; try { m = JSON.parse(txt); } catch { return M; }
  M.json = true;
  const raw = [];
  const obj = m && typeof m === "object" && !Array.isArray(m) ? m : null;
  const flat = Array.isArray(m) ? m : obj && Array.isArray(obj.entries) ? obj.entries : null;
  const grouped = !flat && obj && ["repointed", "conditionalRepoint", ...Object.keys(GROUPS)].some((g) => Array.isArray(obj[g]));
  const list = flat || (!grouped && obj && Array.isArray(obj.items) ? obj.items : null);
  if (list) {
    M.shape = "entries";
    for (const e of list) if (e && typeof e === "object") raw.push({ e, action: e.action, key: e.key, pair: e.pair ?? (e.action === "repoint-to" ? e.from : e.action === "repoint-from" ? e.to : null) });
  } else if (grouped) {
    M.shape = "grouped";
    for (const e of Array.isArray(obj.repointed) ? obj.repointed : []) if (e && typeof e === "object") { raw.push({ e, action: "repoint-from", key: e.from, pair: e.to, from: true }); raw.push({ e, action: "repoint-to", key: e.to, pair: e.from }); }
    for (const e of Array.isArray(obj.conditionalRepoint) ? obj.conditionalRepoint : []) if (e && typeof e === "object") raw.push({ e: { ...e, condition: e.condition ?? e.rule ?? "conditional" }, action: "repoint-from", key: e.from, pair: e.to, from: true });
    for (const [g, a] of Object.entries(GROUPS)) for (const e of Array.isArray(obj[g]) ? obj[g] : []) if (e && typeof e === "object") raw.push({ e, action: e.action ?? (g === "appended" && String(e.item ?? "").toUpperCase() === "C3" ? "readmit-labelled" : a), key: e.key, pair: null });
  }
  for (const r of raw) {
    // M-104 leaves key null on a not-added name it found no vendor for: it names no board, so it is no fault.
    if (r.key == null && r.action === "not-added") { M.keyless++; continue; }
    if (typeof r.key !== "string" || !KEY.test(r.key)) { M.badKeys.push(r.key === undefined ? null : r.key); continue; }
    const act = typeof r.action === "string" && Object.prototype.hasOwnProperty.call(ACT, r.action) ? ACT[r.action] : null;
    if (!act) { M.unknown.push([r.key, r.action ?? null]); continue; }
    const e = r.e;
    M.ents.push({
      key: r.key, act, item: String(e.item ?? "").toUpperCase(), pair: typeof r.pair === "string" && KEY.test(r.pair) ? r.pair : null,
      name: str(e.name), inWindow: act !== "repoint-from" && typeof e.inWindow === "number" && Number.isFinite(e.inWindow) ? e.inWindow : null,
      agency: e.agency === true, host: str(e.host), condition: str(e.condition), prov: e.provenance ?? e.evidence ?? e.basis ?? null,
      robots: e.robots && typeof e.robots === "object" && !Array.isArray(e.robots) ? e.robots : null,
    });
  }
  return M;
};
// What this checkout's catalogue says of a key: true, false, or null when unread.
const inCat = (cat, k) => (cat && cat.has && typeof cat.has[k] === "boolean" ? cat.has[k] : null);
// A conditional new board the checkout's catalogue left out is not part of this build.
const live = (e, cat) => !(e.condition && NEW.includes(e.act) && inCat(cat, e.key) === false);
// The eight boards UNDER1 names, and the five recruitment-firm boards the owner admitted labelled (OD1-AGENCY-5).
const UNDER = ["greenhouse:anthropic", "ashby:openai", "greenhouse:databricks", "greenhouse:cloudflare", "greenhouse:stripe", "greenhouse:xai", "ashby:cohere", "ashby:mistral.ai"];
const C3_DEFAULT = ["workable:nogigiddy", "workable:weekday-1", "workable:hire-resolve-the-top-recruitment-agency", "workable:mercier-consultancy", "workable:mercier-consultancy-group"];
const AFG = "workable:afg";
const MOMENTIVE = "workday:momentive~wd1~MC";
const c3Of = (ents) => { const k = ents.filter((e) => e.item === "C3" && NEW.includes(e.act)).map((e) => e.key); return k.length ? k : C3_DEFAULT; };
const c9Of = (ents) => ents.filter((e) => e.item === "C9" && e.agency).map((e) => e.key);
const repointsOf = (ents) => ents.filter((e) => e.act === "repoint" && (e.item === "C1" || e.item === "A1"));
const addsOf = (ents) => ents.filter((e) => e.act === "append");
const nrm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
// HA1's list (2026-11-19): the C2/C4/C5/C6/B1 adds, plus three Teamtailor boards the permission-free reads found
// live, matched by key or by name whatever item the manifest files them under ([default key, name, host]); minus
// two that answered 404 at that read.
const HA1_ADD = [["teamtailor:radfieldhomecare", "Radfield Home Care", "careers.radfieldhomecare.co.uk"], ["teamtailor:varomtanke-1636017729", "Vår Omtanke", null], ["teamtailor:lyzr", "Lyzr", "careers.lyzr.ai"]];
const HA1_DROP = ["ashby:8090", "teamtailor:lindy"];
// The in-window (0-30 day) postings the permission-free read of 2026-11-19 (01:49-01:50Z) listed on each named
// board, by default key (more-good-jobs-2026-11-18, permission-free-reads-2026-11-19/analysis.json). No feed reader
// here re-reads Teamtailor, so a named board that never served at this build is held to this read.
const HA1_READ_1119 = [["teamtailor:radfieldhomecare", 31], ["teamtailor:varomtanke-1636017729", 10], ["teamtailor:lyzr", 5]];
// Each add on the list carries ha1: the default key of the named board it is, or null for a C2/C4/C5/C6/B1 add.
const haOf = (ents) => {
  const named = (e) => HA1_ADD.find(([k, n]) => e.key === k || (e.name && nrm(e.name) === nrm(n)));
  const out = addsOf(ents).filter((e) => !HA1_DROP.includes(e.key) && (/^(C2|C4|C5|C6|B1)$/.test(e.item) || named(e))).map((e) => ({ ...e, ha1: named(e) ? named(e)[0] : null }));
  // A named board the manifest leaves out is still judged, by its default key: .104 adds it.
  for (const [k, n, h] of HA1_ADD) if (!out.some((e) => e.ha1 === k)) out.push({ key: k, act: "append", item: "HA1", pair: null, name: n, inWindow: null, agency: false, host: h, condition: null, prov: null, robots: null, unlisted: true, ha1: k });
  return out;
};
// The five age bands status.agedInFeed states (src/test/fixtures/verify-104-age-bands-and-federal.json), and the
// vendors whose dates are dropped or re-stamped, the only ones whose undated band may be non-zero.
const BANDS = ["31-60", "61-90", "91-180", ">180", "undated"];
const UNDATED = "undated";
const UNDATED_VENDORS = ["workday", "ukg", "paylocity"];
const newOf = (ents) => ents.filter((e) => NEW.includes(e.act));
// SurveyMonkey's repoint: an old key paired with a */surveymonkey key.
const smOf = (ents) => {
  const from = ents.find((e) => e.act === "repoint-from" && e.pair && /:surveymonkey$/i.test(e.pair));
  const to = ents.find((e) => e.act === "repoint" && /:surveymonkey$/i.test(e.key));
  if (!from && !to) return null;
  return { old: (from && from.key) || (to && to.pair) || MOMENTIVE, key: (from && from.pair) || to.key, conditional: !!((from && from.condition) || (to && to.condition)) };
};
const rolesOf = (m, f) => {
  const r = m && Array.isArray(m.searchedRoles) ? m.searchedRoles : (read(f) || []);
  return (Array.isArray(r) ? r : []).filter((x) => x && typeof x.q === "string" && x.q.trim() && !/["\\\t\r\n]/.test(x.q));
};
// The list feeds this section re-reads, by vendor: [host, path].
const READ = {
  greenhouse: (t) => ["boards-api.greenhouse.io", "/v1/boards/" + encodeURIComponent(t) + "/jobs"],
  ashby: (t) => ["api.ashbyhq.com", "/posting-api/job-board/" + encodeURIComponent(t)],
  lever: (t) => ["api.lever.co", "/v0/postings/" + encodeURIComponent(t) + "?mode=json"],
};
// The shared vendor hosts .103 already reads; every other host a new board reads from is a new host.
const CARRIED = ["boards-api.greenhouse.io", "api.ashbyhq.com", "api.lever.co", "apply.workable.com"];
const readOf = (e) => {
  const v = vOf(e.key), t = tOf(e.key);
  if (READ[v]) return READ[v](t);
  if (v === "workable") return ["apply.workable.com", null];
  if (v === "teamtailor") return [(e.host || t + ".teamtailor.com").toLowerCase(), "/jobs.rss"];
  return [e.host ? e.host.toLowerCase() : null, null];
};
const newHostsOf = (ents) => {
  const m = new Map();
  for (const e of newOf(ents)) {
    const [h, p] = readOf(e);
    if (h && CARRIED.includes(h)) continue;
    const id = h || vOf(e.key) + " (no read host known here)";
    if (!m.has(id)) m.set(id, { host: h, path: p, keys: [] });
    m.get(id).keys.push(e.key);
  }
  return [...m.values()];
};
// status.oversizeBoards[].key is the bare token unless the token is shared: source + ":" + token names the board.
const oversizeKey = (e) => {
  if (!e || typeof e !== "object") return null;
  const k = typeof e.key === "string" && e.key ? e.key : null;
  if (k && k.includes(":")) return k;
  const tok = typeof e.token === "string" && e.token ? e.token : k;
  return tok && typeof e.source === "string" && e.source ? e.source + ":" + tok : null;
};
module.exports = { fs, read, KEY, vOf, tOf, NEW, manifestOf, inCat, live, UNDER, C3_DEFAULT, AFG, MOMENTIVE, c3Of, c9Of, repointsOf, addsOf, nrm, HA1_ADD, HA1_DROP, HA1_READ_1119, haOf, BANDS, UNDATED, UNDATED_VENDORS, newOf, smOf, rolesOf, READ, CARRIED, readOf, newHostsOf, oversizeKey };
JS

  VD104_N="${VD104_READS:-1}"; VD104_I=0
  while [ "$VD104_I" -lt "$VD104_N" ]; do
    [ "$VD104_I" -gt 0 ] && sleep "${VD104_GAP_S:-60}"
    J104 '{"action":"status"}' > "/tmp/vd_104_st_$VD104_I.json"; date +%s > "/tmp/vd_104_st_$VD104_I.t"
    VD104_I=$((VD104_I + 1))
  done
  VD104_LAST="/tmp/vd_104_st_$((VD104_N - 1)).json"

  # AS1 and AS3: one served Ashby posting. Its questions are asked only while status lists no Ashby question
  # reader, and each keyed answer only once its surface names no Ashby form reader, so no call here can make
  # production read Ashby's form.
  J104 '{"action":"list","vendor":["ashby"],"limit":1,"noLog":true}' > /tmp/vd_104_ash.json
  VD104_AID=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const id=(j.jobs||[])[0]&&j.jobs[0].id;if(typeof id==="string"&&/^ashby:[^"\\\s]+$/.test(id))process.stdout.write(id)}catch{}' /tmp/vd_104_ash.json)
  VD104_QV=$(node -e 'try{const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const q=s&&s.questionVendors;process.stdout.write(!Array.isArray(q)?"unreadable":q.includes("ashby")?"listed":"absent")}catch{process.stdout.write("unreadable")}' "$VD104_LAST")
  if [ -n "$VD104_AID" ] && [ "$VD104_QV" = absent ]; then J104 "{\"action\":\"application-questions\",\"id\":\"$VD104_AID\"}" > /tmp/vd_104_aq.json; fi
  curl -s -m 30 -o /tmp/vd_104_v1.json "$B/functions/v1/public-api/v1"
  VD104_V1=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const d=String((j.modes||{}).applicationForm||"");process.stdout.write(!d?"unreadable":/Ashby/.test(d)?"names":"clear")}catch{process.stdout.write("unreadable")}' /tmp/vd_104_v1.json)
  MC104 -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' > /tmp/vd_104_mcptools.json
  VD104_AM=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const t=((j.result||{}).tools||[]).find((x)=>x&&x.name==="apply_myself");const d=t?String(t.description||""):"";process.stdout.write(!d?"unreadable":/Ashby/.test(d)?"names":"clear")}catch{process.stdout.write("unreadable")}' /tmp/vd_104_mcptools.json)
  if [ -n "${RB_API_KEY_FRESH:-}" ] && [ -n "$VD104_AID" ] && [ "$VD104_V1" = clear ]; then
    curl -s -m 60 -o /tmp/vd_104_v1app.json "$B/functions/v1/public-api/v1/jobs/$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$VD104_AID")/application" -H "Authorization: Bearer $RB_API_KEY_FRESH" -H "apikey: $K"
  fi
  if [ -n "${RB_API_KEY_FRESH:-}" ] && [ -n "$VD104_AID" ] && [ "$VD104_AM" = clear ]; then
    MC104 -H "Authorization: Bearer $RB_API_KEY_FRESH" -d "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"apply_myself\",\"arguments\":{\"id\":\"$VD104_AID\"}}}" > /tmp/vd_104_mcpapp.json
  fi

  # The plan: one vendor-scoped call per board (counts and row samples), the adds' category sample, the roles,
  # and the keys whose place in this checkout's catalogue the judge needs.
  VD104_LAST="$VD104_LAST" VD104_MANIFEST="$VD104_MANIFEST" VD104_SR_BEFORE="${VD104_SR_BEFORE:-}" node - <<'NODE'
const L = require("/tmp/vd_104_lib.js");
const E = process.env;
const S = L.read(E.VD104_LAST) || {};
const M = L.manifestOf(E.VD104_MANIFEST);
const ents = M.ents;
const plan = [];
const map = { count: {}, rows: {}, fd: {}, sr: {} };
const cnt = (k) => {
  if (!L.KEY.test(k) || map.count[k]) return;
  const n = "cnt_" + Object.keys(map.count).length;
  map.count[k] = n;
  plan.push([n, { action: "list", companies: [L.tOf(k)], vendor: [L.vOf(k)], countOnly: true, noLog: true }]);
};
const rows = (k, limit) => {
  const id = k + "@" + limit;
  if (!L.KEY.test(k) || map.rows[id]) return;
  const n = "rows_" + Object.keys(map.rows).length;
  map.rows[id] = n;
  plan.push([n, { action: "list", companies: [L.tOf(k)], vendor: [L.vOf(k)], limit, groupSimilar: false, noLog: true }]);
};
for (const k of L.UNDER) cnt(k);
for (const k of L.c3Of(ents)) { cnt(k); rows(k, 20); rows(k, 100); }
for (const k of L.c9Of(ents)) { cnt(k); rows(k, 20); }
cnt(L.AFG);
for (const e of ents) {
  if (L.NEW.includes(e.act) || e.act === "label") cnt(e.key);
  if (e.act === "append" || e.act === "readmit" || e.act === "name") rows(e.key, 20);
}
// HA1's named boards, by their default key when the manifest leaves one out (never without a manifest).
if (ents.length) for (const e of L.haOf(ents)) cnt(e.key);
// UJ1: the federal rows the board carries, one vendor-scoped count.
map.usajobs = "cnt_usajobs";
plan.push(["cnt_usajobs", { action: "list", vendor: ["usajobs"], countOnly: true, noLog: true }]);
const sm = L.smOf(ents);
if (sm) cnt(sm.old);
for (const e of (Array.isArray(S.oversizeBoards) ? S.oversizeBoards : []).slice(0, 20)) { const k = L.oversizeKey(e); if (k) cnt(k); }
// FD1: the adds' served rows, one sample per vendor.
const byV = new Map();
for (const e of L.addsOf(ents)) { const v = L.vOf(e.key); if (!byV.has(v)) byV.set(v, []); byV.get(v).push(L.tOf(e.key)); }
for (const [v, toks] of byV) { const n = "fd_" + v; map.fd[v] = n; plan.push([n, { action: "list", companies: toks, vendor: [v], limit: 60, groupSimilar: false, noLog: true }]); }
L.rolesOf(M.json ? L.read(E.VD104_MANIFEST) : null, E.VD104_SR_BEFORE).forEach((r, i) => { const n = "sr_" + i; map.sr[r.q] = n; plan.push([n, { action: "list", q: r.q, countOnly: true, noLog: true }]); });
L.fs.writeFileSync("/tmp/vd_104_plan.json", JSON.stringify(map));
L.fs.writeFileSync("/tmp/vd_104_plan.tsv", plan.map(([n, b]) => n + "\t" + JSON.stringify(b)).join("\n") + (plan.length ? "\n" : ""));
// HA1's named boards' default keys are always looked up (no request): the judge falls back to one whenever the
// manifest entry that names the board is a conditional this catalogue left out.
L.fs.writeFileSync("/tmp/vd_104_catkeys.json", JSON.stringify([...new Set([L.AFG, L.MOMENTIVE, ...(sm ? [sm.old] : []), ...ents.map((e) => e.key), ...(ents.length ? L.haOf(ents).map((e) => e.key) : []), ...L.HA1_ADD.map(([k]) => k)])]));
NODE
  while IFS="$(printf '\t')" read -r VD104_F VD104_BODY; do
    [ -n "$VD104_F" ] || continue
    J104 "$VD104_BODY" > "/tmp/vd_104_$VD104_F.json"
  done < /tmp/vd_104_plan.tsv

  # RT2, SM1 and the conditional entries: this checkout's JOB_SOURCES (VD104_CATALOG, a JSON {size, has}, overrides).
  if [ -n "${VD104_CATALOG:-}" ]; then printf '%s' "$VD104_CATALOG" > /tmp/vd_104_catalog.json
  else VD104_CATKEYS=/tmp/vd_104_catkeys.json npx --no-install tsx --eval 'import { readFileSync } from "node:fs"; import { JOB_SOURCES } from "./supabase/functions/job-board/sources.ts"; const keys = new Set(JOB_SOURCES.map((s) => s.source + ":" + s.token)); let want = []; try { want = JSON.parse(readFileSync(String(process.env.VD104_CATKEYS), "utf8")); } catch { want = []; } const has = {}; for (const k of Array.isArray(want) ? want : []) has[k] = keys.has(k); process.stdout.write(JSON.stringify({ size: JOB_SOURCES.length, has }));' > /tmp/vd_104_catalog.json 2>/dev/null; fi

  # The feed re-reads: discovery's machine, locks, stops and budget; robots first; paced; stopped at the first 429 or challenge.
  VD104_H="$VD104_H" VD104_N="$VD104_N" VD104_MANIFEST="$VD104_MANIFEST" VD104_FEEDS="${VD104_FEEDS:-1}" \
  VD104_DISCOVERY="${VD104_DISCOVERY:-$HOME/.config/resumebooster/discovery}" node - <<'NODE'
const L = require("/tmp/vd_104_lib.js");
const fs = L.fs, cp = require("child_process"), path = require("path"), os = require("os"), crypto = require("crypto");
const E = process.env;
const HOUR = 3600000, DAY = 24 * HOUR, now = Date.now();
const DIR = E.VD104_DISCOVERY;
const SCRIPT = "verify-deploy 99zzzzzzzz-board-104";
// Discovery's user agent and robots token, so a host sees one client and obeys one group.
const AGENT = "board-discovery/1.0 (read-only; robots honoured; 1 req/s)", TOKEN = "board-discovery";
const out = { ran: false, why: null, hosts: {}, boards: {}, stops: [] };
const done = () => { fs.writeFileSync("/tmp/vd_104_feeds.json", JSON.stringify(out)); process.exit(0); };
const serving = String(E.VD104_H || "").replace(/^job-board\./, "");
let since = NaN;
for (let i = Number(E.VD104_N) - 1; i >= 0 && !Number.isFinite(since); i--) {
  const s = L.read("/tmp/vd_104_st_" + i + ".json"); const ss = s && s.sliceStats;
  if (ss && ss.build === serving) since = Date.parse(ss.buildSince);
}
if (E.VD104_FEEDS === "0") { out.why = "VD104_FEEDS=0: no feed was re-read"; done(); }
if (!Number.isFinite(since)) { out.why = "no slice of this build has run, so no feed is re-read"; done(); }
if (now - since < DAY) { out.why = "the feeds are re-read from 24 h after buildSince, when RP4, HA1 and UNDER1 can first use them"; done(); }

// HOME_MACHINE, computed and checked as discovery's reader does; no readable marker means no read.
const machineId = () => {
  let raw = "";
  try {
    if (process.platform === "darwin") raw = (cp.execFileSync("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/) || [])[1] || "";
    else raw = fs.readFileSync("/etc/machine-id", "utf8").trim();
  } catch { /* the fallback below */ }
  if (!raw) raw = "hostname:" + os.hostname();
  return crypto.createHash("sha256").update("discovery-home:" + raw).digest("hex").slice(0, 24);
};
const markerPath = path.join(DIR, "HOME_MACHINE");
let marker = null; try { marker = JSON.parse(fs.readFileSync(markerPath, "utf8")); } catch { /* none, or not discovery's JSON */ }
if (!marker || typeof marker !== "object" || typeof marker.machineId !== "string") { out.why = "no readable discovery HOME_MACHINE marker at " + markerPath + ": vendor feeds are read only on the machine it names, so none is read here"; done(); }
const ME = machineId();
if (marker.machineId !== ME) { out.why = "the discovery HOME_MACHINE marker names another machine (" + String(marker.label || "?").slice(0, 60) + "): vendor feeds are read from that machine only"; done(); }

// Which boards and which robots checks, on which host.
const M = L.manifestOf(E.VD104_MANIFEST);
const cat = L.read("/tmp/vd_104_catalog.json");
const ents = M.ents.filter((e) => L.live(e, cat));
const want = [];
const add = (k, why) => { if (L.KEY.test(k) && !want.some((x) => x.key === k)) want.push({ key: k, why }); };
for (const k of L.UNDER) add(k, "UNDER1");
for (const e of L.repointsOf(ents)) add(e.key, "RP4");
if (ents.length) for (const e of L.haOf(ents)) add(e.key, "HA1");
const hosts = new Map();
const slot = (h) => { if (!hosts.has(h)) hosts.set(h, { boards: [], checks: [] }); return hosts.get(h); };
const un = (b, reason) => { out.boards[b.key] = { why: b.why, state: "unmeasured", reason }; };
for (const b of want) {
  const f = L.READ[L.vOf(b.key)];
  if (!f) { un(b, "no feed reader for " + L.vOf(b.key) + " here"); continue; }
  const [h, p] = f(L.tOf(b.key));
  slot(h).boards.push({ ...b, path: p });
}
// R1: a new host's robots.txt, judged for its read path; no feed request goes to it.
for (const x of L.newHostsOf(ents)) if (x.host && x.path) slot(x.host).checks.push({ path: x.path, keys: x.keys });

// Discovery's state, in its own formats.
const safe = (s) => String(s).toLowerCase().replace(/[^a-z0-9._-]/g, "_");
const utcDay = (t) => new Date(t).toISOString().slice(0, 10);
const iso = (t) => new Date(t).toISOString();
const appendJsonl = (f, row) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify(row) + "\n"); };
const readJsonl = (f) => { let t = ""; try { t = fs.readFileSync(f, "utf8"); } catch { return []; } const o = []; for (const l of t.split("\n")) if (l.trim()) { try { o.push(JSON.parse(l)); } catch { /* not a row */ } } return o; };
const familyOf = (host) => {
  const h = String(host).toLowerCase();
  if (/(^|\.)greenhouse\.io$/.test(h)) return "greenhouse.io";
  if (/(^|\.)ashbyhq\.com$/.test(h)) return "ashbyhq.com";
  if (/(^|\.)lever\.co$/.test(h)) return "lever.co";
  if (/(^|\.)teamtailor\.com$/.test(h)) return "teamtailor.com";
  if (/(^|\.)jobs\.personio\.(de|com)$/.test(h)) return "jobs.personio.de";
  return "";
};
const stopKeyOf = (h) => familyOf(h) || String(h).toLowerCase();
const OFF = [
  [/commoncrawl/i, "never Common Crawl"],
  [/^web\.archive\.org$/i, "never the web.archive.org CDX"],
  [/(^|\.)workable\.com$/i, "Workable is never read from this machine"],
  [/(^|\.)recruitee\.com$/i, "Recruitee is off"],
];
const offReason = (h) => { for (const [re, why] of OFF) if (re.test(String(h))) return h + ": " + why; return ""; };
const stopsFile = path.join(DIR, "stops.jsonl");
const closure = (key) => {
  const rows = readJsonl(stopsFile);
  const lastClear = Math.max(0, ...rows.filter((r) => r && r.clear === key).map((r) => Date.parse(r.at)).filter(Number.isFinite));
  const stops = rows.filter((r) => r && r.key === key && !r.clear && Date.parse(r.at) > lastClear).map((r) => Date.parse(r.at)).sort((a, b) => a - b);
  for (let i = 1; i < stops.length; i++) if (stops[i] - stops[i - 1] <= 7 * DAY) return key + " stopped twice within 7 days (" + iso(stops[i - 1]) + ", " + iso(stops[i]) + "): closed until the owner clears it";
  const today = stops.filter((s) => utcDay(s) === utcDay(now));
  return today.length ? key + " stopped at " + iso(today[today.length - 1]) + ": closed for the UTC day " + utcDay(now) : null;
};
const lockFile = (name) => path.join(DIR, "locks", safe(name) + ".lock");
const procStart = (pid) => { try { return cp.execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const MY_START = procStart(process.pid);
const holderState = (h) => {
  if (!h || !h.pid) return { alive: false, why: "unreadable lock file" };
  if (h.machineId !== ME) return { alive: true, why: "written on another machine (" + (h.hostname || "?") + "), so never cleared here" };
  try { process.kill(h.pid, 0); } catch (e) { if (e && e.code === "ESRCH") return { alive: false, why: "pid " + h.pid + " is gone" }; }
  const st = procStart(h.pid);
  if (!st) return { alive: false, why: "pid " + h.pid + " is gone" };
  if (h.procStart && st !== h.procStart) return { alive: false, why: "pid " + h.pid + " now belongs to a process started " + st };
  return { alive: true, why: "pid " + h.pid + " is alive (started " + st + ")" };
};
const held = new Map();
const acquire = (name) => {
  const p = lockFile(name);
  try { fs.mkdirSync(path.dirname(p), { recursive: true }); } catch (e) { return "the lock dir for " + name + " could not be made (" + (e && e.code) + ")"; }
  const mine = JSON.stringify({ lock: name, pid: process.pid, procStart: MY_START, machineId: ME, hostname: os.hostname(), startedAt: new Date().toISOString(), script: SCRIPT, argv: "" }) + "\n";
  const tmp = p + ".tmp." + process.pid + "." + crypto.randomBytes(4).toString("hex");
  fs.writeFileSync(tmp, mine);
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      try { fs.linkSync(tmp, p); held.set(name, mine); return null; } catch (e) { if (!e || e.code !== "EEXIST") return "the lock " + name + " could not be created (" + (e && e.code) + ")"; }
      let cur; try { cur = fs.readFileSync(p, "utf8"); } catch (e) { if (e && e.code === "ENOENT") continue; return "the lock " + name + " could not be read"; }
      let h = null; try { h = JSON.parse(cur); } catch { /* unreadable */ }
      const st = holderState(h);
      if (st.alive) return "another reader holds " + name + " (pid " + (h && h.pid) + ", " + ((h && h.script) || "?") + ", since " + ((h && h.startedAt) || "?") + "): " + st.why;
      const tomb = p + ".dead." + process.pid + "." + Date.now();
      try { fs.renameSync(p, tomb); } catch (e) { if (e && e.code === "ENOENT") continue; return "the dead lock " + name + " could not be cleared"; }
      const moved = fs.readFileSync(tomb, "utf8");
      if (moved !== cur) { try { fs.linkSync(tomb, p); } catch { /* the new holder's lock is back in place */ } fs.unlinkSync(tomb); return "another reader took " + name + " while a dead holder was being cleared"; }
      fs.unlinkSync(tomb);
      appendJsonl(path.join(DIR, "locks", "cleared.jsonl"), { at: new Date().toISOString(), lock: name, deadHolder: h, why: st.why, clearedByPid: process.pid, script: SCRIPT });
    }
    return "the lock " + name + " is contended; gave up after 4 attempts";
  } finally { try { fs.unlinkSync(tmp); } catch { /* gone */ } }
};
const release = (name) => { const mine = held.get(name); if (!mine) return; try { if (fs.readFileSync(lockFile(name), "utf8") === mine) fs.unlinkSync(lockFile(name)); } catch { /* gone */ } held.delete(name); };
process.on("exit", () => { for (const n of [...held.keys()]) release(n); });
const lockHost = (h) => {
  const names = [...(familyOf(h) ? ["family." + familyOf(h)] : []), "host." + h];
  for (const n of names) { const why = acquire(n); if (why) { names.forEach(release); return { why, names: [] }; } }
  return { why: null, names };
};
const DAILY_CAP = { "greenhouse.io": 5000, "ashbyhq.com": 5000, "lever.co": 1000, "teamtailor.com": 5000, "jobs.personio.de": 2000 };
const runCount = new Map();
const budget = (key, h) => {
  if (!familyOf(h) && (runCount.get(h) || 0) >= 4) return "the per-run cap of 4 requests to " + h + " is reached";
  const day = utcDay(Date.now()); const cap = DAILY_CAP[key] ?? 10;
  const f = path.join(DIR, "budget", safe(key), day + ".json");
  let b = { key, day, cap, count: 0 }; try { b = { ...b, ...JSON.parse(fs.readFileSync(f, "utf8")), cap }; } catch { /* first today */ }
  if (!(Number(b.count) < cap)) return "discovery's daily budget of " + cap + " for " + key + " is spent (" + day + ")";
  b.count = Number(b.count) + 1; b.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(b) + "\n");
  return null;
};
const hval = (hdr, n) => { const m = new RegExp("^" + n + ":\\s*(.*)$", "im").exec(hdr); return m ? m[1].trim() : ""; };
const STRONG = [[/<title>\s*Just a moment\.\.\.\s*<\/title>/i, "cloudflare interstitial"], [/Attention Required! \| Cloudflare/i, "cloudflare Attention Required"], [/\b_?cf_chl_opt\b/, "cloudflare challenge script"], [/captcha-delivery\.com/i, "DataDome captcha"]];
const WEAK = [[/error code:?\s*(1015|1020)\b|cf-error-code[^0-9]{0,40}(1015|1020)/i, "cloudflare 1015/1020"], [/datadome/i, "DataDome"], [/px-captcha|_pxCaptcha|perimeterx/i, "PerimeterX"], [/Pardon Our Interruption/i, "Imperva"], [/\/cdn-cgi\/challenge-platform\//i, "cloudflare challenge platform"]];
const challengeOf = (code, hdr, body) => {
  const cfm = hval(hdr, "cf-mitigated"); if (/challenge/i.test(cfm)) return "cf-mitigated: " + cfm;
  if (code >= 400 && hval(hdr, "x-datadome")) return "DataDome (x-datadome header)";
  const b = body.slice(0, 200000);
  const html = /text\/html/i.test(hval(hdr, "content-type")) || /^\s*<(!doctype html|html)/i.test(b);
  if (code >= 400 || html) for (const [re, n] of STRONG) if (re.test(b)) return n;
  if (code >= 400) for (const [re, n] of WEAK) if (re.test(b)) return n;
  if ((code === 403 || code === 503) && /cloudflare/i.test(hval(hdr, "server")) && !/^\s*[[{]/.test(b)) return "a Cloudflare " + code + " page";
  return "";
};
const closedRun = new Map(), fails = new Map();
const recordStop = (key, h, reason, status, url, mk) => {
  const row = { at: new Date().toISOString(), day: utcDay(Date.now()), key, host: h, reason, status, url, marker: mk, script: SCRIPT, pid: process.pid, rule: "stop at the first 429 or challenge; unmeasured, never dead; no retry, no client switch" };
  appendJsonl(stopsFile, row); out.stops.push(row);
  closedRun.set(key, "stopped at " + reason + " on " + h + " (" + row.at + "): " + key + " is closed for the UTC day, no further request");
};
// One GET through curl, the one client this section uses: headers and body read back and removed.
let seq = 0, first = true;
const send = (h, p, kind, gapS) => {
  const key = stopKeyOf(h);
  if (closedRun.has(key)) return { refused: closedRun.get(key) };
  if (closedRun.has("host:" + h)) return { refused: closedRun.get("host:" + h) };
  const over = budget(key, h); if (over) return { refused: over };
  if (!first) cp.spawnSync("sleep", [String(gapS)]);
  first = false;
  runCount.set(h, (runCount.get(h) || 0) + 1);
  const url = "https://" + h + p, i = seq++, hf = "/tmp/vd_104_vh_" + i + ".txt", bf = "/tmp/vd_104_vb_" + i + ".bin";
  const sentAt = new Date().toISOString(), t0 = Date.now();
  const r = cp.spawnSync("curl", ["-s", "--compressed", "-m", "60", "-A", AGENT, "-D", hf, "-o", bf, "-w", "%{http_code}", url], { encoding: "utf8", maxBuffer: 1 << 20 });
  const code = Number(String(r.stdout || "").trim().slice(-3)) || 0;
  let hdr = "", body = "";
  try { hdr = fs.readFileSync(hf, "utf8"); } catch { /* none */ }
  try { body = fs.readFileSync(bf, "utf8"); } catch { /* none */ }
  for (const x of [hf, bf]) { try { fs.rmSync(x, { force: true }); } catch { /* gone */ } }
  const err = code ? "" : "no answer (curl exit " + r.status + ")";
  const mk = err ? "" : challengeOf(code, hdr, body);
  appendJsonl(path.join(DIR, "requests", safe(key), utcDay(Date.now()) + ".jsonl"), { t: new Date().toISOString(), sentAt, ms: Date.now() - t0, script: SCRIPT, pid: process.pid, kind, key, host: h, url, status: code, bytes: body.length, err, marker: mk });
  const fail = (why) => { const n = (fails.get(h) || 0) + 1; fails.set(h, n); if (n >= 3) closedRun.set("host:" + h, n + " failures in a row on " + h + " (last: " + why + "): closed for this run"); };
  if (err) { fail(err); return { err, code: 0 }; }
  if (code === 429 || mk) { const reason = code === 429 ? "429" : "a challenge (" + mk + ")"; recordStop(key, h, reason, code, url, mk); return { stopped: reason, code }; }
  if (code >= 500) { fail("HTTP " + code); return { code, body, hdr }; }
  fails.set(h, 0);
  return { code, body, hdr };
};
// robots.txt as discovery reads it: the group naming board-discovery wins over "*"; longest match, Allow on a tie.
const robotsOf = (txt) => {
  const groups = []; let cur = null, ua = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!cur || !ua) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); } cur.agents.push(v.toLowerCase()); ua = true; continue; }
    ua = false; if (!cur) continue;
    if (k === "allow" || k === "disallow") cur.rules.push({ allow: k === "allow", p: v });
    else if (k === "crawl-delay" && Number.isFinite(Number(v)) && Number(v) >= 0) cur.delay = Number(v);
  }
  let use = groups.filter((g) => g.agents.some((a) => a === TOKEN || a.startsWith(TOKEN + "/")));
  if (!use.length) use = groups.filter((g) => g.agents.includes("*"));
  const ds = use.map((g) => g.delay).filter((d) => d !== null);
  return { rules: use.flatMap((g) => g.rules), delay: ds.length ? Math.max(...ds) : 0 };
};
const allowedBy = (rules, p) => {
  let best = null;
  for (const r of rules) {
    if (!r.p) continue;
    const re = new RegExp("^" + r.p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(p) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.allow))) best = r;
  }
  return best ? { allow: best.allow, rule: (best.allow ? "Allow: " : "Disallow: ") + best.p } : { allow: true, rule: "no rule matches" };
};
const inWindowOf = (v, j) => {
  const cut = now - 30 * DAY;
  const ok = (x) => { const n = typeof x === "number" ? x : Date.parse(String(x ?? "")); return Number.isFinite(n) && n >= cut; };
  if (v === "greenhouse") { const a = Array.isArray(j && j.jobs) ? j.jobs : []; return { open: a.length, inWindow: a.filter((x) => x && ok(x.first_published)).length }; }
  if (v === "ashby") { const a = (Array.isArray(j && j.jobs) ? j.jobs : []).filter((x) => x && x.isListed !== false); return { open: a.length, inWindow: a.filter((x) => ok(x.publishedAt)).length }; }
  const a = Array.isArray(j) ? j : []; return { open: a.length, inWindow: a.filter((x) => x && ok(x.createdAt)).length };
};

const ROBOTS_401 = ["api.ashbyhq.com"];
for (const [h, plan] of hosts) {
  const key = stopKeyOf(h);
  const H = { key, reads: 0, robots: null, closed: null, disallowed: [], allowed: [], gapS: null };
  out.hosts[h] = H;
  const shut = (why) => { H.closed = why; for (const b of plan.boards) if (!out.boards[b.key]) un(b, why); };
  const off = offReason(h); if (off) { shut(off); continue; }
  if (closedRun.has(key)) { shut(closedRun.get(key)); continue; }
  const c = closure(key); if (c) { closedRun.set(key, c); shut(c); continue; }
  const lk = lockHost(h); if (lk.why) { shut(lk.why); continue; }
  try {
    const pace = familyOf(h) === "lever.co" ? 1.15 : 1.1;
    const r = send(h, "/robots.txt", "robots", pace);
    if (r.refused) { shut(r.refused); continue; }
    H.reads++;
    if (r.stopped) { shut(closedRun.get(key)); continue; }
    if (r.err) { H.robots = { code: 0, verdict: "not-read" }; shut("robots.txt: " + r.err + ": the host is not read this run"); continue; }
    let rb = { rules: [], delay: 0 };
    if (r.code === 200) { rb = robotsOf(r.body); H.robots = { code: 200, verdict: "read", rules: rb.rules.length, delay: rb.delay }; }
    else if (r.code === 404 || r.code === 410) H.robots = { code: r.code, verdict: "no-rules" };
    else if (r.code === 401 && ROBOTS_401.includes(h)) H.robots = { code: 401, verdict: "no-rules", note: "the .103 R1 exception: api.ashbyhq.com answers 401 to every robots read" };
    else { H.robots = { code: r.code, verdict: "not-read" }; shut("robots.txt answered " + r.code + ": the host is not read this run"); continue; }
    const gap = Math.max(pace, rb.delay); H.gapS = gap;
    for (const x of plan.checks) { const a = allowedBy(rb.rules, x.path); (a.allow ? H.allowed : H.disallowed).push({ path: x.path, rule: a.rule, keys: x.keys.slice(0, 5) }); }
    for (const b of plan.boards) {
      const a = allowedBy(rb.rules, b.path);
      if (!a.allow) { H.disallowed.push({ path: b.path, rule: a.rule, keys: [b.key] }); un(b, "robots.txt disallows " + b.path + " (" + a.rule + ")"); continue; }
      const f = send(h, b.path, "get", gap);
      if (f.refused) { un(b, f.refused); continue; }
      H.reads++;
      if (f.stopped) { H.closed = closedRun.get(key); un(b, H.closed); continue; }
      if (f.err) { un(b, f.err + ", not retried"); continue; }
      if (f.code !== 200) { un(b, "the feed answered " + f.code + ", not retried"); continue; }
      let j; try { j = JSON.parse(f.body); } catch { un(b, "the feed answered non-JSON"); continue; }
      out.boards[b.key] = { why: b.why, state: "read", ...inWindowOf(L.vOf(b.key), j), at: new Date().toISOString() };
    }
  } finally { lk.names.forEach(release); }
}
out.ran = true;
done();
NODE

  VD104_H="$VD104_H" VD104_N="$VD104_N" VD104_STATE="$VD104_STATE" VD104_MANIFEST="$VD104_MANIFEST" VD104_NOTES="$VD104_NOTES" \
  VD104_MFROM="$VD104_MFROM" VD104_FIXTURE="$VD104_FIXTURE" VD104_DRAFT="$VD104_DRAFT" \
  VD104_SR_BEFORE="${VD104_SR_BEFORE:-}" VD104_B1_BOUND="${VD104_B1_BOUND:-}" VD104_LAP_BAR="${VD104_LAP_BAR:-}" VD104_QV="$VD104_QV" \
  VD104_KEYED="$([ -n "${RB_API_KEY_FRESH:-}" ] && echo 1)" VD104_INLINE_BATCH="$( [ -f "$VD104_BATCH_LIB" ] && (. "$VD104_BATCH_LIB" >/dev/null 2>&1; declare -F board_batch_lines >/dev/null) && echo 0 || echo 1)" \
  VD104_LAPS="${VD104_LAPS:-$HOME/.config/resumebooster/verify-state/cold-wraps.json}" node - <<'NODE'
const L = require("/tmp/vd_104_lib.js");
const fs = L.fs, E = process.env;
const HOUR = 3600000, MIN = 60000, now = Date.now();
const peek = (f) => { try { return fs.readFileSync(f, "utf8").slice(0, 160).replace(/\s+/g, " "); } catch { return "(no answer)"; } };
const say = (v, tag, s) => console.log(v + "  " + tag + ": " + s);
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const ms = (x) => (typeof x === "string" ? Date.parse(x) : NaN);
const serving = String(E.VD104_H || "").replace(/^job-board\./, "");
const tAt = (i) => { try { const t = Number(fs.readFileSync("/tmp/vd_104_st_" + i + ".t", "utf8").trim()) * 1000; return Number.isFinite(t) && t > 0 ? t : now; } catch { return now; } };
const reads = [];
for (let i = 0; i < Number(E.VD104_N); i++) { const st = L.read("/tmp/vd_104_st_" + i + ".json"); if (st && typeof st === "object" && !Array.isArray(st)) reads.push({ st, t: tAt(i), ss: st.sliceStats && typeof st.sliceStats === "object" ? st.sliceStats : null }); }
let state = {}; try { state = JSON.parse(fs.readFileSync(E.VD104_STATE, "utf8")) || {}; } catch { /* first run */ }
const save = () => { try { fs.mkdirSync(require("path").dirname(E.VD104_STATE), { recursive: true }); fs.writeFileSync(E.VD104_STATE, JSON.stringify(state, null, 1) + "\n"); } catch { /* best effort */ } };
const M = L.manifestOf(E.VD104_MANIFEST);
const cat = L.read("/tmp/vd_104_catalog.json");
const inCat = (k) => L.inCat(cat, k);
const mUse = M.present && M.json && M.ents.length > 0;
const noM = E.VD104_MFROM === "none" ? "the checkout carries no .104 manifest (" + E.VD104_FIXTURE + ": the hot lane has not merged) and no M-104 draft is at " + E.VD104_DRAFT : "no .104 manifest at " + E.VD104_MANIFEST;
// Read from M-104's draft, a line says so: the hot lane's fixture is the list .104 ships.
const fromDraft = E.VD104_MFROM === "draft" ? " (read from M-104's draft at " + E.VD104_MANIFEST + ": the hot lane's " + E.VD104_FIXTURE + " is not in this checkout)" : "";
const noUse = !M.present ? noM : "the manifest at " + E.VD104_MANIFEST + " yields no usable entry (see MAN), so this line is not judged";
const ents = mUse ? M.ents.filter((e) => L.live(e, cat)) : [];
const plan = L.read("/tmp/vd_104_plan.json") || { count: {}, rows: {}, fd: {}, sr: {} };
const F = L.read("/tmp/vd_104_feeds.json") || { ran: false, why: "the feed reader wrote nothing", hosts: {}, boards: {}, stops: [] };
const countOf = (k) => { const n = plan.count[k]; const j = n ? L.read("/tmp/vd_104_" + n + ".json") : null; return j && num(j.total) !== null ? j.total : null; };
const rowsOf = (k, limit) => { const n = plan.rows[k + "@" + limit]; const j = n ? L.read("/tmp/vd_104_" + n + ".json") : null; return j && Array.isArray(j.jobs) ? j.jobs.filter((r) => r && typeof r === "object") : null; };
const rowsFile = (k, limit) => "/tmp/vd_104_" + (plan.rows[k + "@" + limit] || "none") + ".json";
const feedOf = (k) => { const b = F.boards && F.boards[k]; return b && b.state === "read" && num(b.inWindow) !== null ? b.inWindow : null; };
const feedWhy = (k) => { const b = F.boards && F.boards[k]; return b ? (b.state === "read" ? "read" : b.reason) : (F.ran ? "not read" : F.why); };
const inline = E.VD104_INLINE_BATCH !== "0";

// ── the code lines: judged as soon as .104 answers ──
{ const tag = "MAN";
  const by = M.ents.reduce((o, e) => { o[e.act] = (o[e.act] || 0) + 1; return o; }, {});
  if (!M.present) say("INFO", tag, noM);
  else if (!M.json) say("FAIL", tag, E.VD104_MANIFEST + " is not JSON: " + peek(E.VD104_MANIFEST));
  else if (!M.ents.length && !M.unknown.length && !M.badKeys.length) say("FAIL", tag, E.VD104_MANIFEST + " yields no entry: it carries neither entries[] (or a top-level array) nor any of the grouped lists (repointed, conditionalRepoint, appended, renamed, retired, pruned, pruneIfDead, notAdded, labelIfEvidenced), so every manifest line would judge nothing");
  else if (M.unknown.length || M.badKeys.length) say("FAIL", tag, (M.unknown.length ? M.unknown.length + " entr(ies) carry an action outside M-104's vocabulary, first " + JSON.stringify(M.unknown.slice(0, 4)) + ". " : "") + (M.badKeys.length ? M.badKeys.length + " entr(ies) name no vendor:token key, first " + JSON.stringify(M.badKeys.slice(0, 4)) : "") + " (" + M.ents.length + " readable)");
  else { const cond = M.ents.filter((e) => !L.live(e, cat)).map((e) => e.key);
    say("PASS", tag, M.ents.length + " entr(ies), " + M.shape + " shape, by action " + JSON.stringify(by) + (M.keyless ? "; " + M.keyless + " not-added name(s) with no vendor key" : "") + (cond.length ? "; " + cond.length + " conditional entr(ies) this checkout's catalogue left out: " + JSON.stringify(cond.slice(0, 4)) : "") + fromDraft); } }

const S = reads.length ? reads[reads.length - 1].st : null;
{ const tag = "AS2"; const q = S && S.questionVendors;
  if (!Array.isArray(q)) say("FAIL", tag, "status carries no questionVendors list: " + peek("/tmp/vd_104_st_0.json"));
  else if (q.includes("ashby")) say("FAIL", tag, "status.questionVendors still lists ashby (" + JSON.stringify(q) + "): ASH-3 did not ship");
  else say("PASS", tag, "status.questionVendors " + JSON.stringify(q) + " lists no ashby"); }
const ash = L.read("/tmp/vd_104_ash.json");
const aid = ash && Array.isArray(ash.jobs) && ash.jobs[0] && typeof ash.jobs[0].id === "string" ? ash.jobs[0].id : null;
{ const tag = "AS1";
  if (!ash || !Array.isArray(ash.jobs)) say("FAIL", tag, "the Ashby sample list is unreadable: " + peek("/tmp/vd_104_ash.json"));
  else if (!aid) say("INFO", tag, "no Ashby posting is served, so there is none to ask about");
  else if (E.VD104_QV !== "absent") say("INFO", tag, "not asked: status lists ashby as a question reader (" + E.VD104_QV + "), so the call could read Ashby's form; AS2 judges the listing");
  else { const q = L.read("/tmp/vd_104_aq.json");
    if (!q || typeof q !== "object") say("FAIL", tag, aid + ": application-questions is unreadable: " + peek("/tmp/vd_104_aq.json"));
    else if (q.supported === false && (!("questions" in q) || (Array.isArray(q.questions) && q.questions.length === 0))) say("PASS", tag, aid + " answers supported:false with no questions" + (q.notReadReason ? " (" + String(q.notReadReason).slice(0, 100) + ")" : ""));
    else say("FAIL", tag, aid + " answers " + JSON.stringify(q).slice(0, 160) + ": job-board still reads Ashby's application form"); } }
{ const tag = "AS3"; const NRS = "not-read-on-this-surface";
  const formOf = (j, depth = 0) => { if (!j || typeof j !== "object" || depth > 4) return null; if (j.form && typeof j.form === "object" && "source" in j.form) return j.form; for (const v of Object.values(j)) { const f = formOf(v, depth + 1); if (f) return f; } return null; };
  const ix = L.read("/tmp/vd_104_v1.json"); const d = String(((ix && ix.modes) || {}).applicationForm || "");
  const tl = L.read("/tmp/vd_104_mcptools.json"); const tools = tl && tl.result && Array.isArray(tl.result.tools) ? tl.result.tools : null;
  const am = tools ? tools.find((t) => t && t.name === "apply_myself") : null; const ad = am ? String(am.description || "") : "";
  const bad = [], wait = [], good = [];
  if (!d) bad.push("the /v1 index answered no modes.applicationForm: " + peek("/tmp/vd_104_v1.json") + ".");
  else if (/Ashby/.test(d)) bad.push("the /v1 index's form reader still names Ashby: " + JSON.stringify(d.slice(0, 140)) + ".");
  if (!tools) bad.push("the connector's tools/list answered no tool list: " + peek("/tmp/vd_104_mcptools.json") + ".");
  else if (!am || !ad) bad.push("the connector lists no apply_myself with a description.");
  else if (/Ashby/.test(ad)) bad.push("the connector's apply_myself still names Ashby as a form reader: " + JSON.stringify(ad.slice(0, 140)) + ".");
  if (fs.existsSync("/tmp/vd_104_v1app.json")) { const f = formOf(L.read("/tmp/vd_104_v1app.json"));
    if (!f) bad.push("/v1's application answer for " + aid + " carries no form: " + peek("/tmp/vd_104_v1app.json") + ".");
    else if (f.source !== NRS) bad.push("/v1's application answer for " + aid + " reads form.source " + JSON.stringify(f.source) + ", not " + NRS + ".");
    else good.push("/v1"); }
  if (fs.existsSync("/tmp/vd_104_mcpapp.json")) { const j = L.read("/tmp/vd_104_mcpapp.json"); const r = j && j.result && typeof j.result === "object" ? j.result : null;
    const text = r ? String(((Array.isArray(r.content) ? r.content : [])[0] || {}).text || "") : "";
    const sc = r ? (r.structuredContent && typeof r.structuredContent === "object" ? r.structuredContent : (() => { try { return JSON.parse(text); } catch { return null; } })()) : null;
    const f = formOf(sc);
    if (!r) bad.push("the connector's apply_myself answered no result for " + aid + ": " + peek("/tmp/vd_104_mcpapp.json") + ".");
    else if (r.isError && /allowance is spent|Too many/i.test(text)) wait.push("the connector refused for the key's allowance, not the posting (" + text.slice(0, 80) + ")");
    else if (r.isError) bad.push("the connector's apply_myself refused " + aid + ": " + text.slice(0, 120) + ".");
    else if (!f && sc && sc.state && sc.state !== "open") wait.push("the posting is " + sc.state + " on the connector, so no form is stated");
    else if (!f) bad.push("the connector's apply_myself answer for " + aid + " carries no form: " + JSON.stringify(sc).slice(0, 120) + ".");
    else if (f.source !== NRS) bad.push("the connector's apply_myself answer for " + aid + " reads form.source " + JSON.stringify(f.source) + ", not " + NRS + ".");
    else good.push("the connector"); }
  if (bad.length) say("FAIL", tag, bad.join(" "));
  else if (good.length === 2) say("PASS", tag, "the /v1 index and the connector name no Ashby form reader, and both answer " + NRS + " for " + aid);
  else say("INFO", tag, "the /v1 index and the connector name no Ashby form reader" + (good.length ? "; " + good.join(" and ") + " answered " + NRS : "") + "; not judged until both answers are read: " + (E.VD104_KEYED !== "1" ? "RB_API_KEY_FRESH is unset, so neither keyed answer was asked" : !aid ? "no Ashby posting is served to ask about" : wait.join("; ") || "an answer is missing")); }

if (inline) { const tag = "PV1"; const adds = L.addsOf(ents);
  const prov = (e) => (Array.isArray(e.prov) ? e.prov.filter((x) => typeof x === "string" && x.trim()).join(" | ") : typeof e.prov === "string" ? e.prov.trim() : "");
  if (!mUse) say("INFO", tag, noUse);
  else if (!adds.length) say("INFO", tag, "the manifest lists no add");
  else { const none = adds.filter((e) => !prov(e)); const cc = adds.filter((e) => /common\s*crawl|commoncrawl|\bcdx\b/i.test(prov(e)));
    if (none.length || cc.length) say("FAIL", tag, (none.length ? none.length + " add(s) name no provenance: " + JSON.stringify(none.slice(0, 5).map((e) => e.key)) + ". " : "") + (cc.length ? cc.length + " add(s) rest on Common Crawl, which this program never uses: " + JSON.stringify(cc.slice(0, 5).map((e) => e.key)) : ""));
    else say("PASS", tag, adds.length + " add(s), each naming its provenance, none Common Crawl"); } }

{ const tag = "R1";
  const live = Object.entries(F.hosts || {}).filter(([, h]) => h && Array.isArray(h.disallowed) && h.disallowed.length);
  const liveTxt = "this run's robots.txt refuses the read path on " + JSON.stringify(live.map(([h, x]) => [h, x.disallowed[0].path, x.disallowed[0].rule, (x.disallowed[0].keys || [])[0] || null]));
  if (!mUse) { if (live.length) say("FAIL", tag, liveTxt); else say("INFO", tag, noUse + "; no new host is known to judge"); }
  else { const recs = L.newOf(ents).filter((e) => e.robots);
    const bad = recs.filter((e) => e.robots.allowed === false);
    const nh = L.newHostsOf(ents);
    const cover = (x) => { if (!x.host) return null; if (recs.some((e) => String(e.robots.host || "").toLowerCase() === x.host && e.robots.allowed === true)) return "record"; const h = F.hosts && F.hosts[x.host]; return h && Array.isArray(h.allowed) && h.allowed.some((a) => a.path === x.path) ? "read " + h.robots.code : null; };
    const lack = nh.filter((x) => !cover(x));
    if (bad.length || live.length) say("FAIL", tag, (bad.length ? bad.length + " new board(s) whose recorded robots read refuses the read path: " + JSON.stringify(bad.slice(0, 5).map((e) => [e.key, e.robots.host ?? null, e.robots.status ?? null])) + ". " : "") + (live.length ? liveTxt : ""));
    else if (!nh.length) say("INFO", tag, "no new board reads from a new host (the shared Greenhouse, Ashby, Lever and Workable hosts are carried); " + recs.length + " recorded robots read(s) allow their path");
    else if (lack.length) say("INFO", tag, "no robots record and no robots read this run for " + lack.length + " of " + nh.length + " new host(s) [host, first key, why]: " + JSON.stringify(lack.slice(0, 6).map((x) => [x.host, x.keys[0], x.host && F.hosts && F.hosts[x.host] && F.hosts[x.host].closed ? F.hosts[x.host].closed : x.host ? (F.ran ? "not read this run" : F.why) : "no read host known here"])) + "; R1 is not judged until each is covered");
    else say("PASS", tag, nh.length + " new host(s), each with a recorded robots read or this run's robots read allowing its read path: " + JSON.stringify(nh.slice(0, 6).map((x) => [x.host, x.path, cover(x)]))); } }

// DK: the database size, never a gate. RB1: the deploy notes' .104 entry.
const notes = (() => { try { return fs.readFileSync(E.VD104_NOTES, "utf8"); } catch { return null; } })();
const blk = (() => { if (!notes) return null; const i = notes.search(/^## 2026-09-09\.104(?![-\w])/m); if (i < 0) return null; const rest = notes.slice(i + 1); const j = rest.search(/^## /m); return j < 0 ? notes.slice(i) : notes.slice(i, i + 1 + j); })();
const lo = reads.filter((r) => r.ss && r.ss.build === serving).pop() || null;
const since = lo ? ms(lo.ss.buildSince) : NaN;
const ageH = Number.isFinite(since) ? (now - since) / HOUR : null;
{ const tag = "DK"; const why = "disk space never gates adding permission-free jobs (the owner, 2026-11-19, diskNoGate_2026_11_19), so no dated reading is asked for and this line never blocks";
  const has = !!S && Object.prototype.hasOwnProperty.call(S, "dbBand"); const b = has ? S.dbBand : null;
  const gb = b && typeof b === "object" ? num(b.gb) : null; const band = b && typeof b === "object" && typeof b.band === "string" ? b.band : null;
  const near = (gb !== null && gb >= 34) || band === "\u226534";
  if (!S) say("INFO", tag, why + "; no status read answered, so no database size is read");
  else if (!has || !b || typeof b !== "object") say("INFO", tag, why + "; status carries " + (has ? "dbBand " + JSON.stringify(b) + " (cost2's ring has stamped no size yet)" : "no dbBand") + ", so no database size is printed");
  else say("INFO", tag, (near ? "the database is near 36 GB, where the disk autoscale changes the bill: tell the owner. " : "") + "database " + (gb !== null ? gb + " GB, " : "") + "band " + JSON.stringify(band) + " at " + JSON.stringify(b.at ?? null) + "; " + why); }
{ const tag = "RB1";
  const i = blk ? blk.search(/^\s*(?:#+\s*|-\s*)?ROLLBACK\b/im) : -1;
  if (!blk) say("INFO", tag, "the deploy notes (" + E.VD104_NOTES + ") carry no ## 2026-09-09.104 entry yet: RB1 is judged once the entry exists");
  else if (i < 0) say("FAIL", tag, "the .104 entry has no ROLLBACK paragraph");
  else { let t = blk.slice(i); const e = t.slice(1).search(/\n\s*\n(?=[A-Z][A-Z0-9 ()/-]{3,}[.:]|#)/); if (e >= 0) t = t.slice(0, e + 1);
    const back = [...t.matchAll(/(redeploy|roll(?:ing)?\s+back\s+to|back\s+to)\s+(?:job-board\s+)?[`\x27"]?(?:job-board\.)?(?:2026-09-09)?\.103\b/gi)].filter((m) => !/never|\bnot\b|n\x27t|instead of|rather than/i.test(t.slice(Math.max(0, m.index - 40), m.index)));
    if (back.length) say("FAIL", tag, "the .104 rollback redeploys .103 (" + JSON.stringify(back[0][0]) + "), which restores job-board's Ashby form read: the rollback is .104-r");
    else if (!/\.104-r\b/.test(t)) say("FAIL", tag, "the .104 rollback does not name .104-r (a .104 build with the catalogue reverted and ASH-1 kept)");
    else say("PASS", tag, "the .104 rollback names .104-r and redeploys no .103"); } }

// ── the data lines: wait for a slice of this build ──
const clock = !S ? "no status read answered JSON" : !reads[reads.length - 1].ss ? "status carries no sliceStats" : !lo ? "sliceStats.build is " + reads[reads.length - 1].ss.build + ", not the serving " + serving + ": no slice of this build has run yet" : ageH === null ? "status states no sliceStats.buildSince" : "the first slice of this build was " + ageH.toFixed(1) + " h ago";
say("INFO", "clock", clock + "; " + reads.length + " status read(s); feeds: " + (F.ran ? Object.entries(F.hosts || {}).map(([h, x]) => h + " " + x.reads + " request(s)" + (x.closed ? " (" + x.closed + ")" : "")).join("; ") || "none planned" : F.why));
const DATA = ["RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UJ1", "WMA1", "UNDER1", ...(inline ? ["ID1", "SR1", "FD1"] : []), "B1", "H1", "G2", "L", "FR1"];
if (!S) { for (const t of DATA) say("FAIL", t, "no status read answered JSON: " + peek("/tmp/vd_104_st_0.json")); say("INFO", "SMP", "unverified: needs the T3 one-minute poll series"); process.exit(0); }
if (!lo || ageH === null) { for (const t of DATA) say("INFO", t, "waits for a slice of this build (" + clock + ")"); say("INFO", "SMP", "unverified: needs the T3 one-minute poll series"); process.exit(0); }
if (state.build !== serving) state = { build: serving };
delete state.stops;
for (const k of ["passEnds", "wraps", "fresh", "boot", "ha1Served"]) if (!Array.isArray(state[k])) state[k] = [];

// Pass ends and laps of this build, kept across runs.
const pe = S.passEnd && typeof S.passEnd === "object" ? S.passEnd : null;
if (pe && ms(pe.startedAt) > since) { const r = { startedAt: pe.startedAt, doneAt: pe.doneAt ?? null }; const i = state.passEnds.findIndex((x) => x.startedAt === r.startedAt); if (i < 0) state.passEnds.push(r); else state.passEnds[i] = r; state.passEnds = state.passEnds.slice(-6); }
const passEndDone = state.passEnds.some((x) => ms(x.doneAt) > since);
const peWhy = passEndDone ? "after a pass end of this build" : "no pass end of this build has finished yet";
{ const w = num(S.lastWrapMin), wa = ms(S.lastWrapAt); if (w !== null && Number.isFinite(wa) && wa - w * MIN >= since && !state.wraps.some((x) => x[0] === wa)) state.wraps.push([wa, w]); state.wraps = state.wraps.sort((a, b) => a[0] - b[0]).slice(-10); }
const laps = state.wraps.length;
const lapEnd = laps ? state.wraps[0][0] : null;
const afterLap24 = lapEnd !== null && now - lapEnd >= 24 * HOUR;
const lapWhy = laps ? laps + " lap(s) of this build; the first ended " + new Date(lapEnd).toISOString() : "no lap of this build has ended yet";

// RP4: the repoints follow their feed.
{ const tag = "RP4"; const reps = L.repointsOf(ents);
  if (!mUse) say("INFO", tag, noUse);
  else if (!reps.length) say("INFO", tag, "the manifest lists no C1 or A1 repoint");
  else { const c = reps.map((e) => ({ k: e.key, n: countOf(e.key), f: feedOf(e.key), why: feedWhy(e.key) }));
    const bad = c.filter((x) => x.n === null); const meas = c.filter((x) => x.n !== null && x.f !== null);
    const zero = meas.filter((x) => x.n === 0 && x.f > 0); const spread = meas.filter((x) => Math.abs(x.n - x.f) > Math.max(3, 0.15 * x.f));
    const s = meas.length + " of " + c.length + " repoint(s) re-read; " + (c.length - meas.length) + " unmeasured" + (c.length > meas.length ? " (first: " + c.find((x) => x.f === null).k + ", " + c.find((x) => x.f === null).why + ")" : "");
    if (bad.length) say("FAIL", tag, bad.length + " repointed board count(s) unreadable, first " + bad[0].k);
    else if (afterLap24 && zero.length) say("FAIL", tag, zero.length + " repoint(s) serve 0 a lap + 24 h on while their feed lists in-window postings: " + JSON.stringify(zero.slice(0, 6).map((x) => [x.k, x.n, x.f])));
    else if (ageH >= 48 && spread.length) say("FAIL", tag, spread.length + " repoint(s) outside max(3, 15%) of their feed 48 h on [key, served, feedNow]: " + JSON.stringify(spread.slice(0, 6).map((x) => [x.k, x.n, x.f])));
    else if (ageH < 48) say("INFO", tag, s + " (judged 48 h after buildSince); served/feed " + JSON.stringify(meas.slice(0, 6).map((x) => [x.k, x.n, x.f])));
    else if (!meas.length) say("INFO", tag, s + ": nothing re-read to judge");
    else say("PASS", tag, s + ", each within max(3, 15%) of its feed"); } }

// HA1: the adds on its list serve, unless this run's re-read of the feed lists nothing in the window. An add this
// checkout's catalogue does not carry can never serve, so it FAILs at once. No reader here re-reads Teamtailor, so a
// named board is held to the 2026-11-19 read: never having served at this build a lap + 24 h on FAILs.
{ const tag = "HA1"; const adds = mUse ? L.haOf(ents) : [];
  if (!mUse) say("INFO", tag, noUse);
  else { const then = new Map(L.HA1_READ_1119);
    const c = adds.map((e) => ({ k: e.key, n: countOf(e.key), re: feedOf(e.key), freeze: e.inWindow, why: feedWhy(e.key), cat: inCat(e.key), ha1: e.ha1 || null, then: e.ha1 ? then.get(e.ha1) ?? null : null }));
    // Which adds have served a row in any run at this build (state resets with the build).
    for (const x of c) if (x.n > 0 && !state.ha1Served.includes(x.k)) state.ha1Served.push(x.k);
    const out = adds.filter((e) => e.unlisted).map((e) => e.key);
    const list = " (HA1's list: the C2/C4/C5/C6/B1 adds and " + L.HA1_ADD.map(([k]) => k).join(", ") + (out.length ? ", " + out.length + " of them judged by default key because the manifest names none: " + JSON.stringify(out) : "") + "; never " + L.HA1_DROP.join(" or ") + ")";
    const bad = c.filter((x) => x.n === null);
    const absent = c.filter((x) => x.cat === false);
    const fail = c.filter((x) => x.n === 0 && x.re !== null && x.re > 0);
    const never = c.filter((x) => x.ha1 && x.n === 0 && x.re === null && x.then !== null && x.then > 0 && !state.ha1Served.includes(x.k));
    const excused = c.filter((x) => x.n === 0 && x.re === 0);
    const un0 = c.filter((x) => x.n === 0 && x.re === null && !never.includes(x));
    const serve = c.filter((x) => x.n > 0).length;
    const as = (x) => (!x.ha1 ? "a manifest add" : x.k === x.ha1 ? "named, by its default key" : "named " + x.ha1 + ", by the manifest's key");
    if (bad.length || absent.length) say("FAIL", tag, [bad.length ? bad.length + " add count(s) unreadable, first " + bad[0].k + "." : "", absent.length ? absent.length + " add(s) on the list are not in this checkout's catalogue (supabase/functions/job-board/sources.ts), so .104 can never serve them [key, judged as]: " + JSON.stringify(absent.slice(0, 8).map((x) => [x.k, as(x)])) + "." : ""].filter(Boolean).join(" ") + list);
    else if (!afterLap24) say("INFO", tag, serve + " of " + c.length + " add(s) serve (" + lapWhy + "; judged a lap + 24 h on)" + list);
    else if (fail.length || never.length) say("FAIL", tag, [fail.length ? fail.length + " add(s) serve no row a lap + 24 h on, though this run's re-read of their feed lists in-window postings [key, served, re-read]: " + JSON.stringify(fail.slice(0, 8).map((x) => [x.k, x.n, x.re])) + "." : "", never.length ? never.length + " named board(s) have served no row in any run at this build a lap + 24 h on, though the permission-free read of 2026-11-19 listed in-window postings, and no reader here re-reads their feed (a token or host .104 cannot read) [key, served, in-window 2026-11-19]: " + JSON.stringify(never.slice(0, 8).map((x) => [x.k, x.n, x.then])) + "." : ""].filter(Boolean).join(" ") + list);
    else if (un0.length) say("INFO", tag, un0.length + " add(s) serve no row and their feed was not re-read this run, so they are unmeasured, not judged [key, freeze in-window, why]: " + JSON.stringify(un0.slice(0, 8).map((x) => [x.k, x.freeze, x.ha1 && state.ha1Served.includes(x.k) ? "served earlier at this build; " + x.why : x.why])) + "; " + serve + " of " + c.length + " serve" + list);
    else say("PASS", tag, c.length + " add(s): " + serve + " serve" + (excused.length ? ", " + excused.length + " serve none and this run's re-read lists 0 in the window " + JSON.stringify(excused.slice(0, 6).map((x) => x.k)) : "") + list); } }

// AG1, AG2, MILL: the recruitment-firm boards.
const C3 = L.c3Of(ents), C9 = L.c9Of(ents);
{ const tag = "AG1"; const keys = [...C3.map((k) => [k, 20]), ...C9.map((k) => [k, 20])];
  const got = keys.map(([k, l]) => ({ k, L: rowsOf(k, l), f: rowsFile(k, l) }));
  const bad = got.filter((g) => !g.L); const all = got.flatMap((g) => (g.L || []).map((r) => ({ k: g.k, r })));
  const off = all.filter((x) => x.r.agency !== true);
  if (bad.length) say("FAIL", tag, bad.length + " labelled board list(s) unreadable, first " + bad[0].k + ": " + peek(bad[0].f));
  else if (!all.length) say("INFO", tag, "the " + keys.length + " labelled board(s) serve no row to judge");
  else if (ageH < 24) say("INFO", tag, (all.length - off.length) + " of " + all.length + " sampled row(s) carry agency true (judged 24 h after buildSince)");
  else if (off.length) say("FAIL", tag, off.length + " of " + all.length + " sampled row(s) of a labelled board lack agency true, first " + off[0].k + " " + JSON.stringify(off[0].r.id ?? null));
  else say("PASS", tag, all.length + " sampled row(s) of " + got.filter((g) => g.L.length).length + " labelled board(s) all carry agency true"); }
const OV = Array.isArray(S.oversizeBoards) ? S.oversizeBoards : null;
const ovOf = (k) => (OV || []).find((e) => L.oversizeKey(e) === k) || null;
{ const tag = "AG2"; const c = C3.map((k) => ({ k, n: countOf(k), w: num((ovOf(k) || {}).inWindow) }));
  const bad = c.filter((x) => x.n === null); const empty = c.filter((x) => x.n === 0 && x.w !== null && x.w > 0);
  const s = JSON.stringify(c.map((x) => [x.k, x.n, x.w]));
  if (bad.length) say("FAIL", tag, "unreadable count for " + bad.map((x) => x.k).join(", "));
  else if (laps >= 2 && empty.length) say("FAIL", tag, empty.length + " recruitment-firm board(s) serve 0 after two laps though their reader counted in-window postings [key, served, inWindow]: " + JSON.stringify(empty.map((x) => [x.k, x.n, x.w])));
  else say("INFO", tag, "[key, served, WB-INST inWindow] " + s + " (" + lapWhy + ")"); }
{ const tag = "MILL"; const got = C3.map((k) => ({ k, L: rowsOf(k, 100), f: rowsFile(k, 100) }));
  const bad = got.filter((g) => !g.L);
  if (bad.length) say("FAIL", tag, bad.length + " recruitment-firm list(s) unreadable, first " + bad[0].k + ": " + peek(bad[0].f));
  else say("INFO", tag, "[key, rows, distinct titles per 100 rows, largest same-title city count] " + JSON.stringify(got.map((g) => { const t = new Map(); for (const r of g.L) { const k = String(r.title ?? "").trim().toLowerCase(); if (!t.has(k)) t.set(k, new Set()); t.get(k).add(String(r.location ?? "").trim().toLowerCase()); }
    return [g.k, g.L.length, g.L.length ? Math.round((t.size / g.L.length) * 100) : null, Math.max(0, ...[...t.values()].map((x) => x.size))]; })) + " (the owner ruled: nothing is held automatically)"); }

// RT2: ApexFocusGroup is gone.
{ const tag = "RT2"; const has = inCat(L.AFG); const n = countOf(L.AFG);
  if (has === true) say("FAIL", tag, "workable:afg is still in this checkout's catalogue (the paid research-panel feed retires under OD1(a))");
  else if (n === null) say("FAIL", tag, "workable:afg's count is unreadable");
  else if (passEndDone && n > 0) say("FAIL", tag, "workable:afg serves " + n + " row(s) after the first pass end");
  else if (!passEndDone || has === null) say("INFO", tag, "workable:afg serves " + n + "; catalogue " + (has === null ? "unreadable here (VD104_CATALOG sets it)" : "without it") + " (" + peWhy + ")");
  else say("PASS", tag, "workable:afg is out of the catalogue and serves no row after the first pass end"); }

// N1: no new board prints its slug when its feed names it otherwise.
const nrm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
{ const tag = "N1"; const adds = ents.filter((e) => (e.act === "append" || e.act === "readmit") && e.name && nrm(e.name) && nrm(e.name) !== nrm(L.tOf(e.key)));
  if (!mUse) say("INFO", tag, noUse);
  else if (!adds.length) say("INFO", tag, "no new board's name differs from its slug");
  else { const got = adds.map((e) => ({ e, L: rowsOf(e.key, 20), f: rowsFile(e.key, 20) })); const bad = got.filter((g) => !g.L);
    const slug = got.filter((g) => g.L && g.L.some((r) => nrm(r.company) === nrm(L.tOf(g.e.key))));
    const judged = got.filter((g) => g.L && g.L.length);
    if (bad.length) say("FAIL", tag, bad.length + " add list(s) unreadable, first " + bad[0].e.key + ": " + peek(bad[0].f));
    else if (slug.length) say("FAIL", tag, slug.map((g) => g.e.key + " serves as " + JSON.stringify(g.L.find((r) => nrm(r.company) === nrm(L.tOf(g.e.key))).company) + ", not " + JSON.stringify(g.e.name)).slice(0, 5).join("; "));
    else if (!judged.length) say("INFO", tag, "no new board whose name differs from its slug serves a row yet");
    else say("PASS", tag, judged.length + " new board(s) serve under a name, not their slug"); } }

// SM1: SurveyMonkey's old Workday key leaves when it was a repoint.
{ const tag = "SM1"; const sm = mUse ? L.smOf(M.ents) : null;
  if (!mUse) say("INFO", tag, noUse);
  else if (!sm) say("INFO", tag, "the manifest pairs no old key with SurveyMonkey: it is an add, so nothing leaves");
  else if (sm.conditional && inCat(sm.old) !== false) say("INFO", tag, inCat(sm.old) === true ? "this checkout still carries " + sm.old + ": the conditional repoint was not taken, SurveyMonkey is an add and nothing leaves" : "the SurveyMonkey repoint is conditional and this checkout's catalogue is unread here (VD104_CATALOG sets it)");
  else { const n = countOf(sm.old);
    if (n === null) say("FAIL", tag, sm.old + "'s count is unreadable");
    else if (!passEndDone) say("INFO", tag, sm.old + " serves " + n + " (" + peWhy + ")");
    else if (n > 0) say("FAIL", tag, sm.old + " serves " + n + " row(s) after the first pass end, though " + sm.key + " replaced it");
    else say("PASS", tag, sm.old + " serves no row after the first pass end; " + sm.key + " carries SurveyMonkey"); } }

// LV1: Lever's gate is wired and sees reads.
{ const tag = "LV1"; const P = S.pacing; const lv = P && typeof P === "object" ? P["api.lever.co"] : null; const reads0 = !(lv && num(lv.reads) > 0);
  if (!P || typeof P !== "object" || Array.isArray(P)) say("FAIL", tag, "status carries no pacing object");
  else if (!reads0 && num(lv.minGapMs) !== null && lv.minGapMs < 1000) say("FAIL", tag, "api.lever.co minGapMs " + lv.minGapMs + " is under 1,000 ms");
  else if (laps && reads0) say("FAIL", tag, "api.lever.co shows no paced read after a lap (" + JSON.stringify(lv ?? null) + "): the gate is blind");
  else if (reads0) say("INFO", tag, "no paced Lever read yet (" + lapWhy + ")");
  else if (!laps) say("INFO", tag, "api.lever.co reads " + lv.reads + ", minGapMs " + lv.minGapMs + " (" + lapWhy + ")");
  else say("PASS", tag, "api.lever.co reads " + lv.reads + ", minGapMs " + lv.minGapMs + " over a lap"); }

// WB1: every oversize board states what it read.
{ const tag = "WB1";
  if (!OV) say("FAIL", tag, "status carries no oversizeBoards list");
  else if (!OV.length) say("INFO", tag, "no oversize board is listed");
  else { const lack = OV.filter((e) => num(e && e.got) === null || num(e && e.inWindow) === null);
    say("INFO", "WB1 served", "[key, served, inWindow, got] " + JSON.stringify(OV.slice(0, 20).map((e) => { const k = L.oversizeKey(e); return [k, k ? countOf(k) : null, num(e && e.inWindow), num(e && e.got)]; })));
    if (lack.length && ageH >= 24) say("FAIL", tag, lack.length + " of " + OV.length + " oversize entr(ies) lack got or inWindow 24 h after buildSince, first " + JSON.stringify(L.oversizeKey(lack[0])));
    else if (lack.length) say("INFO", tag, lack.length + " of " + OV.length + " entr(ies) lack got/inWindow (judged 24 h after buildSince)");
    else say("PASS", tag, "each of " + OV.length + " oversize entr(ies) states got and inWindow"); } }

// AGE1: the listed roles the window left out, counted per board in five age bands.
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const lapLate = (what) => (laps ? " after a lap of this build: " + what : " (" + lapWhy + "; FAIL once a lap has ended)");
{ const tag = "AGE1"; const A = S.agedInFeed; const B = L.BANDS, U0 = L.UNDATED;
  if (!isObj(A)) say(laps ? "FAIL" : "INFO", tag, "status carries no agedInFeed (AGED-INST)" + lapLate("the five-band counter is not serving"));
  else { const bands = isObj(A.bands) ? A.bands : null; const byV = isObj(A.byVendor) ? A.byVendor : null;
    const missing = B.filter((k) => !bands || num(bands[k]) === null);
    const rowOf = (v) => { const x = isObj(byV[v]) ? byV[v] : {}; return B.map((k) => num(x[k]) ?? 0); };
    const undatedOff = byV ? Object.keys(byV).filter((v) => !L.UNDATED_VENDORS.includes(v) && rowOf(v)[B.indexOf(U0)] > 0) : [];
    const b = num(A.boards); const den = num(A.visited) ?? (laps ? num(S.catalogSize) : null);
    const pct = b !== null && den ? ((b / den) * 100).toFixed(1) + "%" : null;
    const sum = (r) => r.slice(1).reduce((t, x) => t + x, 0);
    say("INFO", "AGE1 totals", "roles listed but dated past our window, in what we read, by band " + JSON.stringify(B) + ": " + JSON.stringify(B.map((k) => (bands ? num(bands[k]) : null))) + "; [vendor, ...bands] " + (byV ? JSON.stringify(Object.keys(byV).map((v) => [v, ...rowOf(v)]).sort((x, y) => sum(y) - sum(x)).slice(0, 25)) : "(no byVendor)") + "; dated total " + num(A.total) + "; " + b + " board(s) state all five of " + num(A.visited) + " visited since the deploy (the undated band never sizes " + L.UNDATED_VENDORS.join(", ") + ")");
    const why = [];
    if (missing.length) why.push("a missing band: agedInFeed.bands lacks " + JSON.stringify(missing) + " (each of " + JSON.stringify(B) + " must be a number)");
    if (!byV) why.push("agedInFeed states no byVendor, so the undated band cannot be judged per vendor");
    else if (undatedOff.length) why.push("the undated band is non-zero on " + JSON.stringify(undatedOff.map((v) => [v, rowOf(v)[B.indexOf(U0)]])) + ", though only " + L.UNDATED_VENDORS.join(", ") + " drop or re-stamp dates");
    if (b === null) why.push("agedInFeed states no boards count");
    else if (den !== null && den > 0 && b / den < 0.9) why.push(b + " of " + den + " board(s) visited state all five bands (" + pct + ", under 90%)");
    if (why.length) say("FAIL", tag, why.join("; "));
    else if (den === null || den <= 0) say("INFO", tag, b + " board(s) state all five bands; no visited count yet (" + lapWhy + "; judged against agedInFeed.visited, or the catalogue once a lap has visited it)");
    else say("PASS", tag, b + " of " + den + " board(s) visited state all five bands (" + pct + "); the undated band is non-zero only on " + L.UNDATED_VENDORS.join(", ")); } }

// UJ1 and WMA1: the federal feed's own whole count once a lap, the lap's read under the search API's 10,000, and who may apply.
const UJ = isObj(S.usajobs) ? S.usajobs : null;
const noUJ = "status carries no usajobs object (" + String(JSON.stringify(S.usajobs ?? null)).slice(0, 80) + ")";
{ const tag = "UJ1";
  if (!UJ) say(laps ? "FAIL" : "INFO", tag, noUJ + lapLate("the federal count is not serving"));
  else { const ft = num(UJ.feedTotal), rl = num(UJ.readThisLap);
    const cj = L.read("/tmp/vd_104_" + (plan.usajobs || "none") + ".json"); const carried = cj && num(cj.total) !== null ? cj.total : null;
    say("INFO", "UJ1 carried", "the feed's own count " + ft + " against " + carried + " federal row(s) the board carries (one vendor-scoped countOnly); this lap read " + rl + (ft && carried !== null ? " (" + ((carried / ft) * 100).toFixed(1) + "% carried)" : ""));
    if (rl !== null && rl > 10000) say("FAIL", tag, "readThisLap " + rl + " is over 10,000, the most the search API pages to: the lap's federal read is miscounted");
    else if (ft === null || ft <= 0) say(laps ? "FAIL" : "INFO", tag, "feedTotal " + JSON.stringify(UJ.feedTotal ?? null) + lapLate("the once-a-lap count did not land"));
    else if (rl === null) say(laps ? "FAIL" : "INFO", tag, "feedTotal " + ft + ", but readThisLap is " + JSON.stringify(UJ.readThisLap ?? null) + lapLate("the lap's read is not counted"));
    else say("PASS", tag, "feedTotal " + ft + "; readThisLap " + rl + " (at most 10,000)"); } }
{ const tag = "WMA1";
  if (!UJ) say(laps ? "FAIL" : "INFO", tag, noUJ + lapLate("who may apply is not counted"));
  else { const lb = num(UJ.labelled), rd = num(UJ.readSinceDeploy);
    const s = lb + " of " + rd + " federal row(s) read since the deploy carry who may apply" + (lb !== null && rd ? " (" + ((lb / rd) * 100).toFixed(1) + "%)" : "");
    if (lb === null || rd === null) say(laps ? "FAIL" : "INFO", tag, "usajobs states labelled " + JSON.stringify(UJ.labelled ?? null) + " and readSinceDeploy " + JSON.stringify(UJ.readSinceDeploy ?? null) + lapLate("who may apply is not counted"));
    else if (lb > rd) say("FAIL", tag, s + ": more labelled than read, so the two counts disagree");
    else if (rd === 0) say(laps ? "FAIL" : "INFO", tag, laps ? "no federal row read since the deploy in a whole lap, so who may apply is unjudgeable" : "no federal row read since the deploy yet (" + lapWhy + ")");
    else if (rd < 200 && !laps) say("INFO", tag, s + " (judged from 200 rows read or a lap)");
    else if (lb / rd < 0.95) say("FAIL", tag, s + ": under 95%");
    else say("PASS", tag, s); } }

// UNDER1: the big AI and tech boards serve what their feeds list.
{ const tag = "UNDER1"; const c = L.UNDER.map((k) => ({ k, n: countOf(k), f: feedOf(k), why: feedWhy(k) }));
  const bad = c.filter((x) => x.n === null); const meas = c.filter((x) => x.n !== null && x.f !== null); const low = meas.filter((x) => x.n < 0.85 * x.f);
  const s = "[key, served, in-window re-read] " + JSON.stringify(c.map((x) => [x.k, x.n, x.f])) + "; " + (c.length - meas.length) + " unmeasured" + (c.length > meas.length ? " (" + c.find((x) => x.f === null).why + ")" : "");
  if (bad.length) say("FAIL", tag, bad.length + " served count(s) unreadable, first " + bad[0].k);
  else if (ageH < 48) say("INFO", tag, s + " (judged 48 h after buildSince)");
  else if (low.length) say("FAIL", tag, low.length + " board(s) serve under 85% of their feed's in-window postings: " + JSON.stringify(low.map((x) => [x.k, x.n, x.f])));
  else if (!meas.length) say("INFO", tag, s + ": nothing re-read to judge");
  else say("PASS", tag, s); }

if (inline) {
  // ID1: the batch serves under its gate's identity name (case-sensitive, legal suffixes allowed).
  { const tag = "ID1"; const suf = (s) => String(s ?? "").trim().replace(/[\s,]+(inc\.?|incorporated|llc|l\.l\.c\.|ltd\.?|limited|plc|gmbh|ag|sa|s\.a\.|b\.v\.|bv|corp\.?|corporation|co\.?|company|pty\.?\s*ltd\.?|sas|srl|oy|ab|as|aps|nv)$/i, "").trim();
    const scope = ents.filter((e) => e.name && ((e.act === "append" && /^(C4|B1)$/.test(e.item)) || (e.act === "name" && afterLap24)));
    if (!mUse) say("INFO", tag, noUse);
    else if (!scope.length) say("INFO", tag, "no named C4/B1 add (or C7 name past a lap + 24 h) to judge");
    else { const got = scope.map((e) => ({ e, L: rowsOf(e.key, 20), f: rowsFile(e.key, 20) })); const bad = got.filter((g) => !g.L);
      const off = got.filter((g) => g.L && g.L.some((r) => suf(r.company) !== suf(g.e.name))); const judged = got.filter((g) => g.L && g.L.length);
      if (bad.length) say("FAIL", tag, bad.length + " list(s) unreadable, first " + bad[0].e.key + ": " + peek(bad[0].f));
      else if (off.length) say("FAIL", tag, off.slice(0, 5).map((g) => g.e.key + " serves as " + JSON.stringify(g.L.find((r) => suf(r.company) !== suf(g.e.name)).company) + ", not " + JSON.stringify(g.e.name)).join("; "));
      else if (!judged.length) say("INFO", tag, "none of " + scope.length + " board(s) serves a row yet");
      else say("PASS", tag, judged.length + " board(s) serve under their identity name"); } }
  // SR1: the searched roles keep their reach.
  { const tag = "SR1"; const roles = L.rolesOf(M.json ? L.read(E.VD104_MANIFEST) : null, E.VD104_SR_BEFORE);
    if (!roles.length) say("INFO", tag, M.present ? "the manifest records no searchedRoles readings (VD104_SR_BEFORE names a file of them)" : noM);
    else { const c = roles.map((r) => { const j = plan.sr[r.q] ? L.read("/tmp/vd_104_" + plan.sr[r.q] + ".json") : null; return { q: r.q, before: num(r.before), n: j && num(j.total) !== null ? j.total : null }; });
      const low = c.filter((x) => x.n !== null && x.before !== null && x.n < 0.98 * x.before); const un = c.filter((x) => x.n === null || x.before === null);
      const s = "[role, before, now] " + JSON.stringify(c.map((x) => [x.q, x.before, x.n]));
      if (low.length) say("FAIL", tag, low.length + " searched role(s) more than 2% under their pre-deploy reading: " + JSON.stringify(low.map((x) => [x.q, x.before, x.n])));
      else if (un.length === c.length) say("INFO", tag, s + " (every count unavailable)");
      else say("PASS", tag, s + (un.length ? "; " + un.length + " unavailable (INFO)" : "")); } }
  // FD1: the adds' served category shares, for the changelog.
  { const tag = "FD1"; const vs = Object.entries(plan.fd || {});
    if (!mUse) say("INFO", tag, noUse);
    else if (!vs.length) say("INFO", tag, "the manifest lists no add");
    else { const got = vs.map(([v, n]) => ({ v, j: L.read("/tmp/vd_104_" + n + ".json"), f: "/tmp/vd_104_" + n + ".json" })); const bad = got.filter((g) => !g.j || !Array.isArray(g.j.jobs));
      if (bad.length) say("FAIL", tag, "the adds' " + bad[0].v + " sample is unreadable: " + peek(bad[0].f));
      else { const rs = got.flatMap((g) => g.j.jobs.filter((r) => r && typeof r === "object")); const by = {}; for (const r of rs) { const k = String(r.category ?? "other"); by[k] = (by[k] || 0) + 1; }
        say("INFO", tag, rs.length + " sampled row(s) of the adds by category: " + JSON.stringify(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, Math.round((n / rs.length) * 100) + "%"]))); } } }
}

// B1: the bootstrap seed holds only what is new, and never refills.
{ const tag = "B1"; const cs = num(S.catalogSize);
  for (const r of reads) { const b = r.st.bootstrapQueue; if (b && b.forVersion === serving && typeof b.pending === "number" && !state.boot.some((x) => x[0] === r.t)) state.boot.push([r.t, b.pending, num(r.st.catalogSize)]); }
  state.boot = state.boot.sort((a, b) => a[0] - b[0]).slice(-200); const Bs = state.boot;
  let rise = null; for (let i = 1; i < Bs.length && !rise; i++) if (Bs[i][2] === Bs[i - 1][2] && Bs[i][1] > Bs[i - 1][1]) rise = [Bs[i - 1], Bs[i]];
  const nb = L.newOf(ents).length;
  const bound = mUse ? nb + 10 : M.present ? null : num(Number(E.VD104_B1_BOUND || "NaN"));
  const first = Bs.length ? Bs[0][1] : null; const f = (x) => x[1] + " at " + new Date(x[0]).toISOString();
  const s = "first pending at this build " + first + (bound !== null ? " (bound: new boards + 10 = " + bound + ")" : "") + "; " + Bs.length + " read(s), catalogSize " + cs;
  if (!Bs.length) say("INFO", tag, "no read yet shows the queue at forVersion " + serving);
  else if (rise) say("FAIL", tag, "pending rose from " + f(rise[0]) + " to " + f(rise[1]) + " at an unchanged version and catalogue: the queue was seeded again");
  else if (bound !== null && first > bound) say("FAIL", tag, s + ": the seed holds more than what is new");
  else say(bound !== null ? "PASS" : "INFO", tag, s + (bound !== null ? "" : " (" + (M.present ? noUse : noM + "; VD104_B1_BOUND sets the bound") + ")")); }

// H1: the catalogue mark follows the catalogue.
{ const tag = "H1"; const cs = num(S.catalogSize), hw = num(S.catalogHighwater), bl = S.orphanPruneBlocked; const s = "catalogSize " + cs + ", catalogHighwater " + hw + ", orphanPruneBlocked " + bl;
  if (!passEndDone) say("INFO", tag, s + " (" + peWhy + ")");
  else if (cs === null || cs !== hw || bl !== false) say("FAIL", tag, s + " " + peWhy + (bl === true ? ": the orphan prune is blocked" : ": the high-water is not the catalogue"));
  else say("PASS", tag, s + " " + peWhy); }

// G2: the build serves what its freeze read listed.
{ const tag = "G2"; const g = ents.filter((e) => L.NEW.includes(e.act) && num(e.inWindow) !== null && e.inWindow > 0);
  if (!mUse) say("INFO", tag, noUse);
  else if (!g.length) say("INFO", tag, "the manifest states no in-window count to judge against");
  else { const c = g.map((e) => [e.key, countOf(e.key), e.inWindow]); const bad = c.filter((x) => x[1] === null);
    const served = c.reduce((a, x) => a + (x[1] || 0), 0), want = c.reduce((a, x) => a + x[2], 0); const s = served + " served of " + want + " in-window at the freeze read (" + Math.round((served / want) * 100) + "%) over " + c.length + " board(s)";
    if (bad.length) say("FAIL", tag, bad.length + " count(s) unreadable, first " + bad[0][0]);
    else if (laps < 2) say("INFO", tag, s + " (" + lapWhy + "; judged after two)");
    else if (served < 0.5 * want) say("FAIL", tag, s + ": under 50% after two laps");
    else say("PASS", tag, s + " after two laps (the changelog states this number)"); } }

// L and FR1: S1 and S2 on this build's laps.
{ const stale = [];
  for (const r of reads) { const fr = r.st.freshness; const c = fr && ms(fr.computed_at);
    if (!fr || !Number.isFinite(c) || r.t - c > 35 * MIN) stale.push(fr && fr.computed_at || null);
    else if (typeof fr.p50_min === "number" && typeof fr.p95_min === "number" && !state.fresh.some((x) => x[0] === c)) state.fresh.push([c, fr.p50_min, fr.p95_min]); }
  state.fresh = state.fresh.filter(([t]) => t >= since).sort((a, b) => a[0] - b[0]).slice(-400);
  if (stale.length) say("FAIL", "FR1", "freshness.computed_at is over 35 min old (or missing) at " + stale.length + " read(s): " + JSON.stringify(stale.slice(0, 3)) + "; L's S2 is unverified");
  else say("PASS", "FR1", "freshness.computed_at within 35 min at each of " + reads.length + " read(s)");
  const LAPS = L.read(E.VD104_LAPS); const led = LAPS && Array.isArray(LAPS.wraps) ? LAPS.wraps.filter((w) => w && w.build === "2026-09-09.103" && num(Number(w.wrapMin))) : [];
  const bar = num(Number(E.VD104_LAP_BAR)) || Math.max(640, ...led.map((w) => Number(w.wrapMin)));
  const from = laps ? state.wraps[0][0] - state.wraps[0][1] * MIN : null; const J = from === null ? [] : state.fresh.filter(([t]) => t >= from);
  const over = J.filter(([, p50, p95]) => p50 > 300 || p95 > 600); const long = state.wraps.filter(([, w]) => w > bar);
  const mx = (k) => (J.length ? Math.max(...J.map((x) => x[k])) : null);
  const s = laps + " lap(s) of this build " + JSON.stringify(state.wraps.map(([, w]) => w)) + " min (bar " + bar + "), " + J.length + " freshness sample(s) on them, max p50 " + mx(1) + ", max p95 " + mx(2);
  if (long.length) say("FAIL", "L", s + ": S1, a lap over the bar");
  else if (over.length) say("FAIL", "L", s + ": S2, " + over.length + " sample(s) over p50 300 or p95 600, first " + JSON.stringify([new Date(over[0][0]).toISOString(), over[0][1], over[0][2]]));
  else if (stale.length || laps < 2 || J.length < 4) say("INFO", "L", s + " (PASS needs two laps, four samples and FR1)");
  else say("PASS", "L", s); }
say("INFO", "SMP", "unverified: needs the T3 one-minute poll series; L is judged without it");
save();
NODE

  if [ -f "$VD104_BATCH_LIB" ]; then
    # shellcheck disable=SC1090
    . "$VD104_BATCH_LIB"
    if declare -F board_batch_lines >/dev/null; then board_batch_lines "$VD104_MANIFEST" "$VD104_H"
    else echo "INFO  batch lib: $VD104_BATCH_LIB defines no board_batch_lines, so PV1, ID1, SR1 and FD1 ran inline above"; fi
  fi
fi
