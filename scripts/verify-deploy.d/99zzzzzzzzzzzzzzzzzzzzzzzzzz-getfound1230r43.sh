# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r43. THE WEEKLY REPORT COMPARES
# EACH WEEK WITH THE ONE BEFORE (get-found round 43: the 7 days against the 7
# before per source and per landing page, and the referring hosts new this
# week; migration 20261231060000, analytics-dashboard 2026-12-31.2).
#
# THE CLAIMS, one line each:
#   GF43-0  analytics-dashboard serves analytics-dashboard.2026-12-31.2 or
#           later and refuses get_found_week with no admin password (401);
#   GF43-1  analytics_get_found_week, analytics_week_change and the re-issued
#           analytics_referrer_host are closed to
#           the public key (42501 to a GET probe; PGRST202 = the migration is
#           not applied);
#   GF43-2  WITH THE OWNER'S PASSWORD ONLY (RB_ADMIN_KEY in the environment of
#           the person running this; never written anywhere): get_found_week
#           answers; for this week and the week before, the totals equal the sum
#           of the sources and the sum of the landing pages (visits, sign-ups,
#           apply clicks); no percent is given on a base under min_base; and
#           every new host is a bare host (no /, ?, #, @, % or space) whose
#           visits are within this week's. Without it: INFO.
#
# READ-ONLY. One OPTIONS preflight, one refused POST (no key: nothing is read),
# GET probes (PostgREST runs a GET in a read-only transaction) and, with the
# password, one dashboard read (the key goes to curl on a file descriptor, never
# on its command line).
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r43. the weekly report compares each week with the one before =="

VGF43_AD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/analytics-dashboard" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge analytics-dashboard "${VGF43_AD:-none}" 2026-12-31 2; then
  VGF43_CODE=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" \
    -H "apikey: $K" -H "Authorization: Bearer $K" -d '{"view":"get_found_week"}')
  [ "$VGF43_CODE" = 401 ] && echo "PASS  GF43-0 analytics-dashboard $VGF43_AD refuses get_found_week with no admin password (401)" \
    || echo "FAIL  GF43-0 analytics-dashboard $VGF43_AD answered $VGF43_CODE to get_found_week with no admin password (want 401)"
else
  echo "INFO  GF43-0 analytics-dashboard ${VGF43_AD:-none}: this round needs analytics-dashboard.2026-12-31.2 or later"
fi

probe analytics_get_found_week '{"p_to":"2026-12-08T00:00:00Z","p_filter":{}}'
probe analytics_week_change '{"p_this":1,"p_prev":1}'
probe analytics_referrer_host '{"p_referrer":"https://example.org/"}'

if [ -n "${RB_ADMIN_KEY:-}" ] && build_ge analytics-dashboard "${VGF43_AD:-none}" 2026-12-31 2; then
  rm -f /tmp/vd_gf43.json
  VGF43_NOW=$(node -e 'console.log(new Date().toISOString())')
  VGF43_FROM=$(node -e 'console.log(new Date(Date.now()-7*86400000).toISOString())')
  curl -s -m 90 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H @<(printf 'x-admin-key: %s\n' "$RB_ADMIN_KEY") -d "{\"view\":\"get_found_week\",\"from\":\"$VGF43_FROM\",\"to\":\"$VGF43_NOW\"}" > /tmp/vd_gf43.json
  node -e '
const fs=require("fs");let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_gf43.json","utf8"))}catch{}
const d=j&&j.data;
if(!d||!d.totals||!d.this_week){console.log("FAIL  GF43-2 get_found_week unreadable: "+fs.readFileSync("/tmp/vd_gf43.json","utf8").slice(0,200));process.exit(0)}
const bad=[];const min=Number(d.min_base);
for(const side of ["this","prev"])for(const part of ["by_group","by_family"])for(const k of ["visits","alert_signups","applied"]){
  const s=(d[part]||[]).reduce((a,x)=>a+Number((x[k]||{})[side]||0),0);
  if(s!==Number(d.totals[k][side]))bad.push(part+" "+k+" "+side+" "+s+" vs "+d.totals[k][side]);
}
const all=[d.totals,...(d.by_group||[]),...(d.by_family||[])].flatMap((r)=>Object.values(r).filter((c)=>c&&typeof c==="object"&&"prev" in c));
const pctSmall=all.filter((c)=>c.pct!==null&&Number(c.prev)<min).length;
if(!(min>=20))bad.push("min_base "+d.min_base);
if(pctSmall)bad.push(pctSmall+" percent(s) on a base under "+min);
const hosts=d.new_hosts||[];
const odd=hosts.filter((h)=>typeof h.host!=="string"||/[\/?#@%\s]/.test(h.host)).length;
if(odd)bad.push(odd+" new host(s) that are not a bare host");
if(Number(d.new_host_visits)>Number(d.totals.visits.this))bad.push("new-host visits "+d.new_host_visits+" over this week'"'"'s "+d.totals.visits.this);
console.log((bad.length?"FAIL":"PASS")+"  GF43-2 this week "+d.totals.visits.this+" visits vs "+d.totals.visits.prev+"; "+d.new_hosts_count+" new referring host(s)"+(bad.length?"; "+bad.join("; "):"; sources and landing pages sum to the totals on both weeks, no percent on a small base, every new host is a bare host"));'
  rm -f /tmp/vd_gf43.json
else
  echo "INFO  GF43-2 needs RB_ADMIN_KEY in this shell and analytics-dashboard.2026-12-31.2 or later"
fi
