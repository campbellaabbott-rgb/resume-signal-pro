# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzz-morejobs1227. JOBS FROM SEEKERS' SEARCHES ON EMPLOYERS' OWN BOARDS
# (lane board/1227-jobs-from-searches; owner 2026-12-26: "can we add more jobs using these
# searches from users as reference"). Eighteen z's: it sorts after 99zzzzzzzzzzzzzzzzz-morejobs1221.sh.
#
# THE CLAIMS, one line each:
#   MJ7-0  job-board serves 2026-09-09.119 or later. Until it does, every line
#          below prints INFO and no further call is made;
#   MJ7-1  its catalogue holds at least the boards .119 shipped;
#   MJ7-2  jobs from four of the largest dated new Workable boards (KRUSH Tech,
#          VitalHire, WorkFit Medical Staffing, Conner Industries) are served, each
#          under the name in the catalogue. No row at all is INFO for a fresh
#          deploy: new boards wait for the bootstrap lane;
#   MJ7-3  an EU Greenhouse board (HSO, eu~hsogroupbv) serves rows whose apply
#          link is on greenhouse.io.
#
# READ-ONLY. One OPTIONS preflight, one status read, two list reads. No
# refresh, no write; every call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzz. 2026-12-27: employers where seekers' searches were thin are carried and served =="

VDMJ7_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDMJ7_BUILD:-none}" 2026-09-09 119; then
  echo "PASS  MJ7-0 job-board $VDMJ7_BUILD: this lane is serving"
  rm -f /tmp/vd_mj7_status.json /tmp/vd_mj7_list.json /tmp/vd_mj7_eu.json
  J '{"action":"status"}' > /tmp/vd_mj7_status.json
  J '{"action":"list","companies":["krush-tech-inc","vitalhire","workfitstaffing","conner-industries-inc"],"limit":100,"sort":"newest"}' > /tmp/vd_mj7_list.json
  J '{"action":"list","companies":["eu~hsogroupbv"],"limit":20,"sort":"newest"}' > /tmp/vd_mj7_eu.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const CATALOGUE=44623;const NAMES=["KRUSH Tech","VitalHire","WorkFit Medical Staffing","Conner Industries"];
const st=rd("/tmp/vd_mj7_status.json"),li=rd("/tmp/vd_mj7_list.json"),eu=rd("/tmp/vd_mj7_eu.json");
if(!st||typeof st.catalogSize!=="number")console.log("FAIL  MJ7-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else console.log((st.catalogSize>=CATALOGUE?"PASS":"FAIL")+"  MJ7-1 catalogSize "+st.catalogSize+" (at least "+CATALOGUE+", the catalogue .119 shipped)");
if(!li||!Array.isArray(li.jobs))console.log("FAIL  MJ7-2 list unreadable: "+JSON.stringify(li).slice(0,160));
else if(!li.jobs.length)console.log("INFO  MJ7-2 no row yet from the four new boards: the bootstrap lane has not read them; run again in an hour");
else{const other=li.jobs.filter((j)=>!NAMES.includes(j.company));const seen=NAMES.filter((n)=>li.jobs.some((j)=>j.company===n));
console.log((other.length?"FAIL":"PASS")+"  MJ7-2 "+li.total+" open jobs from the four new boards, first page names "+seen.join(", ")+(other.length?"; "+other.length+" under another name: "+JSON.stringify(other[0].company):""));}
if(!eu||!Array.isArray(eu.jobs))console.log("FAIL  MJ7-3 list unreadable: "+JSON.stringify(eu).slice(0,160));
else if(!eu.jobs.length)console.log("INFO  MJ7-3 no row yet from HSO (eu~hsogroupbv): not read since the deploy; run again in an hour");
else{const bad=eu.jobs.filter((j)=>{try{return !new URL(j.applyUrl).hostname.endsWith("greenhouse.io")}catch{return true}});
console.log((bad.length?"FAIL":"PASS")+"  MJ7-3 "+eu.jobs.length+" rows from HSO, "+bad.length+" with an apply link off greenhouse.io"+(bad.length?": "+String(bad[0].applyUrl).slice(0,120):""));}'
else
  echo "INFO  MJ7-0 job-board ${VDMJ7_BUILD:-none}: this lane needs job-board.2026-09-09.119 or later"
  echo "INFO  MJ7-1..MJ7-3 wait for job-board.2026-09-09.119 (no list call is made before it)"
fi
