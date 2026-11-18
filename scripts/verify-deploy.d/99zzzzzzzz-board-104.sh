# shellcheck shell=bash
# ── 99zzzzzzzz-board-104. JOB-BOARD .104: job-board's own Ashby questions call
# stops, the held boards come back labelled, the .104 manifest's repoints and
# adds serve, Lever's second caller takes the gate, oversize boards and every
# board count what they read, and the deploy notes name the disk answer and
# the .104-r rollback (reservation board-104; all-jobs-api4-2026-11-18
# spec.md section 4.2, jobs-release.md section 3.1).
#
# Named 99zzzzzzzz so it sorts after every 99zzzzzzz- file in byte order and
# under a collating locale (verify-deploy.d/README.md). One file: the 9-z
# name the planner dropped is not used.
#
# THE CLOCK. EVERY line is INFO until job-board's preflight answers
# job-board.2026-09-09.104 or later, and before that nothing past that one
# preflight is read. Once .104 answers, the code lines (BUILD, AS1, AS2, AS3,
# PV1, R1's manifest half, DK, RB1, ROOM) are judged at once; every other line
# waits for a slice of this build (status.sliceStats.build is the serving
# build) and runs from its buildSince. "A lap" is a wrap that began after
# buildSince (lastWrapAt - lastWrapMin), recorded in VD104_STATE across runs;
# "after the first pass end" is a pass end of this build that has finished.
#
# THE MANIFEST. src/test/fixtures/board-104-manifest.json (VD104_MANIFEST), the
# one .104 list the 104-catalogue lane carries (spec 4.0 M-104, 4.2). This
# section reads: entries[] (or items[], or a top-level array), each with key
# ("vendor:token"; a spaced Ashby token is allowed), item (C1..C9, A1..A3, B1),
# action (repoint, append, re-admit, retire, prune, label, name), name,
# from (a repoint's old key), inWindow (the freeze read's in-window count), at,
# evidence or provenance, agency (true on C3, and on C9 when labelled), robots
# ({host, status, allowed}); and searchedRoles[] ({q, before}, the pre-deploy
# countOnly readings). A checkout without it prints INFO on every line that
# needs it (RP4, HA1, N1, SM1, ID1, PV1, SR1, FD1, G2, B1's bound) and reads
# no manifest key: the lane has not merged yet.
#
# THE CLAIMS, one tagged line each:
#   ROOM   job-board/** + _shared/** at HEAD is at or under the 4,440,000
#          trigger (VD104_TALLY overrides); INFO the measured number.
#   BUILD  job-board answers 2026-09-09.104 or later, and fetch-job-posting and
#          layoff-filings answer 2026-11-19.1 or later (the stamps a later
#          merge moves set VD104_FJP_STAMP / VD104_LF_STAMP as "DATE N"). No
#          agent-mcp or public-api stamp: lane SH took them.
#   AS1    application-questions on a served Ashby posting answers
#          supported:false with no questions (ASH-1). Asked only while
#          status.questionVendors lacks ashby, so this section can never make
#          production read Ashby's form; when it lists ashby, AS2 FAILs.
#   AS2    status.questionVendors lacks ashby (ASH-3).
#   AS3    od14's own lines, re-read: the /v1 index's modes.applicationForm
#          names no Ashby reader, and with RB_API_KEY_FRESH set (one metered
#          GET, asked only once the index names no Ashby reader) /v1's
#          application answer for that posting is not-read-on-this-surface.
#          The connector's apply_myself line is the connector section's.
#   RP4    each C1/A1 repoint: |served - feedNow| <= max(3, 15% of feedNow)
#          48 h after buildSince, and none serves 0 after one lap + 24 h while
#          its feed lists in-window postings. feedNow is this run's re-read.
#   HA1    each C2/C4/C5/C6 add serves a row after one lap + 24 h, unless its
#          re-read (this run's feed read, else the manifest's freeze read)
#          lists 0 in the window.
#   AG1    24 h after buildSince, every served row of a C3 board, and of a C9
#          board the manifest labels, carries agency true.
#   AG2    INFO served per C3 board; FAIL only when a board whose
#          oversizeBoards entry states inWindow > 0 serves 0 after two laps.
#   MILL   INFO distinct titles per 100 served rows on each C3 board and the
#          largest same-title city count (the ruling: nothing is held).
#   RT2    workable:afg is not in this checkout's catalogue, and serves no row
#          after the first pass end.
#   N1     no add's served rows print its slug where the manifest's name (its
#          feed's company field) is another.
#   SM1    when SurveyMonkey was a repoint (manifest), its old key
#          (workday:momentive~wd1~MC) serves no row after the first pass end.
#   LV1    status.pacing api.lever.co minGapMs >= 1,000 with reads > 0, and
#          reads > 0 once a lap has ended (else the gate is blind).
#   WB1    24 h after buildSince every status.oversizeBoards entry carries got
#          and inWindow (WB-INST); INFO served / inWindow per board.
#   AGE1   status.agedInFeed {boards, total, top10} (AGED-INST): after a lap,
#          boards stamped >= 90% of boards visited (agedInFeed.visited when
#          stated, else the catalogue, which a lap visits). INFO when status
#          carries no agedInFeed; INFO totals by vendor and the owner's SQL.
#   UNDER1 Anthropic, OpenAI, Databricks, Cloudflare, Stripe, xAI, Cohere and
#          Mistral AI each serve >= 85% of this run's in-window re-read of
#          their feed, 48 h after buildSince.
#   PV1, ID1, SR1, FD1  the discovery lines. When scripts/verify-deploy.d/lib/
#          board-batch.sh exists (DISC-1; VD104_BATCH_LIB) and defines
#          board_batch_lines, it is called as
#          board_batch_lines MANIFEST SERVING_BUILD and prints the four;
#          otherwise inline: PV1 every add names its provenance and none names
#          Common Crawl; ID1 every C4/B1 add (and, a lap + 24 h on, every C7
#          name) serves under the manifest's name, case-sensitive, legal
#          suffixes allowed; SR1 no searched role's countOnly total is more than
#          2% under its pre-deploy reading (INFO when a count is unavailable);
#          FD1 INFO the adds' served category shares, for the changelog.
#   B1     the first pending at this build is at most adds + repoints + 10
#          (manifest; VD104_B1_BOUND overrides), and pending never rises at an
#          unchanged version and catalogue.
#   H1     after the first pass end: catalogSize = catalogHighwater and the
#          orphan prune is not blocked.
#   G2     after two laps, the adds' and repoints' served rows are at least 50%
#          of the manifest's freeze in-window rows (the changelog states it).
#   L      S1 (a lap over max(640, the longest .103 wrap in the ledger;
#          VD104_LAP_BAR overrides)) or S2 (a freshness sample on a lap over
#          p50 300 or p95 600). PASS needs two laps, four samples and FR1.
#   FR1    every status read's freshness.computed_at is at most 35 min old.
#   SMP    INFO: unverified until the T3 one-minute poller runs.
#   R1     no add's recorded robots read disallows its read path, and no host
#          this run re-read disallows the feed path (api.ashbyhq.com's 401 is
#          "unavailable", which RFC 9309 treats as no rule).
#   DK     the deploy notes' 2026-09-09.104 entry names S8-SMALL(b), or a
#          dated disk reading (a line naming disk, OD6 or S8 with a date and
#          "N GB") under 28 GB and at most 7 days older than buildSince.
#   RB1    that entry's ROLLBACK names .104-r and never redeploys .103.
#
# THE FEED RE-READS (RP4, UNDER1, and HA1's re-read when the board was read).
# From 24 h after buildSince only (before that no line can use them), never
# with VD104_FEEDS=0, and never on a machine the discovery HOME_MACHINE marker
# does not name. Greenhouse, Ashby and Lever list feeds only; Workable and
# Common Crawl are refused by host. Per host, one reader: the shared discovery
# lock (VD104_LOCKS, exclusive create, holder pid; a live holder means the
# host is not read), robots.txt first (2xx obeyed, path rules and
# Crawl-delay; 4xx no rule; 5xx or no answer closes the host), then one GET at
# a time at least max(1.1 s, Crawl-delay) apart. The first 429 or challenge
# (cf-mitigated, Cloudflare 1015/1020, Attention Required, DataDome) stops the
# host for the run and for the UTC day, recorded in VD104_STATE.stops (and
# read from discovery's stops.jsonl); a second stop within 7 days closes it
# until the owner clears it. A board not read is "unmeasured", never a
# verdict. No retry, no other client.
#
# READ-ONLY. OPTIONS preflights; job-board status, list and
# application-questions reads with x-rb-budget: probe, x-rb-caller:
# maintenance and noLog on every list; GETs of the /v1 index (and one keyed
# /v1 application GET when asked); vendor list feeds as above. No POST that
# writes, no IndexNow, no vendor write. The only writes are this run's
# /tmp/vd_104_* files, VD104_STATE, and a host lock removed when its host is
# done.
echo "== 99zzzzzzzz. job-board .104: the Ashby stop, the manifest's repoints and adds, the labelled boards, Lever's second caller, what the readers count, the disk answer and the rollback =="

