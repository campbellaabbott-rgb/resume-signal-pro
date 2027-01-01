# shellcheck shell=bash
# ── 99zzzzzzzzz. A PLACE TYPED AFTER THE ROLE IS A PLACE (fix/1122-search-place,
# 2026-11-22, stacked on job-board .104). Search feedback said "front end
# developer", "back end developer" and "registered nurse" came back empty;
# read live on .103, the words alone found plenty, but a place typed straight
# after the role ("registered nurse new york": 2) and a location of "near me"
# (0) did not.
#
# Named 99zzzzzzzzz so it sorts after 99zzzzzzzz-board-104.sh (README.md here).
#
# THE CLAIMS, one line each:
#   SP1  "registered nurse new york" is read as registered nurse in New York:
#        intentFilters names "new york" and the total is at least 100 (.103: 2);
#   SP2  "front end developer toronto" finds postings and names "toronto"
#        (.103: 0);
#   SP3  "welder houston tx" names "houston tx": a city with its state code;
#   SP4  "Teller Washington", a title whose posting is in Amarillo, still leads
#        with the rows of its words as typed (the noIntent read's first row);
#   SP5  location "near me" with q "registered nurse" finds postings and names
#        location in ignoredFilters (.103: 0, nothing named);
#   SP6  the controls: "nurse jobs in Texas" still reads "in Texas" (the "in"
#        rule, unchanged), and "mobile developer" names no place.
#
# WHAT WAITS FOR WHAT. Every claim waits for job-board.2026-09-09.104 and prints
# INFO until it serves.
#
# READ-ONLY. One OPTIONS preflight and eight job-board list reads with
# x-rb-budget: probe and x-rb-caller: maintenance. Nothing is written.
echo "== 99zzzzzzzzz. a place typed after the role is a place, and \"near me\" is no place =="

rm -f /tmp/vd_99sp_*.json

VD99SP_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//')
VD99SP_LIVE=0
if [ -z "$VD99SP_BUILD" ]; then echo "FAIL  job-board preflight carries no x-fn-build"
elif build_ge job-board "$VD99SP_BUILD" "2026-09-09" "104"; then echo "PASS  job-board preflight x-fn-build = $VD99SP_BUILD (.104 or later: the bare place reading)"; VD99SP_LIVE=1
else echo "INFO  job-board preflight x-fn-build = $VD99SP_BUILD: .104 is not serving yet, so SP1-SP6 wait for it"; fi

# vd99sp_list OUT JSON_BODY: one labelled list read.
vd99sp_list() {
  curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "Content-Type: application/json" -H "x-rb-budget: probe" -H "x-rb-caller: maintenance" -H "apikey: $K" -H "Authorization: Bearer $K" -d "$2" > "$1"
}

