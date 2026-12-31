/**
 * OUR JOB BOARD ON SOMEONE ELSE'S SITE (owner, 2026-12-13: "make it super easy
 * for people to post a widget on their site to our job board ... a general job
 * board and a job board per specialty as well").
 *
 * A site owner pastes two lines: a <div class="resumebooster-jobs"> carrying
 * the board's settings as data- attributes, and public/embed.js. The script
 * turns each such div into an iframe of /embed/jobs (src/pages/EmbedJobs.tsx)
 * that sizes itself to its rows, so one page can carry a general board and a
 * board per specialty side by side, each its own div. The div's own link is
 * what a reader without scripts sees, and it points at the same search here.
 *
 * Everything the three places agree on lives in this file: the settings and
 * how they are read from an address (never trusted: clamped and checked), the
 * board query they ask, the links a row and the "see all" line open (tagged
 * utm_medium=widget with the host site, so the funnel can tell a widget visit
 * from any other), and the code the builder page (/job-board-widget) prints.
 *
 * A board may also be limited to a named employer list held in our code
 * (src/lib/second-chance-list.ts), by id only: data-list="scbc". A host page
 * can never add employers or labels, and a list id we do not hold fails
 * closed: no rows, never the general board. Such a board, or one given an opaque
 * data-source tag, tags its links with that tag instead of the host's name:
 * a visit tagged with a second-chance site's name would say something
 * sensitive about the person who made it (2026-12-28).
 *
 * Pure: no React, no I/O. public/embed.js cannot import it, so the attribute
 * names it reads are pinned against WIDGET_ATTRS by the widget's test.
 */
import { BOARD_CATEGORY_SLUGS, type BoardCategorySlug } from "@/lib/job-board-categories";
import { HOME_BOARD_FRESH_WINDOW_DAYS, homePostingPath } from "@/lib/home/posting-href";
import { SCBC_LIST, employerList, listCountries, listTokens, type EmployerList } from "@/lib/second-chance-list";

/** Where the widget's pages are served from: the address a pasted snippet names. */
export const WIDGET_ORIGIN = "https://resumebooster.work";
export const EMBED_PATH = "/embed/jobs";
export const EMBED_SCRIPT_PATH = "/embed.js";
/** The class the script looks for. */
export const WIDGET_CLASS = "resumebooster-jobs";
/** The message an embedded board sends its host page with its height. */
export const WIDGET_HEIGHT_MESSAGE = "resumebooster-jobs:height";

/** Every specialty a board can be limited to: the board's own fields. */
export const WIDGET_FIELDS: readonly BoardCategorySlug[] = BOARD_CATEGORY_SLUGS;
export const WIDGET_LIMIT_MIN = 3;
export const WIDGET_LIMIT_MAX = 25;
export const WIDGET_LIMIT_DEFAULT = 10;
const TEXT_MAX = 80;
/**
 * How many rows a list board asks for at a time: more than it shows, so it can
 * take turns between employers (interleaveByEmployer) instead of showing one
 * employer's newest twenty. Inside the 60 the job board serves anyone without
 * a secret (job-board/anon-budget.ts pageCeiling).
 */
export const WIDGET_LIST_PAGE = 50;
/** How far a list board pages within itself ("Show more"), then says it has shown the newest this many. */
export const WIDGET_LIST_ROWS_MAX = 100;

export type WidgetTheme = "light" | "dark";

export interface WidgetConfig {
  /** One of the board's fields, or null for the general board. */
  field: BoardCategorySlug | null;
  /** Role words, e.g. "registered nurse". Empty: every role in the field. */
  q: string;
  /** A place as people type it, e.g. "Austin, TX". Empty: anywhere. */
  location: string;
  remote: boolean;
  limit: number;
  theme: WidgetTheme;
  /** A heading the site owner chose; empty prints the default. */
  title: string;
  /** A named employer list's id (src/lib/second-chance-list.ts), or null for every employer. */
  list: string | null;
  /** An opaque tag for the links' utm_source ([a-z0-9-], at most 32); empty: the list's tag, else the host. */
  source: string;
}

export const DEFAULT_WIDGET: WidgetConfig = {
  field: null, q: "", location: "", remote: false, limit: WIDGET_LIMIT_DEFAULT, theme: "light", title: "", list: null, source: "",
};

/** The data- attribute (and address parameter) each setting travels under. */
export const WIDGET_ATTRS = ["field", "q", "location", "remote", "limit", "theme", "title", "lang", "list", "source"] as const;

