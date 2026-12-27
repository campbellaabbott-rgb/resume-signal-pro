# shellcheck shell=bash
# ── 99-user-analytics-1227. EVERY TOUCH THE SITE RECORDS IS ONE ROW ONLY THE
# OWNER READS (lane feat/1227-user-analytics; owner 2026-12-27: "we need to be
# collecting every user interaction", "make sure everything is being displayed
# accurately").
#
# THE CLAIMS, one line each:
#   UA-0  track-event serves track-event.2026-12-27.1 or later; until it does,
#         every line below prints INFO;
#   UA-1  its region check answers (GET ?region: reads nothing stored, writes
#         nothing): a Berlin time zone is asked first, whatever the address;
#   UA-2  analytics-dashboard serves analytics-dashboard.2026-12-27.1 or later,
#         and refuses a call with no admin password (401), so nobody but the
#         owner reads a row;
#   UA-3  the tables are closed to the public key: analytics_events,
#         analytics_visitors, analytics_daily and analytics_rate answer 401/403
#         or 42501 to a select, and every reader answers 42501 to a GET probe;
#   UA-4  the owner's pages ask robots not to index them: /admin/analytics,
#         /analytics, /errors, /health-check, /scan-metrics and /admin/claims
#         are disallowed in robots.txt and absent from the sitemap;
#   UA-5  WITH THE OWNER'S PASSWORD ONLY (RB_ADMIN_KEY in the environment of
#         the person running this; never written anywhere): yesterday's rollup
#         equals the raw rows, events arrived in the last two hours, and no
#         source the dashboard reads has gone silent. Without it: INFO.
#
# READ-ONLY. OPTIONS preflights, one GET region check, GET probes (PostgREST
# runs a GET in a read-only transaction), two page reads and, with the
# password, three dashboard reads. Nothing is posted to track-event: a POST
# would write a row.
echo "== 99-user-analytics-1227. every touch is recorded once, and only the owner reads it =="

vdua_build() {
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}

VDUA_TE=$(vdua_build track-event)
if build_ge track-event "${VDUA_TE:-none}" 2026-12-27 1; then
  echo "PASS  UA-0 track-event $VDUA_TE is serving"
  rm -f /tmp/vd_ua_region.json
  curl -s -m 30 "$B/functions/v1/track-event?region=1&tz=Europe%2FBerlin" -H "apikey: $K" -H "Authorization: Bearer $K" > /tmp/vd_ua_region.json
  node -e '
const fs=require("fs");let j=null;try{j=JSON.parse(fs.readFileSync("/tmp/vd_ua_region.json","utf8"))}catch{}
if(!j||typeof j.consentRequired!=="boolean")console.log("FAIL  UA-1 region check unreadable: "+fs.readFileSync("/tmp/vd_ua_region.json","utf8").slice(0,160));
else console.log((j.consentRequired?"PASS":"FAIL")+"  UA-1 a Berlin time zone is asked first: consentRequired="+j.consentRequired+" (why: "+j.why+")");'
else
  echo "INFO  UA-0 track-event ${VDUA_TE:-none}: this lane needs track-event.2026-12-27.1 or later"
  echo "INFO  UA-1 waits for track-event"
fi

VDUA_AD=$(vdua_build analytics-dashboard)
if build_ge analytics-dashboard "${VDUA_AD:-none}" 2026-12-27 1; then
  VDUA_CODE=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" \
    -H "apikey: $K" -H "Authorization: Bearer $K" -d '{"view":"overview"}')
  [ "$VDUA_CODE" = 401 ] && echo "PASS  UA-2 analytics-dashboard $VDUA_AD refuses a call with no admin password (401)" \
    || echo "FAIL  UA-2 analytics-dashboard $VDUA_AD answered $VDUA_CODE to a call with no admin password (want 401)"
else
  echo "INFO  UA-2 analytics-dashboard ${VDUA_AD:-none}: this lane needs analytics-dashboard.2026-12-27.1 or later"
fi

for t in analytics_events analytics_visitors analytics_daily analytics_rate; do
  VDUA_T=$(curl -s -m 30 -w ' %{http_code}' "$B/rest/v1/$t?select=*&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K")
  case "$VDUA_T" in
    *42501*|*" 401"|*" 403") echo "PASS  UA-3 $t is closed to the public key";;
    *42P01*|*PGRST205*) echo "INFO  UA-3 $t does not exist yet: migration 20261227100000 not applied";;
    *) echo "FAIL  UA-3 $t answered the public key: $(printf '%s' "$VDUA_T" | head -c 160)";;
  esac
