# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r11. FREE JOBS SEARCH R11: A RECRUITEE FORM IS READ FROM ITS OWN OFFER PAGE,
# AND A SCOPED BOARD IS ASKED FOR BY ITS OWN NAME OUTSIDE JOB-BOARD (feat/1231-free-jobs-search-r11). Twenty-eight z's: it
# sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r9.sh.
#
# THE CLAIMS, one line each:
#   FJ11-0  job-board serves 2026-09-09.132 or later. Until it does, FJ11-1 prints INFO and no further job-board call is made;
#   FJ11-1  application-questions on a served Recruitee posting answers supported:true with from "page" (the offer's own
#           page; an answer the keyless API served is a FAIL: it is gone from 2027-02-10). One offer-page read by production;
#   FJ11-2  agent-mcp serves 2026-12-31.3 or later and public-api 2026-12-31.1 or later (INFO until they do);
#   FJ11-3  (VERIFY_KEYLESS_CALLS=1 only, one keyless get_job) a pasted jobs.ashbyhq.com/apollo/<id> link is answered as
#           ashby:apollo-ashby:<id>, Apollo.io's posting, not notFound (round 7's L1);
#   FJ11-4  (RB_API_KEY_FRESH only, one keyed /v1 application GET) a Forvis Mazars Germany posting
#           (greenhouse:forvismazars-greenhouse) has form.source employer-published, not not-published (round 7's M1). A form
#           cached "absent" before the deploy holds for up to 24 h: run FJ11-4 a day after it.
#
# READ-ONLY. OPTIONS preflights, list reads with x-rb-budget: probe, one application-questions read; the keyless and keyed
# calls only when asked for. No refresh, no write.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R11, Recruitee offer-page forms + scoped boards outside job-board =="

vdfj11_build() {
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}
VDFJ11_JB=$(vdfj11_build job-board)
VDFJ11_MCP=$(vdfj11_build agent-mcp)
VDFJ11_API=$(vdfj11_build public-api)
rm -f /tmp/vd_fj11_*

if ! build_ge job-board "${VDFJ11_JB:-none}" 2026-09-09 132; then
  echo "INFO  FJ11-0 job-board ${VDFJ11_JB:-none}: this lane needs job-board.2026-09-09.132 or later"
  echo "INFO  FJ11-1 waits for job-board.2026-09-09.132 (no list or application-questions call is made before it)"
else
  echo "PASS  FJ11-0 job-board $VDFJ11_JB: this lane is serving"
  J '{"action":"list","vendor":["recruitee"],"groupSimilar":false,"includeFacets":false,"noLog":true,"limit":5}' > /tmp/vd_fj11_rlist.json
  VDFJ11_RID=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const r=(j.jobs||[]).find((x)=>x&&typeof x.id==="string"&&/^recruitee:[a-z0-9-]+:\d+$/i.test(x.id));if(r)process.stdout.write(r.id)}catch{}' /tmp/vd_fj11_rlist.json)
  if [ -n "$VDFJ11_RID" ]; then J "{\"action\":\"application-questions\",\"id\":\"$VDFJ11_RID\"}" > /tmp/vd_fj11_raq.json; fi
  VDFJ11_RID="$VDFJ11_RID" node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);const id=process.env.VDFJ11_RID||"";
let a=null;try{a=JSON.parse(fs.readFileSync("/tmp/vd_fj11_raq.json","utf8"))}catch{}
if(!id)out("FAIL","FJ11-1 the recruitee list named no posting to ask about: "+(()=>{try{return fs.readFileSync("/tmp/vd_fj11_rlist.json","utf8").slice(0,160)}catch{return "unreadable"}})());
else if(!a)out("FAIL","FJ11-1 application-questions for "+id+" unreadable");
else out(a.supported===true&&Array.isArray(a.questions)&&a.from==="page"?"PASS":"FAIL","FJ11-1 application-questions "+id+": supported "+a.supported+", from "+a.from+", "+(Array.isArray(a.questions)?a.questions.length:"no")+" question(s), requirements "+JSON.stringify(a.requirements||[]).slice(0,120)+(a.supported===true&&a.from!=="page"?" (served by the keyless API: the offer-page path read nothing, and it is the only path after 2027-02-10)":""));
'
fi

