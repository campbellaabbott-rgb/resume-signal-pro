# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-money. THE BUG ROUND OF 2026-11-19, LANE money (branch
# fix/1119-money): create-checkout at 2026-11-21.1. A Pro member's open Full
# Analysis grant is handed back only while nothing has begun on it: a grant
# with a run working on it (a live analysis_run_leases row for pro_<id>) or a
# delivered analysis (a purchased_content row for pro_<id>, its consumed_at
# not yet stamped) is never moved to another résumé, so a second résumé is
# never served the first one's analysis (MONEY-1118-01, the sweep of
# 2026-11-18). The same build carries the payments-webhook lane's S10-075
# through _shared/checkout-resume-ref.ts. No migration, no frontend change.
#
# THE CLAIMS, one line each:
#   B   create-checkout serves create-checkout.2026-11-21.1 or later on its
#       preflight. This section ships with the build, so an older or missing
#       stamp is a FAIL;
#   T1  an anon GET of analysis_run_leases (select=session_id) returns no
#       row: 42501 is a PASS, rows are a FAIL;
#   T2  the same for pro_grants (select=user_id). Both tables hold what the
#       fix reads, and both answered 42501 to anon on 2026-11-29; a 200 with
#       an empty list means anon may select again but sees nothing (INFO, it
#       could not have shown a row that is not there).
#
# WHAT THIS SECTION CANNOT SEE. Which grant a press is handed needs a signed-in
# Pro member and a press of Full Analysis: this script makes no checkout call.
# The live behaviour is the owner's one watched Pro purchase (two presses with
# two résumés during one run show two grant ids), printed as INFO with the
# read-only query that shows it; the rule itself is proven on the shipped
# handler by the lane's test.
#
# READ-ONLY. One OPTIONS preflight and two anon GETs of tables. Nothing is
# posted, bought or mailed.
echo "== 99zzzzzzz-fix1119-money. bug round of 2026-11-19, money: create-checkout's build, the lease and grant tables closed to anon =="

rm -f /tmp/vd_fm_hdr
curl -s -m 30 -D /tmp/vd_fm_hdr -o /dev/null -X OPTIONS "$B/functions/v1/create-checkout" -H "apikey: $K" \
  -H "Origin: $SITE" -H "Access-Control-Request-Method: POST"
VDFM_H=$(tr -d '\r' < /tmp/vd_fm_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -n "$VDFM_H" ] && build_ge create-checkout "$VDFM_H" 2026-11-21 1; then
  echo "PASS  B create-checkout preflight x-fn-build = $VDFM_H (2026-11-21.1 or later: an open grant is handed back only while idle)"
else
  echo "FAIL  B create-checkout preflight x-fn-build = ${VDFM_H:-none} (want create-checkout.2026-11-21.1 or later: the paste of lane money has not landed)"
fi

# line:table:column (no `set --`: this file is sourced, and the caller's arguments are its own)
for VDFM_T in T1:analysis_run_leases:session_id T2:pro_grants:user_id; do
  VDFM_LINE=${VDFM_T%%:*}; VDFM_REST=${VDFM_T#*:}; VDFM_TABLE=${VDFM_REST%%:*}; VDFM_COL=${VDFM_REST#*:}
  rm -f /tmp/vd_fm_tbl.json
  VDFM_CODE=$(curl -s -m 30 -o /tmp/vd_fm_tbl.json -w '%{http_code}' "$B/rest/v1/$VDFM_TABLE?select=$VDFM_COL&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K")
  VDFM_LINE="$VDFM_LINE" VDFM_TABLE="$VDFM_TABLE" VDFM_COL="$VDFM_COL" VDFM_CODE="$VDFM_CODE" node -e '
const fs = require("fs");
const E = process.env;
const what = E.VDFM_LINE + " anon GET " + E.VDFM_TABLE + "?select=" + E.VDFM_COL;
let txt = "";
try { txt = fs.readFileSync("/tmp/vd_fm_tbl.json", "utf8"); } catch { txt = ""; }
let j = null;
try { j = JSON.parse(txt); } catch { j = null; }
const shown = String(txt).replace(/\s+/g, " ").slice(0, 160);
if (Array.isArray(j) && j.length > 0) console.log("FAIL  " + what + " -> HTTP " + E.VDFM_CODE + " with " + j.length + " row(s): a stranger reads what a Pro grant or a run holds (want 42501)");
else if (Array.isArray(j)) console.log("INFO  " + what + " -> HTTP " + E.VDFM_CODE + " []: anon may select but sees no row (it answered 42501 on 2026-11-29; a revoke regressed or RLS hides every row)");
else if (j && j.code === "42501") console.log("PASS  " + what + " -> HTTP " + E.VDFM_CODE + " 42501 (closed to anon)");
else console.log("FAIL  " + what + " -> HTTP " + (E.VDFM_CODE || "none") + " " + (shown || "no body") + " (want 42501; neither a refusal nor a row list)");
'
done

echo "INFO  MONEY-1118-01 (a running or delivered grant is never moved to another résumé; an idle one still is; a run that cannot be read mints) is proven on the shipped handler in src/test/a-pro-grant-whose-analysis-is-running-or-delivered-is-never-moved-to-another-resume.test.ts: no checkout call is made here"
echo "INFO  the owner's one watched Pro purchase: press Full Analysis with résumé A, and while A's analysis is still being made press it again with résumé B; the two success pages must name two pro_ ids. Read-only, after: select id, resume_session_id, created_at, consumed_at from pro_grants where email = '<owner address>' order by created_at desc limit 3 (two rows, each with its own resume_session_id)"
