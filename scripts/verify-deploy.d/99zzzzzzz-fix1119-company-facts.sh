# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-company-facts. THE BUG-FIX BUILD OF 2026-11-21, LANE
# COMPANY-FACTS (branch fix/1119-company-facts): FACTS-05 from the bug sweep
# of 2026-11-18. get_company_financials returns loaded_at, the UTC day of the
# row's own updated_at, and the SEC card on an employer page prints that day,
# or no date line when the row carries none, instead of one fixed July day
# for every company. One migration (a_companys_figures_name_the_day_they_were_
# read, placeholder stamp 20261121160000; the integrator sets the final one),
# matched here by its title. No function changes.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE CLAIMS, one line each:
#   M1  the ledger (scripts/deploy-ledger.mjs migrations(), the staged-runner
#       record against the repo) lists the lane's migration as applied. FAIL
#       while it is pending or held, or when the file is not in the checkout,
#       as section 49 fails every pending file on main.
#   F1  the anon RPC get_company_financials('uhaul~wd1~UhaulJobs') answers
#       loaded_at, a day on or after 2026-11-16, the day 20261112190000 re-read
#       U-Haul's revenue from SEC. FAIL when the key is missing, not a day, or
#       earlier: the card would print no day, or July's under November's
#       figures. FAIL when the reader answers null or no JSON, since then the
#       claim cannot be read.
#   K1  the census (client_callable_census, an anon read) does not list
#       get_company_financials under allowlisted_not_callable: the re-issue
#       kept the company page's anon grant.
#
# NOT PROVABLE FROM OUTSIDE, so proved in the suite: that a row loaded in July
# keeps its July day, that a row with no day prints no date line, that the day
# is printed in the reader's language, and that the file refuses a drifted
# reader (the-financials-card-dates-figures-by-the-day-they-were-read). The
# migration's own closing block proves its end state.
#
# READ-ONLY. Two GETs of anon read RPCs (the reader for one board, the
# census), and file reads of the repo's migrations, the drizzle record and
# docs/deploy-ledger.json. Nothing is written.
echo "== 99zzzzzzz-fix1119-company-facts. bug-fix build 2026-11-21, company-facts: an employer's SEC figures name the day they were loaded =="

rm -f /tmp/vd_f19cf_fin.body /tmp/vd_f19cf_fin.code /tmp/vd_f19cf_census.body /tmp/vd_f19cf_census.code

VDF19CF_TITLE="a_companys_figures_name_the_day_they_were_read"

# M1: the ledger's own reading of the staged-runner record.
VDF19CF_TITLE="$VDF19CF_TITLE" node --input-type=module -e '
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const say = (v, m) => console.log(v + "  " + m);
const title = process.env.VDF19CF_TITLE;
let L = null, policy = null, m = null, why = "";
try { L = await import(pathToFileURL(process.cwd() + "/scripts/deploy-ledger.mjs").href); } catch (e) { why = "scripts/deploy-ledger.mjs did not load: " + String(e && e.message || e).slice(0, 160); }
try { policy = JSON.parse(readFileSync("docs/deploy-ledger.json", "utf8")); } catch (e) { why = why || "docs/deploy-ledger.json is unreadable: " + String(e && e.message || e).slice(0, 160); }
if (L && policy) { try { m = L.migrations(policy); } catch (e) { why = "the ledger could not read the migrations: " + String(e && e.message || e).slice(0, 160); } }
if (!m) { say("FAIL", "M1 FACTS-05 the ledger could not be read, so the lane migration cannot be shown applied (" + why + ")"); process.exit(0); }
const ours = (list) => (list || []).filter((f) => String(f).endsWith("_" + title + ".sql"));
const all = [...ours(m.pending), ...ours(m.hold), ...ours(m.applied), ...ours(m.neverApplyPresent)];
if (!all.length) say("FAIL", "M1 FACTS-05 no migration titled " + title + " is in this checkout: the reader keeps answering no load day");
else if (ours(m.pending).length) say("FAIL", "M1 FACTS-05 the ledger shows " + ours(m.pending).join(", ") + " unapplied (no drizzle stub names it or holds its text): get_company_financials answers no load day, so the card prints none");
else if (ours(m.hold).length) say("FAIL", "M1 FACTS-05 the ledger holds " + ours(m.hold).join(", ") + " (holdUntilVerified), so it is unapplied: get_company_financials answers no load day");
else if (ours(m.neverApplyPresent).length) say("FAIL", "M1 FACTS-05 docs/deploy-ledger.json neverApply names " + ours(m.neverApplyPresent).join(", ") + ": the load day would never reach the card");
else say("PASS", "M1 FACTS-05 the ledger shows " + ours(m.applied).join(", ") + " applied");
'

