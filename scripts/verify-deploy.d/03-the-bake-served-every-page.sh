# shellcheck shell=bash
# ── 03. THE BAKE SERVED EVERY PAGE (SEO audit 2026-11-28, upgrade 13).
#
# The owner's SEO-F10 choice stands: a failed bake never takes the site out of
# search, so the host answers every address with the app template instead
# (index.html:202-211), which carries no x-prerendered marker, is indexable and
# names no page of its own. After a failed bake every page was an indexable
# copy of the homepage and nothing said so: CI catches a failed bake only in
# its own offline build. An address the bake did not write answers the baked
# homepage (marker present, canonical "/"), the other shape a missing page
# takes.
#
# THE CLAIM: five pages outside /jobs that every bake writes
# (ALWAYS_BAKED in scripts/baked-page-verdict.mjs, the verdict the
# post-publish smoke check uses too) each answer 200 with the marker AND a
# canonical naming their own address. Anything else is FAIL, named: a CDN
# challenge, a status, no marker (the bake failed), or another page's
# canonical. Section 02 reads the /jobs pages.
#
# READ-ONLY. Five GETs, one each, in sequence.
echo "== 03. the bake served every page =="

rm -f /tmp/vd_bake_*
i=0
for p in $(node --input-type=module -e 'import { ALWAYS_BAKED } from "./scripts/baked-page-verdict.mjs"; console.log(ALWAYS_BAKED.join(" "))'); do
  i=$((i + 1))
  curl -s -m 30 -A "$UA" -D "/tmp/vd_bake_h$i" -o "/tmp/vd_bake_b$i" -w "%{http_code}" "$SITE$p" > "/tmp/vd_bake_s$i"
  printf '%s' "$p" > "/tmp/vd_bake_p$i"
done
SITE="$SITE" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { bakedPageVerdict } from "./scripts/baked-page-verdict.mjs";
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
for (let i = 1; i <= 5; i++) {
  const path = read(`/tmp/vd_bake_p${i}`);
  if (path === null) { console.log(`FAIL  B${i}: no page was read`); continue; }
  const v = bakedPageVerdict(process.env.SITE || "https://resumebooster.work", path, (read(`/tmp/vd_bake_s${i}`) || "").trim(), read(`/tmp/vd_bake_b${i}`) || "", read(`/tmp/vd_bake_h${i}`) || "");
  console.log(`${v.ok ? "PASS" : "FAIL"}  B${i} ${v.detail}`);
}
'
