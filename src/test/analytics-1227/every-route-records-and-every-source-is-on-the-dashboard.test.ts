/**
 * THE COVERAGE AUDIT, HELD BY A TEST.
 *
 * 1. Every route in App.tsx is in ROUTE_EVENTS: what it records beyond what
 *    every page records (session_start, page_view, page_leave, scroll_depth,
 *    every interaction autocapture.ts names, errors, failed calls and web
 *    vitals). A new route fails here until it is placed.
 * 2. The global recorder is mounted once, inside the router, before the routes.
 * 3. Each surface's own events are wired where the audit says they are.
 * 4. Every data source the owner has is read by a dashboard view (SOURCES).
 * 5. The dashboard's own files use design tokens only, and the owner's pages
 *    are never indexed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "../helpers/strip-comments";
import { isOwnerPath } from "@/lib/analytics/core";

const ROOT = resolve(__dirname, "../../..");

// The rules of src/test/design-no-raw-palette.test.ts, applied to this branch's
// files (importing that file would run its whole suite here too).
const COLORS = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "text|bg|border|ring|ring-offset|from|via|to|fill|stroke|outline|divide|placeholder|shadow|decoration|accent|caret";
const RULES: RegExp[] = [
  new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:${COLORS})-\\d{2,3}(?:\\/\\d{1,3})?(?![\\w-])`, "g"),
  new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:white|black)(?:\\/\\d{1,3})?(?![\\w-])`, "g"),
  /\[#[0-9a-fA-F]{3,8}\]|className="[^"]*#[0-9a-fA-F]{3,8}\b/g,
  /(?<![\w-])(?:[a-z-]+:)*text-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g,
  /(?<![\w-])(?:[a-z-]+:)*text-[a-z]+(?:-[a-z]+)*\/\d{1,3}(?![\w-])/g,
  /(?<![\w-])(?!(?:disabled|peer-disabled|data-\[disabled\]|aria-disabled|group-disabled):)(?:[a-z-]+:)*opacity-(?!0(?![\d])|100(?![\d]))\d{1,3}(?![\w-])/g,
];
const violations = (src: string): string[] => RULES.flatMap((re) => [...codeOf(src).matchAll(re)].map((m) => m[0]));
const read = (f: string) => readFileSync(resolve(ROOT, f), "utf8");
const APP = read("src/App.tsx");

const BOARD = "board_search, result_click, apply_click, job_detail_view (invokeJobBoard), impression, hover";
const FIT = "check_fit_scored / check_fit_unscored / _limited / _failed";
const TRACKER = "job_saved, job_unsaved, applied_marked, tracker_stage";
const FUNNEL = "funnel:<test>.<step> mirrors of every track-ab-event call";
const AUTH = "sign_up, sign_in, sign_out, identify";

export const ROUTE_EVENTS: Record<string, string> = {
  "/": `${FUNNEL}; résumé upload: file_chosen (type, size), funnel:conversion_funnel.upload_started/scan_completed`,
  "/auth": `${AUTH}; form_submit (no values), validation_error`,
  "/account": `${TRACKER}; saved_search_created, alert_created; account tools: see the account builder's list`,
  "/agent": "page events; clicks on the apply agent",
  "/shortlist": `${TRACKER}`,
  "/success": `${FUNNEL} (purchase_completed)`,
  "/product-success": `${FUNNEL}`,
  "/payment-failed": `${FUNNEL}`,
  "/terms": "page events",
  "/jobs": `${BOARD}; ${FIT}; ${TRACKER}; saved_search_created, alert_created / alert_not_created`,
  "/jobs/field/:category": BOARD,
  "/jobs/field/:category/:city": BOARD,
  "/jobs/in/:city": BOARD,
  "/jobs/in/:city/:town": BOARD,
  "/jobs/remote/:city": BOARD,
  "/jobs/entry-level/:city": BOARD,
  "/jobs/part-time/:city": BOARD,
  "/jobs/second-chance/:city": BOARD,
  "/jobs/remote": BOARD,
  "/jobs/entry-level": BOARD,
  "/jobs/part-time": BOARD,
  "/jobs/second-chance": BOARD,
  "/jobs/no-degree": BOARD,
  "/jobs/company/:companyToken": BOARD,
  "/jobs/posting/:source/:token/:key": `job page: ${BOARD}; ${FIT}; ${TRACKER}; copy / text_select length`,
  "/jobs/posting/:id": `job page: ${BOARD}; ${FIT}; ${TRACKER}`,
  "/explore": BOARD,
  "/ghost-job-index": "page events",
  "/entry-level-index": "page events",
  "/hiring-trends": "page events",
  "/data-api": "page events; outbound_click to the API docs",
  "/agents": "MCP/agent page: clicks on Add to Claude / ChatGPT, copy of the connector address",
  "/agents/pass": FUNNEL,
  "/oauth/consent": "page events (the agent host's consent screen)",
  "/mcp": "MCP page: clicks, copy of the connector address",
  "/docs": "docs hub: page events and clicks into each doc",
  "/docs/mcp": "MCP server docs: page events, copy-button clicks, in-page section links",
  "/pay-transparency": "page events",
  "/privacy": "page events; consent_granted / consent_denied (Europe only)",
  "/pricing": `pricing: clicks on each plan, ${FUNNEL} (product_clicked, checkout_started)`,
  "/methodology": "page events",
  "/about": "page events",
  "/v1": "page events",
  "/companies": BOARD,
  "/companies/:letter": "page events; clicks into each company page",
  "/affiliates": "page events",
  "/market-pulse/confirm": "page events",
  "/fix-plan/confirm": "page events",
  "/email/unsubscribe": "page events; form_submit",
  "/job-alerts": "alert_created / alert_not_created; form_submit (search fields only)",
  "/post-a-job": "page events (self-posting's explainer; shows posting opens soon while SELF_POST_OPEN is false)",
  "/employer": "page events (the poster's dashboard; signed in, noindex)",
  "/employer/post": "page events (the post editor; signed in, noindex)",
  "/job-board-widget": "page events; copy of the embed code",
  "/embed/jobs": BOARD,
  "/alerts/confirm": "page events",
  "/r/:code": "page events (a referral landing; the referral itself in ab_test_events)",
  "/dev/checkout-test": "page events",
  "/analytics": "NOT RECORDED: the owner's",
  "/errors": "NOT RECORDED: the owner's",
  "/admin/claims": "NOT RECORDED: the owner's",
  "/admin/self-posts": "NOT RECORDED: the owner's",
  "/admin/analytics": "NOT RECORDED: the owner's",
  "/health-check": "NOT RECORDED: the owner's",
  "/scan-metrics": "NOT RECORDED: the owner's",
  "/trust": "page events",
  "/builder": "builder: clicks, field_change (names only), download",
  "/changelog": "page events",
  "/freelance-boost": "page events",
  "/industries": "page events",
  "/industries/:slug": "page events",
  "/ats/:vendor": "page events",
  "/vs/:slug": "page events",
  "/es/industrias/:slug": "page events",
  "/roles/:slug": "page events",
  "/cv-standards": "page events",
  "/cv-standards/:country": "page events",
  "/es/normas-cv/:country": "page events",
  "/fr/normes-cv/:country": "page events",
  "/de/lebenslauf-standards/:country": "page events",
  "/pt/padroes-cv/:country": "page events",
  "/nl/cv-normen/:country": "page events",
  "/guides": "page events",
  "/guides/:slug": "page events",
  "/research/ats-score-benchmarks": "page events",
  "/resume-checker": `${FUNNEL}; file_chosen`,
  "/ats-resume-test": `${FUNNEL}; file_chosen`,
  "/resume-score": `${FUNNEL}; file_chosen`,
  "/es/revisar-curriculum": `${FUNNEL}; file_chosen`,
  "*": "page events (the not-found page)",
};

/** Every source the owner has, and the dashboard view that shows it. */
export const SOURCES: Array<{ source: string; view: string; key: string }> = [
  { source: "analytics_events (this branch)", view: "every view", key: "overview" },
  { source: "ab_test_events (the /analytics funnel)", view: "Overview, Classic", key: "ab_events" },
  { source: "job_board_search_events", view: "Searches, Jobs demand, Agents", key: "zero_terms" },
  { source: "job_board_search_clicks", view: "Jobs demand", key: "board_clicks" },
  { source: "job_board_search_misses", view: "Jobs demand", key: "board_misses" },
  { source: "mcp_calls_daily", view: "Agents & API, Overview", key: "mcp_daily" },
  { source: "api_usage + api_keys", view: "Agents & API", key: "key_prefix" },
  { source: "checkout_starts", view: "Overview", key: "checkout_starts" },
  { source: "auth.users", view: "Overview, Members", key: "sign_ups" },
  { source: "user_applications", view: "Overview", key: "tracker" },
  { source: "user_job_searches", view: "Overview", key: "saved_searches" },
  { source: "job_alerts", view: "Overview", key: "email_alerts" },
  { source: "error_telemetry", view: "Errors & speed", key: "server_errors" },
  { source: "scan_metrics", view: "Overview", key: "scans" },
];