rm -f /tmp/vd_104_*
VD104_GUARD=4450000; VD104_TRIGGER=4440000
VD104_TAGS="BUILD AS1 AS2 AS3 RP4 HA1 AG1 AG2 MILL RT2 N1 SM1 LV1 WB1 AGE1 UNDER1 PV1 ID1 SR1 FD1 B1 H1 G2 L FR1 SMP R1 DK RB1"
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
  VD104_STATE="${VD104_STATE:-$HOME/.config/resumebooster/verify-state/board-104.json}"
  VD104_MANIFEST="${VD104_MANIFEST:-src/test/fixtures/board-104-manifest.json}"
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
const actOf = (a) => {
  const s = String(a ?? "").toLowerCase();
  return /repoint/.test(s) ? "repoint" : /re-?admit/.test(s) ? "readmit" : /retire/.test(s) ? "retire" : /prune/.test(s) ? "prune"
    : /label/.test(s) ? "label" : /name/.test(s) ? "name" : /append|add/.test(s) ? "append" : s;
};
const entriesOf = (m) => {
  const a = Array.isArray(m) ? m : m && Array.isArray(m.entries) ? m.entries : m && Array.isArray(m.items) ? m.items : [];
  return a.filter((e) => e && typeof e === "object" && typeof e.key === "string" && KEY.test(e.key))
    .map((e) => ({ ...e, item: String(e.item ?? "").toUpperCase(), act: actOf(e.action) }));
};
// The eight boards UNDER1 names, and the five recruitment-firm boards the owner admitted labelled (OD1-AGENCY-5).
const UNDER = ["greenhouse:anthropic", "ashby:openai", "greenhouse:databricks", "greenhouse:cloudflare", "greenhouse:stripe", "greenhouse:xai", "ashby:cohere", "ashby:mistral.ai"];
const C3_DEFAULT = ["workable:nogigiddy", "workable:weekday-1", "workable:hire-resolve-the-top-recruitment-agency", "workable:mercier-consultancy", "workable:mercier-consultancy-group"];
const AFG = "workable:afg";
const MOMENTIVE = "workday:momentive~wd1~MC";
const c3Of = (ents) => { const k = ents.filter((e) => e.item === "C3").map((e) => e.key); return k.length ? k : C3_DEFAULT; };
const c9Of = (ents) => ents.filter((e) => e.item === "C9" && e.agency === true).map((e) => e.key);
const repointsOf = (ents) => ents.filter((e) => e.act === "repoint" && (e.item === "C1" || e.item === "A1"));
const addsOf = (ents) => ents.filter((e) => e.act === "append");
const smOf = (ents) => ents.find((e) => /^[a-z]+:surveymonkey$/i.test(e.key)) || null;
const rolesOf = (m, f) => {
  const r = m && Array.isArray(m.searchedRoles) ? m.searchedRoles : (read(f) || []);
  return (Array.isArray(r) ? r : []).filter((x) => x && typeof x.q === "string" && x.q.trim() && !/["\\\t\r\n]/.test(x.q));
};
const oversizeKey = (e) => (e && typeof e.key === "string" ? e.key : e && e.source && e.token ? e.source + ":" + e.token : null);
module.exports = { fs, read, KEY, vOf, tOf, entriesOf, UNDER, C3_DEFAULT, AFG, MOMENTIVE, c3Of, c9Of, repointsOf, addsOf, smOf, rolesOf, oversizeKey };
JS

  VD104_N="${VD104_READS:-1}"; VD104_I=0
  while [ "$VD104_I" -lt "$VD104_N" ]; do
    [ "$VD104_I" -gt 0 ] && sleep "${VD104_GAP_S:-60}"
    J104 '{"action":"status"}' > "/tmp/vd_104_st_$VD104_I.json"; date +%s > "/tmp/vd_104_st_$VD104_I.t"
    VD104_I=$((VD104_I + 1))
  done
  VD104_LAST="/tmp/vd_104_st_$((VD104_N - 1)).json"

  # AS1 and AS3: one served Ashby posting. Its questions are asked only while status lists no Ashby question
  # reader, and /v1's keyed answer only once the /v1 index names no Ashby form reader, so neither call can make
  # production read Ashby's form.
  J104 '{"action":"list","vendor":["ashby"],"limit":1,"noLog":true}' > /tmp/vd_104_ash.json
  VD104_AID=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const id=(j.jobs||[])[0]&&j.jobs[0].id;if(typeof id==="string"&&/^ashby:[^"\\\s]+$/.test(id))process.stdout.write(id)}catch{}' /tmp/vd_104_ash.json)
  VD104_QV=$(node -e 'try{const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const q=s&&s.questionVendors;process.stdout.write(!Array.isArray(q)?"unreadable":q.includes("ashby")?"listed":"absent")}catch{process.stdout.write("unreadable")}' "$VD104_LAST")
  if [ -n "$VD104_AID" ] && [ "$VD104_QV" = absent ]; then J104 "{\"action\":\"application-questions\",\"id\":\"$VD104_AID\"}" > /tmp/vd_104_aq.json; fi
  curl -s -m 30 -o /tmp/vd_104_v1.json "$B/functions/v1/public-api/v1"
  VD104_V1=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const d=String((j.modes||{}).applicationForm||"");process.stdout.write(!d?"unreadable":/Ashby/.test(d)?"names":"clear")}catch{process.stdout.write("unreadable")}' /tmp/vd_104_v1.json)
  if [ -n "${RB_API_KEY_FRESH:-}" ] && [ -n "$VD104_AID" ] && [ "$VD104_V1" = clear ]; then
    curl -s -m 60 -o /tmp/vd_104_v1app.json "$B/functions/v1/public-api/v1/jobs/$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$VD104_AID")/application" -H "Authorization: Bearer $RB_API_KEY_FRESH" -H "apikey: $K"
  fi

  # The plan: one vendor-scoped call per board (counts and row samples), the adds' category sample, the roles.
  VD104_LAST="$VD104_LAST" VD104_MANIFEST="$VD104_MANIFEST" VD104_SR_BEFORE="${VD104_SR_BEFORE:-}" node - <<'NODE'
const L = require("/tmp/vd_104_lib.js");
const E = process.env;
const S = L.read(E.VD104_LAST) || {};
const M = L.read(E.VD104_MANIFEST);
const ents = L.entriesOf(M);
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
  if (["repoint", "append", "readmit", "label"].includes(e.act)) cnt(e.key);
  if (e.act === "append" || e.act === "name") rows(e.key, 20);
}
const sm = L.smOf(ents);
if (sm && sm.act === "repoint") cnt(typeof sm.from === "string" && L.KEY.test(sm.from) ? sm.from : L.MOMENTIVE);
for (const e of (Array.isArray(S.oversizeBoards) ? S.oversizeBoards : []).slice(0, 20)) { const k = L.oversizeKey(e); if (k) cnt(k); }
// FD1: the adds' served rows, one sample per vendor.
const byV = new Map();
for (const e of L.addsOf(ents)) { const v = L.vOf(e.key); if (!byV.has(v)) byV.set(v, []); byV.get(v).push(L.tOf(e.key)); }
for (const [v, toks] of byV) { const n = "fd_" + v; map.fd[v] = n; plan.push([n, { action: "list", companies: toks, vendor: [v], limit: 60, groupSimilar: false, noLog: true }]); }
L.rolesOf(M, E.VD104_SR_BEFORE).forEach((r, i) => { const n = "sr_" + i; map.sr[r.q] = n; plan.push([n, { action: "list", q: r.q, countOnly: true, noLog: true }]); });
L.fs.writeFileSync("/tmp/vd_104_plan.json", JSON.stringify(map));
L.fs.writeFileSync("/tmp/vd_104_plan.tsv", plan.map(([n, b]) => n + "\t" + JSON.stringify(b)).join("\n") + (plan.length ? "\n" : ""));
NODE
  while IFS="$(printf '\t')" read -r VD104_F VD104_BODY; do
    [ -n "$VD104_F" ] || continue
    J104 "$VD104_BODY" > "/tmp/vd_104_$VD104_F.json"
  done < /tmp/vd_104_plan.tsv

  # RT2's catalogue half: this checkout's JOB_SOURCES (VD104_CATALOG, a JSON {size, has}, overrides).
  if [ -n "${VD104_CATALOG:-}" ]; then printf '%s' "$VD104_CATALOG" > /tmp/vd_104_catalog.json
  else npx --no-install tsx --eval 'import { JOB_SOURCES } from "./supabase/functions/job-board/sources.ts"; const keys = new Set(JOB_SOURCES.map((s) => s.source + ":" + s.token)); process.stdout.write(JSON.stringify({ size: JOB_SOURCES.length, has: { "workable:afg": keys.has("workable:afg") } }));' > /tmp/vd_104_catalog.json 2>/dev/null; fi

  # The feed re-reads: robots first, one reader per host, paced, stopped at the first 429 or challenge.
  VD104_H="$VD104_H" VD104_N="$VD104_N" VD104_STATE="$VD104_STATE" VD104_MANIFEST="$VD104_MANIFEST" VD104_FEEDS="${VD104_FEEDS:-1}" \
  VD104_LOCKS="${VD104_LOCKS:-$HOME/.config/resumebooster/discovery/locks}" VD104_STOPS="${VD104_STOPS:-$HOME/.config/resumebooster/discovery/stops.jsonl}" \
  VD104_HOME_MARKER="${VD104_HOME_MARKER:-$HOME/.config/resumebooster/discovery/HOME_MACHINE}" node - <<'NODE'
const L = require("/tmp/vd_104_lib.js");
const fs = L.fs, cp = require("child_process"), path = require("path"), os = require("os");
const E = process.env;
const HOUR = 3600000, now = Date.now();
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
if (now - since < 24 * HOUR) { out.why = "the feeds are re-read from 24 h after buildSince, when RP4 and UNDER1 can first use them"; done(); }
try {
  const want = fs.readFileSync(E.VD104_HOME_MARKER, "utf8").trim();
  if (want && want !== os.hostname()) { out.why = "this machine is not the one the discovery HOME_MACHINE marker names: vendor feeds are read from one machine only"; done(); }
} catch { /* no marker: this machine reads */ }

// Which boards, on which host and path.
const M = L.read(E.VD104_MANIFEST);
const ents = L.entriesOf(M);
const want = [];
const add = (k, why) => { if (L.KEY.test(k) && !want.some((x) => x.key === k)) want.push({ key: k, why }); };
for (const k of L.UNDER) add(k, "UNDER1");
for (const e of L.repointsOf(ents)) add(e.key, "RP4");
const FEED = {
  greenhouse: (t) => ["boards-api.greenhouse.io", "/v1/boards/" + encodeURIComponent(t) + "/jobs"],
  ashby: (t) => ["api.ashbyhq.com", "/posting-api/job-board/" + encodeURIComponent(t)],
  lever: (t) => ["api.lever.co", "/v0/postings/" + encodeURIComponent(t) + "?mode=json"],
};
const hosts = new Map();
const un = (b, reason) => { out.boards[b.key] = { why: b.why, state: "unmeasured", reason }; };
for (const b of want) {
  const f = FEED[L.vOf(b.key)];
  if (!f) { un(b, "no feed reader for " + L.vOf(b.key) + " here"); continue; }
  const [h, p] = f(L.tOf(b.key));
  if (/(^|\.)workable\.com$/i.test(h) || /commoncrawl/i.test(h)) { un(b, h + " is never read from here"); continue; }
  if (!hosts.has(h)) hosts.set(h, []);
  hosts.get(h).push({ ...b, path: p });
}

// Stops already recorded: this section's own, and discovery's.
let state = {};
try { state = JSON.parse(fs.readFileSync(E.VD104_STATE, "utf8")) || {}; } catch { /* first run */ }
const prior = (Array.isArray(state.stops) ? state.stops : []).slice();
try { for (const l of fs.readFileSync(E.VD104_STOPS, "utf8").split("\n")) { try { const r = JSON.parse(l); if (r && r.host && r.at) prior.push(r); } catch { /* not a row */ } } } catch { /* no file */ }
const day = (t) => new Date(t).toISOString().slice(0, 10);
const closedBy = (h) => {
  const s = prior.filter((x) => x.host === h && Number.isFinite(Date.parse(x.at)));
  const week = s.filter((x) => now - Date.parse(x.at) <= 7 * 24 * HOUR);
  if (week.length >= 2) return "two stops on " + h + " within 7 days (" + week.map((x) => x.at).join(", ") + "): closed until the owner clears them";
  const today = s.find((x) => day(Date.parse(x.at)) === day(now));
  return today ? "stopped on " + h + " at " + today.at + " (" + (today.why || "a stop") + "): closed for the UTC day" : null;
};

// The shared host lock: exclusive create, holder pid; a live holder means another reader is on the host.
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === "EPERM"; } };
const lock = (h) => {
  const f = path.join(E.VD104_LOCKS, h + ".lock");
  const take = () => { fs.writeFileSync(f, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), by: "verify-deploy 99zzzzzzzz-board-104" }), { flag: "wx" }); return { f }; };
  try { fs.mkdirSync(E.VD104_LOCKS, { recursive: true }); } catch { /* below */ }
  try { return take(); } catch (e) { if (!e || e.code !== "EEXIST") return { why: "the lock for " + h + " could not be created (" + (e && e.code) + ")" }; }
  let held = null; try { held = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* unreadable */ }
  const pid = Number(held && held.pid);
  if (!(Number.isInteger(pid) && pid > 0)) return { why: "a lock on " + h + " names no holder this run can read, so another reader may be on it" };
  if (alive(pid)) return { why: "another reader holds " + h + " (pid " + pid + ", since " + (held.startedAt || "?") + ")" };
  try { fs.unlinkSync(f); return take(); } catch { return { why: "the lock on " + h + " was taken while this run looked" }; }
};

