# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r4. FREE JOBS SEARCH R4: ROOM, THE SAME CATALOGUE RE-SPELLED
# (feat/1230-free-jobs-search-r4; owner 2026-12-30: "I want jobs added assume you have space"). Twenty-four z's: it
# sorts after 99zzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r3.sh. job-board .126 and layoff-filings 2026-12-30.5 carry .125's
# 44,823 boards with their packed literals spelled as template literals with raw separators (132 KB less source each).
#
# THE CLAIMS, one line each:
#   FJ4-0  job-board serves 2026-09-09.126 or later. Until it does, FJ4-1 and FJ4-2 print INFO and no status call is made;
#          The build is judged again from the status body itself: a read an old isolate answered is INFO (run again);
#   FJ4-1  on .126 exactly, catalogSize is 44,823 (.125's) and the orphan prune is not blocked; on a later build, at
#          least 44,823;
#   FJ4-2  on .126 exactly, status's catalogDigest (sha256 of JSON.stringify(JOB_SOURCES), 16 hex) is .125's: the
#          deployed bundle decodes the raw separators to the same boards, byte for byte. Missing or different = FAIL.
#          A later build may move the catalogue, so there it is INFO;
#   FJ4-3  layoff-filings serves 2026-12-30.5 or later (the copy ships with the same spelling); older is INFO until the
#          owner deploys it.
#
# READ-ONLY. Two OPTIONS preflights and one status read (x-rb-budget: probe). No list, refresh or write.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: free jobs search R4, the re-spelled catalogue decodes to .125's =="

VDFJ4_DIGEST_125=4560086d65660b51
VDFJ4_SIZE_125=44823
VDFJ4_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/job-board" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if ! build_ge job-board "${VDFJ4_BUILD:-none}" 2026-09-09 126; then
  echo "INFO  FJ4-0 job-board ${VDFJ4_BUILD:-none}: this lane needs job-board.2026-09-09.126 or later"
  echo "INFO  FJ4-1..FJ4-2 wait for job-board.2026-09-09.126 (no status call is made before it)"
else
  echo "PASS  FJ4-0 job-board $VDFJ4_BUILD: this lane is serving"
  rm -f /tmp/vd_fj4_status.json
  J '{"action":"status"}' > /tmp/vd_fj4_status.json
  VDFJ4_DIGEST_125=$VDFJ4_DIGEST_125 VDFJ4_SIZE_125=$VDFJ4_SIZE_125 node -e '
const fs=require("fs");const E=process.env;const out=(s,m)=>console.log(s+"  "+m);
let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_fj4_status.json","utf8"))}catch{}
const size=Number(E.VDFJ4_SIZE_125);
if(st&&typeof st.version==="string"&&!/^2026-09-09\.(12[6-9]|1[3-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version)){out("INFO","FJ4-1..FJ4-2 this status read was answered by "+st.version+" (an isolate still on the old build): run again");process.exit(0);}
const exact=!!st&&st.version==="2026-09-09.126";
if(!st||typeof st.catalogSize!=="number"){out("FAIL","FJ4-1 status unreadable: "+JSON.stringify(st).slice(0,160));out("FAIL","FJ4-2 status unreadable, so the catalogue digest cannot be read");process.exit(0);}
const sizeOk=exact?st.catalogSize===size:st.catalogSize>=size;
out(sizeOk&&st.orphanPruneBlocked!==true?"PASS":"FAIL","FJ4-1 catalogSize "+st.catalogSize+" ("+(exact?"exactly":"at least")+" "+size+", .125\x27s), orphanPruneBlocked "+st.orphanPruneBlocked);
const d=st.catalogDigest;
if(exact)out(d===E.VDFJ4_DIGEST_125?"PASS":"FAIL","FJ4-2 catalogDigest "+JSON.stringify(d??null)+(d===E.VDFJ4_DIGEST_125?" is .125\x27s: the raw separators decoded to the same 44,823 boards":" is not .125\x27s "+E.VDFJ4_DIGEST_125+": the deployed bundle decoded the catalogue differently (or status degraded); redeploy .125 and stop"));
else out("INFO","FJ4-2 catalogDigest "+JSON.stringify(d??null)+": a build after .126 may move the catalogue, so the digest is not judged here");
'
fi
VDFJ4_LF=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/layoff-filings" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge layoff-filings "${VDFJ4_LF:-none}" 2026-12-30 5; then echo "PASS  FJ4-3 layoff-filings $VDFJ4_LF: the catalogue copy ships re-spelled (2026-12-30.5 or later)"
else echo "INFO  FJ4-3 layoff-filings ${VDFJ4_LF:-none}: the re-spelled copy ships as layoff-filings.2026-12-30.5"; fi