describe("1. every route is placed", () => {
  const routes = [...APP.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]);
  it("App.tsx has routes and each one is in ROUTE_EVENTS", () => {
    expect(routes.length).toBeGreaterThan(50);
    const missing = [...new Set(routes)].filter((r) => !(r in ROUTE_EVENTS));
    expect(missing, "routes with no line in ROUTE_EVENTS").toEqual([]);
  });
  it("the owner's routes record nothing, every other route does", () => {
    for (const r of Object.keys(ROUTE_EVENTS)) {
      const path = r.replace(/:[a-zA-Z]+/g, "x").replace("*", "/nope");
      expect(isOwnerPath(path), r).toBe(ROUTE_EVENTS[r].startsWith("NOT RECORDED"));
    }
  });
});

describe("2. one recorder for every page", () => {
  it("AnalyticsRoot is mounted once, inside the router and before the routes", () => {
    expect(APP.match(/<AnalyticsRoot \/>/g)).toHaveLength(1);
    const at = APP.indexOf("<AnalyticsRoot />");
    expect(at).toBeGreaterThan(APP.indexOf("<BrowserRouter"));
    expect(at).toBeLessThan(APP.indexOf("<Routes>"));
  });
});

describe("3. each surface is wired", () => {
  const wired: Array<[string, RegExp]> = [
    ["src/lib/invoke-job-board.ts", /observeBoardCall\(/],
    ["src/lib/analytics/board.ts", /track\("board_search"/],
    ["src/components/jobs/fit/fit-check.ts", /check_fit_/],
    ["src/lib/account-job-actions.ts", /"applied_marked" : "job_saved"/],
    ["src/lib/account-job-actions.ts", /track\("tracker_stage"/],
    ["src/lib/account-job-actions.ts", /saved_search_created/],
    ["src/lib/analytics/identity.ts", /"sign_up" : "sign_in"/],
    ["src/lib/track-transport.ts", /mirrorToAnalytics\(body\)/],
    ["src/lib/analytics/pages.ts", /"page_view"/],
    ["src/lib/analytics/health.ts", /"web_vital"/],
    ["src/lib/analytics/autocapture.ts", /"impression"/],
  ];
  for (const [file, re] of wired) it(`${file} ${re}`, () => expect(read(file)).toMatch(re));
});

describe("4. every source is on the dashboard", () => {
  const ui = read("src/pages/admin/analytics/sections.tsx") + read("src/pages/admin/analytics/insights.ts");
  const sql = read("supabase/migrations/20261227100000_every_touch_the_site_records_is_one_row_only_the_owner_reads.sql");
  for (const s of SOURCES) {
    it(`${s.source} → ${s.view}`, () => {
      const table = s.source.split(" ")[0].replace("auth.users", "auth.users");
      if (!table.startsWith("analytics_events")) expect(sql).toContain(table.includes("+") ? "api_usage" : table);
      expect(ui).toContain(s.key);
    });
  }
});

describe("5. tokens only, never indexed", () => {
  const files = [
    "src/pages/admin/UserAnalytics.tsx", "src/pages/admin/OwnerOnly.tsx", "src/pages/admin/analytics/ui.tsx",
    "src/pages/admin/analytics/sections.tsx", "src/components/ConsentBanner.tsx",
  ];
  for (const f of files) it(`${f} has no raw palette`, () => expect(violations(read(f))).toEqual([]));

  it("every owner route renders inside OwnerOnly (noindex) and robots.txt disallows each", () => {
    const robots = read("public/robots.txt");
    for (const r of ["/analytics", "/errors", "/admin/claims", "/admin/self-posts", "/admin/analytics", "/health-check", "/scan-metrics"]) {
      expect(APP).toMatch(new RegExp(`<Route path="${r}" element=\\{<ForceDark><OwnerOnly>`));
      expect(robots.includes(`Disallow: ${r}`) || (r.startsWith("/admin/") && robots.includes("Disallow: /admin/")), r).toBe(true);
    }
    expect(read("src/pages/admin/OwnerOnly.tsx")).toMatch(/content="noindex,nofollow"/);
    expect(read("public/sitemap.xml")).not.toMatch(/resumebooster\.work\/(admin|analytics|errors|health-check|scan-metrics)</);
  });
});