// One GET through curl (the same client every run), headers and body read back and removed.
let seq = 0;
const get = (url) => {
  const i = seq++; const hf = "/tmp/vd_104_vh_" + i + ".txt", bf = "/tmp/vd_104_vb_" + i + ".bin";
  const r = cp.spawnSync("curl", ["-s", "--compressed", "-m", "120", "-D", hf, "-o", bf, "-w", "%{http_code}", url], { encoding: "utf8", maxBuffer: 1 << 20 });
  const code = Number(String(r.stdout || "").trim().slice(-3)) || 0;
  let hdr = "", body = "";
  try { hdr = fs.readFileSync(hf, "utf8"); } catch { /* none */ }
  try { body = fs.readFileSync(bf, "utf8"); } catch { /* none */ }
  for (const x of [hf, bf]) { try { fs.rmSync(x, { force: true }); } catch { /* gone */ } }
  return { code, hdr, body };
};
const stopOf = (r) => {
  if (r.code === 429) return "429";
  if (/^cf-mitigated:\s*challenge/im.test(r.hdr)) return "a challenge (cf-mitigated, " + r.code + ")";
  const head = r.body.slice(0, 4000);
  const json = /^\s*[[{]/.test(head);
  if (!json && /error code:?\s*10(15|20)|Attention Required|Just a moment|cf-chl|challenge-platform|captcha-delivery|datadome/i.test(head)) return "a challenge page (" + r.code + ")";
  if ((r.code === 403 || r.code === 503) && /^server:\s*cloudflare/im.test(r.hdr) && !json) return "a Cloudflare " + r.code + " page";
  return null;
};
// RFC 9309: the group naming curl, else "*"; longest match wins, Allow on a tie; "*" and a final "$" are patterns.
const robotsOf = (txt) => {
  const groups = []; let cur = null, ua = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!cur || !ua) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); } cur.agents.push(v.toLowerCase()); ua = true; continue; }
    ua = false; if (!cur) continue;
    if (k === "allow" || k === "disallow") cur.rules.push({ allow: k === "allow", p: v });
    else if (k === "crawl-delay" && Number.isFinite(Number(v))) cur.delay = Number(v);
  }
  const mine = groups.filter((g) => g.agents.includes("curl"));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  return { rules: use.flatMap((g) => g.rules), delay: use.map((g) => g.delay).find((d) => d !== null) ?? null };
};
const allowedBy = (rb, p) => {
  let best = null;
  for (const r of rb.rules) {
    if (!r.p) continue;
    const re = new RegExp("^" + r.p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(p) && (!best || r.p.length > best.len || (r.p.length === best.len && r.allow))) best = { len: r.p.length, allow: r.allow, rule: (r.allow ? "Allow: " : "Disallow: ") + r.p };
  }
  return best || { allow: true, rule: "no rule matches" };
};
const inWindowOf = (v, j) => {
  const cut = now - 30 * 24 * HOUR;
  const ok = (x) => { const n = typeof x === "number" ? x : Date.parse(String(x ?? "")); return Number.isFinite(n) && n >= cut; };
  if (v === "greenhouse") { const a = Array.isArray(j && j.jobs) ? j.jobs : []; return { open: a.length, inWindow: a.filter((x) => x && ok(x.first_published)).length }; }
  if (v === "ashby") { const a = (Array.isArray(j && j.jobs) ? j.jobs : []).filter((x) => x && x.isListed !== false); return { open: a.length, inWindow: a.filter((x) => ok(x.publishedAt)).length }; }
  const a = Array.isArray(j) ? j : []; return { open: a.length, inWindow: a.filter((x) => x && ok(x.createdAt)).length };
};