/** The shape an opaque source tag must have; anything else is dropped. */
const SOURCE_SHAPE = /^[a-z0-9-]{1,32}$/;
const cleanSource = (v: unknown): string => {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return SOURCE_SHAPE.test(s) ? s : "";
};
const cleanList = (v: unknown): string | null => employerList(typeof v === "string" ? v.trim().toLowerCase() : v)?.id ?? null;

/** The named employer list a board is limited to, or null. */
export function widgetList(c: Pick<WidgetConfig, "list">): EmployerList | null {
  return employerList(c.list);
}

/**
 * The utm_source a board's links carry: the owner's opaque tag, else its
 * list's own tag, else the host site's name. A board on a list never names
 * its host.
 */
export function widgetUtmSource(c: Pick<WidgetConfig, "list" | "source">, host: string): string {
  const source = cleanSource(c.source);
  if (source) return source;
  const list = widgetList(c);
  if (list) return list.utmSource;
  return host || "widget";
}

const cleanText = (v: unknown): string =>
  // eslint-disable-next-line no-control-regex -- the control characters an address can carry are what this removes
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX) : "";

const isField = (v: string): v is BoardCategorySlug => (WIDGET_FIELDS as readonly string[]).includes(v);

/** A board size from anything: a whole number inside the bounds, else the default. */
export function clampLimit(v: unknown): number {
  const n = typeof v === "number" ? v : Number.parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return WIDGET_LIMIT_DEFAULT;
  return Math.min(WIDGET_LIMIT_MAX, Math.max(WIDGET_LIMIT_MIN, Math.round(n)));
}

/** The settings an embed address carries. Anything unknown or malformed falls back to the default. */
export function parseWidgetParams(sp: URLSearchParams): WidgetConfig & { host: string; lang: string; listUnknown: boolean } {
  const listRaw = cleanText(sp.get("list"));
  const list = cleanList(listRaw);
  const field = cleanText(sp.get("field")).toLowerCase();
  const host = cleanText(sp.get("host")).toLowerCase();
  const lang = cleanText(sp.get("lang")).toLowerCase();
  return {
    field: isField(field) ? field : null,
    q: cleanText(sp.get("q")),
    location: cleanText(sp.get("location")),
    remote: ["1", "true", "yes"].includes(String(sp.get("remote") ?? "").toLowerCase()),
    limit: clampLimit(sp.get("limit")),
    theme: sp.get("theme") === "dark" ? "dark" : "light",
    title: cleanText(sp.get("title")),
    list,
    // A list was asked for and is not one we hold (or was left empty or blank): the board fails closed,
    // it never widens to every employer.
    listUnknown: sp.has("list") && !list,
    source: cleanSource(sp.get("source")),
    // A hostname only (letters, digits, dots, dashes): it names the site in a link's utm_source, nothing else.
    host: /^[a-z0-9.-]{1,253}$/.test(host) ? host : "",
    lang: /^[a-z]{2}(-[a-z]{2})?$/.test(lang) ? lang : "",
  };
}

/** The settings as address parameters, defaults left out. */
export function widgetParams(c: WidgetConfig): URLSearchParams {
  const sp = new URLSearchParams();
  if (c.field) sp.set("field", c.field);
  if (c.q.trim()) sp.set("q", cleanText(c.q));
  if (c.location.trim()) sp.set("location", cleanText(c.location));
  if (c.remote) sp.set("remote", "1");
  const limit = clampLimit(c.limit);
  if (limit !== WIDGET_LIMIT_DEFAULT) sp.set("limit", String(limit));
  if (c.theme === "dark") sp.set("theme", "dark");
  if (c.title.trim()) sp.set("title", cleanText(c.title));
  const list = cleanList(c.list);
  if (list) sp.set("list", list);
  const source = cleanSource(c.source);
  if (source) sp.set("source", source);
  return sp;
}

/**
 * The job-board list call a widget makes: newest first, from the last 30 days,
 * no staffing agencies (as the homepage's list, src/lib/home/rows.ts).
 */
export function widgetListBody(c: WidgetConfig): Record<string, unknown> {
  const body: Record<string, unknown> = {
    action: "list",
    sort: "newest",
    maxAgeDays: HOME_BOARD_FRESH_WINDOW_DAYS,
    excludeAgencies: true,
    limit: clampLimit(c.limit),
    offset: 0,
    includeFacets: false,
  };
  if (c.q.trim()) body.q = cleanText(c.q);
  if (c.location.trim()) body.location = cleanText(c.location);
  if (c.field) body.category = c.field;
  if (c.remote) body.workMode = "remote";
  // A list asks for its employers' boards only, in the list's country; field, words, place and remote
  // still narrow it. It asks for a wider page than it shows, so it can take turns between employers.
  const list = widgetList(c);
  if (list) {
    body.companies = listTokens(list);
    body.country = listCountries(list).join(",");
    body.limit = WIDGET_LIST_PAGE;
  }
  return body;
}

