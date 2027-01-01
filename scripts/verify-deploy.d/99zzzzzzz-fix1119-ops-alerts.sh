# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-ops-alerts. BUG ROUND OF 2026-11-19, LANE OPS-ALERTS
# (branch fix/1119-ops-alerts). scan-heartbeat names every degraded state it
# mails about: a stats_cache row past its 240-minute bound (or none) is the
# failed job_board_stats_cache check, and a run over 60 s on which every other
# check passed is the failed run_latency check, carried by the off-hour runs
# when the full run was the slow one (S10-040). Both read 'degraded' before
# and pushed no failed check, and the owner's mail is decided on failed
# checks only, so neither was mailed. A missing mail_watch_run stamp fails
# mail_watch_alive instead of being skipped (BA1031-W4). One function,
# scan-heartbeat, at 2026-11-21.1 in both literals (x-fn-build and
# BUILD_VERSION). No migration, no frontend change.
#
# THE CLAIMS, one line each:
#   B1  scan-heartbeat's preflight serves 2026-11-21.1 or later. Older is INFO
#       (not pasted yet: one function, so no partial paste to tell apart, and
#       section 49 FAILs main ahead of production); no x-fn-build is a FAIL.
#   B2  the checkout's two literals name one build: x-fn-build is
#       scan-heartbeat.<BUILD_VERSION>. BUILD_VERSION is only in the body of a
#       heartbeat run, which this script never starts, so the header stands
#       for it only while the two are bumped together; apart, a FAIL.
#   H1  the newest heartbeat result the health read (get_scan_health_status,
#       an anon GET) returns. Its failed checks are not readable as anon
#       (heartbeat_results and its readers answer the service role only), so a
#       'degraded' result with an empty failed-check list cannot be told from
#       outside: the line says the status and age and, when degraded under the
#       new build, the owner's read that decides it.
#   H2  the mail-watch check is never stored as a skip (a skip is not written
#       to heartbeat_results at all), so whether the newest result skipped it
#       is the owner's read too, named on the line.
#
# NOT PROVABLE FROM OUTSIDE, so proved in the suite on the shipped handler:
# a-stalled-stats-cache-and-a-minute-long-scan-each-mail-the-owner (each
# degraded state is one named failed check and one mail, the slow full run
# carried with no recovery mail at :10) and
# a-mail-watch-that-never-stamped-is-a-failure-not-a-skip.
#
# READ-ONLY. One OPTIONS preflight, one anon GET of get_scan_health_status
# (PostgREST runs a GET in a read-only transaction) and a read of the
# checkout. Nothing is posted, run, mailed or written.
echo "== 99zzzzzzz. fix 1119 ops-alerts: the heartbeat names the stale stats cache, the slow run and the silent mail-watch it degrades on =="

rm -f /tmp/vd_f1119oa_hdr /tmp/vd_f1119oa_health.json

