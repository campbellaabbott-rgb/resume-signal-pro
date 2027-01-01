# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-jobboardsize0101. JOB-BOARD .135: THE UPLOAD FITS, THE SAME CATALOGUE
# (fix/0101-job-board-size). Thirty z's: it sorts after 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-debugd1nl.sh. Lovable refused
# .130 as too large; .135 carries .130, respells the catalogue's field separators as \v (scripts/catalogue-respell.mjs)
# and moves eleven single-user files out of _shared into the folder of the one function that imports each.
#
# THE CLAIMS, one line each:
#   JS-0  job-board serves 2026-09-09.135 or later. Until it does, JS-1 prints INFO and no status call is made;
#         a status read an old isolate answered is INFO (run again);
#   JS-1  on .135 exactly, catalogSize is 45,195 and catalogDigest is .128's (7519a1e69c38323c, sha256 of
#         JSON.stringify(JOB_SOURCES)): the respelled bundle decodes to the same boards, byte for byte, and the orphan
#         prune is not blocked. A later build may move the catalogue, so there the digest is INFO;
#   JS-2  layoff-filings serves 2027-01-01.1 or later (the respelled copy);
#   JS-3  each function that took a file out of _shared serves its 2027-01-01.1 or later. Their code is unchanged, so
#         an older build is INFO (nothing is wrong with what is live), never FAIL.
#
# READ-ONLY. OPTIONS preflights and one status read (x-rb-budget: probe). No list, refresh or write.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz. 2027-01-01: job-board .135, the upload fits and decodes to .128's catalogue =="

VDJS_DIGEST_128=7519a1e69c38323c
VDJS_SIZE_128=45195
vdjs_build() { curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "x-rb-budget: probe" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'; }
VDJS_BUILD=$(vdjs_build job-board)
if ! build_ge job-board "${VDJS_BUILD:-none}" 2026-09-09 135; then
  echo "INFO  JS-0 job-board ${VDJS_BUILD:-none}: this lane needs job-board.2026-09-09.135 or later"
  echo "INFO  JS-1 waits for job-board.2026-09-09.135 (no status call is made before it)"
else
  echo "PASS  JS-0 job-board $VDJS_BUILD: .135's upload deployed"
  rm -f /tmp/vd_js_status.json
  J '{"action":"status"}' > /tmp/vd_js_status.json
  VDJS_DIGEST_128=$VDJS_DIGEST_128 VDJS_SIZE_128=$VDJS_SIZE_128 node -e '
const fs=require("fs");const E=process.env;const out=(s,m)=>console.log(s+"  "+m);
let st=null;try{st=JSON.parse(fs.readFileSync("/tmp/vd_js_status.json","utf8"))}catch{}
if(st&&typeof st.version==="string"&&!/^2026-09-09\.(13[5-9]|1[4-9][0-9]|[2-9][0-9]{2}|[0-9]{4,})$/.test(st.version)){out("INFO","JS-1 this status read was answered by "+st.version+" (an isolate still on the old build): run again");process.exit(0);}
if(!st||typeof st.catalogSize!=="number"){out("FAIL","JS-1 status unreadable: "+JSON.stringify(st).slice(0,160));process.exit(0);}
const exact=st.version==="2026-09-09.135";const size=Number(E.VDJS_SIZE_128);const d=st.catalogDigest;
if(!exact){out("INFO","JS-1 "+st.version+" may move the catalogue: catalogSize "+st.catalogSize+", catalogDigest "+JSON.stringify(d??null)+" not judged here");process.exit(0);}
const ok=st.catalogSize===size&&d===E.VDJS_DIGEST_128&&st.orphanPruneBlocked!==true;
out(ok?"PASS":"FAIL","JS-1 catalogSize "+st.catalogSize+" (want "+size+"), catalogDigest "+JSON.stringify(d??null)+" (want .128\x27s "+E.VDJS_DIGEST_128+"), orphanPruneBlocked "+st.orphanPruneBlocked+(ok?": the respelled catalogue decodes to the same boards":": the deployed bundle did not decode the catalogue as .128 did: stop, and send this status body before any refresh runs"));
'
fi
VDJS_LF=$(vdjs_build layoff-filings)
if build_ge layoff-filings "${VDJS_LF:-none}" 2027-01-01 1; then echo "PASS  JS-2 layoff-filings $VDJS_LF: the respelled catalogue copy ships (2027-01-01.1 or later)"
else echo "INFO  JS-2 layoff-filings ${VDJS_LF:-none}: the respelled copy ships as layoff-filings.2027-01-01.1"; fi
for vdjs_fn in send-market-pulse employer-profiles generate-application-answers shortlist-evaluate create-subscription-checkout \
  stripe-webhook industry-corrections-digest generate-apply-package send-agent-digest; do
  vdjs_b=$(vdjs_build "$vdjs_fn")
  if build_ge "$vdjs_fn" "${vdjs_b:-none}" 2027-01-01 1; then echo "PASS  JS-3 $vdjs_fn $vdjs_b: its file left _shared for its own folder"
  else echo "INFO  JS-3 $vdjs_fn ${vdjs_b:-none}: .135's folder move ships as $vdjs_fn.2027-01-01.1 (code unchanged, so what is live is fine)"; fi
done
