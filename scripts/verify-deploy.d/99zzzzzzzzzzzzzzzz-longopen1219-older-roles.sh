# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzz-longopen1219-older-roles. OLDER ROLES STILL OPEN LIVE IN
# THEIR OWN TABLE (lane board/1219-long-open; owner 2026-12-19: "Ok add
# everything else except those [Workday/Oracle]"). Sixteen z's: it sorts after
# 99zzzzzzzzzzzzzzz-breaker1219-vendor-outage.sh.
#
# THE CLAIMS, one line each:
#   LO-0  job-board serves 2026-09-09.112 or later. Until it does, every line
#         below prints INFO and no further call is made;
#   LO-1  the long-open action answers for three Greenhouse employers: every
#         row is dated 31-90 days ago by the employer (ageDays), on one of the
#         five CLEAR vendors, olderRole true, with the board's checkedAt from
#         the last 3 days; a missing table (migration 20261219210000 not
#         applied) is a FAIL that names it; zero rows is INFO (the first lap
#         has not reached them);
#   LO-2  the same employers' default search serves no older role: no row of
#         `list` carries an id the long-open action answered, and none is
#         dated more than 31 days ago;
#   LO-3  a Workday employer answers no older role and costs no read;
#   LO-4  the MCP's search_jobs answers longOpen only when includeLongOpen is
#         sent (agent-mcp.2026-12-19.2 or later); /v1's include_long_open
#         needs a key and is unit-tested only (INFO).
#
# READ-ONLY. One OPTIONS preflight, one long-open read, one list read, one
# Workday long-open read, two keyless MCP calls. No refresh, no write.
echo "== 99zzzzzzzzzzzzzzzz. 2026-12-19: older roles still open live in their own table =="

VDLO_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge job-board "${VDLO_BUILD:-none}" 2026-09-09 112; then
  echo "PASS  LO-0 job-board $VDLO_BUILD: this lane is serving"
  rm -f /tmp/vd_lo_open.json /tmp/vd_lo_list.json /tmp/vd_lo_wd.json
  J '{"action":"long-open","tokens":["stripe","anthropic","databricks"],"limit":200}' > /tmp/vd_lo_open.json
  J '{"action":"list","companies":["stripe","anthropic","databricks"],"limit":100,"sort":"newest"}' > /tmp/vd_lo_list.json
  J '{"action":"long-open","tokens":["3m~wd1~Search"],"limit":50}' > /tmp/vd_lo_wd.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const lo=rd("/tmp/vd_lo_open.json"),li=rd("/tmp/vd_lo_list.json"),wd=rd("/tmp/vd_lo_wd.json");
const FIVE=new Set(["greenhouse","workable","ashby","teamtailor","personio"]);const now=Date.now();
if(!lo||!Array.isArray(lo.rows)){const e=JSON.stringify(lo).slice(0,160);console.log("FAIL  LO-1 long-open unreadable"+(/job_board_long_open/.test(e)?" (the table is missing: apply migration 20261219210000)":"")+": "+e);}
else if(!lo.rows.length)console.log("INFO  LO-1 long-open answered 0 older roles for stripe, anthropic, databricks (checkedAt "+JSON.stringify(lo.checkedAt)+"): the first lap since the deploy has not reached them, or the switch is off ("+(lo.off===true)+")");
else{const bad=lo.rows.filter((r)=>!(r.ageDays>30&&r.ageDays<=90)||!FIVE.has(r.source)||r.olderRole!==true||!(now-Date.parse(r.checkedAt)<=3*86400000));
console.log((bad.length?"FAIL":"PASS")+"  LO-1 long-open: "+lo.rows.length+" older roles, every one dated 31-90 days ago on a CLEAR vendor, olderRole, checked in the last 3 days"+(bad.length?"; "+bad.length+" not: "+JSON.stringify(bad[0]).slice(0,200):""));}
if(!li||!Array.isArray(li.jobs))console.log("FAIL  LO-2 list unreadable: "+JSON.stringify(li).slice(0,160));
else if(!li.jobs.length)console.log("INFO  LO-2 list answered no row for the three employers");
else{const old=new Set(((lo&&lo.rows)||[]).map((r)=>r.id));const mixed=li.jobs.filter((j)=>old.has(j.id));const aged=li.jobs.filter((j)=>j.postedAt&&now-Date.parse(j.postedAt)>31*86400000);
console.log((mixed.length||aged.length?"FAIL":"PASS")+"  LO-2 default search: "+li.jobs.length+" rows, "+mixed.length+" of them older roles, "+aged.length+" dated past 31 days"+(old.size?"":" (no older role to look for: weaker)"));}
if(!wd||!Array.isArray(wd.rows))console.log("FAIL  LO-3 long-open for a Workday employer unreadable: "+JSON.stringify(wd).slice(0,160));
else console.log((wd.rows.length?"FAIL":"PASS")+"  LO-3 a Workday employer (3m) answers "+wd.rows.length+" older roles");'
else
  echo "INFO  LO-0 job-board ${VDLO_BUILD:-none}: this lane needs job-board.2026-09-09.112 or later"
  echo "INFO  LO-1..LO-3 wait for job-board.2026-09-09.112 (no long-open call is made before it)"
fi

VDLO_MCP=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/agent-mcp" -H "apikey: $K" \
  -H "Origin: https://claude.ai" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge agent-mcp "${VDLO_MCP:-none}" 2026-12-19 2 && build_ge job-board "${VDLO_BUILD:-none}" 2026-09-09 112; then
  rm -f /tmp/vd_lo_mcp0.json /tmp/vd_lo_mcp1.json
  MC -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_jobs","arguments":{"query":"engineer","companies":["stripe"],"limit":1}}}' > /tmp/vd_lo_mcp0.json
  MC -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search_jobs","arguments":{"query":"engineer","companies":["stripe"],"limit":1,"includeLongOpen":true}}}' > /tmp/vd_lo_mcp1.json
  node -e '
const fs=require("fs");const sc=(f)=>{try{const j=JSON.parse(fs.readFileSync(f,"utf8"));return (j.result||{}).structuredContent||JSON.parse(((j.result||{}).content||[{}])[0].text||"null")}catch{return null}};
const a=sc("/tmp/vd_lo_mcp0.json"),b=sc("/tmp/vd_lo_mcp1.json");
if(!a||!b)console.log("INFO  LO-4 an unkeyed MCP call did not answer a search (allowance or transport): "+fs.readFileSync("/tmp/vd_lo_mcp1.json","utf8").slice(0,140));
else{const ok=a.longOpen===undefined&&b.longOpen&&Array.isArray(b.longOpen.rows)&&!(b.jobs||[]).some((j)=>b.longOpen.rows.some((r)=>r.id===j.id));
console.log((ok?"PASS":"FAIL")+"  LO-4 MCP search_jobs: no longOpen without includeLongOpen, a separate longOpen ("+((b.longOpen&&b.longOpen.rows)||[]).length+" rows) with it, none in jobs");}'
else
  echo "INFO  LO-4 needs agent-mcp.2026-12-19.2 and job-board .112 (agent-mcp ${VDLO_MCP:-none}, job-board ${VDLO_BUILD:-none})"
fi
echo "INFO  LO-5 unit-tested only: /v1 include_long_open (needs a key), the posting-kind gate, the whole-read delete and the 90-day prune, the grants (src/test/older-roles-still-open-live-in-their-own-table.test.ts)"