/**
 * What the owner's analytics record of a widget's board call: the body sent,
 * except that a board on a named list records the list's id (list: "scbc")
 * in place of its employers' board tokens. The event is kept, and still says
 * what was asked (words, place, field, the list); it just does not carry the
 * list's whole membership on every search.
 */
export function widgetObservedBody(c: WidgetConfig, body: Record<string, unknown>): Record<string, unknown> {
  const list = widgetList(c);
  if (!list) return body;
  const rest: Record<string, unknown> = { ...body };
  delete rest.companies;
  return { ...rest, list: list.id };
}

/** The tallest a framed board may grow (public/embed.js MAX_HEIGHT): a list board's hundred rows on a phone are about 11,500 px. */
export const WIDGET_MAX_HEIGHT = 20000;

/** How long the framed board waits for the board's answer before it says it could not load. */
export const WIDGET_BOARD_TIMEOUT_MS = 15000;

/** The employer a row belongs to, for taking turns: its board token, else its company name. */
export function rowEmployerKey(r: { token?: unknown; company?: unknown }): string {
  if (typeof r.token === "string" && r.token) return `t:${r.token}`;
  if (typeof r.company === "string" && r.company.trim()) return `c:${r.company.trim().toLowerCase()}`;
  return "";
}

/**
 * Rows in turns by employer: each employer's first row, then each one's second,
 * and so on, every employer in the order it first appears and its own rows in
 * the order given (newest first). One employer posting forty jobs in a day
 * cannot fill the whole board.
 */
export function interleaveByEmployer<T extends { token?: unknown; company?: unknown }>(rows: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  rows.forEach((r, i) => {
    const k = rowEmployerKey(r) || `row:${i}`;
    const g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  });
  const lanes = [...groups.values()];
  const out: T[] = [];
  for (let i = 0; out.length < rows.length; i++) for (const g of lanes) if (i < g.length) out.push(g[i]);
  return out;
}

/** utm tags on every link out of a widget: `source` is what widgetUtmSource chose (the host site, or an opaque tag). */
function tagged(path: string, source: string): string {
  const url = new URL(path, WIDGET_ORIGIN);
  url.searchParams.set("utm_source", source || "widget");
  url.searchParams.set("utm_medium", "widget");
  url.searchParams.set("utm_campaign", "job_board_widget");
  return url.toString();
}

/** The board's own page for the same search (the widget's "see all" line, and the no-script link). */
export function widgetBoardHref(c: WidgetConfig, host: string): string {
  const sp = new URLSearchParams();
  if (c.q.trim()) sp.set("q", cleanText(c.q));
  if (c.location.trim()) sp.set("location", cleanText(c.location));
  if (c.field) sp.set("category", c.field);
  if (c.remote) sp.set("mode", "remote");
  const qs = sp.toString();
  return tagged(`/jobs${qs ? `?${qs}` : ""}`, widgetUtmSource(c, host));
}

/**
 * The widget's "get these jobs by email" line: the job alerts page with the
 * board's own search already filled in (JobAlertsPage reads the same names),
 * so a reader on the host site leaves only an address.
 */
export function widgetAlertsHref(c: WidgetConfig, host: string): string {
  const sp = new URLSearchParams();
  if (c.q.trim()) sp.set("q", cleanText(c.q));
  if (c.location.trim()) sp.set("location", cleanText(c.location));
  if (c.field) sp.set("field", c.field);
  if (c.remote) sp.set("remote", "1");
  const qs = sp.toString();
  return tagged(`/job-alerts${qs ? `?${qs}` : ""}`, widgetUtmSource(c, host));
}

/** A row's link: the posting's own page here, else the board opened on it. `source` is widgetUtmSource's answer. */
export function widgetPostingHref(id: string, source: string): string {
  return tagged(homePostingPath(id) ?? `/jobs?job=${encodeURIComponent(id)}`, source);
}

/** The "job board by Resume Booster" link, tagged as every other link out. */
export function widgetPoweredByHref(source: string): string {
  const url = new URL("/job-board-widget", WIDGET_ORIGIN);
  url.searchParams.set("utm_source", source || "widget");
  url.searchParams.set("utm_medium", "widget");
  url.searchParams.set("utm_campaign", "powered_by");
  return url.toString();
}