if build_ge agent-mcp "${VDFJ11_MCP:-none}" 2026-12-31 3; then echo "PASS  FJ11-2 agent-mcp $VDFJ11_MCP carries the shared form and link changes"
else echo "INFO  FJ11-2 agent-mcp ${VDFJ11_MCP:-none}: the shared form and link changes need agent-mcp.2026-12-31.3 or later"; fi
if build_ge public-api "${VDFJ11_API:-none}" 2026-12-31 1; then echo "PASS  FJ11-2 public-api $VDFJ11_API carries the shared form change"
else echo "INFO  FJ11-2 public-api ${VDFJ11_API:-none}: the shared form change needs public-api.2026-12-31.1 or later"; fi

if [ "${VERIFY_KEYLESS_CALLS:-0}" = 1 ] && build_ge agent-mcp "${VDFJ11_MCP:-none}" 2026-12-31 3; then
  J '{"action":"list","companies":["apollo-ashby"],"vendor":["ashby"],"groupSimilar":false,"includeFacets":false,"noLog":true,"limit":1}' > /tmp/vd_fj11_apollo.json
  VDFJ11_AID=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const r=(j.jobs||[]).find((x)=>x&&/^ashby:apollo-ashby:[0-9a-f-]{36}$/i.test(String(x.id)));if(r)process.stdout.write(r.id)}catch{}' /tmp/vd_fj11_apollo.json)
  if [ -n "$VDFJ11_AID" ]; then
    MC -d "{\"jsonrpc\":\"2.0\",\"id\":111,\"method\":\"tools/call\",\"params\":{\"name\":\"get_job\",\"arguments\":{\"id\":\"https://jobs.ashbyhq.com/apollo/${VDFJ11_AID##*:}\"}}}" > /tmp/vd_fj11_getjob.json
  fi
  VDFJ11_AID="$VDFJ11_AID" node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);const id=process.env.VDFJ11_AID||"";
if(!id){out("INFO","FJ11-3 Apollo.io (ashby:apollo-ashby) serves no posting today: nothing to paste");process.exit(0)}
const raw=(()=>{try{return fs.readFileSync("/tmp/vd_fj11_getjob.json","utf8")}catch{return ""}})();
out(raw.includes(id)&&!/notFound/.test(raw)?"PASS":"FAIL","FJ11-3 get_job on jobs.ashbyhq.com/apollo/"+id.split(":").pop()+": "+(raw.includes(id)?"answered as "+id:"not answered as "+id+": "+raw.slice(0,160)));
'
else
  echo "INFO  FJ11-3 not run (VERIFY_KEYLESS_CALLS=1 and agent-mcp 2026-12-31.3 or later)"
fi

if [ -n "${RB_API_KEY_FRESH:-}" ] && build_ge public-api "${VDFJ11_API:-none}" 2026-12-31 1; then
  J '{"action":"list","companies":["forvismazars-greenhouse"],"vendor":["greenhouse"],"groupSimilar":false,"includeFacets":false,"noLog":true,"limit":1}' > /tmp/vd_fj11_fm.json
  VDFJ11_FID=$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const r=(j.jobs||[]).find((x)=>x&&/^greenhouse:forvismazars-greenhouse:\d+$/.test(String(x.id)));if(r)process.stdout.write(r.id)}catch{}' /tmp/vd_fj11_fm.json)
  if [ -n "$VDFJ11_FID" ]; then
    curl -s -m 60 -o /tmp/vd_fj11_v1app.json "$B/functions/v1/public-api/v1/jobs/$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$VDFJ11_FID")/application" -H "Authorization: Bearer $RB_API_KEY_FRESH" -H "apikey: $K"
  fi
  VDFJ11_FID="$VDFJ11_FID" node -e '
const fs=require("fs");const out=(s,m)=>console.log(s+"  "+m);const id=process.env.VDFJ11_FID||"";
if(!id){out("INFO","FJ11-4 Forvis Mazars Germany serves no posting today: nothing to ask");process.exit(0)}
let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_fj11_v1app.json","utf8"))}catch{}
const f=j&&((j.data&&j.data.form)||j.form);
if(!f)out("FAIL","FJ11-4 /v1 application for "+id+" carries no form: "+JSON.stringify(j).slice(0,160));
else out(f.source==="employer-published"?"PASS":"FAIL","FJ11-4 /v1 application "+id+": form.source "+f.source+(f.reason?" ("+f.reason+")":"")+", "+(f.questions||[]).length+" question(s)");
'
else
  echo "INFO  FJ11-4 not run (RB_API_KEY_FRESH and public-api 2026-12-31.1 or later)"
fi
