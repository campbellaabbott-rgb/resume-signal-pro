# shellcheck shell=bash
# ── 99zzzzzzzzzzzzz-plg1214-alerts-widget-easy. EVERY CONNECTOR SEARCH WORKS,
# AND JOB ALERTS AND BOARDS ARE EASY TO GET (lane plg/1214-alerts-widget-easy,
# owner 2026-12-14: "make sure every search on mcp works and that people can
# install job boards and get job alerts super easy"). Thirteen z's: it sorts
# after 99zzzzzzzzzzzz-fix1122-connector-r2.sh.
#
# THE CLAIMS, one line each:
#   AW-0  job-board serves .108 or later, agent-mcp 2026-12-14.1 or later and
#         public-api 2026-12-14.1 or later. Until all three do, every line
#         below prints INFO and no further call is made;
#   AW-1  (uncounted: refused before the allowance) create_job_alert sent a
#         role and a place but no address answers with the job alerts page
#         already filled in with that role and place;
#   AW-2  (VERIFY_KEYLESS_CALLS=1, one counted call) search_jobs "nurse" in
#         "San Francisco Bay Area" finds postings (it found zero on .107: the
#         place was matched as the literal string);
#   AW-3  INFO: the claims only unit tests judge (the widget's "Get these jobs
#         by email" line, /job-alerts read from its address, the region rule's
#         other spellings).
#
# READ-ONLY. Three OPTIONS preflights; to agent-mcp at most two JSON-RPC
# calls with x-rb-budget: probe, VERIFY_CALL_GAP seconds apart. No alert is
# requested: AW-1 sends no address, so the connector refuses it before any
# call to the job-alerts function.
echo "== 99zzzzzzzzzzzzz. 2026-12-14: a region is the place inside it, and an alert the connector cannot take hands over a filled-in page =="

VDAW_GAP="${VERIFY_CALL_GAP:-1.1}"
rm -f /tmp/vd_aw_*
vdaw_build() {
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VDAW_JB=$(vdaw_build job-board); VDAW_MCP=$(vdaw_build agent-mcp); VDAW_API=$(vdaw_build public-api)
if build_ge job-board "${VDAW_JB:-none}" 2026-09-09 108 && build_ge agent-mcp "${VDAW_MCP:-none}" 2026-12-14 1 && build_ge public-api "${VDAW_API:-none}" 2026-12-14 1; then
  VDAW_LIVE=1
  echo "PASS  AW-0 job-board $VDAW_JB, agent-mcp $VDAW_MCP, public-api $VDAW_API: this lane is serving"
else
  VDAW_LIVE=0
  echo "INFO  AW-0 job-board ${VDAW_JB:-none}, agent-mcp ${VDAW_MCP:-none}, public-api ${VDAW_API:-none}: this lane needs job-board.2026-09-09.108, agent-mcp.2026-12-14.1 and public-api.2026-12-14.1 or later"
fi

if [ "$VDAW_LIVE" != 1 ]; then
  echo "INFO  AW-1-AW-3 not run: this lane is not serving (AW-0), so no connector call is made"
else
  MC -H "x-rb-budget: probe" -o /tmp/vd_aw_alert.json -w '%{http_code}' \
    -d '{"jsonrpc":"2.0","id":1401,"method":"tools/call","params":{"name":"create_job_alert","arguments":{"query":"welder","location":"Ohio"}}}' > /tmp/vd_aw_alert.code
  sleep "$VDAW_GAP"
  if grep -q 'job-alerts?q=welder&location=Ohio' /tmp/vd_aw_alert.json; then
    echo "PASS  AW-1 create_job_alert with no address hands over https://resumebooster.work/job-alerts?q=welder&location=Ohio"
  elif [ "$(cat /tmp/vd_aw_alert.code)" = "429" ]; then
    echo "INFO  AW-1 the connector answered 429: not judged"
  else
    echo "FAIL  AW-1 create_job_alert with no address does not hand over the filled-in page: $(head -c 300 /tmp/vd_aw_alert.json)"
  fi

  if [ "${VERIFY_KEYLESS_CALLS:-0}" = 1 ]; then
    MC -H "x-rb-budget: probe" -o /tmp/vd_aw_bay.json -w '%{http_code}' \
      -d '{"jsonrpc":"2.0","id":1402,"method":"tools/call","params":{"name":"search_jobs","arguments":{"query":"nurse","location":"San Francisco Bay Area"}}}' > /tmp/vd_aw_bay.code
    sleep "$VDAW_GAP"
    VDAW_N=$(python3 -c 'import json,sys
try:
  r=json.load(open("/tmp/vd_aw_bay.json"))["result"]["structuredContent"]; print(int(r.get("total") or 0))
except Exception: print(-1)')
    if [ "$VDAW_N" -gt 0 ] 2>/dev/null; then
      echo "PASS  AW-2 search_jobs nurse in \"San Francisco Bay Area\" finds $VDAW_N (zero on .107)"
    elif [ "$(cat /tmp/vd_aw_bay.code)" = "429" ]; then
      echo "INFO  AW-2 the connector answered 429: not judged"
    else
      echo "FAIL  AW-2 search_jobs nurse in \"San Francisco Bay Area\" finds ${VDAW_N}: $(head -c 300 /tmp/vd_aw_bay.json)"
    fi
  else
    echo "INFO  AW-2 not run: it spends one keyless call (VERIFY_KEYLESS_CALLS=1)"
  fi
  echo "INFO  AW-3 unit tests judge the widget's email line, /job-alerts read from its address and the other region spellings (job-alerts-page-prefill, a-region-written-out-is-the-place-inside-it)"
fi
