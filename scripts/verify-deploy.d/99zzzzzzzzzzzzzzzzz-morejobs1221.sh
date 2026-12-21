# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzz-morejobs1221. MORE REAL JOBS FROM EMPLOYERS' OWN BOARDS
# (lane board/1221-more-jobs; owner 2026-12-20: "Can we try doing a search and
# adding more jobs"). Seventeen z's: it sorts after
# 99zzzzzzzzzzzzzzzz-longopen1219-older-roles.sh.
#
# THE CLAIMS, one line each:
#   MJ-0  job-board serves 2026-09-09.115 or later. Until it does, every line
#         below prints INFO and no further call is made;
#   MJ-1  its catalogue holds at least the boards .115 shipped;
#   MJ-2  jobs from four of the largest dated new boards (Phoenix Home Care and
#         Hospice, Moments Hospice, Elite Care Management, Network Connex) are
#         served, each under the name in the catalogue. No row at all is INFO
#         for a fresh deploy: new boards wait for the bootstrap lane;
#   MJ-3  a North America Teamtailor board (Quincaillerie Richelieu), read at
#         its own .na host, serves rows whose apply link is on that host.
#
# READ-ONLY. One OPTIONS preflight, one status read, two list reads. No
# refresh, no write; every call sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzz. 2026-12-20: more employers on cleared vendors are carried and served =="

VDMJ_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDMJ_BUILD:-none}" 2026-09-09 115; then
  echo "PASS  MJ-0 job-board $VDMJ_BUILD: this lane is serving"
  rm -f /tmp/vd_mj_status.json /tmp/vd_mj_list.json /tmp/vd_mj_tt.json
  J '{"action":"status"}' > /tmp/vd_mj_status.json
  J '{"action":"list","companies":["phoenix-home-care-and-hospice","momentshospice-2","elitecaremanagement","networkconnex"],"limit":100,"sort":"newest"}' > /tmp/vd_mj_list.json
  J '{"action":"list","companies":["richelieu"],"limit":20,"sort":"newest"}' > /tmp/vd_mj_tt.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const CATALOGUE=44592;const NAMES=["Phoenix Home Care and Hospice","Moments Hospice","Elite Care Management, Inc.","Network Connex"];
const st=rd("/tmp/vd_mj_status.json"),li=rd("/tmp/vd_mj_list.json"),tt=rd("/tmp/vd_mj_tt.json");
if(!st||typeof st.catalogSize!=="number")console.log("FAIL  MJ-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else console.log((st.catalogSize>=CATALOGUE?"PASS":"FAIL")+"  MJ-1 catalogSize "+st.catalogSize+" (at least "+CATALOGUE+", the catalogue .115 shipped)");
if(!li||!Array.isArray(li.jobs))console.log("FAIL  MJ-2 list unreadable: "+JSON.stringify(li).slice(0,160));
else if(!li.jobs.length)console.log("INFO  MJ-2 no row yet from the four new boards: the bootstrap lane has not read them; run again in an hour");
else{const other=li.jobs.filter((j)=>!NAMES.includes(j.company));const seen=NAMES.filter((n)=>li.jobs.some((j)=>j.company===n));
console.log((other.length?"FAIL":"PASS")+"  MJ-2 "+li.total+" open jobs from the four new boards, first page names "+seen.join(", ")+(other.length?"; "+other.length+" under another name: "+JSON.stringify(other[0].company):""));}
if(!tt||!Array.isArray(tt.jobs))console.log("FAIL  MJ-3 list unreadable: "+JSON.stringify(tt).slice(0,160));
else if(!tt.jobs.length)console.log("INFO  MJ-3 no row yet from richelieu.na.teamtailor.com: not read since the deploy; run again in an hour");
else{const bad=tt.jobs.filter((j)=>{try{return !new URL(j.applyUrl).hostname.endsWith("teamtailor.com")&&!/richelieu/.test(new URL(j.applyUrl).hostname)}catch{return true}});
console.log((bad.length?"FAIL":"PASS")+"  MJ-3 "+tt.jobs.length+" rows from Richelieu, "+bad.length+" with an apply link off its own site"+(bad.length?": "+String(bad[0].applyUrl).slice(0,120):""));}'
else
  echo "INFO  MJ-0 job-board ${VDMJ_BUILD:-none}: this lane needs job-board.2026-09-09.115 or later"
  echo "INFO  MJ-1..MJ-3 wait for job-board.2026-09-09.115 (no list call is made before it)"
fi