if [ "$VD99SP_LIVE" = 1 ]; then
  vd99sp_list /tmp/vd_99sp_ny.json '{"action":"list","q":"registered nurse new york","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_to.json '{"action":"list","q":"front end developer toronto","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_hou.json '{"action":"list","q":"welder houston tx","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_tw.json '{"action":"list","q":"Teller Washington","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_tw0.json '{"action":"list","q":"Teller Washington","limit":3,"noIntent":true,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_near.json '{"action":"list","q":"registered nurse","location":"near me","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_tx.json '{"action":"list","q":"nurse jobs in Texas","limit":20,"noLog":true}'
  vd99sp_list /tmp/vd_99sp_mob.json '{"action":"list","q":"mobile developer","limit":20,"noLog":true}'
  node -e '
const fs = require("fs");
const read = (f) => { try { return { ok: true, j: JSON.parse(fs.readFileSync(f, "utf8")) }; } catch (e) { let raw = ""; try { raw = fs.readFileSync(f, "utf8").slice(0, 120); } catch {} return { ok: false, raw }; } };
const out = (v, id, msg) => console.log(`${v.padEnd(5)} ${id} ${msg}`);
const labels = (j) => Array.isArray(j.intentFilters) ? j.intentFilters.map((s) => String(s).toLowerCase()) : [];
const jobs = (j) => Array.isArray(j.jobs) ? j.jobs : [];
const one = (id, f, judge) => { const r = read(f); if (!r.ok || !r.j || typeof r.j !== "object" || !Array.isArray(r.j.jobs)) return out("FAIL", id, `answered no list: ${JSON.stringify(r.raw ?? r.j).slice(0, 120)}`); judge(r.j); };
one("SP1", "/tmp/vd_99sp_ny.json", (j) => {
  const t = Number(j.total);
  if (labels(j).includes("new york") && t >= 100) out("PASS", "SP1", `"registered nurse new york" read as New York: total ${t}, intentFilters ${JSON.stringify(j.intentFilters)}`);
  else out("FAIL", "SP1", `"registered nurse new york": total ${j.total}, intentFilters ${JSON.stringify(j.intentFilters ?? null)} (want "new york" named and at least 100)`);
});
one("SP2", "/tmp/vd_99sp_to.json", (j) => {
  if (labels(j).includes("toronto") && jobs(j).length > 0) out("PASS", "SP2", `"front end developer toronto": ${jobs(j).length} rows, total ${j.total}, "toronto" named`);
  else out("FAIL", "SP2", `"front end developer toronto": ${jobs(j).length} rows, intentFilters ${JSON.stringify(j.intentFilters ?? null)}`);
});
one("SP3", "/tmp/vd_99sp_hou.json", (j) => {
  if (labels(j).includes("houston tx")) out("PASS", "SP3", `"welder houston tx" names "houston tx" (${jobs(j).length} rows)`);
  else out("FAIL", "SP3", `"welder houston tx": intentFilters ${JSON.stringify(j.intentFilters ?? null)} (want "houston tx")`);
});
one("SP4", "/tmp/vd_99sp_tw.json", (j) => {
  const t0 = read("/tmp/vd_99sp_tw0.json");
  const typed = t0.ok ? jobs(t0.j) : null;
  if (typed === null) return out("FAIL", "SP4", `the noIntent read of "Teller Washington" answered no list: ${JSON.stringify(t0.raw).slice(0, 120)}`);
  if (!typed.length) return out("INFO", "SP4", "\"Teller Washington\" as typed finds no row today, so there is no row to lead with");
  const first = String(typed[0].id ?? ""), lead = jobs(j).slice(0, 3).map((r) => String(r.id ?? ""));
  if (lead.includes(first)) out("PASS", "SP4", `"Teller Washington" leads with its typed row ${first} (named ${JSON.stringify(j.intentFilters ?? null)})`);
  else out("FAIL", "SP4", `"Teller Washington": the typed row ${first} is not among the first three ${JSON.stringify(lead)}`);
});
one("SP5", "/tmp/vd_99sp_near.json", (j) => {
  const ig = Array.isArray(j.ignoredFilters) ? j.ignoredFilters : [];
  if (jobs(j).length > 0 && ig.includes("location")) out("PASS", "SP5", `location "near me": ${jobs(j).length} rows, total ${j.total}, location named in ignoredFilters`);
  else out("FAIL", "SP5", `location "near me": ${jobs(j).length} rows, ignoredFilters ${JSON.stringify(ig)} (want rows and "location" named)`);
});
one("SP6", "/tmp/vd_99sp_tx.json", (j) => {
  const m = read("/tmp/vd_99sp_mob.json");
  const mob = m.ok && m.j && Array.isArray(m.j.jobs) ? labels(m.j) : null;
  if (mob === null) return out("FAIL", "SP6", `"mobile developer" answered no list: ${JSON.stringify(m.raw).slice(0, 120)}`);
  const inRule = labels(j).includes("in texas");
  const noPlace = !mob.some((l) => /mobile/.test(l));
  if (inRule && noPlace) out("PASS", "SP6", `controls: "nurse jobs in Texas" names "in Texas", "mobile developer" names ${JSON.stringify(mob)}`);
  else out("FAIL", "SP6", `controls: "nurse jobs in Texas" ${JSON.stringify(j.intentFilters ?? null)}, "mobile developer" ${JSON.stringify(mob)}`);
});
'
fi
