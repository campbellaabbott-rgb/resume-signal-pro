/**
 * A PARTNER COPIES A CITY BOARD, AND THE BOARD REALLY FILTERS IT (get-found
 * round 27, 2026-12-31).
 *
 * /job-board-widget offers each of round 5's twelve US metros as a finished
 * board, and that city's board per demand field where the widget's own count
 * cleared round 5's opening bar (src/lib/job-widget-ready.ts). Held here:
 *   - the metros are round 5's, spelled as the board's place filter reads them,
 *     never an ambiguous name (Washington, Portland, Columbus, Springfield);
 *   - a field is offered in a city exactly when its count clears the bar;
 *   - a ready-made board asks the board for nothing but the filters the proof
 *     reads showed applied (location, category, and the widget's own window),
 *     and its pasted code reads back to the same board through the address
 *     embed.js builds;
 *   - each card's code is whole: the board, the credit once, the script once;
 *   - the second-chance board's credit points at /jobs/second-chance only when
 *     src/App.tsx routes that page; the flag and the route cannot disagree;
 *   - the new words are in all nine languages, with their placeholders, and say
 *     nothing about second chances, AI tools or sources they should not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import {
  DEFAULT_WIDGET, SECOND_CHANCE_HUB_PATH, SECOND_CHANCE_HUB_ROUTED, WIDGET_ATTRS, WIDGET_CREDIT_HREF, WIDGET_FIELDS,
  parseWidgetParams, widgetCredit, widgetCreditHref, widgetCreditTarget, widgetEmbedSrc, widgetListBody, widgetSnippet,
} from "@/lib/job-widget";
import {
  READY_CITY_COUNTS, READY_CITY_FIELDS, READY_CITY_MIN_OPENINGS, READY_METROS, readyCityBoards, readyCityFields,
} from "@/lib/job-widget-ready";
import { SCBC_LIST } from "@/lib/second-chance-list";
import JobWidgetPage from "@/pages/JobWidgetPage";

const ROOT = resolve(__dirname, "../..");
const ORIGIN = "https://resumebooster.work";
const LOCALES = ["en", "en-GB", "es", "fr", "de", "pt", "nl", "hi", "tl"];
const shard = (lng: string) => JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/job-widget/${lng}.json`), "utf8"));
const NEW_KEYS: Record<string, string[]> = {
  readyCityTitle: [],
  readyCityLead: ["{{min}}", "{{date}}"],
  readyCityPick: [],
  readyCityAll: ["{{city}}"],
  readyCityField: ["{{field}}", "{{city}}"],
};

/** The keys the proof reads sent (r27/reads2.jsonl): the widget's own request, place and field only. */
const PROVEN_KEYS = ["action", "sort", "maxAgeDays", "excludeAgencies", "limit", "offset", "includeFacets", "location", "category"];

