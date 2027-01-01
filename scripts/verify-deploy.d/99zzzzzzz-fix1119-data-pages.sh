# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-data-pages. THE BUG-FIX BUILD OF 2026-11-21, LANE
# DATA-PAGES (branch fix/1119-data-pages): the trending fields compare two
# finished weeks ending three days back (owner decision 8), the company curve
# refuses more boards a call than a page sends, both layoff readers return the
# notice's temporary flag, and the takedown ticker's description says the
# last 24 hours. Five migrations (20261207150000, 150900, 151000, 152000,
# 153000, the final stamps set by the ship branch fix/1129-ship). No function changes.
#
# THE STAGES, read from production and the repo, never assumed: a migration
# has applied once a drizzle stub in drizzle/migrations names its file or
# holds its text (Lovable's runner writes one per applied file, under the
# file's name, a staged name, or a title of its own over the same SQL;
# matched by title, so a new stamp from the integrator still counts). Each
# claim is staged on its own file. Until it applies, a claim it would make
# true prints INFO; from then on, a FAIL.
#
# THE CLAIMS, one line each:
#   T1  DS-1.29   get_trending_categories answers one window_end on every
#                 row, and it is no later than the start of today (UTC) less
#                 three days: both weeks end at a settled edge.
#   C1  S10-036   get_company_fill_curve asked by the publishable key for 61
#                 boards answers a 22023 refusal, never rows.
#   C2  S10-036   the same curve asked for 24 boards, what the board sends,
#                 answers 200 with 24 rows.
#   L1  S10-122   a get_employer_layoff_filings row carries lf_is_temporary.
#   B1  DS-1.29   the served /hiring-trends bake labels its field table by
#                 the rule the browser page uses (src/lib/field-weeks.ts): a
#                 table marked with one edge names the two dated weeks in its
#                 heading and both columns and never the last seven days; a
#                 table marked with none prints no change column. A table
#                 with no mark was baked before this lane: INFO until the
#                 trending migration applies, then a FAIL, because from then
#                 on the old bake's heading is false of the rows it reads.
#   I1            what only the suite or a browser can see (INFO only).
#
# NOT PROVABLE FROM OUTSIDE, so proved in the suite: that the two weeks do
# not move with the hour of the day and the page labels them by the edge
# (the-trending-fields-do-not-move-with-the-hour-of-the-day), that a definer
# reader handing the curve 200 boards and the service role are not held to
# the cap (a-company-curve-asked-for-more-boards-than-a-page-sends-is-
# refused), that a temporary notice prints a temporary clause in nine
# languages (a-temporary-layoff-is-not-printed-as-a-site-closure), and the
# ticker's description, which no API reads (the-ticker-comment-matches-the-
# window-its-body-counts). Each migration's own DO block proves its end state.
#
# READ-ONLY. Four GETs of anon read RPCs: the trending fields, the company
# curve for 61 and for 24 boards that exist nowhere (no board is read when
# the cap refuses; an unknown board's row reads nothing), and the layoff
# reader for one board that exists nowhere; and one GET of the served
# /hiring-trends page, as a crawler reads it. Nothing is written.
echo "== 99zzzzzzz-fix1119-data-pages. bug-fix build 2026-11-21, data-pages: the trending weeks end three days back, the company curve takes at most 60 boards a call, a temporary layoff reads as temporary =="

rm -f /tmp/vd_fdp_*
VDFDP_DRIZZLE="${VDFDP_DRIZZLE:-drizzle/migrations}"
VDFDP_MIGDIR="${VDFDP_MIGDIR:-supabase/migrations}"
vdfdp_rpc() { curl -s -m 90 -w '\n%{http_code}' "$B/rest/v1/rpc/$1${2:+?$2}" -H "apikey: $K" -H "Authorization: Bearer $K" -o "$3.body" > "$3.code" 2>/dev/null; }
vdfdp_tokens() { VDFDP_N="$1" node -e 'const n=+process.env.VDFDP_N;process.stdout.write("%7B"+Array.from({length:n},(_,i)=>"vd-fdp-no-such-board-"+(i+1)).join(",")+"%7D")'; }

