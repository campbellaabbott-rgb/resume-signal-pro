# shellcheck shell=bash
# ── 02. THE BOARD'S PAGES ANSWER READERS, NOT A CDN CHALLENGE (SEO audit
# 2026-11-28, upgrade 2).
#
# From about 2026-11-27 Cloudflare answered every /jobs* page with its
# challenge ("Just a moment...", HTTP 403, cf-mitigated: challenge), to people
# and to Googlebot alike: Cloudflare counted about 2,215 Googlebot 403s on
# /jobs/posting, /jobs/company and /jobs/field in one week, and /jobs* is about
# three quarters of the sitemap. Every verify section that reads a board page
# then read the challenge page instead and failed as if the page were wrong.
# The owner switched the challenge off on 2026-12-06.
#
# THE CLAIM: one page of each /jobs kind (the board, a field page, a company
# page /landers.json names, a posting page /posting-pages.json lists as live)
# answers 200 with its own title.
#   C1-C4 PASS when a page answers 200 with no cf-mitigated header and a title
#         that is not the challenge's. A challenge is FAIL, named "CDN
#         challenged" with its ray, and is never asked again or asked another
#         way (memory: a bot challenge means stop). Any other status is FAIL
#         with the status.
#   C0    INFO when a manifest could not be read, so its page is unchosen.
#
# WHAT THIS SECTION CANNOT SEE. Whether VERIFIED crawlers pass: a request from
# here is never Googlebot, and a user agent saying so proves nothing. If the
# owner brings a challenge back with a Skip rule for verified crawlers above
# it, C1-C4 FAIL here while Google still passes; check URL Inspection's live
# test then, and say so in this file.
#
# READ-ONLY. Two manifest GETs and four page GETs, one each, in sequence.
echo "== 02. the board's pages answer readers, not a CDN challenge =="

rm -f /tmp/vd_brd_*
curl -s -m 30 -A "$UA" -o /tmp/vd_brd_postings "$SITE/posting-pages.json"
curl -s -m 30 -A "$UA" -o /tmp/vd_brd_landers "$SITE/landers.json"
VD_BRD_PATHS=$(node -e '
const fs = require("fs");
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const p = read("/tmp/vd_brd_postings"), l = read("/tmp/vd_brd_landers");
const posting = Array.isArray(p && p.live) ? p.live.find((x) => typeof x === "string" && x.startsWith("/jobs/posting/")) : null;
const body = l && typeof l === "object" ? (l.pages || l.landers || l) : {};
const company = Object.values(body).find((x) => typeof x === "string" && x.startsWith("/jobs/company/")) || null;
console.log(["/jobs", "/jobs/field/healthcare", company || "-", posting || "-"].join(" "));
')
i=0
for p in $VD_BRD_PATHS; do
  i=$((i + 1))
  [ "$p" = "-" ] && continue
  curl -s -m 30 -A "$UA" -D "/tmp/vd_brd_h$i" -o "/tmp/vd_brd_b$i" -w "%{http_code}" "$SITE$p" > "/tmp/vd_brd_s$i"
  printf '%s' "$p" > "/tmp/vd_brd_p$i"
done
node -e '
const fs = require("fs");
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };
// The test hands its own captures in VD_BRD_DIR; a deploy run reads the GETs above.
const dir = process.env.VD_BRD_DIR || "/tmp", pre = dir === "/tmp" ? "/tmp/vd_brd_" : dir + "/";
const kinds = ["the board", "a field page", "a company page", "a posting page"];
for (let i = 1; i <= 4; i++) {
  const path = read(pre + "p" + i);
  if (path === null) { console.log(`INFO  C0 ${kinds[i - 1]}: no path to read (its manifest was unreadable), unchecked this run`); continue; }
  const status = (read(pre + "s" + i) || "").trim(), head = read(pre + "h" + i) || "", body = read(pre + "b" + i) || "";
  const ray = (head.match(/^cf-ray:\s*(\S+)/im) || [])[1] || "no ray";
  const title = ((body.match(/<title>([^<]*)<\/title>/i) || [])[1] || "").trim();
  // Not "challenge-platform": Cloudflare puts a /cdn-cgi/challenge-platform/ script in ordinary pages too (2026-12-06).
  const challenged = /^cf-mitigated:\s*challenge/im.test(head) || /^just a moment/i.test(title) || /_cf_chl_opt/.test(body);
  const c = `C${i} ${kinds[i - 1]} ${path}`;
  if (challenged) console.log(`FAIL  ${c}: CDN challenged (HTTP ${status || "?"}, ${ray}); people and every crawler Cloudflare does not exempt get the challenge, not the page. Not retried`);
  else if (status !== "200") console.log(`FAIL  ${c}: HTTP ${status || "no answer"} (${ray})`);
  else if (!title) console.log(`FAIL  ${c}: HTTP 200 with no <title>`);
  else console.log(`PASS  ${c}: HTTP 200, "${title.slice(0, 80)}"`);
}
'
