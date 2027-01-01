/**
 * make_job_board_widget (lane plg/1214-alerts-widget-easy, owner 2026-12-14:
 * "think of what new tools we can add to the mcp ... people can install job
 * boards ... super easy"). A person in Claude or ChatGPT says "put a nurse job
 * board on my clinic's website" and gets the code to paste, a link that shows
 * the board, and the builder page, without leaving the chat.
 *
 * PURE: no I/O, nothing stored, so it answers with no key and spends no
 * lookup. A function deploys from its own folder and _shared only, so this
 * holds its own copy of what src/lib/job-widget.ts prints (widgetSnippet,
 * widgetEmbedSrc, the builder's "{{field}} jobs on Resume Booster" link text);
 * src/test/an-agent-can-hand-a-site-owner-our-job-board.test.ts holds the two
 * byte-equal for the same settings, and the field list equal to the board's.
 */

export const WIDGET_ORIGIN = "https://resumebooster.work";
export const WIDGET_BUILDER_URL = `${WIDGET_ORIGIN}/job-board-widget`;
const EMBED_PATH = "/embed/jobs";
const WIDGET_CLASS = "resumebooster-jobs";
const LIMIT_MIN = 3;
const LIMIT_MAX = 25;
const LIMIT_DEFAULT = 10;
const TEXT_MAX = 80;
/** At most this many boards in one answer: one per field asked for. */
export const WIDGET_MAX_BOARDS = 6;

/** The board's fields and their English names (src/lib/board-category-labels.ts). */
export const WIDGET_FIELD_NAMES: Readonly<Record<string, string>> = {
  engineering: "Engineering & IT",
  data_ai: "Data & AI",
  design: "Design",
  product: "Product",
  marketing: "Marketing & Comms",
  sales: "Sales & Partnerships",
  customer: "Customer Service & Support",
  finance: "Finance & Accounting",
  legal: "Legal & Compliance",
  people_hr: "HR & Recruiting",
  operations: "Operations & Logistics",
  healthcare: "Healthcare & Clinical",
  science: "Science & Research",
  education: "Education",
  hospitality_retail: "Hospitality & Retail",
  security: "Security & Cybersecurity",
  admin: "Administrative",
};
export const WIDGET_FIELD_SLUGS = Object.keys(WIDGET_FIELD_NAMES);

/** What one board shows (src/lib/job-widget.ts WidgetConfig). */
export interface WidgetBoard {
  field: string | null;
  q: string;
  location: string;
  remote: boolean;
  limit: number;
  theme: "light" | "dark";
  title: string;
}

const cleanText = (v: unknown): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX) : "";

function clampLimit(v: unknown): number {
  const n = typeof v === "number" ? v : Number.parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return LIMIT_DEFAULT;
  return Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, Math.round(n)));
}

const isTrue = (v: unknown): boolean => v === true || v === 1 || (typeof v === "string" && /^(true|yes|1)$/i.test(v.trim()));

/** A field as a person or a model writes it: the slug, its name, or a near word ("nursing" is not one). */
export function readField(v: string): string | null {
  const s = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return null;
  if (WIDGET_FIELD_NAMES[s]) return s;
  const byName = Object.entries(WIDGET_FIELD_NAMES).find(([, name]) => name.toLowerCase() === v.trim().toLowerCase());
  if (byName) return byName[0];
  const alias: Record<string, string> = {
    tech: "engineering", it: "engineering", software: "engineering", data: "data_ai", ai: "data_ai",
    health: "healthcare", medical: "healthcare", clinical: "healthcare", hr: "people_hr", recruiting: "people_hr",
    customer_service: "customer", support: "customer", retail: "hospitality_retail", hospitality: "hospitality_retail",
    cybersecurity: "security", administrative: "admin", logistics: "operations", research: "science",
  };
  return alias[s] ?? null;
}

export type WidgetReading =
  | { ok: true; boards: WidgetBoard[] }
  | { ok: false; message: string; fix: string };

/** The arguments, judged. Every refusal names its fix. */
export function readWidgetArgs(args: Record<string, unknown>): WidgetReading {
  const raw = Array.isArray(args.fields) ? args.fields.map(String) : typeof args.fields === "string" ? args.fields.split(",") : [];
  if (typeof args.field === "string" && args.field.trim()) raw.unshift(...args.field.split(","));
  const wanted = raw.map((s) => s.trim()).filter(Boolean);
  const fields: string[] = [];
  for (const w of wanted) {
    const f = readField(w);
    if (!f) {
      return {
        ok: false,
        message: `"${cleanText(w)}" is not one of the board's fields.`,
        fix: `Use one of: ${WIDGET_FIELD_SLUGS.join(", ")}. For a role inside a field (e.g. nurses), send query instead.`,
      };
    }
    if (!fields.includes(f)) fields.push(f);
  }
  if (fields.length > WIDGET_MAX_BOARDS) {
    return { ok: false, message: `${fields.length} fields asked for; one answer holds at most ${WIDGET_MAX_BOARDS} boards.`, fix: `Ask for ${WIDGET_MAX_BOARDS} fields or fewer, or call again for the rest (the script line is needed once per page).` };
  }
  const base: WidgetBoard = {
    field: null,
    q: cleanText(args.query),
    location: cleanText(args.location),
    remote: isTrue(args.remote),
    limit: clampLimit(args.limit),
    theme: args.theme === "dark" ? "dark" : "light",
    title: cleanText(args.title),
  };
  const boards = fields.length ? fields.map((f) => ({ ...base, field: f })) : [base];
  return { ok: true, boards };
}

