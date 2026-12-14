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
 * Pure: no React, no I/O. public/embed.js cannot import it, so the attribute
 * names it reads are pinned against WIDGET_ATTRS by the widget's test.
 */
import { BOARD_CATEGORY_SLUGS, type BoardCategorySlug } from "@/lib/job-board-categories";
import { HOME_BOARD_FRESH_WINDOW_DAYS, homePostingPath } from "@/lib/home/posting-href";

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
}

export const DEFAULT_WIDGET: WidgetConfig = {
  field: null, q: "", location: "", remote: false, limit: WIDGET_LIMIT_DEFAULT, theme: "light", title: "",
};

/** The data- attribute (and address parameter) each setting travels under. */
export const WIDGET_ATTRS = ["field", "q", "location", "remote", "limit", "theme", "title", "lang"] as const;

const cleanText = (v: unknown): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX) : "";

const isField = (v: string): v is BoardCategorySlug => (WIDGET_FIELDS as readonly string[]).includes(v);

/** A board size from anything: a whole number inside the bounds, else the default. */
export function clampLimit(v: unknown): number {
  const n = typeof v === "number" ? v : Number.parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return WIDGET_LIMIT_DEFAULT;
  return Math.min(WIDGET_LIMIT_MAX, Math.max(WIDGET_LIMIT_MIN, Math.round(n)));
}

/** The settings an embed address carries. Anything unknown or malformed falls back to the default. */
export function parseWidgetParams(sp: URLSearchParams): WidgetConfig & { host: string; lang: string } {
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
  return body;
}

/** utm tags on every link out of a widget: the host site is the source. */
function tagged(path: string, host: string): string {
  const url = new URL(path, WIDGET_ORIGIN);
  url.searchParams.set("utm_source", host || "widget");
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
  return tagged(`/jobs${qs ? `?${qs}` : ""}`, host);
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
  return tagged(`/job-alerts${qs ? `?${qs}` : ""}`, host);
}

/** A row's link: the posting's own page here, else the board opened on it. */
export function widgetPostingHref(id: string, host: string): string {
  return tagged(homePostingPath(id) ?? `/jobs?job=${encodeURIComponent(id)}`, host);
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
 * The code a site owner pastes. One div per board; the script line is needed
 * once per page however many boards it carries. `linkText` is what a reader
 * without scripts sees, a link to the same search here.
 */
export function widgetSnippet(c: WidgetConfig, linkText: string, withScript = true): string {
  const attrs = [`class="${WIDGET_CLASS}"`];
  for (const [k, v] of widgetParams(c)) attrs.push(`data-${k}="${attr(v)}"`);
  const div = `<div ${attrs.join(" ")}>\n  <a href="${attr(widgetBoardHref(c, ""))}">${attr(linkText)}</a>\n</div>`;
  return withScript ? `${div}\n${widgetScriptTag()}` : div;
}

/** The one script line a page needs, however many boards it carries. */
export function widgetScriptTag(): string {
  return `<script src="${WIDGET_ORIGIN}${EMBED_SCRIPT_PATH}" async></script>`;
}