vdfdp_rpc get_trending_categories "p_watch_days=14" /tmp/vd_fdp_trend
vdfdp_rpc get_company_fill_curve "p_tokens=$(vdfdp_tokens 61)" /tmp/vd_fdp_curve61
vdfdp_rpc get_company_fill_curve "p_tokens=$(vdfdp_tokens 24)" /tmp/vd_fdp_curve24
vdfdp_rpc get_employer_layoff_filings "p_tokens=%7Bvd-fdp-no-such-board%7D" /tmp/vd_fdp_layoff
curl -s -m 30 -A "$UA" -w '\n%{http_code}' "$SITE/hiring-trends" -o /tmp/vd_fdp_bake.body > /tmp/vd_fdp_bake.code 2>/dev/null

VDFDP_P=/tmp/vd_fdp_ VDFDP_DRIZZLE="$VDFDP_DRIZZLE" VDFDP_MIGDIR="$VDFDP_MIGDIR" node -e '
const fs = require("fs");
const P = process.env.VDFDP_P;
const txt = (f) => { try { return fs.readFileSync(P + f, "utf8"); } catch { return ""; } };
const say = (v, m) => console.log(v + "  " + m);
const head = (s) => JSON.stringify(String(s).slice(0, 120));
const read = (name) => {
  const s = txt(name + ".body");
  const code = Number(txt(name + ".code").trim().split("\n").pop()) || 0;
  let j = null; try { j = JSON.parse(s); } catch {}
  return { s, j, code, ok: j !== null };
};

// ---- the stages ----
const sqlText = (s) => String(s || "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\s+/g, " ").trim();
const appliedFile = (name) => {
  let ours = "";
  try { const m = fs.readdirSync(process.env.VDFDP_MIGDIR).find((f) => f.endsWith("_" + name + ".sql")); if (m) ours = sqlText(fs.readFileSync(process.env.VDFDP_MIGDIR + "/" + m, "utf8")); } catch {}
  try {
    const dir = process.env.VDFDP_DRIZZLE;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".sql")) continue;
      if (f.includes(name)) return true;
      let s = ""; try { s = fs.readFileSync(dir + "/" + f, "utf8"); } catch {}
      if (s.includes(name) || (ours && sqlText(s) === ours)) return true;
    }
  } catch {}
  return false;
};
const FILES = {
  trend: "trending_fields_compare_two_settled_weeks",
  cap: "the_company_curve_cap_is_read_from_the_request_that_names_it",
  curve: "a_company_curve_takes_no_more_boards_than_a_page_sends",
  layoff: "a_temporary_layoff_is_read_as_temporary",
  ticker: "the_takedown_ticker_comment_says_the_last_24_hours",
};
const applied = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, appliedFile(f)]));
say("INFO", "stages: " + Object.entries(FILES).map(([k, f]) => f + " " + (applied[k] ? "applied" : "pending")).join("; ") + " (a drizzle stub that names the file or holds its text)");
const staged = (k, good, m, why) => say(good ? "PASS" : applied[k] ? "FAIL" : "INFO", m + (good ? "" : applied[k] ? " although " + FILES[k] + " applied" : " -- " + (why || FILES[k] + " has not applied yet")));

