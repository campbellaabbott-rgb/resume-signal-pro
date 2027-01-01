# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzz-breaker1219-vendor-outage. A HIRING SYSTEM'S OUTAGE DOES
# NOT DELETE ITS BOARDS (lane board/1219-vendor-outage-breaker; audit of
# 2026-12-19: every iCIMS read timing out and every Rippling read challenged
# since 12-17, iCIMS 51,961 -> 20,134 rows). Fifteen z's: it sorts after
# 99zzzzzzzzzzzzzz-metro1219-city-suburbs.sh.
#
# THE CLAIMS, one line each:
#   VO-0  job-board serves 2026-09-09.110 or later. Until it does, every line
#         below prints INFO and no further call is made;
#   VO-1  status answers vendorOutage with its out list, its rule and the
#         owner's pending hide rule (hideAfterMs null, hidden empty);
#   VO-2  INFO: each vendor OUT, since when, how it fails, its samples (on the
#         day this shipped, iCIMS and Rippling are expected here);
#   VO-3  INFO: the claims only unit tests judge (no board of an OUT vendor
#         loses a streak count or is pruned; one sample a slice; back on a
#         read; a lone failing board still departs).
#
# READ-ONLY. One OPTIONS preflight and one status call. No refresh, no write.
echo "== 99zzzzzzzzzzzzzzz. 2026-12-19: a hiring system's outage does not delete its boards =="

VDVO_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDVO_BUILD:-none}" 2026-09-09 110; then
  echo "PASS  VO-0 job-board $VDVO_BUILD: this lane is serving"
  VDVO_BODY=$(curl -s -m 60 -X POST "$B/functions/v1/job-board" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "x-rb-budget: probe" -H "Content-Type: application/json" -d '{"action":"status"}')
  printf '%s' "$VDVO_BODY" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
    let j;try{j=JSON.parse(s)}catch{console.log("FAIL  VO-1 status unreadable: "+s.slice(0,120));console.log("INFO  VO-2 no status to read");return}
    const vo=j.vendorOutage;
    const ok=vo&&Array.isArray(vo.out)&&typeof vo.rule==="string"&&vo.hideAfterMs===null&&Array.isArray(vo.hidden)&&vo.hidden.length===0;
    console.log((ok?"PASS":"FAIL")+"  VO-1 status.vendorOutage "+(ok?"answers: "+vo.out.length+" vendor(s) OUT; hideAfterMs null; rule: "+vo.rule:"missing or malformed: "+JSON.stringify(vo).slice(0,200)));
    if(ok&&vo.out.length)for(const o of vo.out)console.log("INFO  VO-2 OUT "+o.vendor+" since "+o.since+" ("+o.forMin+" min) as "+o.kind+"/"+o.family+"; samples "+o.probes+(o.lastProbe?" (last "+o.lastProbe+" at "+o.lastProbeAt+")":"")+"; "+o.forgiven+" streak(s) forgiven");
    else console.log("INFO  VO-2 no vendor OUT"+(ok?"":" (status unreadable)"));
  })'
else
  echo "INFO  VO-0 job-board ${VDVO_BUILD:-none}: this lane needs job-board.2026-09-09.110 or later"
  echo "INFO  VO-1 waits for job-board.2026-09-09.110 (no status call is made before it)"
fi
echo "INFO  VO-3 unit-tested only: an OUT vendor's boards keep their streaks and rows, one sample a slice, back on a read, a lone failing board still departs (src/test/a-vendor-outage-does-not-delete-its-boards.test.ts)"
