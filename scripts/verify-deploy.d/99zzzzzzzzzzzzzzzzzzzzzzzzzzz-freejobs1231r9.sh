# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1231r9. FREE JOBS SEARCH R9-A: RECRUITEE BOARDS READ THEIR CAREER PAGE WHEN THE
# KEYLESS API ENDS (feat/1231-free-jobs-search-r9; Recruitee's keyless /api/offers answers 401 from 2027-02-10).
# Twenty-seven z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r7.sh.
#
# THE CLAIMS, one line each:
#   FJ9-0  job-board serves 2026-09-09.130 or later. Until it does, every line below prints INFO and no further call is made;
#   FJ9-x  VDFJ9_DEPLOYED_AT (the paste time, ISO) is set: without it FJ9-2's 24 h deadline cannot fire;
#   FJ9-1  status.recruiteePage.from is 2027-02-03T00:00:00.000Z: the bundle carries the career-site path and its switch day;
#   FJ9-2  the shadow check runs and agrees: status.recruiteePage.parity has checked at least one board and no board's career
#          page lists a different set of offer ids from its API, judged on the last 20 boards read (two or more differing,
#          or one board twice, is a FAIL naming them: the switch would close or add those rows; one alone is INFO). No parity row yet is INFO until 24 h after VDFJ9_DEPLOYED_AT, then a FAIL. From
#          2027-02-03 the check stops by design (INFO);
#   FJ9-3  Recruitee rows still serve: a list of vendor recruitee answers at least 70% of the 7,903 rows it served in the
#          30-day window on 2026-12-31 (the read before this build). After the switch this is the line that shows the
#          career pages carry the board.
#
# READ-ONLY. One OPTIONS preflight, one status read, one list read. No refresh, no write; job-board calls send
# x-rb-budget: probe.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R9-A, Recruitee's career-site path =="

VDFJ9_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ9_BUILD:-none}" 2026-09-09 130; then
  echo "INFO  FJ9-0 job-board ${VDFJ9_BUILD:-none}: this lane needs job-board.2026-09-09.130 or later"
  echo "INFO  FJ9-1..FJ9-3 wait for job-board.2026-09-09.130 (no status or list call is made before it)"
else
  echo "PASS  FJ9-0 job-board $VDFJ9_BUILD: this lane is serving"
  rm -f /tmp/vd_fj9_*
  J '{"action":"status"}' > /tmp/vd_fj9_status.json
  J '{"action":"list","vendor":["recruitee"],"groupSimilar":false,"includeFacets":false,"limit":5}' > /tmp/vd_fj9_list.json
  VDFJ9_DEPLOYED_AT="${VDFJ9_DEPLOYED_AT:-}" node -e '
const fs=require("fs");const E=process.env;const out=(s,m)=>console.log(s+"  "+m);
const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const now=Date.now(),DAY=86400000;const dep=Date.parse(E.VDFJ9_DEPLOYED_AT||"");const due=Number.isFinite(dep)&&now-dep>DAY;
const FROM="2027-02-03T00:00:00.000Z",BASE=7903;
if(!Number.isFinite(dep))out("FAIL","FJ9-x VDFJ9_DEPLOYED_AT is unset: FJ9-2 can only print INFO without it; set it to the paste time (ISO) and run again");
const st=rd("/tmp/vd_fj9_status.json");const rp=st&&st.recruiteePage;
if(!st||typeof st.version!=="string")out("FAIL","FJ9-1 status unreadable: "+JSON.stringify(st).slice(0,160));
else if(!/^2026-09-09\.(1[3-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version))out("INFO","FJ9-1 this status read was answered by "+st.version+" (an isolate still on the old build): run again");
else if(!rp||typeof rp!=="object")out("FAIL","FJ9-1 status carries no recruiteePage block: the career-site path is not in the serving bundle");
else{
  out(rp.from===FROM?"PASS":"FAIL","FJ9-1 recruiteePage.from "+JSON.stringify(rp.from)+(rp.from===FROM?": every Recruitee board reads its career page from 2027-02-03":" is not "+FROM));
  const p=rp.parity;
  if(now>=Date.parse(FROM))out("INFO","FJ9-2 the switch day has passed: the shadow check stops by design"+(p?" (it compared "+p.checked+" board(s), "+p.differ+" differing)":""));
  else if(!p||typeof p.checked!=="number"||p.checked<1)out(due?"FAIL":"INFO","FJ9-2 no shadow-check row yet"+(due?" 24 h after the deploy: the check is not running":": it compares one board each 15 min per isolate; run again later"));
  else{const last=p.last||[];const bad=last.filter((r)=>!r.unread&&((r.apiOnly||[]).length||(r.pageOnly||[]).length));
    // Judged on the last 20 rows, not the running total: one role published or closed between the two reads is one
    // difference (INFO); two or more, or one board twice, is a pattern (FAIL).
    const toks=new Set(bad.map((r)=>r.token));const s=bad.length>=2||toks.size<bad.length?"FAIL":bad.length===1?"INFO":"PASS";
    out(s,"FJ9-2 shadow check since "+p.since+": "+p.checked+" board(s) read, "+p.same+" the same ids, "+p.differ+" differing, "+p.unread+" page(s) unread; "+bad.length+" of the last "+last.length+" differ"+(bad.length?": "+bad.slice(0,3).map((r)=>r.token+" api-only "+JSON.stringify(r.apiOnly)+" page-only "+JSON.stringify(r.pageOnly)).join(" | ")+(s==="FAIL"?" (the switch would close or add those rows: hold it)":" (one role can move between the two reads; watch it)"):""));
    if(p.unread>0)out("INFO","FJ9-2 unread pages in the last 20: "+(p.last||[]).filter((r)=>r.unread).slice(0,3).map((r)=>r.token+" "+r.unread).join(" | "));}
}
const li=rd("/tmp/vd_fj9_list.json");
if(!li||typeof li.total!=="number")out("FAIL","FJ9-3 recruitee list unreadable: "+JSON.stringify(li).slice(0,160));
else out(li.total>=Math.round(0.7*BASE)?"PASS":"FAIL","FJ9-3 vendor recruitee serves "+li.total+" rows in the window (at least "+Math.round(0.7*BASE)+", 70% of the "+BASE+" served 2026-12-31)");
'
fi