// ---- T1 DS-1.29: both weeks end at a settled edge ----
{
  const r = read("trend");
  const now = new Date();
  const edge = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3);
  const edgeIso = new Date(edge).toISOString();
  if (!r.ok || !Array.isArray(r.j)) say("FAIL", "T1 DS-1.29 get_trending_categories(p_watch_days => 14) answered HTTP " + r.code + " " + (r.ok ? JSON.stringify(r.j).slice(0, 160) : "non-JSON " + head(r.s)));
  else if (!r.j.length) say("INFO", "T1 DS-1.29 get_trending_categories answered no field, so no window_end to read");
  else {
    const has = r.j.filter((x) => x && Object.prototype.hasOwnProperty.call(x, "window_end"));
    const ends = [...new Set(r.j.map((x) => (x && x.window_end) || ""))];
    const t = Date.parse(ends[0]);
    if (has.length < r.j.length) staged("trend", false, "T1 DS-1.29 " + (r.j.length - has.length) + " of " + r.j.length + " get_trending_categories rows carry no window_end: the weeks still end now and the page cannot label them");
    else if (ends.length !== 1) say("FAIL", "T1 DS-1.29 get_trending_categories rows disagree on window_end: " + ends.slice(0, 4).join(", ") + (ends.length > 4 ? " ..." : ""));
    else if (!Number.isFinite(t)) say("FAIL", "T1 DS-1.29 get_trending_categories window_end does not parse: " + head(ends[0]));
    else if (t > edge) say("FAIL", "T1 DS-1.29 get_trending_categories window_end " + ends[0] + " is later than the start of today (UTC) less three days, " + edgeIso + ": the later week is still filling in");
    else say("PASS", "T1 DS-1.29 all " + r.j.length + " get_trending_categories rows end both weeks at " + ends[0] + ", no later than " + edgeIso + ": two finished weeks, labelled by their edge");
  }
}

// ---- C1 and C2 S10-036: at most 60 boards a call ----
{
  const r = read("curve61");
  const code = r.j && !Array.isArray(r.j) && typeof r.j === "object" ? String(r.j.code ?? "") : "";
  if (Array.isArray(r.j)) staged("curve", false, "C1 S10-036 get_company_fill_curve answered the publishable key " + r.j.length + " rows for 61 boards: nothing caps a stranger asking for thousands");
  else if (code === "22023" && /at most 60 boards/.test(String(r.j.message || ""))) say("PASS", "C1 S10-036 get_company_fill_curve refuses the publishable key 61 boards (HTTP " + r.code + ", 22023, " + head(r.j.message) + ")");
  else if (code === "42883" || /fill_curve_tokens_within_cap/.test(String(r.j && r.j.message || ""))) say("FAIL", "C1 S10-036 the curve calls a cap the database does not hold (" + FILES.cap + " did not apply before " + FILES.curve + "): " + JSON.stringify(r.j).slice(0, 160));
  else say("FAIL", "C1 S10-036 get_company_fill_curve for 61 boards answered HTTP " + r.code + " " + (r.ok ? JSON.stringify(r.j).slice(0, 160) : "non-JSON " + head(r.s)));

  const s = read("curve24");
  if (s.code === 200 && Array.isArray(s.j) && s.j.length === 24) say("PASS", "C2 S10-036 get_company_fill_curve answers the 24 boards a page sends (HTTP 200, 24 rows)");
  else say("FAIL", "C2 S10-036 get_company_fill_curve for 24 boards, what the board sends, answered HTTP " + s.code + " " + (Array.isArray(s.j) ? s.j.length + " rows" : s.ok ? JSON.stringify(s.j).slice(0, 160) : "non-JSON " + head(s.s)));
}

// ---- L1 S10-122: the reader returns the temporary flag ----
{
  const r = read("layoff");
  if (!r.ok || !Array.isArray(r.j)) say("FAIL", "L1 S10-122 get_employer_layoff_filings answered HTTP " + r.code + " " + (r.ok ? JSON.stringify(r.j).slice(0, 160) : "non-JSON " + head(r.s)));
  else if (r.j.length !== 1) say("FAIL", "L1 S10-122 get_employer_layoff_filings answered " + r.j.length + " rows for one board asked; a row is an answer, so it should be one");
  else {
    const row = r.j[0] || {};
    const has = Object.prototype.hasOwnProperty.call(row, "lf_is_temporary");
    const v = row.lf_is_temporary;
    if (has && !(v === null || v === true || v === false)) say("FAIL", "L1 S10-122 lf_is_temporary is " + head(v) + ", not TRUE, FALSE or NULL");
    else staged("layoff", has, "L1 S10-122 get_employer_layoff_filings " + (has ? "returns lf_is_temporary beside lf_workforce (" + Object.keys(row).length + " columns): a temporary notice can be printed as temporary" : "returns no lf_is_temporary: every closure notice still prints as a site closure"));
  }
}

