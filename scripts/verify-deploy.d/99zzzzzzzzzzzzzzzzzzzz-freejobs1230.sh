# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzz-freejobs1230. FREE JOBS ROUND 4: ROOM, AND PARKLAND HEALTH ON ITS OWN CAREER SITE
# (feat/1230-free-jobs-r4; owner 2026-12-29: "We need to add more jobs. Do 5 rounds to see which jobs we can add
# for free"). Twenty z's: it sorts after 99zzzzzzzzzzzzzzzzzzz-freejobs1229.sh.
#
# THE CLAIMS, one line each:
#   FJ4-0  job-board serves 2026-09-09.122 or later. Until it does, every line below prints INFO and no
#          further call is made;
#   FJ4-1  its catalogue holds at least the boards .122 shipped (44,628);
#   FJ4-2  Parkland Health's jobs are served under that name. No row at all is INFO for a fresh deploy: a
#          new board waits for the bootstrap lane;
#   FJ4-3  no Parkland row served is dated more than 30 days back or after today. The site states "30+ days"
#          as the read day minus 30; the reader must read that as 31 days old, never as a fresh date.
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read. No refresh, no write; every call
# sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzz. 2026-12-30: free jobs round 4, Parkland Health is carried and served with honest dates =="

VDFJ4_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDFJ4_BUILD:-none}" 2026-09-09 122; then
  echo "PASS  FJ4-0 job-board $VDFJ4_BUILD: this lane is serving"
  rm -f /tmp/vd_fj4_status.json /tmp/vd_fj4_list.json
  J '{"action":"status"}' > /tmp/vd_fj4_status.json
  J '{"action":"list","companies":["jobs.parklandcareers.com"],"limit":100,"sort":"newest"}' > /tmp/vd_fj4_list.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const CATALOGUE=44628;const NAME="Parkland Health";const DAY=86400000;
const st=rd("/tmp/vd_fj4_status.json"),li=rd("/tmp/vd_fj4_list.json");
if(!st||typeof st.catalogSize!=="number")console.log("FAIL  FJ4-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else console.log((st.catalogSize>=CATALOGUE?"PASS":"FAIL")+"  FJ4-1 catalogSize "+st.catalogSize+" (at least "+CATALOGUE+", the catalogue .122 shipped)");
if(!li||!Array.isArray(li.jobs)){console.log("FAIL  FJ4-2 list unreadable: "+JSON.stringify(li).slice(0,160));console.log("FAIL  FJ4-3 list unreadable");}
else if(!li.jobs.length){console.log("INFO  FJ4-2 no Parkland row yet: the bootstrap lane has not read it; run again in an hour");console.log("INFO  FJ4-3 no Parkland row to date");}
else{const other=li.jobs.filter((j)=>j.company!==NAME);
console.log((other.length?"FAIL":"PASS")+"  FJ4-2 "+li.total+" open Parkland jobs, first page "+li.jobs.length+(other.length?"; "+other.length+" under another name: "+JSON.stringify(other[0].company):" all under "+NAME));
const now=Date.now();const bad=li.jobs.filter((j)=>{const t=Date.parse(j.postedAt);return !(t>now-30.5*DAY&&t<now+DAY);});
console.log((bad.length?"FAIL":"PASS")+"  FJ4-3 "+(li.jobs.length-bad.length)+" of "+li.jobs.length+" Parkland rows dated within 30 days"+(bad.length?"; outside it: "+JSON.stringify(bad[0].postedAt??null)+" ("+bad[0].title+")":""));}'
else
  echo "INFO  FJ4-0 job-board ${VDFJ4_BUILD:-none}: this lane needs job-board.2026-09-09.122 or later"
  echo "INFO  FJ4-1..FJ4-3 wait for job-board.2026-09-09.122 (no list call is made before it)"
fi
