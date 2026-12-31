#!/usr/bin/env node
/**
 * GET FOUND WEEKLY REPORT (get-found round 41): the numbers of the owner
 * dashboard's "Where visitors come from and what they do" panel, as text.
 *
 * Read-only. Three windows, each the reader analytics_get_found
 * (migration 20261231040000) over it: the last 7 days, the 7 before them,
 * and the last 28 days, all ending when the script runs.
 *
 *   node scripts/get-found-weekly-report.mjs
 *       asks the analytics-dashboard function's get_found view, the same door
 *       as the dashboard: the owner's admin key from the RB_ADMIN_KEY
 *       environment variable (typed into the shell, never written to a file),
 *       the public key from .env. The view only reads.
 *   node scripts/get-found-weekly-report.mjs --db
 *       runs the reader with psql against SUPABASE_DB_URL inside BEGIN READ
 *       ONLY ... ROLLBACK.
 *   node scripts/get-found-weekly-report.mjs --json week.json [prev.json] [28d.json]
 *       formats answers saved earlier (the function's response, or the
 *       reader's jsonb as the SQL editor returns it from
 *       scripts/get-found-weekly-report.sql).
 *   --tz <zone>   the zone dates are written in (default America/New_York)
 *   --all         bots included (default: bots left out, as on the dashboard)
 *
 * Round 42 (migration 20261231050000): under the landing pages, each one's top
 * landing paths for the last 7 days (by_path: up to 15 per kind of page, then
 * the rest as one row; they add up to the kind's row). Without the migration
 * the report says the paths are not listed yet.
 *
 * Round 43 (migration 20261231060000, analytics-dashboard 2026-12-31.2): WEEK
 * ON WEEK, the get_found_week view (analytics_get_found_week) to the same
 * moment: per source group and per landing family, this 7 days against the 7
 * before (the same visit-once basis), the change as a count, and a percent
 * only on a base of 20 or more (the server's min_base; the TOTALS change
 * column keeps the same rule); then the referring hosts new this week (host
 * only; none of the 28 days before this week came from it). Without the view
 * or the migration the report says the comparison is not available yet.
 *   --json week.json [prev.json] [28d.json] [wow.json]   the fourth file is
 *       the get_found_week answer.
 *
 * Every number is a visit counted once; the definitions are the panel's
 * (src/pages/admin/analytics/getfound.tsx) and the reader's comment.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DAY_MS = 86_400_000;
const STAGES = [
  ["visits", "Visits"], ["people", "People"], ["searched", "Searched"], ["alert_signups", "Alert sign-ups"],
  ["alert_confirmed", "Confirmed"], ["shared", "Shared"], ["applied", "Apply clicks"], ["signed_up", "Account sign-ups"],
];

/** The reader's answer inside whatever wrapped it: the function's {data}, a psql/SQL-editor row, or the answer itself. */
export function answerOf(raw) {
  let x = raw;
  if (typeof x === "string") x = JSON.parse(x);
  if (Array.isArray(x) && x.length === 1) x = x[0];
  if (x && typeof x === "object" && x.data && typeof x.data === "object" && x.data.totals) x = x.data;
  if (x && typeof x === "object" && !x.totals) {
    const inner = Object.values(x).find((v) => v && typeof v === "object" && v.totals) ?? Object.values(x).find((v) => typeof v === "string" && v.includes('"totals"'));
    if (inner) x = typeof inner === "string" ? JSON.parse(inner) : inner;
  }
  if (!x || typeof x !== "object" || !x.totals) throw new Error("not an analytics_get_found answer (no totals)");
  return x;
}

/** The three windows ending at `now`. */
export function windowsAt(now) {
  const iso = (ms) => new Date(ms).toISOString();
  return [
    { key: "week", label: "Last 7 days", from: iso(now - 7 * DAY_MS), to: iso(now) },
    { key: "prev", label: "The 7 before", from: iso(now - 14 * DAY_MS), to: iso(now - 7 * DAY_MS) },
    { key: "month", label: "Last 28 days", from: iso(now - 28 * DAY_MS), to: iso(now) },
  ];
}