// ---- B1 DS-1.29: the baked field table names the weeks its rows count ----
{
  const s = txt("bake.body");
  const code = Number(txt("bake.code").trim().split("\n").pop()) || 0;
  const strip = (h) => String(h).replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
  const at = s.search(/<h2[^>]*>Which fields are hiring/);
  if (code !== 200) say("FAIL", "B1 DS-1.29 /hiring-trends answered HTTP " + code + " " + head(s));
  else if (at < 0) say("INFO", "B1 DS-1.29 the served /hiring-trends bakes no field table (its build read no field rows), so there is no label to read");
  else {
    const start = s.lastIndexOf("<section", at);
    const end = s.indexOf("</section>", at);
    const sec = s.slice(start, end < 0 ? undefined : end);
    const tag = (/^<section[^>]*>/.exec(sec) || [""])[0];
    const mark = /\sdata-field-weeks="([^"]*)"/.exec(tag);
    const h2 = strip((/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(sec) || [])[1] || "");
    const heads = [...sec.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((x) => strip(x[1]));
    const cells = [...sec.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => strip(x[1]));
    const rolling = /last 7 days|7 days before/i.test(strip(sec));
    // Since indexes round 4 the bake prints the field table of the browser: no
    // column heads, and the caption under it names the two weeks.
    const caption = strip((/<p[^>]*data-field-caption[^>]*>([\s\S]*?)<\/p>/.exec(sec) || [])[1] || "");
    if (!mark) staged("trend", false, "B1 DS-1.29 the served /hiring-trends field table carries no data-field-weeks, so it was baked before this lane: it prints " + JSON.stringify(h2) + " under the columns " + JSON.stringify(heads.join(" | ")), "the trending weeks still end now, so its heading is still true; " + FILES.trend + " has not applied yet");
    else if (mark[1] === "") {
      if (!cells.some((c) => /%$/.test(c))) say("PASS", "B1 DS-1.29 the served /hiring-trends field table was baked from rows that name no settled edge and prints no change, only dashes (" + JSON.stringify(caption.slice(0, 80)) + "); the next build after the hourly cache carries window_end dates it");
      else say("FAIL", "B1 DS-1.29 the served /hiring-trends field table names no settled weeks but prints a comparison: " + JSON.stringify(cells.filter((c) => /%$/.test(c)).slice(0, 4).join(" | ")));
    } else {
      const e = Date.parse(mark[1]);
      const DAY = 86400000;
      const day = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      const now = new Date();
      const settledEdge = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3);
      if (!Number.isFinite(e)) say("FAIL", "B1 DS-1.29 the served /hiring-trends data-field-weeks does not parse: " + head(mark[1]));
      else {
        const last = day(e - 7 * DAY) + " – " + day(e - DAY);
        const prior = day(e - 14 * DAY) + " – " + day(e - 8 * DAY);
        const ok = caption.includes("New postings dated " + last + " vs " + prior + " (UTC)") && !rolling;
        if (e > settledEdge) say("FAIL", "B1 DS-1.29 the served /hiring-trends field table ends its weeks at " + mark[1] + ", later than the start of today (UTC) less three days");
        else if (ok) say("PASS", "B1 DS-1.29 the served /hiring-trends field table names the weeks its rows count, " + last + " vs " + prior + " (UTC, edge " + mark[1] + "), in the caption under it, and never the last seven days");
        else say("FAIL", "B1 DS-1.29 the served /hiring-trends field table is marked with the edge " + mark[1] + " (" + last + " vs " + prior + ") but its caption reads " + JSON.stringify(caption));
      }
    }
  }
}

// ---- I1 what only the suite or a browser can see ----
say("INFO", "I1 not provable from outside: the trending weeks hold still across the day, the cap spares the service role and get_actively_hiring_companies, the nine-language temporary clause, and the takedown ticker description (" + FILES.ticker + (applied.ticker ? " applied" : " pending") + "), each proved in its named suite file; in a browser, /hiring-trends captions its table \"New postings dated <week> vs <week> (UTC)\" with [data-field-weeks] equal to the window_end above");
'