for (const [h, list] of hosts) {
  const H = { reads: 0, robots: null, closed: null, disallowed: [], gapS: null };
  out.hosts[h] = H;
  const cb = closedBy(h);
  if (cb) { H.closed = cb; list.forEach((b) => un(b, cb)); continue; }
  const lk = lock(h);
  if (!lk.f) { H.closed = lk.why; list.forEach((b) => un(b, lk.why)); continue; }
  try {
    const stop = (why, where) => { out.stops.push({ host: h, at: new Date().toISOString(), why: why + " on " + where }); H.closed = "stopped at " + why + " on " + where + ": no further request to " + h + " this run, closed for the UTC day"; };
    const r = get("https://" + h + "/robots.txt"); H.reads++;
    const st = stopOf(r);
    if (st) { stop(st, "robots.txt"); list.forEach((b) => un(b, H.closed)); continue; }
    let rb = { rules: [], delay: null };
    if (r.code >= 200 && r.code < 300) { rb = robotsOf(r.body); H.robots = { code: r.code, rules: rb.rules.length, delay: rb.delay }; }
    else if (r.code >= 400 && r.code < 500) H.robots = { code: r.code, note: "unavailable: no rule (RFC 9309 2.3.1.3)" };
    else { H.robots = { code: r.code }; H.closed = "robots.txt answered " + (r.code || "nothing") + ": unreachable, so the host is closed for the run (RFC 9309)"; list.forEach((b) => un(b, H.closed)); continue; }
    const gap = Math.max(1.1, Number(rb.delay) || 0); H.gapS = gap;
    let stopped = false;
    for (const b of list) {
      if (stopped) { un(b, H.closed); continue; }
      const a = allowedBy(rb, b.path);
      if (!a.allow) { H.disallowed.push({ path: b.path, rule: a.rule }); un(b, "robots.txt disallows " + b.path + " (" + a.rule + ")"); continue; }
      cp.spawnSync("sleep", [String(gap)]);
      const f = get("https://" + h + b.path); H.reads++;
      const s = stopOf(f);
      if (s) { stopped = true; stop(s, b.key); un(b, H.closed); continue; }
      if (f.code !== 200) { un(b, "the feed answered " + (f.code || "nothing")); continue; }
      let j; try { j = JSON.parse(f.body); } catch { un(b, "the feed answered non-JSON"); continue; }
      out.boards[b.key] = { why: b.why, state: "read", ...inWindowOf(L.vOf(b.key), j), at: new Date().toISOString() };
    }
  } finally { try { fs.unlinkSync(lk.f); } catch { /* gone */ } }
}
out.ran = true;
done();
NODE

  VD104_H="$VD104_H" VD104_N="$VD104_N" VD104_STATE="$VD104_STATE" VD104_MANIFEST="$VD104_MANIFEST" VD104_NOTES="$VD104_NOTES" \
  VD104_SR_BEFORE="${VD104_SR_BEFORE:-}" VD104_B1_BOUND="${VD104_B1_BOUND:-}" VD104_LAP_BAR="${VD104_LAP_BAR:-}" VD104_QV="$VD104_QV" VD104_V1="$VD104_V1" \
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
const M = L.read(E.VD104_MANIFEST);
const ents = L.entriesOf(M);
const noM = "the checkout carries no .104 manifest (" + E.VD104_MANIFEST + "): the 104-catalogue lane has not merged";
const plan = L.read("/tmp/vd_104_plan.json") || { count: {}, rows: {}, fd: {}, sr: {} };
const F = L.read("/tmp/vd_104_feeds.json") || { ran: false, why: "the feed reader wrote nothing", hosts: {}, boards: {}, stops: [] };
const countOf = (k) => { const n = plan.count[k]; const j = n ? L.read("/tmp/vd_104_" + n + ".json") : null; return j && num(j.total) !== null ? j.total : null; };
const rowsOf = (k, limit) => { const n = plan.rows[k + "@" + limit]; const j = n ? L.read("/tmp/vd_104_" + n + ".json") : null; return j && Array.isArray(j.jobs) ? j.jobs.filter((r) => r && typeof r === "object") : null; };
const rowsFile = (k, limit) => "/tmp/vd_104_" + (plan.rows[k + "@" + limit] || "none") + ".json";
const feedOf = (k) => { const b = F.boards && F.boards[k]; return b && b.state === "read" && num(b.inWindow) !== null ? b.inWindow : null; };
const feedWhy = (k) => { const b = F.boards && F.boards[k]; return b ? (b.state === "read" ? "read" : b.reason) : (F.ran ? "not read" : F.why); };
const inline = E.VD104_INLINE_BATCH !== "0";
const BATCH = ["PV1", "ID1", "SR1", "FD1"];

