# shellcheck shell=bash
# ── 99-admin-lockout-1227. THE ADMIN LOCKOUT (fix/1227-admin-lockout; owner
# yes 2026-12-27): 5 wrong tries from one address refuse that address for 15
# minutes, the right password included; ADMIN_API_KEY is exempt.
#
# THE CLAIMS, one line each:
#   AL-0  admin-ops serves admin-ops.2026-12-27.2 or later. Until it does,
#         AL-1 prints INFO and no POST is made;
#   AL-1  admin-ops refuses a POST with no key, and one with a value shaped
#         like a platform token, with 401, not 429 and not 200. Neither is
#         counted toward the lockout (admin-key.ts skips both), so this
#         section can never lock the owner's own address out;
#   AL-2  the counter admin_key_attempt is closed to anon (a GET probe: 42501;
#         PGRST202 is INFO until migration 20261227120000 is applied);
#   AL-3  the checkout this runs from asks adminKeyRefusal in admin-key.ts and
#         carries the migration.
#
# READ-ONLY. One OPTIONS preflight, two refused POSTs, one GET probe. It never
# sends a wrong password: five of them would lock the owner out.
echo "== 99-admin-lockout-1227. 2026-12-27: five wrong admin tries lock an address for 15 minutes =="

VDAL_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/admin-ops" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge admin-ops "${VDAL_BUILD:-none}" 2026-12-27 2; then
  echo "PASS  AL-0 admin-ops $VDAL_BUILD: the lockout build is serving"
  for VDAL_CASE in none token; do
    if [ "$VDAL_CASE" = none ]; then
      VDAL_CODE=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X POST "$B/functions/v1/admin-ops" -H "apikey: $K" -H "Authorization: Bearer $K" \
        -H "Content-Type: application/json" -d '{"fn":"","args":{}}')
    else
      VDAL_CODE=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X POST "$B/functions/v1/admin-ops" -H "apikey: $K" -H "Authorization: Bearer $K" \
        -H "x-admin-key: eyJ.verify-deploy-not-a-key" -H "Content-Type: application/json" -d '{"fn":"","args":{}}')
    fi
    case "$VDAL_CODE" in
      401) echo "PASS  AL-1 admin-ops with $VDAL_CASE key -> 401 (refused, not counted)";;
      429) echo "FAIL  AL-1 admin-ops with $VDAL_CASE key -> 429: an uncounted value was refused as locked";;
      *) echo "FAIL  AL-1 admin-ops with $VDAL_CASE key -> $VDAL_CODE (want 401)";;
    esac
  done
else
  echo "INFO  AL-0 admin-ops ${VDAL_BUILD:-none}: this lane needs admin-ops.2026-12-27.2 or later"
  echo "INFO  AL-1 waits for admin-ops.2026-12-27.2 (no POST is made before it)"
fi

probe admin_key_attempt '{"p_address_hash":"0000000000000000000000000000000000000000000000000000000000000000","p_ok":true}'

VDAL_SRC=supabase/functions/_shared/admin-key.ts
if [ -f "$VDAL_SRC" ] && grep -q 'export async function adminKeyRefusal' "$VDAL_SRC" && [ -f supabase/migrations/20261227120000_admin_key_lockout.sql ]; then
  echo "PASS  AL-3 this checkout asks adminKeyRefusal and carries 20261227120000_admin_key_lockout.sql"
else
  echo "INFO  AL-3 this checkout does not carry the lockout (run from a checkout with fix/1227-admin-lockout merged)"
fi