# F1: the reader, as the company page calls it (anon).
curl -s -m 30 -w '\n%{http_code}' "$B/rest/v1/rpc/get_company_financials?p_token=uhaul~wd1~UhaulJobs" -H "apikey: $K" -H "Authorization: Bearer $K" -o /tmp/vd_f19cf_fin.body > /tmp/vd_f19cf_fin.code 2>/dev/null
# K1: the census.
curl -s -m 30 -w '\n%{http_code}' "$B/rest/v1/rpc/client_callable_census" -H "apikey: $K" -H "Authorization: Bearer $K" -o /tmp/vd_f19cf_census.body > /tmp/vd_f19cf_census.code 2>/dev/null

node -e '
const fs = require("fs");
const say = (v, m) => console.log(v + "  " + m);
const txt = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const read = (name) => {
  const s = txt("/tmp/vd_f19cf_" + name + ".body");
  const code = Number(txt("/tmp/vd_f19cf_" + name + ".code").trim().split("\n").pop()) || 0;
  let j; let ok = false; try { j = JSON.parse(s); ok = true; } catch {}
  return { s, j, code, ok };
};
const head = (s) => JSON.stringify(String(s).slice(0, 140));

{
  const r = read("fin");
  const FLOOR = "2026-11-16";
  if (r.code !== 200 || !r.ok) say("FAIL", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) as anon answered HTTP " + r.code + " " + (r.ok ? JSON.stringify(r.j).slice(0, 140) : "non-JSON " + head(r.s)) + ": the card cannot be judged");
  else if (r.j === null || typeof r.j !== "object" || Array.isArray(r.j)) say("FAIL", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) answered " + head(JSON.stringify(r.j)) + ", not U-Haul\x27s figures, so no load day can be read (the board or its SEC row went away)");
  else if (!Object.prototype.hasOwnProperty.call(r.j, "loaded_at")) say("FAIL", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) answers " + (r.j.ticker || "a row") + " with no loaded_at: the reader is still 20261012101000\x27s, so the card prints no day under U-Haul\x27s November figures (and a card published before this lane prints July\x27s)");
  else if (typeof r.j.loaded_at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.j.loaded_at)) say("FAIL", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) answers loaded_at " + JSON.stringify(r.j.loaded_at).slice(0, 80) + ", not a day the card can print");
  else if (r.j.loaded_at < FLOOR) say("FAIL", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) answers loaded_at " + r.j.loaded_at + ", before " + FLOOR + ", the day U-Haul\x27s revenue was re-read from SEC: the day is not the row\x27s last load");
  else say("PASS", "F1 FACTS-05 get_company_financials(uhaul~wd1~UhaulJobs) answers " + (r.j.ticker || "?") + " loaded " + r.j.loaded_at + " (on or after " + FLOOR + "): the card names the day its figures were loaded");
}

{
  const c = read("census");
  if (c.code !== 200 || !c.ok || !c.j || typeof c.j !== "object" || Array.isArray(c.j) || !Array.isArray(c.j.allowlisted_not_callable)) say("FAIL", "K1 FACTS-05 client_callable_census is unreadable as anon (HTTP " + c.code + " " + (c.ok ? JSON.stringify(c.j).slice(0, 140) : "non-JSON " + head(c.s)) + "), so the reader cannot be shown open to the company page");
  else {
    const shut = c.j.allowlisted_not_callable.filter((s) => String(s).includes("get_company_financials("));
    if (shut.length) say("FAIL", "K1 FACTS-05 the census lists get_company_financials as allowlisted but not callable (" + JSON.stringify(shut) + "): the company page, which calls it as anon, loses its SEC card");
    else if (!(Number(c.j.allowlisted) > 0)) say("INFO", "K1 FACTS-05 the census lists no allowlisted functions, so nothing was compared");
    else say("PASS", "K1 FACTS-05 get_company_financials is not among the census\x27s allowlisted_not_callable (" + c.j.allowlisted + " allowlisted, " + c.j.allowlisted_not_callable.length + " not callable): the re-issue kept the company page\x27s grant");
  }
}
'

echo "INFO  S1 FACTS-05 what only the suite can see: a row loaded in July keeps its July day, a row with no day prints no date line, the day is printed in the reader's language, and the migration refuses a drifted reader (the-financials-card-dates-figures-by-the-day-they-were-read)"
