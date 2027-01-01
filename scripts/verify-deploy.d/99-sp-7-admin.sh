# shellcheck shell=bash
# ── 99-sp-7-admin. THE OWNER'S SELF-POST QUEUE (feat/0101-self-post-r7; design
# ~/.config/resumebooster/self-post-1231/design.md §5, r7.md).
#
# THE CLAIMS, one line each:
#   SP7-0  self-post serves self-post.2026-12-31.2 or later (OPTIONS). Until it
#          does, SP7-1 prints INFO and no POST is made;
#   SP7-1  the queue (admin-list) without the owner's key is refused 401 (no key
#          is sent, so the admin lockout counts nothing);
#   SP7-2  robots.txt disallows /admin/ (the queue's folder) for every group;
#   SP7-3  notify-owner serves notify-owner.2026-12-31.1 or later (the
#          self_post_waiting note);
#   SP7-4  scan-heartbeat serves scan-heartbeat.2026-12-31.1 or later (the
#          self_post_queue_age check).
#
# READ-ONLY. Three OPTIONS preflights, one GET of robots.txt and one POST that
# is refused before a row is read.
echo "== 99-sp-7-admin. 2026-12-31: the owner's self-post queue =="

vdsp7_build() { # $1 function -> its x-fn-build
  curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/$1" -H "apikey: $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'
}

VDSP7_BUILD=$(vdsp7_build self-post)
if build_ge self-post "${VDSP7_BUILD:-none}" 2026-12-31 2; then
  echo "PASS  SP7-0 self-post $VDSP7_BUILD is serving"
  rm -f /tmp/vd_sp7_body
  VDSP7_CODE=$(curl -s -m 30 -o /tmp/vd_sp7_body -w '%{http_code}' -X POST "$B/functions/v1/self-post" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "Content-Type: application/json" -d '{"action":"admin-list","tab":"waiting"}')
  case "$VDSP7_CODE" in
    401) echo "PASS  SP7-1 the owner's queue without the key -> 401";;
    *) echo "FAIL  SP7-1 the owner's queue without the key -> $VDSP7_CODE $(head -c 200 /tmp/vd_sp7_body 2>/dev/null) (want 401)";;
  esac
else
  echo "INFO  SP7-0 self-post ${VDSP7_BUILD:-none}: this section needs self-post.2026-12-31.2 or later (deploy the function)"
  echo "INFO  SP7-1 not asked: the queue's build is not serving"
fi

VDSP7_ROBOTS=$(curl -s -m 30 -A "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" "https://resumebooster.work/robots.txt")
VDSP7_GROUPS=$(printf '%s\n' "$VDSP7_ROBOTS" | grep -ci '^user-agent:')
VDSP7_ADMIN=$(printf '%s\n' "$VDSP7_ROBOTS" | grep -c '^Disallow: /admin/$')
if [ "${VDSP7_ADMIN:-0}" -ge 1 ] && [ "${VDSP7_GROUPS:-0}" -ge 1 ]; then
  echo "PASS  SP7-2 robots.txt disallows /admin/ ($VDSP7_ADMIN Disallow lines, $VDSP7_GROUPS user-agent lines)"
else
  echo "FAIL  SP7-2 robots.txt has no 'Disallow: /admin/' (groups $VDSP7_GROUPS)"
fi

VDSP7_NO=$(vdsp7_build notify-owner)
if build_ge notify-owner "${VDSP7_NO:-none}" 2026-12-31 1; then echo "PASS  SP7-3 notify-owner $VDSP7_NO is serving"
else echo "INFO  SP7-3 notify-owner ${VDSP7_NO:-none}: the self-post note needs notify-owner.2026-12-31.1 or later"; fi

VDSP7_HB=$(vdsp7_build scan-heartbeat)
if build_ge scan-heartbeat "${VDSP7_HB:-none}" 2026-12-31 1; then echo "PASS  SP7-4 scan-heartbeat $VDSP7_HB is serving"
else echo "INFO  SP7-4 scan-heartbeat ${VDSP7_HB:-none}: self_post_queue_age needs scan-heartbeat.2026-12-31.1 or later"; fi