describe("the ready-made city boards", () => {
  it("are round 5's twelve metros, spelled as the place filter reads them, never an ambiguous name", () => {
    expect(READY_METROS).toHaveLength(12);
    for (const m of READY_METROS) {
      expect(m.location).toBe(`${m.city}, ${m.state}`);
      expect(m.location).toMatch(/^[A-Z][A-Za-z .]+, [A-Z]{2}$/);
      expect(m.slug).toMatch(/^[a-z-]+-[a-z]{2}$/);
    }
    expect(new Set(READY_METROS.map((m) => m.slug)).size).toBe(12);
    for (const bad of ["Washington", "Portland", "Columbus", "Springfield"]) {
      expect(READY_METROS.some((m) => m.city === bad), bad).toBe(false);
    }
    // Round 5's list (get-found-1230/round5.md, feat/1230-get-found-r5 src/data/field-city-landers.ts), pinned here.
    expect(READY_METROS.map((m) => m.location)).toEqual([
      "New York, NY", "Los Angeles, CA", "Chicago, IL", "Houston, TX", "Phoenix, AZ", "Dallas, TX",
      "Atlanta, GA", "Boston, MA", "Seattle, WA", "Austin, TX", "Denver, CO", "San Francisco, CA",
    ]);
    expect([...READY_CITY_FIELDS]).toEqual(["healthcare", "engineering", "operations", "finance", "data_ai", "design"]);
    // Once round 5's landers are on this branch, the two lists are the same list.
    const r5 = resolve(ROOT, "src/data/field-city-landers.ts");
    if (existsSync(r5)) {
      const src = readFileSync(r5, "utf8");
      const theirs = [...src.matchAll(/metro\("([^"]+)", "([A-Z]{2})"\)/g)].map((x) => `${x[1]}, ${x[2]}`);
      expect(READY_METROS.map((m) => m.location)).toEqual(theirs);
      const fields = src.match(/FIELD_CITY_FIELDS = \[([^\]]+)\]/)?.[1].match(/"([a-z_]+)"/g)?.map((s) => s.slice(1, -1));
      expect([...READY_CITY_FIELDS]).toEqual(fields);
    }
  });

  it("offer a field in a city exactly when the widget's own count there cleared the bar", () => {
    expect(READY_CITY_MIN_OPENINGS).toBe(50);
    let offered = 0;
    for (const m of READY_METROS) {
      const counts = READY_CITY_COUNTS[m.slug];
      expect(counts, m.slug).toBeDefined();
      const fields = readyCityFields(m.slug);
      for (const f of READY_CITY_FIELDS) {
        expect(fields.includes(f), `${f} ${m.slug}`).toBe(counts[f] >= READY_CITY_MIN_OPENINGS);
      }
      offered += fields.length;
    }
    // 12-31: the four big fields everywhere but finance in Seattle (79 clears too), data in 3 metros, design in 2.
    expect(offered).toBe(53);
    // The 12-31 reads (r27/reads.jsonl), pinned: the counts the bar was judged on.
    expect(READY_CITY_COUNTS["seattle-wa"]).toEqual({ healthcare: 268, engineering: 236, operations: 257, finance: 79, data_ai: 19, design: 16 });
    expect(READY_CITY_COUNTS["chicago-il"]).toEqual({ healthcare: 1101, engineering: 551, operations: 993, finance: 551, data_ai: 101, design: 59 });
    expect(READY_CITY_COUNTS["san-francisco-ca"].data_ai).toBe(55);
    expect(readyCityFields("los-angeles-ca")).not.toContain("data_ai");
    expect(readyCityFields("chicago-il")).toContain("design");
    expect(readyCityFields("nowhere-zz")).toEqual([]);
    for (const f of READY_CITY_FIELDS) expect(WIDGET_FIELDS).toContain(f);
  });

  it("ask the board only for the filters the proof reads showed applied", () => {
    for (const m of READY_METROS) {
      const boards = readyCityBoards(m);
      expect(boards[0].field).toBeNull();
      for (const c of boards) {
        expect(c.q).toBe("");
        expect(c.remote).toBe(false);
        expect(c.list).toBeNull();
        expect(c.source).toBe("");
        expect(c.title).toBe("");
        const body = widgetListBody(c);
        for (const k of Object.keys(body)) expect(PROVEN_KEYS, `${m.slug} ${c.field} ${k}`).toContain(k);
        expect(body.location).toBe(m.location);
        expect(body.category).toBe(c.field ?? undefined);
        expect(body.maxAgeDays).toBe(30);
        expect(body.excludeAgencies).toBe(true);
        expect(body.companies).toBeUndefined();
        expect(body.workMode).toBeUndefined();
        expect(body.q).toBeUndefined();
      }
    }
  });

  it("paste as whole code that reads back, through embed.js's address, to the same board", () => {
    for (const m of READY_METROS) {
      for (const c of readyCityBoards(m)) {
        const code = widgetSnippet(c, "Jobs on Resume Booster");
        expect(code.match(/class="resumebooster-jobs"/g)).toHaveLength(1);
        expect(code.match(/resumebooster-credit/g)).toHaveLength(1);
        expect(code.match(/<script /g)).toHaveLength(1);
        expect(code).toContain(`data-location="${m.location}"`);
        expect(code).toContain(widgetCredit(c));
        // embed.js copies every data- attribute in WIDGET_ATTRS onto the frame address.
        const host = document.createElement("div");
        host.innerHTML = code;
        const div = host.querySelector<HTMLElement>(".resumebooster-jobs")!;
        for (const a of div.getAttributeNames()) if (a.startsWith("data-")) expect(WIDGET_ATTRS as readonly string[]).toContain(a.slice(5));
        const sp = new URLSearchParams();
        for (const k of WIDGET_ATTRS) { const v = div.getAttribute(`data-${k}`); if (v !== null) sp.set(k, v); }
        const read = parseWidgetParams(sp);
        expect(widgetListBody(read)).toEqual(widgetListBody(c));
        expect(new URL(widgetEmbedSrc(c, "")).searchParams.get("location")).toBe(m.location);
      }
    }
  });
});

