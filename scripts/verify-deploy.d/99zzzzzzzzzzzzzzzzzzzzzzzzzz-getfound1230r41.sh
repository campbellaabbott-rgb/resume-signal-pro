# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r41. WHERE VISITORS COME FROM AND
# WHAT THEY DO (get-found round 41: the owner dashboard's referrer and
# landing-page funnel, and the weekly report; migration 20261231040000,
# analytics-dashboard 2026-12-31.1).
#
# THE CLAIMS, one line each:
#   GF41-0  analytics-dashboard serves analytics-dashboard.2026-12-31.1 or
#           later and refuses get_found with no admin password (401);
#   GF41-1  analytics_get_found and its three helpers are closed to the public
#           key (42501 to a GET probe; PGRST202 = the migration is not applied);
#   GF41-2  WITH THE OWNER'S PASSWORD ONLY (RB_ADMIN_KEY in the environment of
#           the person running this; never written anywhere): get_found for the
#           last 7 days answers, and its totals equal the sum of its sources and
#           the sum of its landing pages (a visit counted once, under one of
#           each). Without it: INFO.
#
# READ-ONLY. One OPTIONS preflight, one refused POST (no key: nothing is read),
# GET probes (PostgREST runs a GET in a read-only transaction) and, with the
# password, one dashboard read (the key goes to curl on a file descriptor, never
# on its command line).
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r41. where visitors come from and what they do =="

VGF41_AD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/analytics-dashboard" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge analytics-dashboard "${VGF41_AD:-none}" 2026-12-31 1; then
  VGF41_CODE=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" \
    -H "apikey: $K" -H "Authorization: Bearer $K" -d '{"view":"get_found"}')
  [ "$VGF41_CODE" = 401 ] && echo "PASS  GF41-0 analytics-dashboard $VGF41_AD refuses get_found with no admin password (401)" \
    || echo "FAIL  GF41-0 analytics-dashboard $VGF41_AD answered $VGF41_CODE to get_found with no admin password (want 401)"
else
  echo "INFO  GF41-0 analytics-dashboard ${VGF41_AD:-none}: this round needs analytics-dashboard.2026-12-31.1 or later"
fi

probe analytics_get_found '{"p_from":"2026-12-01T00:00:00Z","p_to":"2026-12-02T00:00:00Z","p_filter":{},"p_limit":1}'
probe analytics_landing_family '{"p_path":"/jobs"}'
probe analytics_referrer_group '{"p_source_class":"organic","p_utm_source":"x","p_utm_medium":"x"}'
probe analytics_referrer_host '{"p_referrer":"https://example.org/"}'

if [ -n "${RB_ADMIN_KEY:-}" ] && build_ge analytics-dashboard "${VGF41_AD:-none}" 2026-12-31 1; then
  rm -f /tmp/vd_gf41.json
  VGF41_NOW=$(node -e 'console.log(new Date().toISOString())')
  VGF41_FROM=$(node -e 'console.log(new Date(Date.now()-7*86400000).toISOString())')
  curl -s -m 60 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H @<(printf 'x-admin-key: %s\n' "$RB_ADMIN_KEY") -d "{\"view\":\"get_found\",\"from\":\"$VGF41_FROM\",\"to\":\"$VGF41_NOW\"}" > /tmp/vd_gf41.json
  node -e '
const fs=require("fs");let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_gf41.json","utf8"))}catch{}
const d=j&&j.data;
if(!d||!d.totals){console.log("FAIL  GF41-2 get_found unreadable: "+fs.readFileSync("/tmp/vd_gf41.json","utf8").slice(0,200));process.exit(0)}
const sum=(r,k)=>(r||[]).reduce((a,x)=>a+Number(x[k]||0),0);
const bad=[];
for(const k of ["visits","alert_signups","alert_confirmed","shared","applied"]){
  if(sum(d.by_group,k)!==Number(d.totals[k]))bad.push("sources "+k+" "+sum(d.by_group,k)+" vs "+d.totals[k]);
  if(sum(d.by_family,k)!==Number(d.totals[k]))bad.push("landing pages "+k+" "+sum(d.by_family,k)+" vs "+d.totals[k]);
}
console.log((bad.length?"FAIL":"PASS")+"  GF41-2 last 7 days: "+d.totals.visits+" visits, "+d.totals.alert_signups+" alert sign-ups, "+d.totals.alert_confirmed+" confirmed, "+d.totals.shared+" shared, "+d.totals.applied+" apply clicks"+(bad.length?"; breakdowns differ: "+bad.join("; "):"; every source and landing-page breakdown sums to the totals"));'
else
  echo "INFO  GF41-2 needs RB_ADMIN_KEY in this shell and analytics-dashboard.2026-12-31.1 or later"
fi