const fmt = (n) => (typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("en-US") : "—");
const pct = (p, w) => (typeof p === "number" && typeof w === "number" && w > 0 ? `${((p / w) * 100).toFixed(1)}%` : "—");
function when(t, tz) {
  const ms = Date.parse(String(t ?? ""));
  if (!Number.isFinite(ms)) return "—";
  try {
    return new Date(ms).toLocaleString("en-US", { timeZone: tz, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  } catch {
    return new Date(ms).toISOString();
  }
}

/** Columns laid out with each one as wide as its widest cell; the first is left-aligned, the rest right. */
export function table(head, body) {
  const all = [head, ...body].map((r) => r.map((c) => String(c)));
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  return all.map((r) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join("  ").trimEnd()).join("\n");
}

/** A by_path row's page: the rest row says how many pages it folds. */
export function pathLabelOf(r) {
  if (r && r.rest === true) return `${fmt(r.paths)} other ${r.paths === 1 ? "page" : "pages"}`;
  return r && typeof r.path === "string" && r.path ? r.path : "(not recorded)";
}

/** The smallest week-before count a percent is given on (the server's min_base); under it, the change is a count. */
export const MIN_BASE = 20;
const signed = (n, digits = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
/** Two counts: a percent on a base of MIN_BASE or more, else the change as a count ("+3", never "+100%"). */
export const change = (a, b) => (typeof a !== "number" || typeof b !== "number" ? "—" : b >= MIN_BASE ? a === b ? "0%" : `${a > b ? "+" : "−"}${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : signed(a - b));
/** One of get_found_week's compared numbers: the change as a count, then the server's percent when it gave one. */
export function changeOf(c) {
  if (!c || typeof c !== "object" || typeof c.change !== "number") return "—";
  return typeof c.pct === "number" ? `${signed(c.change)} (${signed(c.pct, 1)}%)` : signed(c.change);
}

/** get_found_week's answer inside whatever wrapped it, or null when it is not one. */
export function weekAnswerOf(raw) {
  let x = raw;
  try { if (typeof x === "string") x = JSON.parse(x); } catch { return null; }
  if (Array.isArray(x) && x.length === 1) x = x[0];
  if (x && typeof x === "object" && x.data && typeof x.data === "object" && x.data.this_week) x = x.data;
  if (x && typeof x === "object" && !x.this_week) {
    const inner = Object.values(x).find((v) => v && typeof v === "object" && v.this_week) ?? Object.values(x).find((v) => typeof v === "string" && v.includes('"this_week"'));
    try { if (inner) x = typeof inner === "string" ? JSON.parse(inner) : inner; } catch { return null; }
  }
  return x && typeof x === "object" && x.this_week && x.totals ? x : null;
}

/**
 * The report. `week` is required; `prev` (the 7 days before) and `month` (28
 * days) are shown where given. Rows are the server's, in its order, zeros
 * included: a 0 is a count, and a part the server did not send is said so.
 */
export function formatReport({ week, prev = null, month = null, wow = null, wowError = null }, { tz = "America/New_York", hostRows = 15 } = {}) {
  const out = [];
  const w = answerOf(week);
  const p = prev ? answerOf(prev) : null;
  const m = month ? answerOf(month) : null;
  out.push("RESUME BOOSTER: WHERE VISITORS COME FROM AND WHAT THEY DO");
  out.push(`Last 7 days: ${when(w.range?.from, tz)} to ${when(w.range?.to, tz)}`);
  if (p) out.push(`The 7 before: ${when(p.range?.from, tz)} to ${when(p.range?.to, tz)}`);
  if (m) out.push(`Last 28 days: ${when(m.range?.from, tz)} to ${when(m.range?.to, tz)}`);
  out.push(`Each number is a visit counted once (its first page in the window), ${w.basis?.humans ?? "bots left out"}. Read ${when(w.as_of, tz)}.`);
  if (w.shares_recorded && w.shares_recorded.page_share === false) out.push("Shared counts shares made on postings only: no other page recorded a share in the last 7 days, in every row alike.");
  out.push("");

  out.push("TOTALS");
  const head = ["", "Last 7 days", ...(p ? ["The 7 before", "Change"] : []), ...(m ? ["Last 28 days"] : [])];
  out.push(table(head, STAGES.map(([k, label]) => [label, fmt(w.totals[k]), ...(p ? [fmt(p.totals[k]), change(w.totals[k], p.totals[k])] : []), ...(m ? [fmt(m.totals[k])] : [])])));
  out.push(`Sign-ups ÷ visits: ${pct(w.totals.alert_signups, w.totals.visits)} · confirmed ÷ sign-ups: ${pct(w.totals.alert_confirmed, w.totals.alert_signups)}`);
  out.push("");

  const breakdown = (title, key, label) => {
    for (const [name, a] of [["last 7 days", w], ...(m ? [["last 28 days", m]] : [])]) {
      out.push(`${title} (${name})`);
      const r = Array.isArray(a[key]) ? a[key] : null;
      if (!r) { out.push("  the server sent no rows for this part"); out.push(""); continue; }
      out.push(table([label, ...STAGES.map(([, l]) => l), "Sign-ups ÷ visits"],
        r.map((x) => [x.label ?? x.key, ...STAGES.map(([k]) => fmt(x[k])), pct(x.alert_signups, x.visits)])));
      out.push("");
    }
  };
  breakdown("BY WHERE THEY CAME FROM", "by_group", "Source");
  breakdown("BY THE PAGE THEY LANDED ON", "by_family", "Landing page");

  out.push("TOP LANDING PATHS (last 7 days; per kind of page with a visit, most visits first, the rest as one row; they add up to the kind's row; a posting is /jobs/posting/:id, a company /jobs/company/:company, no query string is kept)");
  if (!Array.isArray(w.by_path)) {
    out.push("  not listed yet: the reader has no by_path (migration 20261231050000 not applied)");
    out.push("");
  } else {
    const fams = (Array.isArray(w.by_family) ? w.by_family : []).filter((f) => typeof f.visits === "number" && f.visits > 0);
    if (!fams.length) { out.push("  no visit in this window"); out.push(""); }
    const counts = w.path_counts && typeof w.path_counts === "object" ? w.path_counts : {};
    for (const f of fams) {
      const mine = w.by_path.filter((x) => x.family === f.key);
      const n = typeof counts[f.key] === "number" ? counts[f.key] : mine.length;
      out.push(`${f.label ?? f.key}: ${fmt(f.visits)} visits on ${fmt(n)} ${n === 1 ? "path" : "paths"}`);
      out.push(table(["Landing path", ...STAGES.map(([, l]) => l), "Sign-ups ÷ visits"],
        mine.map((x) => [pathLabelOf(x), ...STAGES.map(([k]) => fmt(x[k])), pct(x.alert_signups, x.visits)])));
      out.push("");
    }
  }

  formatWeekOnWeek(out, wow, wowError, tz);

  const hosts = Array.isArray(w.by_host) ? w.by_host : [];
  const hostCount = typeof w.hosts === "number" ? w.hosts : hosts.length;
  out.push(`REFERRING SITES (last 7 days; ${hosts.length > hostRows ? `the ${hostRows} with the most visits of ${fmt(hostCount)}` : hosts.length < hostCount ? `the ${hosts.length} with the most visits of ${fmt(hostCount)}` : fmt(hostCount)}; (none) is no referrer, a partner is named by its widget's tag)`);
  out.push(hosts.length ? table(["Source", "Host", "Visits", "People", "Alert sign-ups", "Confirmed", "Shared", "Apply clicks"],
    hosts.slice(0, hostRows).map((h) => [h.group_label ?? h.group, h.host, fmt(h.visits), fmt(h.people), fmt(h.alert_signups), fmt(h.alert_confirmed), fmt(h.shared), fmt(h.applied)])) : "  none in this window");
  out.push("");

  const un = w.unattributed ?? {};
  out.push("NOT IN A VISIT OF THE WINDOW (last 7 days; events, not visits; counted apart, never added above)");
  out.push(`  searches ${fmt(un.searched)} · alert sign-ups ${fmt(un.alert_signups)} · shares ${fmt(un.shared)} · apply clicks ${fmt(un.applied)} · account sign-ups ${fmt(un.signed_up)}`);
  out.push(`  confirmations not joined to a sign-up ${fmt(un.confirmations)} (joined: ${fmt(un.confirmations_joined)})`);
  out.push("");

  const at = w.alerts_table ?? {};
  out.push("THE ALERTS TABLE'S OWN COUNT (last 7 days; the rows the site wrote, whether or not the browser recorded the sign-up; no filter applies)");
  if (at.available === true) {
    out.push(`  created ${fmt(at.created)}, of them confirmed since ${fmt(at.created_then_confirmed)} (${pct(at.created_then_confirmed, at.created)}); confirmed in the window ${fmt(at.confirmed_in_range)}${typeof at.agent_created === "number" ? `; made through an assistant's connector, apart: ${fmt(at.agent_created)}` : ""}`);
    const labels = Object.fromEntries((Array.isArray(w.by_family) ? w.by_family : []).map((f) => [f.key, f.label ?? f.key]));
    for (const r of Array.isArray(at.by_page_family) ? at.by_page_family : []) out.push(`  ${labels[r.family] ?? r.family}: ${fmt(r.created)} created, ${fmt(r.created_then_confirmed)} confirmed`);
  } else {
    out.push(`  not read: ${at.reason ?? "the server did not say"}`);
  }
  if (Array.isArray(w.alert_surfaces) && w.alert_surfaces.length) {
    out.push(`  sign-ups by the box they came from (visits): ${w.alert_surfaces.map((s) => `${s.surface} ${fmt(s.visits)}`).join(" · ")}`);
  }
  return out.join("\n") + "\n";
}

const WOW_STAGES = [["visits", "Visits"], ["alert_signups", "Alert sign-ups"], ["alert_confirmed", "Confirmed"], ["applied", "Apply clicks"]];

/** Round 43: the WEEK ON WEEK block and the new referring hosts, from get_found_week's answer. */
function formatWeekOnWeek(out, wow, wowError, tz) {
  const x = wow ? weekAnswerOf(wow) : null;
  const min = x && typeof x.min_base === "number" ? x.min_base : MIN_BASE;
  out.push(`WEEK ON WEEK (the last 7 days against the 7 before; each a visit counted once in its own window; the change is a count, with a percent only when the week before had at least ${min}; this week's Confirmed reads low while its late sign-ups await their mail)`);
  if (!x) {
    out.push(`  not compared yet: ${wowError ?? "no get_found_week answer (analytics-dashboard 2026-12-31.2 and migration 20261231060000)"}`);
    out.push("");
    return;
  }
  out.push(`  this week ${when(x.this_week?.from, tz)} to ${when(x.this_week?.to, tz)}; the week before ${when(x.week_before?.from, tz)} to ${when(x.week_before?.to, tz)}`);
  out.push("");
  const head = (label) => [label, ...WOW_STAGES.flatMap(([, l]) => [l, "before", "change"])];
  const line = (label, r) => [label, ...WOW_STAGES.flatMap(([k]) => [fmt(r?.[k]?.this), fmt(r?.[k]?.prev), changeOf(r?.[k])])];
  out.push(table(head(""), [line("Totals", x.totals)]));
  out.push("");
  for (const [title, key, label] of [["WEEK ON WEEK BY WHERE THEY CAME FROM", "by_group", "Source"], ["WEEK ON WEEK BY THE PAGE THEY LANDED ON", "by_family", "Landing page"]]) {
    out.push(title);
    const r = Array.isArray(x[key]) ? x[key] : null;
    out.push(r ? table(head(label), r.map((y) => line(y.label ?? y.key, y))) : "  the server sent no rows for this part");
    out.push("");
  }
  const hosts = Array.isArray(x.new_hosts) ? x.new_hosts : [];
  const n = typeof x.new_hosts_count === "number" ? x.new_hosts_count : null;
  const rowsAll = typeof x.new_host_rows === "number" ? x.new_host_rows : hosts.length;
  out.push(`NEW REFERRING HOSTS THIS WEEK (host only; no visit of the 28 days before this week came from it; ${n === null ? "—" : `${fmt(n)} ${n === 1 ? "host" : "hosts"}, ${fmt(x.new_host_visits)} ${x.new_host_visits === 1 ? "visit" : "visits"}`}${hosts.length < rowsAll ? `; the ${hosts.length} rows with the most visits of ${fmt(rowsAll)}` : ""})`);
  out.push(hosts.length ? table(["Host", "Source", "Visits"], hosts.map((h) => [h.host, h.group_label ?? h.group, fmt(h.visits)])) : "  none: every referring host this week was seen in the 28 days before");
  out.push("");
}

// ── fetching ────────────────────────────────────────────────────────────────
function publicKey(root) {
  const env = readFileSync(resolve(root, ".env"), "utf8");
  const m = /^(?:VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY)=(.*)$/m.exec(env);
  if (!m) throw new Error(".env has no VITE_SUPABASE_PUBLISHABLE_KEY");
  return m[1].replace(/"/g, "").trim();
}

async function viaFunction(win, filter, root, view = "get_found") {
  const admin = process.env.RB_ADMIN_KEY;
  if (!admin) throw new Error("set RB_ADMIN_KEY in this shell (the owner's admin key; it is never written to a file), or use --db or --json");
  const base = process.env.SUPABASE_URL ?? "https://bwhdazbotpblihdxcmho.supabase.co";
  const key = publicKey(root);
  const r = await fetch(`${base}/functions/v1/analytics-dashboard`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}`, "x-admin-key": admin },
    body: JSON.stringify({ view, from: win.from, to: win.to, filter, args: { limit: 50 } }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`analytics-dashboard answered ${r.status}: ${body?.error ?? "no body"}`);
  return body;
}

/** A postgres:// URL as libpq's PG* variables (host, port, user, password, database, sslmode). */
export function pgEnvOf(url) {
  const u = new URL(url);
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") throw new Error("SUPABASE_DB_URL must be a postgres:// URL");
  const env = { PGHOST: decodeURIComponent(u.hostname), PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres" };
  if (u.port) env.PGPORT = u.port;
  if (u.username) env.PGUSER = decodeURIComponent(u.username);
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get("sslmode");
  env.PGSSLMODE = ssl || "require";
  return env;
}

function viaDb(win, filter, view = "get_found") {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("set SUPABASE_DB_URL for --db");
  const f = `'${JSON.stringify(filter).replace(/'/g, "''")}'::jsonb`;
  const sql = view === "get_found_week" ? `SELECT public.analytics_get_found_week('${win.to}'::timestamptz, ${f})`
    : `SELECT public.analytics_get_found('${win.from}'::timestamptz, '${win.to}'::timestamptz, ${f}, 50)`;
  // Three -c in one session: only the SELECT prints a row (-q -t), on psql 9.6 and later. libpq
  // expands a URL only as a dbname argument, so it is split into the PG* variables here and its
  // password is never on the command line.
  return execFileSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", "BEGIN READ ONLY", "-c", sql, "-c", "ROLLBACK"],
    { encoding: "utf8", env: { ...process.env, ...pgEnvOf(url) } }).trim();
}

async function main(argv) {
  const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
  const tzAt = argv.indexOf("--tz");
  const tz = tzAt >= 0 ? argv[tzAt + 1] : "America/New_York";
  const filter = argv.includes("--all") ? { humans_only: false } : {};
  const jsonAt = argv.indexOf("--json");
  let parts;
  if (jsonAt >= 0) {
    const files = argv.slice(jsonAt + 1).filter((a) => !a.startsWith("--") && a !== tz);
    if (!files.length) throw new Error("--json needs at least the last 7 days' file");
    const [week, prev, month, wow] = files.map((f) => readFileSync(f, "utf8"));
    parts = { week, prev: prev ?? null, month: month ?? null, wow: wow ?? null, wowError: wow ? null : "no fourth file (the get_found_week answer) was given" };
  } else {
    const [w, p, m] = windowsAt(Date.now());
    const get = argv.includes("--db") ? async (x, view) => viaDb(x, filter, view) : (x, view) => viaFunction(x, filter, root, view);
    parts = { week: await get(w), prev: await get(p), month: await get(m) };
    // Round 43: to the same moment as the last 7 days. A server or database without it is said in the report.
    try { parts.wow = await get(w, "get_found_week"); } catch (e) { parts.wow = null; parts.wowError = e instanceof Error ? e.message : String(e); }
  }
  process.stdout.write(formatReport(parts, { tz }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`get-found-weekly-report: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
}
