# shellcheck shell=bash
# ── 99zzzzzzzzzz. BOARD .105: A CAPPED WORKDAY BOARD FINISHES A LAP (grow/105-fixes, 2026-12-08, jobs audit
# 2026-12-08). Named 99zzzzzzzzzz so it sorts after 99zzzzzzzzz-search-place.sh (README.md here).
#
# THE CLAIMS, one line each:
#   B105-1  status.deepCursor.laps.partitioned is a count (0 or more): job-board keeps the W5 slice records in
#           deep_cursor.__wdpart. INFO while it is 0 (a board mid-walk at the deploy finishes that walk first).
#   B105-2  status.deepCursor.laps.workdayClosedShare is {boards, closed, held, share}; share is null until a
#           Workday lap proves on .105 (INFO), then a number in [0, 1] (PASS).
#   B105-3  status.usajobs.feedTotal, once stated, is at most 10,000: the federal walk asks DatePosted=30, newest
#           first, so its window fits under the API's cap (it did not without the window). INFO while unset.
#   B105-4  status.usajobs.readThisLap is at most the cap and at most feedTotal + 100.
# The Workday S22 closure ships OFF (WORKDAY_S22_CLOSES = false), and first_posted_at needs migration
# 20261208120000; neither is readable from a GET, so neither has a line here.
#
# WHAT WAITS FOR WHAT. Every claim waits for job-board.2026-09-09.105 and prints INFO until it serves.
#
# READ-ONLY. One OPTIONS preflight and one job-board status read with x-rb-budget: probe and
# x-rb-caller: maintenance. Nothing is written.
echo "== 99zzzzzzzzzz. board .105: capped Workday laps, Workday's closed share, the federal window =="

rm -f /tmp/vd_105_*.json

VD105_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
VD105_LIVE=0
if [ -z "$VD105_BUILD" ]; then echo "FAIL  job-board preflight carries no x-fn-build"
elif build_ge job-board "$VD105_BUILD" "2026-09-09" "105"; then echo "PASS  job-board preflight x-fn-build = $VD105_BUILD (.105 or later)"; VD105_LIVE=1
else echo "INFO  job-board preflight x-fn-build = $VD105_BUILD: .105 is not serving yet, so B105-1 to B105-4 wait for it"; fi

if [ "$VD105_LIVE" = 1 ]; then
  curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "Content-Type: application/json" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" -d '{"action":"status"}' > /tmp/vd_105_status.json
  node -e '
const fs = require("fs");
const out = (v, id, msg) => console.log(`${v.padEnd(5)} ${id} ${msg}`);
let st;
try { st = JSON.parse(fs.readFileSync("/tmp/vd_105_status.json", "utf8")); } catch { st = null; }
if (!st || typeof st !== "object") { out("FAIL", "B105", "status answered no JSON object"); process.exit(0); }
const laps = st.deepCursor && st.deepCursor.laps;
if (!laps || typeof laps !== "object") out("FAIL", "B105-1", "status.deepCursor.laps is missing");
else if (laps.tracking === 0 && !("partitioned" in laps)) out("INFO", "B105-1", "no lap record is tracked yet, so laps carries no partitioned count");
else if (!Number.isInteger(laps.partitioned) || laps.partitioned < 0) out("FAIL", "B105-1", `laps.partitioned = ${JSON.stringify(laps.partitioned)} (want a count)`);
else if (laps.partitioned === 0) out("INFO", "B105-1", "no capped Workday board holds a slice record yet (a board mid-walk at the deploy finishes that walk first)");
else out("PASS", "B105-1", `${laps.partitioned} capped Workday board(s) walked by their slices`);
const sh = laps && laps.workdayClosedShare;
if (!laps || (laps.tracking === 0 && !sh)) out("INFO", "B105-2", "no lap record yet, so no closed share");
else if (!sh || typeof sh !== "object" || !Number.isInteger(sh.boards) || !Number.isFinite(sh.closed) || !Number.isFinite(sh.held)) out("FAIL", "B105-2", `laps.workdayClosedShare = ${JSON.stringify(sh)}`);
else if (sh.share === null) out("INFO", "B105-2", `no Workday lap has proved on .105 yet (${sh.boards} boards pooled)`);
else if (typeof sh.share === "number" && sh.share >= 0 && sh.share <= 1 && sh.closed <= sh.held) out("PASS", "B105-2", `Workday closed share ${(sh.share * 100).toFixed(2)}%: ${sh.closed} of ${sh.held} held rows over the latest laps of ${sh.boards} boards`);
else out("FAIL", "B105-2", `workdayClosedShare out of range: ${JSON.stringify(sh)}`);
const u = st.usajobs;
if (!u || typeof u !== "object") out("FAIL", "B105-3", "status.usajobs is missing");
else {
  const cap = Number(u.cap) || 10000, ft = u.feedTotal, rd = u.readThisLap;
  if (ft === null || ft === undefined) out("INFO", "B105-3", "the federal lap has stated no count yet");
  else if (Number(ft) > 0 && Number(ft) <= cap) out("PASS", "B105-3", `the federal window states ${ft}, under the ${cap} cap`);
  else out("FAIL", "B105-3", `status.usajobs.feedTotal = ${JSON.stringify(ft)} (want 1..${cap}: the 30-day window should fit)`);
  if (rd === null || rd === undefined) out("INFO", "B105-4", "the federal lap has read nothing yet");
  else if (Number(rd) <= cap && (ft == null || Number(rd) <= Number(ft) + 100)) out("PASS", "B105-4", `this federal lap read ${rd} of ${ft ?? "?"}`);
  else out("FAIL", "B105-4", `status.usajobs.readThisLap = ${rd} against feedTotal ${ft} and cap ${cap}`);
}
'
fi