/** The iframe address embed.js builds for one div. */
export function widgetEmbedSrc(c: WidgetConfig, host: string, lang = ""): string {
  const sp = widgetParams(c);
  if (host) sp.set("host", host);
  if (lang) sp.set("lang", lang);
  const qs = sp.toString();
  return `${WIDGET_ORIGIN}${EMBED_PATH}${qs ? `?${qs}` : ""}`;
}

const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * THE CREDIT LINE (get-found round 26, 2026-12-31). The board itself is a
 * frame, so nothing in it is a link on the host's page. The code a site owner
 * copies therefore ends with one plain, visible line on their own page:
 * "Jobs from Resume Booster", the brand name linking to the job board the
 * jobs came from. It is held to Google's link-spam policy
 * (developers.google.com/search/docs/essentials/spam-policies), which names
 * "keyword-rich, hidden, or low-quality links embedded in widgets" and
 * "widely distributed links in the footers or templates of various sites":
 *   - the words are the brand, never keywords, and the same on every board;
 *   - it is visible text in the host's own markup (outside the board's div,
 *     so no version of embed.js ever hides it; a credit moved inside the div
 *     is marked data-rb-credit and embed.js leaves it in view);
 *   - it carries rel="nofollow": one line copied onto many sites is a
 *     credit, not an editorial vote, so it asks for no ranking credit. It is
 *     still a normal <a> people click and crawlers can find;
 *   - it is the site owner's to keep or delete: the board works without it;
 *   - its link carries a campaign tag (round 28, widgetCreditHref) and never
 *     the host's name.
 * A board on a named list (or with its own source tag) is quiet: its credit
 * also carries noreferrer, so a click from, say, a re-entry organisation's
 * page tells our visit record nothing about where the person came from.
 */
export const WIDGET_CREDIT_CLASS = "resumebooster-credit";
export const WIDGET_BRAND = "Resume Booster";
/** The page the credit points at: the job board every widget's jobs come from (its link adds the tags of widgetCreditHref). */
export const WIDGET_CREDIT_HREF = `${WIDGET_ORIGIN}/jobs`;

/**
 * A SECOND-CHANCE BOARD'S CREDIT (get-found round 27). The page a second-chance
 * board's jobs come from is the second-chance hub (get-found round 6,
 * /jobs/second-chance, src/data/demand-hubs.ts): the same list, with its basis.
 * That page exists only once src/App.tsx routes it. Until then the credit
 * points at /jobs, as every other board's does, so no pasted code ever links a
 * page that is not there. SECOND_CHANCE_HUB_ROUTED is flipped to true in the
 * same change that routes the hub: src/test/a-partner-copies-a-city-board-the-
 * board-really-filters.test.tsx fails while the flag and the route disagree.
 */
export const SECOND_CHANCE_HUB_PATH = "/jobs/second-chance";
export const SECOND_CHANCE_HUB_ROUTED = true;
/** The list whose own page the hub is. */
const SECOND_CHANCE_HUB_LIST = SCBC_LIST.id;

/** The page a board's credit points at: the second-chance hub for a second-chance board once it is routed, else the job board. */
export function widgetCreditTarget(c: Pick<WidgetConfig, "list">, hubRouted: boolean = SECOND_CHANCE_HUB_ROUTED): string {
  return hubRouted && cleanList(c.list) === SECOND_CHANCE_HUB_LIST ? `${WIDGET_ORIGIN}${SECOND_CHANCE_HUB_PATH}` : WIDGET_CREDIT_HREF;
}

/**
 * THE CREDIT'S CAMPAIGN TAG (get-found round 28; owner 2026-12-31: "Carry a
 * campaign tag"). The credit's link carries utm tags so every click on it is
 * counted apart from the board's own links:
 *   utm_source   what the board's other links carry when the page is unknown
 *                (widgetUtmSource with no host): the owner's opaque tag, else
 *                the list's tag (partner-sc), else "widget". NEVER the host:
 *                the code is copied before any page exists, and a
 *                second-chance page must never be named.
 *   utm_medium   widget, as every link out of a widget, so the dashboard's
 *                "Partner sites (job widget links)" group
 *                (analytics_referrer_group, utm_medium = widget) holds it.
 *   utm_campaign credit (the board's links say job_board_widget, the frame's
 *                own line powered_by), so a credit click is told apart.
 * The rel is unchanged (nofollow; noreferrer too on a quiet board).
 */
