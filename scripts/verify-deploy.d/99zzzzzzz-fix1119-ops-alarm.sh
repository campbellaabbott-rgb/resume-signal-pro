# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-ops-alarm. BUG ROUND OF 2026-11-19, LANE OPS-ALARM
# (branch fix/1119-ops-alarm; the bug sweep of 2026-11-18's OPS-M1 and OPS-2,
# the owner's yes of 2026-11-19). The owner's error alarm also mails an error
# wave with no visitor id (10 rows of one error in 15 minutes, 3 for a crash,
# a circuit breaker opening or a paid function, and more than three times its
# own 24-hour average), and keeps one six-hour door per error code instead of
# one for 'all', a wave's apart from a visitor spike's, with no cap across
# codes. One function
# (check-error-spikes 2026-11-21.1) and one migration (an error wave with no
# visitor id still reaches the owner), which widens the cron gate of
# 20261113121000 to match. No frontend change.
#
# THE CLAIMS, one line each:
#   B  check-error-spikes' preflight answers check-error-spikes.2026-11-21.1
#      or later. Older, or no build header, is a FAIL;
#   M  the deploy ledger (node scripts/deploy-ledger.mjs --json) does not list
#      this lane's migration as pending or held. Listed is a FAIL: the cron
#      still posts only for a visitor with five errors, so a wave with no
#      visitor id cannot reach the function. No such file in this checkout,
#      or no ledger answer, is a FAIL too;
#   C  get_cron_health over the last 3 hours, read as anon with a GET, lists
#      check-error-spikes active, with runs and none failed. Missing, inactive,
#      with no run, or with a failed run is a FAIL: a gate the migration
#      wrote wrongly fails every quarter hour.
#
# WHAT THIS SECTION CANNOT SEE. Whether a wave mails, and whether a second
# error code mails inside the first one's six hours, needs error rows and a
# mail: this script writes no row and sends nothing. Both are proven on the
# shipped handler, and the gate on pglite with the job's own command, by the
# lane's tests, which the INFO lines name.
#
# READ-ONLY. One OPTIONS preflight, the ledger's --json (OPTIONS preflights
# and git fetch origin main), one anon GET of get_cron_health, which
# PostgREST runs in a read-only transaction.
echo "== 99zzzzzzz. fix 1119 ops-alarm: check-error-spikes' build, its widened cron gate applied, the job running clean =="

# B: the build.
rm -f /tmp/vd_oa_hdr
curl -s -m 30 -D /tmp/vd_oa_hdr -o /dev/null -X OPTIONS "$B/functions/v1/check-error-spikes" -H "apikey: $K" -H "Authorization: Bearer $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
VDOA_H=$(tr -d '\r' < /tmp/vd_oa_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -z "$VDOA_H" ]; then
  echo "FAIL  B check-error-spikes preflight carries no x-fn-build (want check-error-spikes.2026-11-21.1 or later): not deployed, or its preflight does not answer"
elif build_ge check-error-spikes "$VDOA_H" 2026-11-21 1; then
  echo "PASS  B check-error-spikes preflight x-fn-build = $VDOA_H (2026-11-21.1 or later: an error wave with no visitor id mails, one door per error code)"
else
  echo "FAIL  B check-error-spikes preflight x-fn-build = $VDOA_H: the ops-alarm build (2026-11-21.1) has not landed, so an error wave with no visitor id still mails nobody"
fi

# M: the migration, as the ledger reads production.
rm -f /tmp/vd_oa_ledger.json
node scripts/deploy-ledger.mjs --json > /tmp/vd_oa_ledger.json 2>/dev/null
node -e '
const fs=require("fs");
const name=/^\d{14}_an_error_wave_with_no_visitor_id_still_reaches_the_owner\.sql$/;
let files=[];try{files=fs.readdirSync("supabase/migrations").filter((f)=>name.test(f))}catch{}
if(files.length!==1){console.log("FAIL  M this checkout carries "+files.length+" migration(s) named an_error_wave_with_no_visitor_id_still_reaches_the_owner (want one): the widened cron gate is not on main");process.exit(0)}
const f=files[0];
let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_oa_ledger.json","utf8"))}catch{}
const mig=j&&j.migrations;
if(!mig||!Array.isArray(mig.pending)){console.log("FAIL  M the deploy ledger printed no migrations JSON (node scripts/deploy-ledger.mjs --json): "+f+" was not checked");process.exit(0)}
const held=(mig.hold||[]).includes(f),pending=mig.pending.includes(f);
if(pending||held)console.log("FAIL  M "+f+" is "+(held?"held":"not applied")+" (the ledger lists it "+(held?"under hold":"as pending")+"): check-error-spikes still posts only for a visitor with five errors, so a wave of crashes or of paid failures with no visitor id never reaches the function");
else console.log("PASS  M "+f+" is applied by the ledger\x27s reading (not pending, not held: the cron also posts for an error wave with no visitor id)");
'

# C: the job, as pg_cron ran it over the last 3 hours. A GET: read-only.
rm -f /tmp/vd_oa_cron.json
curl -s -m 60 "$B/rest/v1/rpc/get_cron_health?p_hours=3" -H "apikey: $K" -H "Authorization: Bearer $K" > /tmp/vd_oa_cron.json
node -e '
const fs=require("fs");
let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_oa_cron.json","utf8"))}catch{}
if(!Array.isArray(j)){console.log("FAIL  C get_cron_health over 3 hours answered no rows ("+JSON.stringify(j).slice(0,140)+"): check-error-spikes was not checked");process.exit(0)}
const r=j.find((x)=>x&&x.ch_jobname==="check-error-spikes");
if(!r){console.log("FAIL  C get_cron_health lists no check-error-spikes job ("+j.length+" jobs): the owner\x27s error alarm is not scheduled");process.exit(0)}
const runs=Number(r.ch_runs),failed=Number(r.ch_failed);
const what="schedule "+r.ch_schedule+", "+runs+" run(s), "+failed+" failed, last "+r.ch_last_status;
if(r.ch_active!==true)console.log("FAIL  C check-error-spikes is inactive ("+what+"): the owner\x27s error alarm does not run");
else if(!(runs>0))console.log("FAIL  C check-error-spikes ran no time in the last 3 hours ("+what+"): its every-15-minute schedule did not fire");
else if(failed>0)console.log("FAIL  C check-error-spikes failed "+failed+" of "+runs+" run(s) in the last 3 hours ("+what+"): a command that cannot run its gate alarms nobody");
else console.log("PASS  C check-error-spikes active, "+what+" in the last 3 hours");
'

echo "INFO  OPS-M1 (ten rows of one error with no visitor id, or three crash, circuit-breaker or paid-function rows, mail the owner; an error at its usual rate does not; the cron gate posts for exactly those rows and keeps the visitor arm) writes rows and sends a mail to show: proven in src/test/an-error-wave-with-no-visitor-ids-mails-the-owner.test.ts"
echo "INFO  OPS-2 (a second error code mails inside the first one's six hours; the same code is one mail; a refused mail hands back only its own doors; a wave's door apart from a visitor spike's; no cap across codes) needs mails to show: proven in src/test/one-noisy-visitor-does-not-hold-back-a-different-incident.test.ts"