/** The settings as address parameters, defaults left out (widgetParams). */
export function boardParams(c: WidgetBoard): URLSearchParams {
  const sp = new URLSearchParams();
  if (c.field) sp.set("field", c.field);
  if (c.q.trim()) sp.set("q", cleanText(c.q));
  if (c.location.trim()) sp.set("location", cleanText(c.location));
  if (c.remote) sp.set("remote", "1");
  const limit = clampLimit(c.limit);
  if (limit !== LIMIT_DEFAULT) sp.set("limit", String(limit));
  if (c.theme === "dark") sp.set("theme", "dark");
  if (c.title.trim()) sp.set("title", cleanText(c.title));
  return sp;
}

/** The board's own page for the same search, untagged (widgetBoardHref with no host). */
function boardHref(c: WidgetBoard): string {
  const sp = new URLSearchParams();
  if (c.q.trim()) sp.set("q", cleanText(c.q));
  if (c.location.trim()) sp.set("location", cleanText(c.location));
  if (c.field) sp.set("category", c.field);
  if (c.remote) sp.set("mode", "remote");
  const qs = sp.toString();
  const url = new URL(`/jobs${qs ? `?${qs}` : ""}`, WIDGET_ORIGIN);
  url.searchParams.set("utm_source", "widget");
  url.searchParams.set("utm_medium", "widget");
  url.searchParams.set("utm_campaign", "job_board_widget");
  return url.toString();
}

/** The address that shows one board on its own: open it in a browser to see it (widgetEmbedSrc). */
export function boardPreviewUrl(c: WidgetBoard): string {
  const qs = boardParams(c).toString();
  return `${WIDGET_ORIGIN}${EMBED_PATH}${qs ? `?${qs}` : ""}`;
}

const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** What a reader without scripts sees: the builder page's English link text. */
export const boardLinkText = (c: WidgetBoard): string =>
  c.field ? `${WIDGET_FIELD_NAMES[c.field]} jobs on Resume Booster` : "Jobs on Resume Booster";

/** One board's div (widgetSnippet with withScript false). */
export function boardDiv(c: WidgetBoard): string {
  const attrs = [`class="${WIDGET_CLASS}"`];
  for (const [k, v] of boardParams(c)) attrs.push(`data-${k}="${attr(v)}"`);
  return `<div ${attrs.join(" ")}>\n  <a href="${attr(boardHref(c))}" rel="nofollow">${attr(boardLinkText(c))}</a>\n</div>`;
}

/**
 * The credit line every pasted code carries once, on the host's own page (src/lib/job-widget.ts widgetCredit,
 * English words): the brand linking to the job board, visible, rel="nofollow". A board from here is never on a
 * named list, so it never needs noreferrer. Its link carries the credit's campaign tag (get-found round 28,
 * widgetCreditHref): utm_source=widget, utm_medium=widget, utm_campaign=credit, never the host's name.
 */
export const WIDGET_CREDIT_HREF = `${WIDGET_ORIGIN}/jobs?utm_source=widget&utm_medium=widget&utm_campaign=credit`;
export const WIDGET_CREDIT_LINE =
  `<p class="resumebooster-credit" data-rb-credit="">Jobs from <a href="${attr(WIDGET_CREDIT_HREF)}" rel="nofollow">Resume Booster</a></p>`;

export const WIDGET_SCRIPT_TAG = `<script src="${WIDGET_ORIGIN}/embed.js" async referrerpolicy="no-referrer"></script>`;

/** The whole code to paste: every board's div, the credit line once, then the script once (the builder page's snippetFor). */
export function widgetCode(boards: WidgetBoard[]): string {
  return [...boards.map(boardDiv), WIDGET_CREDIT_LINE, WIDGET_SCRIPT_TAG].join("\n\n");
}

export const WIDGET_TOOL_DESCRIPTION =
  "Code that puts this live job board on a website (WordPress, Wix, Squarespace or any HTML): a general board, one per field, or a role and place. " +
  "Returns the code, a preview link per board and where to paste it. Free, nothing stored, never counted.";

/** The answer: the code, a preview per board, and how to paste it, in words a site owner follows. */
export function widgetAnswer(boards: WidgetBoard[]): Record<string, unknown> {
  return {
    code: widgetCode(boards),
    boards: boards.map((c) => ({
      name: c.title || (c.q ? `${c.q} jobs` : c.field ? `${WIDGET_FIELD_NAMES[c.field]} jobs` : "Latest jobs"),
      ...(c.field ? { field: c.field } : {}),
      preview: boardPreviewUrl(c),
    })),
    howToInstall:
      "Paste the code where the jobs should appear: in WordPress a Custom HTML block, in Squarespace a Code block, in Wix an Embed HTML element, " +
      "in Webflow an Embed element, or straight into the page's HTML. The <script> line is needed once per page however many boards it carries. " +
      "The code ends with one plain credit line, \"Jobs from Resume Booster\" (rel=\"nofollow\"); they may keep it or delete it, and the board works either way. " +
      "Its link carries a tag (utm_campaign=credit) so the visits it sends are counted; the tag never holds their site's address. " +
      "Each board shows the newest matching roles from employers' own job boards, sizes itself, and updates on its own; " +
      "every role opens on resumebooster.work in a new tab, where the person applies on the employer's site.",
    tellThePerson: `Show them the code in a code block to copy, and the preview link${boards.length > 1 ? "s" : ""} to see ${boards.length > 1 ? "each board" : "the board"} first.`,
    builder: WIDGET_BUILDER_URL,
  };
}