export const WIDGET_CREDIT_CAMPAIGN = "credit";
/** utm_content the builder page's own preview of the credit adds, so a click on our own page is not counted as a partner's. */
export const WIDGET_CREDIT_PREVIEW_CONTENT = "builder_preview";

/** Where a board's credit links: its page (widgetCreditTarget), tagged as above. */
export function widgetCreditHref(c: Pick<WidgetConfig, "list"> & Partial<Pick<WidgetConfig, "source">>, hubRouted: boolean = SECOND_CHANCE_HUB_ROUTED): string {
  const url = new URL(widgetCreditTarget(c, hubRouted));
  url.searchParams.set("utm_source", widgetUtmSource({ list: c.list, source: c.source ?? "" }, ""));
  url.searchParams.set("utm_medium", "widget");
  url.searchParams.set("utm_campaign", WIDGET_CREDIT_CAMPAIGN);
  return url.toString();
}

/** The credit's link as the builder page previews it: the same address plus utm_content=builder_preview. */
export function widgetCreditPreviewHref(c: Pick<WidgetConfig, "list"> & Partial<Pick<WidgetConfig, "source">>): string {
  const url = new URL(widgetCreditHref(c));
  url.searchParams.set("utm_content", WIDGET_CREDIT_PREVIEW_CONTENT);
  return url.toString();
}
export const WIDGET_CREDIT_DEFAULT = `Jobs from ${WIDGET_BRAND}`;

/** A board that never names its host: on a named list (even an empty one) or with its own source tag. */
export function widgetIsQuiet(c: Pick<WidgetConfig, "list" | "source">): boolean {
  return !!c.list || !!cleanSource(c.source);
}

/** The rel a credit carries: nofollow always; noreferrer too on a quiet board. */
export function widgetCreditRel(c: Pick<WidgetConfig, "list" | "source">): string {
  return widgetIsQuiet(c) ? "nofollow noreferrer" : "nofollow";
}

/**
 * The credit line. `text` is the builder's words for it in the reader's
 * language and must hold the brand once ("Jobs from Resume Booster"); only
 * the brand is the link. Text without the brand, or with it twice, falls back
 * to the English (widgetCreditWords: the builder's preview uses the same words).
 */
export function widgetCreditWords(text: string): string {
  const at = text.indexOf(WIDGET_BRAND);
  return at < 0 || text.indexOf(WIDGET_BRAND, at + 1) >= 0 ? WIDGET_CREDIT_DEFAULT : text;
}

export function widgetCredit(c: Pick<WidgetConfig, "list" | "source">, text = WIDGET_CREDIT_DEFAULT): string {
  const words = widgetCreditWords(text);
  const i = words.indexOf(WIDGET_BRAND);
  const link = `<a href="${attr(widgetCreditHref(c))}" rel="${widgetCreditRel(c)}">${attr(WIDGET_BRAND)}</a>`;
  return `<p class="${WIDGET_CREDIT_CLASS}" data-rb-credit="">${attr(words.slice(0, i))}${link}${attr(words.slice(i + WIDGET_BRAND.length))}</p>`;
}

/**
 * The code a site owner pastes. One div per board; the script line is needed
 * once per page however many boards it carries. `linkText` is what a reader
 * without scripts sees, a link to the same search here. Whole code (with the
 * script) carries the credit line once, between the board and the script.
 * The fallback link carries the same rel as the credit (see above).
 */
export function widgetSnippet(c: WidgetConfig, linkText: string, withScript = true, creditText = WIDGET_CREDIT_DEFAULT): string {
  const attrs = [`class="${WIDGET_CLASS}"`];
  for (const [k, v] of widgetParams(c)) attrs.push(`data-${k}="${attr(v)}"`);
  // The div's own link is what a reader without scripts sees; embed.js hides it once the board has drawn, so
  // it asks for no ranking credit either (nofollow), and on a quiet board sends no referrer.
  const div = `<div ${attrs.join(" ")}>\n  <a href="${attr(widgetBoardHref(c, ""))}" rel="${widgetCreditRel(c)}">${attr(linkText)}</a>\n</div>`;
  return withScript ? `${div}\n${widgetCredit(c, creditText)}\n${widgetScriptTag()}` : div;
}

/**
 * The one script line a page needs, however many boards it carries. It sends
 * no referrer (round 26 review): otherwise every page carrying a second-chance
 * board would name itself in its request for the script. A general board still
 * says its host in the frame's address, as it always has.
 */
export function widgetScriptTag(): string {
  return `<script src="${WIDGET_ORIGIN}${EMBED_SCRIPT_PATH}" async referrerpolicy="no-referrer"></script>`;
}