describe("the second-chance board's credit", () => {
  const app = readFileSync(resolve(ROOT, "src/App.tsx"), "utf8");
  // A route written out ("/jobs/second-chance") or by the constant's name both count as routed.
  const hubRouted = new RegExp(`<Route\\s+path=(?:"${SECOND_CHANCE_HUB_PATH}"|\\{SECOND_CHANCE_HUB_PATH\\})`).test(app);

  it("points at the second-chance hub exactly when src/App.tsx routes it", () => {
    expect(SECOND_CHANCE_HUB_ROUTED, `App.tsx ${hubRouted ? "routes" : "does not route"} ${SECOND_CHANCE_HUB_PATH}: set SECOND_CHANCE_HUB_ROUTED to match`).toBe(hubRouted);
    const list = { ...DEFAULT_WIDGET, list: SCBC_LIST.id };
    const want = SECOND_CHANCE_HUB_ROUTED ? `${ORIGIN}${SECOND_CHANCE_HUB_PATH}` : WIDGET_CREDIT_HREF;
    // Round 28: the list's own tag, never a host.
    const tag = "?utm_source=partner-sc&utm_medium=widget&utm_campaign=credit";
    expect(widgetCreditHref(list)).toBe(`${want}${tag}`);
    expect(widgetCredit(list)).toContain(`href="${want}${tag.replace(/&/g, "&amp;")}"`);
    expect(widgetCredit(list)).toContain('rel="nofollow noreferrer"');
  });

  it("goes to the hub only for the second-chance list, and only once it is routed", () => {
    const list = { list: SCBC_LIST.id };
    expect(widgetCreditTarget(list, true)).toBe(`${ORIGIN}/jobs/second-chance`);
    expect(widgetCreditTarget(list, false)).toBe(`${ORIGIN}/jobs`);
    for (const c of [DEFAULT_WIDGET, { ...DEFAULT_WIDGET, field: "healthcare" as const, location: "Chicago, IL" }, { list: "not-a-list" }, { list: null }]) {
      expect(widgetCreditTarget(c, true)).toBe(WIDGET_CREDIT_HREF);
      expect(new URL(widgetCreditHref(c, true)).pathname).toBe("/jobs");
    }
  });
});

