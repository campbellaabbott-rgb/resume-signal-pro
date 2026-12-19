# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzz-metro1219-city-suburbs. A CHICAGO SEARCH INCLUDES THE
# SUBURBS CHICAGO EMPLOYERS LIST (lanes search/1219-metro-areas and
# search/1219-metro-city-state; owner 2026-12-19: "fix the chicago search
# results"). Fourteen z's: it sorts after 99zzzzzzzzzzzzz-plg1214-alerts-widget-easy.sh.
#
# THE CLAIMS, one line each:
#   MC-0  job-board serves 2026-09-09.109 or later. Until it does, every line
#         below prints INFO and no further call is made;
#   MC-1  a list with location "Chicago, IL" says it searched the metro: its
#         locationSearched holds Chicago, Naperville and Schaumburg (on .107 it
#         held the three spellings of "Chicago, IL" only, and a staff
#         accountant search found one posting);
#   MC-2  INFO: the claims only unit tests judge (Austin and Denver, "Austin
#         MN" staying in Minnesota, the connector's "nurse jobs Chicago IL").
#
# READ-ONLY. One OPTIONS preflight and one job-board list call (limit 1).
echo "== 99zzzzzzzzzzzzzz. 2026-12-19: Chicago, Austin and Denver searches include their suburbs =="

VDMC_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDMC_BUILD:-none}" 2026-09-09 109; then
  echo "PASS  MC-0 job-board $VDMC_BUILD: this lane is serving"
  VDMC_BODY=$(curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "Content-Type: application/json" -d '{"action":"list","q":"accountant","location":"Chicago, IL","limit":1}')
  VDMC_SEARCHED=$(printf '%s' "$VDMC_BODY" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write((j.locationSearched||[]).join("|")+" total="+j.total)}catch{process.stdout.write("unreadable")}})')
  case "$VDMC_SEARCHED" in
    *Chicago*Naperville*Schaumburg*) echo "PASS  MC-1 \"Chicago, IL\" searched the metro: $VDMC_SEARCHED" ;;
    *) echo "FAIL  MC-1 \"Chicago, IL\" did not search the metro: $VDMC_SEARCHED" ;;
  esac
else
  echo "INFO  MC-0 job-board ${VDMC_BUILD:-none}: this lane needs job-board.2026-09-09.109 or later"
  echo "INFO  MC-1 waits for job-board.2026-09-09.109 (no list call is made before it)"
fi
echo "INFO  MC-2 unit-tested only: Austin and Denver metros, \"Austin MN\" stays in Minnesota, the connector's \"nurse jobs Chicago IL\" (src/test/a-chicago-search-includes-the-suburbs-chicago-employers-list.test.ts)"
