# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzz-freejobs1229. FREE JOBS ROUND 2: FOUR SMALL BOARDS ON EMPLOYERS' OWN BOARDS
# (feat/1229-free-jobs-r2; owner 2026-12-29: "We need to add more jobs. Do 5 rounds to see which jobs we can add
# for free"). Nineteen z's: it sorts after 99zzzzzzzzzzzzzzzzzz-morejobs1227.sh.
#
# THE CLAIMS, one line each:
#   FJ2-0  job-board serves 2026-09-09.121 or later. Until it does, every line below prints INFO and no
#          further call is made;
#   FJ2-1  its catalogue holds at least the boards .121 shipped (44,627);
#   FJ2-2  jobs from the four new boards are served, each under the name in the catalogue, and Cogent
#          Analytics' rows carry the agency label. No row at all is INFO for a fresh deploy: new boards
#          wait for the bootstrap lane.
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read. No refresh, no write; every call
# sends x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzz. 2026-12-30: free jobs round 2, four small boards are carried and served =="

VDFJ2_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDFJ2_BUILD:-none}" 2026-09-09 121; then
  echo "PASS  FJ2-0 job-board $VDFJ2_BUILD: this lane is serving"
  rm -f /tmp/vd_fj2_status.json /tmp/vd_fj2_list.json
  J '{"action":"status"}' > /tmp/vd_fj2_status.json
  J '{"action":"list","companies":["optimalcare-evergreen","mountain-state-oraland-facial-surgery","townncountryvet","cogentanalytics"],"limit":100,"sort":"newest"}' > /tmp/vd_fj2_list.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const CATALOGUE=44627;const NAMES=["Optimal Care - Evergreen","Mountain State Oral & Facial Surgery","Town & Country Animal Hospital","Cogent Analytics"];
const st=rd("/tmp/vd_fj2_status.json"),li=rd("/tmp/vd_fj2_list.json");
if(!st||typeof st.catalogSize!=="number")console.log("FAIL  FJ2-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else console.log((st.catalogSize>=CATALOGUE?"PASS":"FAIL")+"  FJ2-1 catalogSize "+st.catalogSize+" (at least "+CATALOGUE+", the catalogue .121 shipped)");
if(!li||!Array.isArray(li.jobs))console.log("FAIL  FJ2-2 list unreadable: "+JSON.stringify(li).slice(0,160));
else if(!li.jobs.length)console.log("INFO  FJ2-2 no row yet from the four new boards: the bootstrap lane has not read them; run again in an hour");
else{const other=li.jobs.filter((j)=>!NAMES.includes(j.company));const seen=NAMES.filter((n)=>li.jobs.some((j)=>j.company===n));
const cog=li.jobs.filter((j)=>j.company==="Cogent Analytics");const unlabelled=cog.filter((j)=>j.agency!==true);
console.log((other.length||unlabelled.length?"FAIL":"PASS")+"  FJ2-2 "+li.total+" open jobs from the four new boards, first page names "+seen.join(", ")+(other.length?"; "+other.length+" under another name: "+JSON.stringify(other[0].company):"")+(unlabelled.length?"; "+unlabelled.length+" Cogent rows without the agency label":""));}'
else
  echo "INFO  FJ2-0 job-board ${VDFJ2_BUILD:-none}: this lane needs job-board.2026-09-09.121 or later"
  echo "INFO  FJ2-1..FJ2-2 wait for job-board.2026-09-09.121 (no list call is made before it)"
fi