// Stops this run's reader recorded are kept whatever else resets: they close a host for the day.
const keepStops = (Array.isArray(state.stops) ? state.stops : []).concat(Array.isArray(F.stops) ? F.stops : []).filter((x) => x && now - Date.parse(x.at) <= 8 * 24 * HOUR).slice(-50);

// ── the code lines: judged as soon as .104 answers ──
const S = reads.length ? reads[reads.length - 1].st : null;
{ const tag = "AS2"; const q = S && S.questionVendors;
  if (!Array.isArray(q)) say("FAIL", tag, "status carries no questionVendors list: " + peek("/tmp/vd_104_st_0.json"));
  else if (q.includes("ashby")) say("FAIL", tag, "status.questionVendors still lists ashby (" + JSON.stringify(q) + "): ASH-3 did not ship");
  else say("PASS", tag, "status.questionVendors " + JSON.stringify(q) + " lists no ashby"); }
{ const tag = "AS1"; const a = L.read("/tmp/vd_104_ash.json");
  const id = a && Array.isArray(a.jobs) && a.jobs[0] && a.jobs[0].id;
  if (!a || !Array.isArray(a.jobs)) say("FAIL", tag, "the Ashby sample list is unreadable: " + peek("/tmp/vd_104_ash.json"));
  else if (!id) say("INFO", tag, "no Ashby posting is served, so there is none to ask about");
  else if (E.VD104_QV !== "absent") say("INFO", tag, "not asked: status lists ashby as a question reader (" + E.VD104_QV + "), so the call could read Ashby's form; AS2 judges the listing");
  else { const q = L.read("/tmp/vd_104_aq.json");
    if (!q || typeof q !== "object") say("FAIL", tag, id + ": application-questions is unreadable: " + peek("/tmp/vd_104_aq.json"));
    else if (q.supported === false && (!("questions" in q) || (Array.isArray(q.questions) && q.questions.length === 0))) say("PASS", tag, id + " answers supported:false with no questions" + (q.notReadReason ? " (" + String(q.notReadReason).slice(0, 100) + ")" : ""));
    else say("FAIL", tag, id + " answers " + JSON.stringify(q).slice(0, 160) + ": job-board still reads Ashby's application form"); } }
{ const tag = "AS3"; const ix = L.read("/tmp/vd_104_v1.json"); const d = String(((ix && ix.modes) || {}).applicationForm || "");
  const formOf = (j, depth = 0) => { if (!j || typeof j !== "object" || depth > 4) return null; if (j.form && typeof j.form === "object" && "source" in j.form) return j.form; for (const v of Object.values(j)) { const f = formOf(v, depth + 1); if (f) return f; } return null; };
  if (!d) say("FAIL", tag, "the /v1 index answered no modes.applicationForm: " + peek("/tmp/vd_104_v1.json"));
  else if (/Ashby/.test(d)) say("FAIL", tag, "the /v1 index's form reader still names Ashby: " + JSON.stringify(d.slice(0, 140)));
  else if (E.VD104_KEYED === "1" && fs.existsSync("/tmp/vd_104_v1app.json")) {
    const f = formOf(L.read("/tmp/vd_104_v1app.json"));
    if (!f) say("FAIL", tag, "/v1's application answer carries no form: " + peek("/tmp/vd_104_v1app.json"));
    else if (f.source !== "not-read-on-this-surface") say("FAIL", tag, "/v1's application answer for an Ashby posting reads form.source " + JSON.stringify(f.source) + ", not not-read-on-this-surface");
    else say("PASS", tag, "the /v1 index names no Ashby form reader, and /v1's application answer for an Ashby posting is not-read-on-this-surface");
  } else say("PASS", tag, "the /v1 index's form reader names no Ashby" + (E.VD104_KEYED === "1" ? " (no Ashby posting to ask /v1 about)" : " (RB_API_KEY_FRESH unset: the keyed application answer is not read)")); }

