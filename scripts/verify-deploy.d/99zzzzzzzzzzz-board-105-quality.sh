# shellcheck shell=bash
# ── 99zzzzzzzzzzz. BOARD .106: ONE REQUISITION IS ONE POSTING, A PLACE NAMES ITS COUNTRY, A LOGO CAPTION IS NOT A
# NAME (grow/105-quality, 2026-12-08, result-quality corpus ~/.config/resumebooster/result-quality-2026-12-08/).
# Named 99zzzzzzzzzzz so it sorts after 99zzzzzzzzzz-board-105.sh (README.md here).
#
# THE CLAIMS, one line each:
#   B106-1  A connector page (groupSimilar:false) carries no two Workday/ADP rows of one requisition: same tenant,
#           same req id once a 1-2 digit copy suffix after 3+ digits is dropped, same title, same place.
#   B106-2  The Umusic boards serve as "Universal Music Group" once name-sync 8 has passed them (INFO before).
#   B106-3  A place that names its country is filed under it: "Metro Manila" PH, "Almaty" KZ, "Yarraville" AU,
#           when a row reads that place and carries a country at all (country map 14 re-derives on the next read).
#
# WHAT WAITS FOR WHAT. Every claim waits for job-board.2026-09-09.106 and prints INFO until it serves.
#
# READ-ONLY. One OPTIONS preflight and four job-board list reads with x-rb-budget: probe and
# x-rb-caller: maintenance, two seconds apart. Nothing is written.
echo "== 99zzzzzzzzzzz. board .106: one requisition per page, countries from places, names not captions =="

rm -f /tmp/vd_106_*.json

VD106_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
VD106_LIVE=0
if [ -z "$VD106_BUILD" ]; then echo "FAIL  job-board preflight carries no x-fn-build"
elif build_ge job-board "$VD106_BUILD" "2026-09-09" "106"; then echo "PASS  job-board preflight x-fn-build = $VD106_BUILD (.106 or later)"; VD106_LIVE=1
else echo "INFO  job-board preflight x-fn-build = $VD106_BUILD: .106 is not serving yet, so B106-1 to B106-3 wait for it"; fi

if [ "$VD106_LIVE" = 1 ]; then
  vd106_list() { curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "Content-Type: application/json" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" -d "$2" > "/tmp/vd_106_$1.json"; sleep 2; }
  vd106_list dup '{"action":"list","q":"data analyst","location":"London","groupSimilar":false,"limit":60}'
  vd106_list fre '{"action":"list","q":"Krankenpfleger","location":"Bad Homburg","groupSimilar":false,"limit":60}'
  vd106_list umg '{"action":"list","q":"Universal Music","groupSimilar":false,"limit":60}'
  vd106_list ctry '{"action":"list","q":"manager","location":"Manila","groupSimilar":false,"limit":60}'
  node -e '
const fs = require("fs");
const out = (v, id, msg) => console.log(`${v.padEnd(5)} ${id} ${msg}`);
const rows = (n) => { try { const j = JSON.parse(fs.readFileSync(`/tmp/vd_106_${n}.json`, "utf8")); return Array.isArray(j.jobs) ? j.jobs : null; } catch { return null; } };
const key = (r) => {
  const [src, tok = "", req = ""] = String(r.id ?? "").split(":");
  const own = src === "workday" ? req.replace(/(\d{3}.*)-\d{1,2}$/, "$1") : src === "adp" ? req : "";
  const f = (v) => String(v ?? "").trim().toLowerCase();
  return own ? [src, tok.split("~")[0], own, f(r.title), f(r.location)].join("|") : null;
};
let seen = 0, dup = [];
for (const n of ["dup", "fre"]) {
  const rs = rows(n);
  if (!rs) { out("FAIL", "B106-1", `the ${n} list answered no jobs array`); continue; }
  const m = new Map();
  for (const r of rs) { const k = key(r); if (!k) continue; seen++; if (m.has(k)) dup.push(`${m.get(k)} = ${r.id}`); else m.set(k, r.id); }
}
if (dup.length) out("FAIL", "B106-1", `${dup.length} requisition(s) twice on one page: ${dup.slice(0, 3).join("; ")}`);
else if (seen === 0) out("INFO", "B106-1", "the two pages carried no Workday or ADP row to compare");
else out("PASS", "B106-1", `${seen} Workday/ADP rows on two connector pages, no requisition twice`);
const um = (rows("umg") || []).filter((r) => /^workday:umusic~/.test(String(r.id)));
if (!um.length) out("INFO", "B106-2", "no Umusic row on the page");
else if (um.every((r) => r.company === "Universal Music Group")) out("PASS", "B106-2", `${um.length} Umusic row(s) serve as Universal Music Group`);
else if (um.some((r) => r.company === "Umusic")) out("INFO", "B106-2", "some Umusic rows still carry the slug name: name-sync 8 has not passed them yet");
else out("FAIL", "B106-2", `Umusic rows serve as ${[...new Set(um.map((r) => r.company))].join(", ")}`);
const want = [[/\bmetro manila\b/i, "PH"], [/\balmaty\b/i, "KZ"], [/\byarraville\b/i, "AU"]];
let ok = 0, bad = [];
for (const r of rows("ctry") || []) for (const [re, cc] of want) if (re.test(String(r.location ?? "")) && r.country) (r.country === cc ? ok++ : bad.push(`${r.location} -> ${r.country}`));
if (bad.length) out("FAIL", "B106-3", `${bad.length} place(s) filed elsewhere: ${bad.slice(0, 3).join("; ")}`);
else if (!ok) out("INFO", "B106-3", "no row on the page reads one of the example places with a country");
else out("PASS", "B106-3", `${ok} row(s) at the example places carry their country`);
'
fi
