# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r42. EACH LANDING FAMILY LISTS
# ITS TOP LANDING PATHS (get-found round 42: the drill from a landing-page row
# to its top landing paths; migration 20261231050000; analytics-dashboard
# unchanged at 2026-12-31.1, which passes the reader's answer through).
#
# THE CLAIMS, one line each:
#   GF42-1  analytics_landing_path is closed to the public key (42501 to a GET
#           probe; PGRST202 = the migration is not applied);
#   GF42-2  WITH THE OWNER'S PASSWORD ONLY (RB_ADMIN_KEY in the environment of
#           the person running this; never written anywhere): get_found for the
#           last 7 days carries by_path, every family's paths sum to its row
#           (every stage: visits, searched, alert sign-ups, confirmed, shared,
#           apply clicks, account sign-ups), and no
#           path holds a query string, an @ or a percent sign. Without it: INFO.
#
# READ-ONLY. GET probes (PostgREST runs a GET in a read-only transaction) and,
# with the password, one dashboard read (the key goes to curl on a file
# descriptor, never on its command line).
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzz-getfound1230r42. each landing family lists its top landing paths =="

probe analytics_landing_path '{"p_path":"/jobs"}'

VGF42_AD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/analytics-dashboard" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -n "${RB_ADMIN_KEY:-}" ] && build_ge analytics-dashboard "${VGF42_AD:-none}" 2026-12-31 1; then
  rm -f /tmp/vd_gf42.json
  VGF42_NOW=$(node -e 'console.log(new Date().toISOString())')
  VGF42_FROM=$(node -e 'console.log(new Date(Date.now()-7*86400000).toISOString())')
  curl -s -m 60 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H @<(printf 'x-admin-key: %s\n' "$RB_ADMIN_KEY") -d "{\"view\":\"get_found\",\"from\":\"$VGF42_FROM\",\"to\":\"$VGF42_NOW\"}" > /tmp/vd_gf42.json
  node -e '
const fs=require("fs");let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_gf42.json","utf8"))}catch{}
const d=j&&j.data;
if(!d||!d.totals){console.log("FAIL  GF42-2 get_found unreadable: "+fs.readFileSync("/tmp/vd_gf42.json","utf8").slice(0,200));process.exit(0)}
if(!Array.isArray(d.by_path)){console.log("FAIL  GF42-2 get_found has no by_path (migration 20261231050000 not applied)");process.exit(0)}
const bad=[];
for(const f of d.by_family||[]){
  const mine=d.by_path.filter((x)=>x.family===f.key);
  for(const k of ["visits","searched","alert_signups","alert_confirmed","shared","applied","signed_up"]){
    const s=mine.reduce((a,x)=>a+Number(x[k]||0),0);
    if(s!==Number(f[k]))bad.push(f.key+" "+k+" "+s+" vs "+f[k]);
  }
}
const leaky=d.by_path.filter((x)=>typeof x.path==="string"&&/[?#@%]/.test(x.path)).length;
if(leaky)bad.push(leaky+" path(s) with ?, #, @ or %");
console.log((bad.length?"FAIL":"PASS")+"  GF42-2 last 7 days: "+d.by_path.length+" path rows over "+(d.by_family||[]).filter((f)=>f.visits>0).length+" landing families"+(bad.length?"; "+bad.join("; "):"; every family'"'"'s paths sum to its row and no path holds a query string, @ or %"));'
else
  echo "INFO  GF42-2 needs RB_ADMIN_KEY in this shell and analytics-dashboard.2026-12-31.1 or later"
fi