if (inline) { const tag = "PV1"; const adds = L.addsOf(ents);
  if (!M) say("INFO", tag, noM);
  else if (!adds.length) say("INFO", tag, "the manifest lists no add");
  else { const prov = (e) => String(e.provenance ?? e.evidence ?? e.source ?? "").trim();
    const none = adds.filter((e) => !prov(e)); const cc = adds.filter((e) => /common\s*crawl|commoncrawl|\bcdx\b/i.test(JSON.stringify([e.provenance ?? null, e.evidence ?? null, e.source ?? null])));
    if (none.length || cc.length) say("FAIL", tag, (none.length ? none.length + " add(s) name no provenance: " + JSON.stringify(none.slice(0, 5).map((e) => e.key)) + ". " : "") + (cc.length ? cc.length + " add(s) rest on Common Crawl, which this program never uses: " + JSON.stringify(cc.slice(0, 5).map((e) => e.key)) : ""));
    else say("PASS", tag, adds.length + " add(s), each naming its provenance, none Common Crawl"); } }

{ const tag = "R1"; const recs = ents.filter((e) => e.robots && typeof e.robots === "object");
  const bad = recs.filter((e) => e.robots.allowed === false || (num(e.robots.status) !== null && e.robots.status >= 500));
  const live = Object.entries(F.hosts || {}).filter(([, h]) => h && Array.isArray(h.disallowed) && h.disallowed.length);
  const read = Object.entries(F.hosts || {}).filter(([, h]) => h && h.robots).map(([h, x]) => h + " " + x.robots.code);
  if (bad.length || live.length) say("FAIL", tag, (bad.length ? bad.length + " add(s) whose recorded robots read refuses the read path: " + JSON.stringify(bad.slice(0, 5).map((e) => [e.key, e.robots.host ?? null, e.robots.status ?? null])) + ". " : "") + (live.length ? "robots.txt now disallows the read path on " + JSON.stringify(live.map(([h, x]) => [h, x.disallowed[0].rule])) : ""));
  else if (!recs.length && !read.length) say("INFO", tag, (M ? "the manifest records no robots read" : noM) + "; no host was re-read this run (" + (F.why || "none planned") + ")");
  else say("PASS", tag, recs.length + " recorded robots read(s) allow the read path; this run's robots reads: " + (read.join(", ") || "none") + " (a 4xx is no rule, RFC 9309)"); }

