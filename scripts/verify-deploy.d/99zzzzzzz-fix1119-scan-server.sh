# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-scan-server. THE BUG RECONCILE OF 2026-11-19, LANE
# SCAN-SERVER (branch fix/1119-scan-server): the sweep's REG-03. save-lead is
# retired at 2026-11-21.1: no page has called it since the weekly-tips box
# went (S14X-101), and nothing it received was stored, so the one thing a
# stranger's POST still did was mail the owner a lead alert for a lead kept
# nowhere, after a database count and a country lookup. Every request but the
# preflight now answers 410 before the body is read. One function, no
# migration, no frontend change.
#
# Named 99zzzzzzz-fix1119-* so it sorts after every 99zzzzzz-* file in byte
# order and under a locale that ignores the dash.
#
# THE CLAIMS, one line each:
#   B  save-lead's preflight answers with save-lead.2026-11-21.1 or later. No
#      header, or an older build, is a FAIL: the retirement is not live.
#   P  a POST of {} to save-lead answers 410. The build before this lane
#      answers that body 400 at its address check, before any count, lookup
#      or mail, so the probe writes nothing and mails no one before the fix or
#      after it.
#   X  INFO: that a lead with a good address, a filled honeypot or a flood of
#      them calls nothing (no mail, no lookup, no database) is proved in the
#      suite on the shipped handler: a live probe with a good address is the
#      very call this lane closes.
#
# READ-ONLY. One OPTIONS preflight and one POST of {} that no build of
# save-lead stores or mails.
echo "== 99zzzzzzz-fix1119-scan-server. bug reconcile, scan-server lane: the retired lead address answers 410 and mails no one =="

rm -f /tmp/vd_fss_hdr /tmp/vd_fss_post.json /tmp/vd_fss_post_hdr

# B: the build.
curl -s -m 30 -D /tmp/vd_fss_hdr -o /dev/null -X OPTIONS "$B/functions/v1/save-lead" -H "apikey: $K" -H "Authorization: Bearer $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
VDFSS_H=$(tr -d '\r' < /tmp/vd_fss_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ -z "$VDFSS_H" ]; then echo "FAIL  B save-lead preflight carries no x-fn-build (want save-lead.2026-11-21.1 or later): the function is not deployed, or its preflight does not answer"
elif build_ge save-lead "$VDFSS_H" 2026-11-21 1; then echo "PASS  B save-lead preflight x-fn-build = $VDFSS_H (2026-11-21.1 or later: retired, REG-03)"
else echo "FAIL  B save-lead preflight x-fn-build = $VDFSS_H (want save-lead.2026-11-21.1 or later: the build that still mails the owner a lead alert is serving)"; fi

# P: an empty body, which no build stores or mails.
VDFSS_S=$(curl -s -m 30 -D /tmp/vd_fss_post_hdr -o /tmp/vd_fss_post.json -w '%{http_code}' -X POST "$B/functions/v1/save-lead" \
  -H "Content-Type: application/json" -H "apikey: $K" -H "Authorization: Bearer $K" -d '{}')
VDFSS_PB=$(head -c 200 /tmp/vd_fss_post.json 2>/dev/null | tr -d '\n')
VDFSS_PH=$(tr -d '\r' < /tmp/vd_fss_post_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if [ "$VDFSS_S" = 410 ] && printf '%s' "$VDFSS_PB" | grep -q '"retired"'; then
  echo "PASS  P a POST of {} to save-lead -> 410 retired (${VDFSS_PH:-no build header}): answered before the body is read, nothing counted, looked up or mailed"
else
  echo "FAIL  P a POST of {} to save-lead -> ${VDFSS_S:-no answer} ${VDFSS_PB} (want 410 retired: a stranger's POST can still reach the owner's lead alert)"
fi

echo "INFO  X a lead with a good address, a filled honeypot, a body that is not JSON, a GET and thirty posts from thirty networks each answer 410 and call nothing (no mail, no country lookup, no database): proven on the shipped handler in src/test/the-retired-lead-address-answers-410-and-mails-no-one.test.ts"