done
probe analytics_overview '{"p_from":"2026-12-01T00:00:00Z","p_to":"2026-12-02T00:00:00Z","p_filter":{}}'
probe analytics_raw '{"p_from":"2026-12-01T00:00:00Z","p_to":"2026-12-02T00:00:00Z","p_limit":1}'
probe analytics_timeline '{"p_visitor":"00000000-0000-4000-8000-000000000000","p_limit":1}'
probe analytics_quality '{"p_from":"2026-12-01T00:00:00Z","p_to":"2026-12-02T00:00:00Z"}'

rm -f /tmp/vd_ua_robots.txt /tmp/vd_ua_sitemap.xml
curl -s -m 30 -A "$UA" "$SITE/robots.txt" > /tmp/vd_ua_robots.txt
curl -s -m 60 -A "$UA" "$SITE/sitemap.xml" > /tmp/vd_ua_sitemap.xml
node -e '
const fs=require("fs");const robots=fs.readFileSync("/tmp/vd_ua_robots.txt","utf8");const map=fs.readFileSync("/tmp/vd_ua_sitemap.xml","utf8");
if(!/Disallow:/.test(robots)){console.log("FAIL  UA-4 robots.txt unreadable: "+robots.slice(0,120));process.exit(0)}
const R=["/admin/analytics","/analytics","/errors","/health-check","/scan-metrics","/admin/claims"];
const open=R.filter((r)=>!(robots.includes("Disallow: "+r)||(r.startsWith("/admin/")&&robots.includes("Disallow: /admin"))));
const listed=R.filter((r)=>new RegExp("<loc>[^<]*resumebooster\\.work"+r.replace(/\//g,"\\/")+"<").test(map));
console.log((open.length||listed.length?"FAIL":"PASS")+"  UA-4 the six owner pages: "+(open.length?"not disallowed "+open.join(", ")+"; ":"all disallowed in robots.txt; ")+(listed.length?"in the sitemap: "+listed.join(", "):"none in the sitemap ("+(map.match(/<loc>/g)||[]).length+" entries read)"));'

if [ -n "${RB_ADMIN_KEY:-}" ] && build_ge analytics-dashboard "${VDUA_AD:-none}" 2026-12-27 1; then
  rm -f /tmp/vd_ua_rollup.json /tmp/vd_ua_quality.json
  VDUA_Y=$(node -e 'console.log(new Date(Date.now()-86400000).toISOString().slice(0,10))')
  VDUA_NOW=$(node -e 'console.log(new Date().toISOString())')
  VDUA_FROM=$(node -e 'console.log(new Date(Date.now()-7*86400000).toISOString())')
  curl -s -m 60 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "x-admin-key: $RB_ADMIN_KEY" -d "{\"view\":\"rollup_check\",\"args\":{\"day\":\"$VDUA_Y\"}}" > /tmp/vd_ua_rollup.json
  curl -s -m 60 -X POST "$B/functions/v1/analytics-dashboard" -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "x-admin-key: $RB_ADMIN_KEY" -d "{\"view\":\"quality\",\"from\":\"$VDUA_FROM\",\"to\":\"$VDUA_NOW\"}" > /tmp/vd_ua_quality.json
  node -e '
const fs=require("fs");const rd=(f)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch{return null}};
const r=rd("/tmp/vd_ua_rollup.json"),q=rd("/tmp/vd_ua_quality.json");
const rc=r&&(r.data??r);
if(!rc||typeof rc.raw!=="number")console.log("FAIL  UA-5a rollup check unreadable: "+JSON.stringify(r).slice(0,160));
else if(rc.raw===0)console.log("INFO  UA-5a no events on "+rc.day+": nothing to compare");
else console.log((rc.raw===rc.rollup?"PASS":"FAIL")+"  UA-5a "+rc.day+": rollup "+rc.rollup+" events, raw rows "+rc.raw);
const qd=q&&(q.data??q);
if(!qd||!Array.isArray(qd.sources))console.log("FAIL  UA-5b quality unreadable: "+JSON.stringify(q).slice(0,160));
else{const own=qd.sources.find((s)=>s.source==="analytics_events");const age=own&&own.last_at?(Date.now()-Date.parse(own.last_at))/36e5:null;
console.log((age!==null&&age<2?"PASS":"FAIL")+"  UA-5b the last analytics event arrived "+(age===null?"never":age.toFixed(1)+" h ago")+" (want under 2 h)");
const silent=(qd.silent||[]).map((s)=>s.source);console.log((silent.length?"FAIL":"PASS")+"  UA-5c "+qd.sources.length+" sources read, silent: "+(silent.join(", ")||"none"));}'
else
  echo "INFO  UA-5 rollup = raw, recent events and silent sources need the owner's admin password in RB_ADMIN_KEY (and analytics-dashboard serving)"
fi