describe("the builder page's city boards", () => {
  afterEach(() => cleanup());
  // jsdom draws no layout, so it has no scrollIntoView; Preview scrolls to the preview.
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  const page = () => render(<HelmetProvider><MemoryRouter><JobWidgetPage /></MemoryRouter></HelmetProvider>);
  const section = () => document.querySelector<HTMLElement>("[data-ready-city-boards]")!;
  const cards = () => [...section().querySelectorAll<HTMLElement>("[data-ready-board]")];

  it("shows a button per metro and, for the picked one, its general board then each cleared field, each with whole code", () => {
    page();
    const s = section();
    expect(s.querySelectorAll("[data-ready-city]")).toHaveLength(12);
    expect(s.querySelector('[data-ready-city="new-york-ny"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(cards()).toHaveLength(1 + readyCityFields("new-york-ny").length);
    expect(cards()[0].getAttribute("data-ready-board")).toBe("New York, NY job board (every field)");
    fireEvent.click(s.querySelector('[data-ready-city="seattle-wa"]')!);
    expect(s.querySelector('[data-ready-city="seattle-wa"]')!.getAttribute("aria-pressed")).toBe("true");
    const names = cards().map((c) => c.getAttribute("data-ready-board"));
    expect(names).toEqual([
      "Seattle, WA job board (every field)",
      "Healthcare & Clinical jobs in Seattle, WA",
      "Engineering & IT jobs in Seattle, WA",
      "Operations & Logistics jobs in Seattle, WA",
      "Finance & Accounting jobs in Seattle, WA",
    ]);
    for (const c of cards()) {
      const code = c.querySelector("textarea")!.value;
      expect(code).toContain('data-location="Seattle, WA"');
      expect(code.match(/resumebooster-credit/g)).toHaveLength(1);
      expect(code.match(/<script /g)).toHaveLength(1);
    }
    expect(s.textContent).toContain(`at least ${READY_CITY_MIN_OPENINGS} openings`);
  });

  it("previews a city board in the one live preview, with its place", () => {
    page();
    fireEvent.click(section().querySelector('[data-ready-city="denver-co"]')!);
    const healthcare = cards().find((c) => c.getAttribute("data-ready-board") === "Healthcare & Clinical jobs in Denver, CO")!;
    fireEvent.click(within(healthcare).getByRole("button", { name: "Preview" }));
    const src = document.querySelector<HTMLIFrameElement>("[data-widget-preview]")!.getAttribute("src")!;
    const sp = new URL(src, ORIGIN).searchParams;
    expect(sp.get("location")).toBe("Denver, CO");
    expect(sp.get("field")).toBe("healthcare");
    expect(document.querySelectorAll("[data-widget-preview]")).toHaveLength(1);
    expect((screen.getByLabelText("Place (optional)") as HTMLInputElement).value).toBe("Denver, CO");
  });

  it("puts the preview's credit where the code's credit points", () => {
    page();
    fireEvent.change(screen.getByLabelText("Employers"), { target: { value: "scbc" } });
    const href = document.querySelector("[data-widget-preview-credit] a")!.getAttribute("href")!;
    // Round 28: the same address and tags, plus utm_content=builder_preview, so a click on our own page is not a partner's.
    const url = new URL(href);
    expect(url.searchParams.get("utm_content")).toBe("builder_preview");
    url.searchParams.delete("utm_content");
    expect(url.toString()).toBe(widgetCreditHref({ list: SCBC_LIST.id }));
    expect(document.querySelector("[data-widget-code]")!.textContent).toContain(`href="${url.toString().replace(/&/g, "&amp;")}"`);
  });
});

describe("the new words", () => {
  it("are in all nine languages with their placeholders, and overclaim nothing", () => {
    for (const lng of LOCALES) {
      const p = shard(lng).jobWidget.page;
      for (const [k, holders] of Object.entries(NEW_KEYS)) {
        expect(typeof p[k], `${lng} ${k}`).toBe("string");
        expect(p[k].trim().length, `${lng} ${k}`).toBeGreaterThan(0);
        for (const h of holders) expect(p[k], `${lng} ${k} ${h}`).toContain(h);
        expect(p[k]).not.toMatch(/felon|guarantee|usajobs|gemini|copilot|perplexity/i);
      }
      if (lng !== "en" && lng !== "en-GB") expect(p.readyCityLead, lng).not.toBe(shard("en").jobWidget.page.readyCityLead);
    }
  });
});
