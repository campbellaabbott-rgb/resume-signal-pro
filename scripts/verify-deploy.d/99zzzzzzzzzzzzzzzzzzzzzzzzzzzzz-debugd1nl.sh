# shellcheck shell=bash
# ── 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz-debugd1nl. FULL DEBUG D1, nl-search, 2026-12-31 (fix/1231-debug-d1-search). A field
# (category) is set only when the sentence names no role: live, "data analyst" found 1,516 and with category data_ai 879.
#
# THE CLAIM:
#   D1N-0  nl-search serves 2026-12-31.1 or later (the rule is in parse.ts, held by src/test/d1-1231-a-field-beside-role-
#          words-is-not-a-filter.test.ts; proving it live costs a model call, so this section reads the build only).
#
# READ-ONLY. One OPTIONS preflight, no model call.
echo "== 99zzzzzzzzzzzzzzzzzzzzzzzzzzzzz. 2026-12-31: full debug D1, nl-search sets no field beside role words =="
VDD1N_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/nl-search" -H "apikey: $K" -H "Authorization: Bearer $K" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge nl-search "${VDD1N_BUILD:-none}" 2026-12-31 1; then echo "PASS  D1N-0 nl-search $VDD1N_BUILD: no field beside role words (2026-12-31.1 or later)"
else echo "INFO  D1N-0 nl-search ${VDD1N_BUILD:-none}: the rule ships as nl-search.2026-12-31.1"; fi