// DK and RB1: the deploy notes' .104 entry.
const notes = (() => { try { return fs.readFileSync(E.VD104_NOTES, "utf8"); } catch { return null; } })();
const blk = (() => { if (!notes) return null; const i = notes.search(/^## 2026-09-09\.104(?![-\w])/m); if (i < 0) return null; const rest = notes.slice(i + 1); const j = rest.search(/^## /m); return j < 0 ? notes.slice(i) : notes.slice(i, i + 1 + j); })();
const lo = reads.filter((r) => r.ss && r.ss.build === serving).pop() || null;
const since = lo ? ms(lo.ss.buildSince) : NaN;
const ageH = Number.isFinite(since) ? (now - since) / HOUR : null;
{ const tag = "DK";
  if (!blk) say("FAIL", tag, "the deploy notes (" + E.VD104_NOTES + ") carry no ## 2026-09-09.104 entry, so no S8 answer and no disk reading is named");
  else if (/S8-SMALL\s*\(\s*b\s*\)/i.test(blk)) say("PASS", tag, "the .104 notes name S8-SMALL(b)");
  else { const rs = [];
    for (const line of blk.split("\n")) { if (!/disk|OD6|\bS8\b|reading/i.test(line)) continue;
      const m = /(20\d\d-\d\d-\d\d)[^\n]*?\b(\d{1,3}(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d{1,3}(?:\.\d+)?))?\s*GB\b/.exec(line);
      if (m) rs.push({ on: m[1], gb: Number(m[3] ?? m[2]) }); }
    const r = rs[0]; const ref = Number.isFinite(since) ? since : now;
    if (!r) say("FAIL", tag, "the .104 notes name no S8-SMALL(b) answer and no dated disk reading (a line naming disk, OD6 or S8 with a date and N GB)");
    else if (r.gb >= 28) say("FAIL", tag, "the named reading (" + r.on + ", " + r.gb + " GB) is at or over 28 GB: section 6 stops every net-add batch there");
    else if (ref - Date.parse(r.on + "T00:00:00Z") > 8 * 24 * HOUR) say("FAIL", tag, "the named reading (" + r.on + ", " + r.gb + " GB) is more than 7 days older than the deploy: a fresh OD6 reading is required");
    else say("PASS", tag, "the .104 notes name a disk reading of " + r.gb + " GB on " + r.on); } }
{ const tag = "RB1";
  const i = blk ? blk.search(/^\s*(?:#+\s*|-\s*)?ROLLBACK\b/im) : -1;
  if (!blk) say("FAIL", tag, "no ## 2026-09-09.104 entry in the deploy notes, so no rollback is named");
  else if (i < 0) say("FAIL", tag, "the .104 entry has no ROLLBACK paragraph");
  else { let t = blk.slice(i); const e = t.slice(1).search(/\n\s*\n(?=[A-Z][A-Z0-9 ()/-]{3,}[.:]|#)/); if (e >= 0) t = t.slice(0, e + 1);
    const back = [...t.matchAll(/(redeploy|roll(?:ing)?\s+back\s+to|back\s+to)\s+(?:job-board\s+)?[`\x27"]?(?:job-board\.)?(?:2026-09-09)?\.103\b/gi)].filter((m) => !/never|\bnot\b|n\x27t|instead of|rather than/i.test(t.slice(Math.max(0, m.index - 40), m.index)));
    if (back.length) say("FAIL", tag, "the .104 rollback redeploys .103 (" + JSON.stringify(back[0][0]) + "), which restores job-board's Ashby form read: the rollback is .104-r");
    else if (!/\.104-r\b/.test(t)) say("FAIL", tag, "the .104 rollback does not name .104-r (a .104 build with the catalogue reverted and ASH-1 kept)");
    else say("PASS", tag, "the .104 rollback names .104-r and redeploys no .103"); } }

// ── the data lines: wait for a slice of this build ──
const clock = !S ? "no status read answered JSON" : !reads[reads.length - 1].ss ? "status carries no sliceStats" : !lo ? "sliceStats.build is " + reads[reads.length - 1].ss.build + ", not the serving " + serving + ": no slice of this build has run yet" : ageH === null ? "status states no sliceStats.buildSince" : "the first slice of this build was " + ageH.toFixed(1) + " h ago";
say("INFO", "clock", clock + "; " + reads.length + " status read(s); feeds: " + (F.ran ? Object.entries(F.hosts || {}).map(([h, x]) => h + " " + x.reads + " request(s)" + (x.closed ? " (" + x.closed + ")" : "")).join("; ") || "none planned" : F.why));
const DATA = ["RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UNDER1", ...(inline ? ["ID1", "SR1", "FD1"] : []), "B1", "H1", "G2", "L", "FR1"];
if (!S) { for (const t of DATA) say("FAIL", t, "no status read answered JSON: " + peek("/tmp/vd_104_st_0.json")); say("INFO", "SMP", "unverified: needs the T3 one-minute poll series"); state.stops = keepStops; save(); process.exit(0); }
if (!lo || ageH === null) { for (const t of DATA) say("INFO", t, "waits for a slice of this build (" + clock + ")"); say("INFO", "SMP", "unverified: needs the T3 one-minute poll series"); state.stops = keepStops; save(); process.exit(0); }
if (state.build !== serving) state = { build: serving };
state.stops = keepStops;
for (const k of ["passEnds", "wraps", "fresh", "boot"]) if (!Array.isArray(state[k])) state[k] = [];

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
  if (!M) say("INFO", tag, noM);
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

// HA1: the adds serve.
{ const tag = "HA1"; const adds = L.addsOf(ents).filter((e) => /^(C2|C4|C5|C6|B1)$/.test(e.item));
  if (!M) say("INFO", tag, noM);
  else if (!adds.length) say("INFO", tag, "the manifest lists no C2, C4, C5 or C6 add");
  else { const c = adds.map((e) => ({ k: e.key, n: countOf(e.key), re: feedOf(e.key) ?? num(e.inWindow) }));
    const bad = c.filter((x) => x.n === null); const none = c.filter((x) => x.n === 0 && x.re !== 0);
    if (bad.length) say("FAIL", tag, bad.length + " add count(s) unreadable, first " + bad[0].k);
    else if (!afterLap24) say("INFO", tag, c.filter((x) => x.n > 0).length + " of " + c.length + " add(s) serve (" + lapWhy + "; judged a lap + 24 h on)");
    else if (none.length) say("FAIL", tag, none.length + " add(s) serve no row a lap + 24 h on, though their re-read lists in-window postings: " + JSON.stringify(none.slice(0, 8).map((x) => [x.k, x.re])));
    else say("PASS", tag, c.length + " add(s): each serves, or its re-read lists 0 in the window"); } }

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
{ const tag = "RT2"; const cat = L.read("/tmp/vd_104_catalog.json"); const has = cat && cat.has && typeof cat.has[L.AFG] === "boolean" ? cat.has[L.AFG] : null; const n = countOf(L.AFG);
  if (has === true) say("FAIL", tag, "workable:afg is still in this checkout's catalogue (the paid research-panel feed retires under OD1(a))");
  else if (n === null) say("FAIL", tag, "workable:afg's count is unreadable");
  else if (passEndDone && n > 0) say("FAIL", tag, "workable:afg serves " + n + " row(s) after the first pass end");
  else if (!passEndDone || has === null) say("INFO", tag, "workable:afg serves " + n + "; catalogue " + (has === null ? "unreadable here (VD104_CATALOG sets it)" : "without it") + " (" + peWhy + ")");
  else say("PASS", tag, "workable:afg is out of the catalogue and serves no row after the first pass end"); }

// N1: no add prints its slug when its feed names it otherwise.
const nrm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
{ const tag = "N1"; const adds = L.addsOf(ents).filter((e) => typeof e.name === "string" && nrm(e.name) && nrm(e.name) !== nrm(L.tOf(e.key)));
  if (!M) say("INFO", tag, noM);
  else if (!adds.length) say("INFO", tag, "no add's name differs from its slug");
  else { const got = adds.map((e) => ({ e, L: rowsOf(e.key, 20), f: rowsFile(e.key, 20) })); const bad = got.filter((g) => !g.L);
    const slug = got.filter((g) => g.L && g.L.some((r) => nrm(r.company) === nrm(L.tOf(g.e.key))));
    const judged = got.filter((g) => g.L && g.L.length);
    if (bad.length) say("FAIL", tag, bad.length + " add list(s) unreadable, first " + bad[0].e.key + ": " + peek(bad[0].f));
    else if (slug.length) say("FAIL", tag, slug.map((g) => g.e.key + " serves as " + JSON.stringify(g.L.find((r) => nrm(r.company) === nrm(L.tOf(g.e.key))).company) + ", not " + JSON.stringify(g.e.name)).slice(0, 5).join("; "));
    else if (!judged.length) say("INFO", tag, "no add whose name differs from its slug serves a row yet");
    else say("PASS", tag, judged.length + " add(s) serve under a name, not their slug"); } }

// SM1: SurveyMonkey's old Workday key leaves when it was a repoint.
{ const tag = "SM1"; const sm = L.smOf(ents);
  if (!M) say("INFO", tag, noM);
  else if (!sm) say("INFO", tag, "the manifest names no SurveyMonkey board");
  else if (sm.act !== "repoint") say("INFO", tag, sm.key + " is an add (" + sm.act + "), not a repoint of " + L.MOMENTIVE + ": nothing leaves");
  else { const old = typeof sm.from === "string" && L.KEY.test(sm.from) ? sm.from : L.MOMENTIVE; const n = countOf(old);
    if (n === null) say("FAIL", tag, old + "'s count is unreadable");
    else if (!passEndDone) say("INFO", tag, old + " serves " + n + " (" + peWhy + ")");
    else if (n > 0) say("FAIL", tag, old + " serves " + n + " row(s) after the first pass end, though " + sm.key + " replaced it");
    else say("PASS", tag, old + " serves no row after the first pass end; " + sm.key + " carries SurveyMonkey"); } }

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

// AGE1: the listed roles the window left out, counted per board.
{ const tag = "AGE1"; const A = S.agedInFeed;
  if (!A || typeof A !== "object") say("INFO", tag, "status carries no agedInFeed (AGED-INST): unjudged");
  else { const b = num(A.boards); const den = num(A.visited) ?? (laps ? num(S.catalogSize) : null);
    const by = A.byVendor && typeof A.byVendor === "object" ? A.byVendor : (Array.isArray(A.top10) ? A.top10.reduce((o, x) => { const v = String((x && (x.source ?? (typeof x.key === "string" ? x.key.split(":")[0] : null))) ?? "?"); o[v] = (o[v] || 0) + (num(x && (x.aged ?? x.count ?? x.n)) || 0); return o; }, {}) : {});
    say("INFO", "AGE1 totals", "roles listed but dated past our window, in what we read: total " + num(A.total) + " on " + b + " board(s); by vendor " + JSON.stringify(by) + "; owner, service role: SELECT source, count(*) FILTER (WHERE aged_in_feed IS NOT NULL) AS stamped, count(*) AS visited, sum(aged_in_feed) AS aged FROM job_board_board_state WHERE observed_at >= \x27" + lo.ss.buildSince + "\x27 GROUP BY 1 ORDER BY 4 DESC NULLS LAST;");
    if (b === null) say("FAIL", tag, "agedInFeed states no boards count: " + JSON.stringify(A).slice(0, 120));
    else if (den === null || den <= 0) say("INFO", tag, b + " board(s) stamped (" + lapWhy + "; judged against the catalogue once a lap has visited it)");
    else if (b / den < 0.9) say("FAIL", tag, b + " of " + den + " board(s) visited carry aged_in_feed (" + ((b / den) * 100).toFixed(1) + "%, under 90%)");
    else say("PASS", tag, b + " of " + den + " board(s) visited carry aged_in_feed (" + ((b / den) * 100).toFixed(1) + "%)"); } }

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
    const scope = ents.filter((e) => typeof e.name === "string" && ((e.act === "append" && /^(C4|B1)$/.test(e.item)) || (e.act === "name" && afterLap24)));
    if (!M) say("INFO", tag, noM);
    else if (!scope.length) say("INFO", tag, "no C4/B1 add (or C7 name past a lap + 24 h) to judge");
    else { const got = scope.map((e) => ({ e, L: rowsOf(e.key, 20), f: rowsFile(e.key, 20) })); const bad = got.filter((g) => !g.L);
      const off = got.filter((g) => g.L && g.L.some((r) => suf(r.company) !== suf(g.e.name))); const judged = got.filter((g) => g.L && g.L.length);
      if (bad.length) say("FAIL", tag, bad.length + " list(s) unreadable, first " + bad[0].e.key + ": " + peek(bad[0].f));
      else if (off.length) say("FAIL", tag, off.slice(0, 5).map((g) => g.e.key + " serves as " + JSON.stringify(g.L.find((r) => suf(r.company) !== suf(g.e.name)).company) + ", not " + JSON.stringify(g.e.name)).join("; "));
      else if (!judged.length) say("INFO", tag, "none of " + scope.length + " board(s) serves a row yet");
      else say("PASS", tag, judged.length + " board(s) serve under their identity name"); } }
  // SR1: the searched roles keep their reach.
  { const tag = "SR1"; const roles = L.rolesOf(M, E.VD104_SR_BEFORE);
    if (!roles.length) say("INFO", tag, M ? "the manifest records no searchedRoles readings (VD104_SR_BEFORE names a file of them)" : noM);
    else { const c = roles.map((r) => { const j = plan.sr[r.q] ? L.read("/tmp/vd_104_" + plan.sr[r.q] + ".json") : null; return { q: r.q, before: num(r.before), n: j && num(j.total) !== null ? j.total : null }; });
      const low = c.filter((x) => x.n !== null && x.before !== null && x.n < 0.98 * x.before); const un = c.filter((x) => x.n === null || x.before === null);
      const s = "[role, before, now] " + JSON.stringify(c.map((x) => [x.q, x.before, x.n]));
      if (low.length) say("FAIL", tag, low.length + " searched role(s) more than 2% under their pre-deploy reading: " + JSON.stringify(low.map((x) => [x.q, x.before, x.n])));
      else if (un.length === c.length) say("INFO", tag, s + " (every count unavailable)");
      else say("PASS", tag, s + (un.length ? "; " + un.length + " unavailable (INFO)" : "")); } }
  // FD1: the adds' served category shares, for the changelog.
  { const tag = "FD1"; const vs = Object.entries(plan.fd || {});
    if (!M) say("INFO", tag, noM);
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
  const bound = M ? L.addsOf(ents).length + ents.filter((e) => e.act === "repoint").length + 10 : num(Number(E.VD104_B1_BOUND || "NaN"));
  const first = Bs.length ? Bs[0][1] : null; const f = (x) => x[1] + " at " + new Date(x[0]).toISOString();
  const s = "first pending at this build " + first + (bound !== null ? " (bound: adds + repoints + 10 = " + bound + ")" : "") + "; " + Bs.length + " read(s), catalogSize " + cs;
  if (!Bs.length) say("INFO", tag, "no read yet shows the queue at forVersion " + serving);
  else if (rise) say("FAIL", tag, "pending rose from " + f(rise[0]) + " to " + f(rise[1]) + " at an unchanged version and catalogue: the queue was seeded again");
  else if (bound !== null && first > bound) say("FAIL", tag, s + ": the seed holds more than what is new");
  else say(bound !== null ? "PASS" : "INFO", tag, s + (bound !== null ? "" : " (" + noM + "; VD104_B1_BOUND sets the bound)")); }

// H1: the catalogue mark follows the catalogue.
{ const tag = "H1"; const cs = num(S.catalogSize), hw = num(S.catalogHighwater), bl = S.orphanPruneBlocked; const s = "catalogSize " + cs + ", catalogHighwater " + hw + ", orphanPruneBlocked " + bl;
  if (!passEndDone) say("INFO", tag, s + " (" + peWhy + ")");
  else if (cs === null || cs !== hw || bl !== false) say("FAIL", tag, s + " " + peWhy + (bl === true ? ": the orphan prune is blocked" : ": the high-water is not the catalogue"));
  else say("PASS", tag, s + " " + peWhy); }

// G2: the build serves what its freeze read listed.
{ const tag = "G2"; const g = ents.filter((e) => ["append", "repoint", "readmit"].includes(e.act) && num(e.inWindow) !== null && e.inWindow > 0);
  if (!M) say("INFO", tag, noM);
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