# B1.
curl -s -m 30 -D /tmp/vd_f1119oa_hdr -o /dev/null -X OPTIONS "$B/functions/v1/scan-heartbeat" -H "apikey: $K" -H "Authorization: Bearer $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
VDOA_H=$(tr -d '\r' < /tmp/vd_f1119oa_hdr 2>/dev/null | grep -ai '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
VDOA_LIVE=no
if [ -z "$VDOA_H" ]; then
  echo "FAIL  B1 scan-heartbeat preflight carries no x-fn-build (not deployed, or its preflight does not answer; want scan-heartbeat.2026-11-21.1 or later)"
elif build_ge scan-heartbeat "$VDOA_H" 2026-11-21 1; then
  VDOA_LIVE=yes
  echo "PASS  B1 scan-heartbeat preflight x-fn-build = $VDOA_H (2026-11-21.1 or later: a stale stats cache, a slow run and a mail-watch that never stamped each fail a named check)"
else
  echo "INFO  B1 scan-heartbeat preflight x-fn-build = $VDOA_H: the ops-alerts lane (2026-11-21.1) is not pasted yet"
fi

# B2. The checkout this script runs from.
VDOA_SRC=supabase/functions/scan-heartbeat/index.ts
VDOA_HL=$(grep -ao "'x-fn-build': 'scan-heartbeat\.[^']*'" "$VDOA_SRC" 2>/dev/null | head -1 | sed -E "s/^'x-fn-build': '//; s/'\$//")
VDOA_BV=$(grep -aoE '^const BUILD_VERSION = "[^"]+"' "$VDOA_SRC" 2>/dev/null | head -1 | sed -E 's/^const BUILD_VERSION = "//; s/"$//')
if [ -z "$VDOA_HL" ] || [ -z "$VDOA_BV" ]; then
  echo "FAIL  B2 $VDOA_SRC names no x-fn-build literal ('${VDOA_HL:-none}') or no BUILD_VERSION ('${VDOA_BV:-none}'): the preflight cannot be read as the build that answers"
elif [ "$VDOA_HL" = "scan-heartbeat.$VDOA_BV" ]; then
  echo "PASS  B2 the checkout's x-fn-build ($VDOA_HL) and BUILD_VERSION ($VDOA_BV) name one build, so the preflight stands for the body's buildVersion"
else
  echo "FAIL  B2 the checkout's x-fn-build ($VDOA_HL) and BUILD_VERSION ($VDOA_BV) name different builds: one literal was bumped without the other, so the preflight no longer says which code answers"
fi

# H1, H2. A GET: PostgREST runs it in a read-only transaction.
curl -s -m 60 "$B/rest/v1/rpc/get_scan_health_status" -H "apikey: $K" -H "Authorization: Bearer $K" > /tmp/vd_f1119oa_health.json
VDOA_LIVE=$VDOA_LIVE VDOA_NOW="${VDOA_NOW:-}" node -e '
const fs=require("fs");
let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_f1119oa_health.json","utf8"))}catch{}
const r=Array.isArray(j)?j[0]:null;
const live=process.env.VDOA_LIVE==="yes";
const now=process.env.VDOA_NOW?Date.parse(process.env.VDOA_NOW):Date.now();
const owner="select created_at, status, checks_passed from heartbeat_results where function_name = '"'"'free-keyword-scan'"'"' order by created_at desc limit 1";
if(!r||typeof r!=="object"||!r.last_heartbeat_time){
  console.log("INFO  H1 get_scan_health_status as anon answered no newest heartbeat ("+JSON.stringify(j).slice(0,140)+"), so there is no result to judge here (sections 92 and cost-heartbeat FAIL a reader that does not answer)");
  console.log("INFO  H2 with no newest heartbeat result, whether it skipped the mail-watch check is not judged");
  process.exit(0);
}
const t=Date.parse(r.last_heartbeat_time);
const age=Number.isFinite(t)?Math.round((now-t)/60000):null;
const at=Number.isFinite(t)?new Date(t).toISOString().slice(11,16)+" UTC":String(r.last_heartbeat_time);
const st=String(r.last_heartbeat_status);
const when=at+(age===null?"":", "+age+" min ago");
if(!live)console.log("INFO  H1 the newest heartbeat result ("+when+") reads "+st+", from a build before 2026-11-21.1: a degraded result there may still name no failed check");
else if(st==="degraded")console.log("INFO  H1 the newest heartbeat result ("+when+") is degraded, and its failed checks are not readable as anon. The owner decides it: "+owner+"; under 2026-11-21.1 checks_passed holds at least one check with passed false (job_board_stats_cache, run_latency or another), and the inbox has a \"Heartbeat DEGRADED\" mail naming it within the four-hour cooldown. A degraded row with none is the S10-040 regression");
else console.log("INFO  H1 the newest heartbeat result ("+when+") reads "+st+": no degraded result to judge (only a degraded one can lack a named check)");
if(!live)console.log("INFO  H2 mail_watch_alive is judged from 2026-11-21.1: an older build skips it when mail-watch has never stamped");
else console.log("INFO  H2 a skipped check is not written to heartbeat_results, so the mail-watch check cannot be read as skipped from outside. The owner reads it on the same row: checks_passed -> '"'"'mail_watch_alive'"'"' is present under 2026-11-21.1 (absent only when job_board_meta itself could not be read); production'"'"'s mail-watch stamps every run, so it reads passed true");
'
