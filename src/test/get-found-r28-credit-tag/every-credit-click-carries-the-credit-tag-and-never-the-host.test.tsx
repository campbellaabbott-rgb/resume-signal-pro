/**
 * EVERY CREDIT CLICK CARRIES THE CREDIT TAG, AND NEVER THE HOST (get-found
 * round 28; owner 2026-12-31: "Carry a campaign tag").
 *
 * The credit line partners copy ("Jobs from Resume Booster") links
 *   /jobs?utm_source=widget&utm_medium=widget&utm_campaign=credit
 * (a second-chance board's: /jobs/second-chance?utm_source=partner-sc&...;
 * a board with its own opaque tag: utm_source=<that tag>):
 *   - utm_medium=widget, as every link out of a widget, so the dashboard's
 *     "Partner sites (job widget links)" group holds it;
 *   - utm_campaign=credit tells it apart from the board's own links
 *     (job_board_widget) and the frame's line (powered_by);
 *   - the source is never a hostname, and the rel is unchanged;
 *   - the builder page, the chat tool and embed.js agree on it byte for byte;
 *   - embed.js tags a credit pasted before the tag only when its address is
 *     exactly ours and bare; an edited credit is left as written;
 *   - the visit it opens records utm_campaign on session_start.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_WIDGET, WIDGET_CLASS, WIDGET_CREDIT_CAMPAIGN, widgetBoardHref, widgetCredit, widgetCreditHref, widgetCreditPreviewHref,
  widgetCreditRel, widgetSnippet, widgetUtmSource, type WidgetConfig,
} from "@/lib/job-widget";
import { SCBC_LIST } from "@/lib/second-chance-list";
import { WIDGET_CREDIT_HREF as TOOL_CREDIT_HREF, WIDGET_CREDIT_LINE, widgetAnswer, readWidgetArgs } from "../../../supabase/functions/agent-mcp/widget-tool";
import { parseBatch } from "../../../supabase/functions/track-event/validate";

const ROOT = resolve(__dirname, "../../..");
const JS = readFileSync(resolve(ROOT, "public/embed.js"), "utf8");
const ORIGIN = "https://resumebooster.work";
const tags = (href: string) => Object.fromEntries(new URL(href).searchParams);

const BOARDS: Array<[string, WidgetConfig]> = [
  ["general", DEFAULT_WIDGET],
  ["field + place", { ...DEFAULT_WIDGET, field: "healthcare", q: "nurse", location: "Austin, TX" }],
  ["own tag", { ...DEFAULT_WIDGET, source: "partner-x" }],
  ["second-chance list", { ...DEFAULT_WIDGET, list: SCBC_LIST.id }],
  ["second-chance list with its own tag", { ...DEFAULT_WIDGET, list: SCBC_LIST.id, source: "reentry-co" }],
];

describe("the credit's link", () => {
  it.each(BOARDS)("%s: utm_medium=widget, utm_campaign=credit, the source the board's no-host links carry", (_n, c) => {
    const t = tags(widgetCreditHref(c));
    expect(Object.keys(t)).toEqual(["utm_source", "utm_medium", "utm_campaign"]);
    expect(t.utm_medium).toBe("widget");
    expect(t.utm_campaign).toBe(WIDGET_CREDIT_CAMPAIGN);
    expect(WIDGET_CREDIT_CAMPAIGN).toBe("credit");
    // The same source as the pasted fallback link (made before any page exists), so source/medium stay consistent.
    expect(t.utm_source).toBe(tags(widgetBoardHref(c, "")).utm_source);
    expect(t.utm_source).toBe(widgetUtmSource(c, ""));
  });

  it("never names a host, even when one is known to the board", () => {
    for (const [, c] of BOARDS) {
      const href = widgetCreditHref(c);
      expect(href).not.toMatch(/example|host=|referrer/i);
      expect(tags(href).utm_source).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(tags(href).utm_source).not.toContain(".");
    }
    expect(tags(widgetCreditHref({ list: SCBC_LIST.id })).utm_source).toBe("partner-sc");
    expect(tags(widgetCreditHref({ list: null })).utm_source).toBe("widget");
    // A list we do not hold names no list and no host.
    expect(tags(widgetCreditHref({ list: "not-a-list" })).utm_source).toBe("widget");
  });

  it("keeps its target and its rel: /jobs (the hub for second-chance), nofollow, noreferrer on a quiet board", () => {
    expect(new URL(widgetCreditHref(DEFAULT_WIDGET)).pathname).toBe("/jobs");
    expect(new URL(widgetCreditHref({ list: SCBC_LIST.id })).pathname).toBe("/jobs/second-chance");
    expect(widgetCredit(DEFAULT_WIDGET)).toContain('rel="nofollow">');
    expect(widgetCreditRel({ list: SCBC_LIST.id, source: "" })).toBe("nofollow noreferrer");
    expect(widgetCredit({ list: SCBC_LIST.id, source: "" })).toContain('rel="nofollow noreferrer">');
  });

  it("is printed escaped in the pasted code, and reads back to the same address", () => {
    for (const [, c] of BOARDS) {
      const code = widgetSnippet(c, "Jobs");
      const host = document.createElement("div");
      host.innerHTML = code;
      const a = host.querySelector<HTMLAnchorElement>(".resumebooster-credit a")!;
      expect(a.getAttribute("href")).toBe(widgetCreditHref(c));
      expect(code).not.toMatch(/credit&utm|[?&]utm_campaign=credit&/);
    }
  });

  it("the builder page's preview adds only utm_content=builder_preview", () => {
    for (const [, c] of BOARDS) {
      const u = new URL(widgetCreditPreviewHref(c));
      expect(u.searchParams.get("utm_content")).toBe("builder_preview");
      u.searchParams.delete("utm_content");
      expect(u.toString()).toBe(widgetCreditHref(c));
    }
  });

  it("the chat tool prints the same credit line, and says the link carries the tag", () => {
    expect(WIDGET_CREDIT_LINE).toBe(widgetCredit(DEFAULT_WIDGET));
    expect(TOOL_CREDIT_HREF).toBe(widgetCreditHref(DEFAULT_WIDGET));
    const r = readWidgetArgs({ field: "healthcare" });
    if (r.ok === false) throw new Error(r.message);
    const a = widgetAnswer(r.boards);
    expect(a.code).toContain(WIDGET_CREDIT_LINE);
    expect(String(a.howToInstall)).toContain("utm_campaign=credit");
  });
});

describe("public/embed.js and a credit pasted before the tag", () => {
  const withModules = () => Object.defineProperty(HTMLScriptElement.prototype, "noModule", { configurable: true, value: false });
  const embed = () => { new Function(JS)(); };
  beforeEach(() => withModules());
  afterEach(() => {
    const w = window as unknown as { __resumeboosterJobs?: { stop?: () => void } };
    w.__resumeboosterJobs?.stop?.();
    delete w.__resumeboosterJobs;
    document.body.innerHTML = "";
  });
  const oldCredit = (href: string, id: string, rel = "nofollow") =>
    `<p class="resumebooster-credit" data-rb-credit="">Jobs from <a id="${id}" href="${href}" rel="${rel}">Resume Booster</a></p>`;
  const href = (id: string) => document.getElementById(id)!.getAttribute("href");

  it("gets exactly the tags the builder now copies, general and second-chance", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"></div>${oldCredit(`${ORIGIN}/jobs`, "g")}<div class="${WIDGET_CLASS}" data-list="scbc"></div>${oldCredit(`${ORIGIN}/jobs/second-chance`, "s", "nofollow noreferrer")}`;
    embed();
    expect(href("g")).toBe(widgetCreditHref(DEFAULT_WIDGET));
    expect(href("s")).toBe(widgetCreditHref({ list: SCBC_LIST.id }));
    // The rel is never loosened: the quiet board still makes every credit noreferrer.
    expect(document.getElementById("g")!.getAttribute("rel")).toBe("nofollow noreferrer");
    expect(document.getElementById("s")!.getAttribute("rel")).toBe("nofollow noreferrer");
  });

  it("never touches a credit the owner edited, one already tagged, or a link that is not a credit", () => {
    const tagged = widgetCreditHref(DEFAULT_WIDGET);
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"><a id="fb" href="${ORIGIN}/jobs">Jobs</a></div>`
      + oldCredit(`${ORIGIN}/jobs?ref=ours`, "q") + oldCredit(`${ORIGIN}/jobs/`, "slash") + oldCredit(`${ORIGIN}/jobs#top`, "hash")
      + oldCredit(`${ORIGIN}/jobs/remote`, "path") + oldCredit("https://example.org/jobs", "other") + oldCredit("/jobs", "rel")
      + oldCredit(tagged, "done") + `<p id="plain"><a id="np" href="${ORIGIN}/jobs">Not a credit</a></p>`;
    embed();
    expect(href("fb")).toBe(`${ORIGIN}/jobs`);
    expect(href("q")).toBe(`${ORIGIN}/jobs?ref=ours`);
    expect(href("slash")).toBe(`${ORIGIN}/jobs/`);
    expect(href("hash")).toBe(`${ORIGIN}/jobs#top`);
    expect(href("path")).toBe(`${ORIGIN}/jobs/remote`);
    expect(href("other")).toBe("https://example.org/jobs");
    expect(href("rel")).toBe("/jobs");
    expect(href("done")).toBe(tagged);
    expect(href("np")).toBe(`${ORIGIN}/jobs`);
  });

  it("looks at the page again only when a mutation adds a credit", async () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"></div>`;
    embed();
    // An untagged credit that is already there is changed by hand after the first scan, then an unrelated node is added.
    const p = document.createElement("p");
    p.innerHTML = `<span class="resumebooster-credit"><a id="wrapped" href="${ORIGIN}/jobs">Resume Booster</a></span>`;
    document.body.appendChild(p);
    await new Promise((r) => setTimeout(r, 0));
    expect(href("wrapped")).toBe(widgetCreditHref(DEFAULT_WIDGET));
    document.getElementById("wrapped")!.setAttribute("href", `${ORIGIN}/jobs`);
    document.body.appendChild(document.createElement("div"));
    await new Promise((r) => setTimeout(r, 0));
    expect(href("wrapped")).toBe(`${ORIGIN}/jobs`);
  });

  it("tags a link put later into a credit that was already on the page", async () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"></div><p data-rb-credit="" id="empty">Jobs from </p>`;
    embed();
    const a = document.createElement("a");
    a.id = "filled"; a.setAttribute("href", `${ORIGIN}/jobs`); a.textContent = "Resume Booster";
    document.getElementById("empty")!.appendChild(a);
    await new Promise((r) => setTimeout(r, 0));
    expect(href("filled")).toBe(widgetCreditHref(DEFAULT_WIDGET));
  });

  it("tags a credit drawn later, and a second run of the script tags nothing twice", async () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"></div>`;
    embed();
    const late = document.createElement("p");
    late.setAttribute("data-rb-credit", "");
    late.innerHTML = `Jobs from <a id="late" href="${ORIGIN}/jobs" rel="nofollow">Resume Booster</a>`;
    document.body.appendChild(late);
    await new Promise((r) => setTimeout(r, 0));
    expect(href("late")).toBe(widgetCreditHref(DEFAULT_WIDGET));
    embed();
    expect(href("late")).toBe(widgetCreditHref(DEFAULT_WIDGET));
    expect(document.getElementById("late")!.getAttribute("rel")).toBe("nofollow");
  });
});

describe("the visit a credit click opens", () => {
  afterEach(() => { vi.resetModules(); vi.doUnmock("@/lib/analytics/core"); window.history.replaceState(null, "", "/"); });

  it("records utm_campaign=credit on session_start, in the touch and on the event's own column", async () => {
    window.history.replaceState(null, "", `/jobs${new URL(widgetCreditHref(DEFAULT_WIDGET)).search}`);
    const sent: Array<{ name: string; props?: Record<string, unknown> }> = [];
    const stamps: unknown[] = [];
    vi.resetModules();
    vi.doMock("@/lib/analytics/core", () => ({
      analyticsEnabled: () => true, flush: async () => undefined,
      setSourceStamp: (s: unknown) => { stamps.push(s); },
      track: (name: string, o: { props?: Record<string, unknown> } = {}) => { sent.push({ name, props: o.props }); },
    }));
    const { notePage } = await import("@/lib/analytics/pages");
    notePage("/jobs");
    const start = sent.find((e) => e.name === "session_start")!;
    const touch = start.props!.touch as Record<string, unknown>;
    expect(touch.utm_campaign).toBe("credit");
    expect(touch.utm_medium).toBe("widget");
    expect(touch.utm_source).toBe("widget");
    expect(stamps[0]).toMatchObject({ us: "widget", um: "widget", uc: "credit" });

    // The server keeps both: the touch on session_start and the campaign column on every event.
    const NOW = Date.now();
    const p = parseBatch(JSON.stringify({ v: 1, ctx: { visitorId: "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", sessionId: "1b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", consent: "automatic", sentAt: NOW },
      events: [{ id: "00000000-0000-4000-8000-000000002801", name: "session_start", at: NOW - 1000, route: "/jobs", touch, src: stamps[0] }] }), NOW);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.events[0].utm_campaign).toBe("credit");
    expect(p.events[0].utm_medium).toBe("widget");
    expect((p.events[0].props as { touch: Record<string, unknown> }).touch.utm_campaign).toBe("credit");
  });
});
