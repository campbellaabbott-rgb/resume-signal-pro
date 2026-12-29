/**
 * A SECOND-CHANCE BOARD NAMES ITS BASIS AND TAGS NO HOST (owner, 2026-12-28:
 * "Can we put together a second chance jobs widget to share with him").
 *
 * Held here:
 *   - the list lives in our code: an id, its publisher's name, source and the
 *     day we read it, and each employer's exact board tokens, each once and in
 *     the board's token shape, within the board's per-call limit; the
 *     uncertain matches (Walmart, Deloitte, Virgin) and the wrong companies
 *     (Prudential plc, Avanade) are not in it, and it is US only: every entry
 *     says so and no token with no US jobs is held;
 *   - an address picks a list by id only and an unknown id fails closed (no
 *     rows, one line saying so, never the general board); a source tag is
 *     short [a-z0-9-] or nothing;
 *   - a list board asks the board for those tokens in the US, a wider page
 *     than it shows, with its place, words, field and remote still applied,
 *     and takes turns between employers; "Show more" never repeats a row,
 *     survives a page of repeats, and an older search's answer never lands;
 *   - its links carry the list's opaque tag (or the owner's), never the host,
 *     and public/embed.js does not even tell the frame the host;
 *   - the framed board always shows the notice, links the list's own page,
 *     tags only rows of listed employers, never says "felon", and on an empty
 *     answer for a place offers the same search without it, and a way back;
 *   - embed.js mounts divs added after load;
 *   - the builder prints data-list="scbc";
 *   - every string is in all nine languages with English's placeholders and no digits.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

type Answer = { total: number; jobs: Array<Record<string, unknown>>; hasMore?: boolean; nextOffset?: number };
const invoked: Array<Record<string, unknown>> = [];
let answer: (body: Record<string, unknown>) => Answer | Promise<Answer> = () => ({ total: 0, jobs: [] });
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: async (_fn: string, o: { body: Record<string, unknown> }) => {
        invoked.push(o.body);
        return { data: await answer(o.body), error: null };
      },
    },
  },
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import { COMPANY_TOKEN_SHAPE } from "../../supabase/functions/job-board/filters";
import { EMPLOYER_LIST_IDS, SCBC_LIST, employerList, listCountries, listHasToken, listTokens } from "@/lib/second-chance-list";
import {
  DEFAULT_WIDGET, WIDGET_CLASS, WIDGET_LIST_PAGE, interleaveByEmployer, parseWidgetParams, widgetAlertsHref, widgetBoardHref, widgetListBody, widgetPostingHref,
  widgetPoweredByHref, widgetSnippet, widgetUtmSource,
} from "@/lib/job-widget";
import EmbedJobs from "@/pages/EmbedJobs";
import JobWidgetPage from "@/pages/JobWidgetPage";

afterEach(() => { cleanup(); invoked.length = 0; answer = () => ({ total: 0, jobs: [] }); window.history.replaceState(null, "", "/"); });

const SC = { ...DEFAULT_WIDGET, list: "scbc" };

describe("the list is ours, cited and exact", () => {
  it("names its publisher, its source and the day we read it", () => {
    expect(EMPLOYER_LIST_IDS).toEqual(["scbc"]);
    expect(SCBC_LIST.name).toBe("Second Chance Business Coalition");
    expect(SCBC_LIST.sourceUrl).toBe("https://secondchancebusinesscoalition.org/about");
    expect(SCBC_LIST.checked).toBe("2026-12-28");
    expect(SCBC_LIST.utmSource).toMatch(/^[a-z0-9-]{1,32}$/);
    expect(SCBC_LIST.utmSource).toBe("partner-sc");
  });

  it("holds each employer's tokens once, in the board's token shape, within one call", () => {
    const all = SCBC_LIST.employers.flatMap((e) => e.tokens);
    expect(new Set(all).size).toBe(all.length);
    expect(listTokens(SCBC_LIST)).toEqual(all);
    expect(all).toHaveLength(25);
    expect(SCBC_LIST.employers).toHaveLength(24);
    expect(new Set(SCBC_LIST.employers.map((e) => e.name)).size).toBe(SCBC_LIST.employers.length);
    for (const t of all) expect(COMPANY_TOKEN_SHAPE.test(t), t).toBe(true);
    for (const e of SCBC_LIST.employers) expect(e.tokens.length, e.name).toBeGreaterThan(0);
  });

  it("leaves out the matches the sweep could not confirm", () => {
    const names = SCBC_LIST.employers.map((e) => e.name.toLowerCase()).join("|");
    for (const n of ["walmart", "deloitte", "virgin"]) expect(names).not.toContain(n);
  });

  it("holds no wrong company and nothing outside the US", () => {
    const all = listTokens(SCBC_LIST).join("|").toLowerCase();
    // Prudential plc (UK/Asia) is not the member, US Prudential Financial; Avanade is its own brand.
    for (const n of ["prudential", "avanade", "eastspring"]) expect(all).not.toContain(n);
    // Tokens that carried no US jobs on the day.
    for (const t of ["ghr~wd1~lateral-canada", "ghr~wd1~lateral-emea", "ghr~wd1~lateral-apac", "ghr~wd1~lateral-latam", "ghr~wd1~lateral-ba_continuum", "mastercard~wd1~campus"]) {
      expect(all.split("|")).not.toContain(t);
    }
    expect(listTokens(SCBC_LIST)).toContain("ghr~wd1~Lateral-US");
    for (const e of SCBC_LIST.employers) expect(e.country, e.name).toBe("US");
    expect(listCountries(SCBC_LIST)).toEqual(["US"]);
  });

  it("answers only its own ids", () => {
    expect(employerList("scbc")).toBe(SCBC_LIST);
    for (const v of ["toString", "__proto__", "SCBC ", "other", 1, null]) expect(employerList(v)).toBeNull();
    expect(listHasToken(SCBC_LIST, "cvshealth~wd1~CVS_Health_Careers")).toBe(true);
    expect(listHasToken(SCBC_LIST, "acme")).toBe(false);
  });
});

describe("reading list and source from an address", () => {
  it("keeps a known list and a clean source, and drops anything else", () => {
    expect(parseWidgetParams(new URLSearchParams("list=scbc")).list).toBe("scbc");
    expect(parseWidgetParams(new URLSearchParams("list=SCBC")).list).toBe("scbc");
    expect(parseWidgetParams(new URLSearchParams("list=felons")).list).toBeNull();
    expect(parseWidgetParams(new URLSearchParams("list=constructor")).list).toBeNull();
    expect(parseWidgetParams(new URLSearchParams("")).list).toBeNull();
    expect(parseWidgetParams(new URLSearchParams("list=felons")).listUnknown).toBe(true);
    expect(parseWidgetParams(new URLSearchParams("list=scbc")).listUnknown).toBe(false);
    expect(parseWidgetParams(new URLSearchParams("")).listUnknown).toBe(false);
    expect(parseWidgetParams(new URLSearchParams("source=Partner-SC")).source).toBe("partner-sc");
    expect(parseWidgetParams(new URLSearchParams("source=evil.com")).source).toBe("");
    expect(parseWidgetParams(new URLSearchParams(`source=${"a".repeat(33)}`)).source).toBe("");
    expect(parseWidgetParams(new URLSearchParams("source=a b")).source).toBe("");
  });
});

describe("what a list board asks", () => {
  it("asks for the list's tokens, with its place, words, field and remote", () => {
    const body = widgetListBody({ ...SC, location: "Houston, TX", q: "driver", field: "logistics" as never, remote: true });
    expect(body.companies).toEqual(listTokens(SCBC_LIST));
    expect(body).toMatchObject({ action: "list", location: "Houston, TX", q: "driver", workMode: "remote", country: "US", limit: WIDGET_LIST_PAGE });
    expect(WIDGET_LIST_PAGE).toBeLessThanOrEqual(60);
    expect(widgetListBody(DEFAULT_WIDGET).companies).toBeUndefined();
    expect(widgetListBody(DEFAULT_WIDGET).country).toBeUndefined();
  });

  it("takes turns between employers, each employer's own rows in order", () => {
    const r = (id: string, token?: string, company?: string) => ({ id, token, company });
    const rows = [r("a1", "a"), r("a2", "a"), r("a3", "a"), r("a4", "a"), r("b1", "b"), r("b2", "b"), r("c1", undefined, "Gamma Co"), r("c2", undefined, "gamma co ")];
    expect(interleaveByEmployer(rows).map((x) => x.id)).toEqual(["a1", "b1", "c1", "a2", "b2", "c2", "a3", "a4"]);
    expect(interleaveByEmployer([])).toEqual([]);
  });
});

describe("the tracking tag is neutral", () => {
  const host = "realjobs.example";
  it("is the list's tag, or the owner's, and never the host", () => {
    expect(widgetUtmSource(SC, host)).toBe("partner-sc");
    expect(widgetUtmSource({ ...SC, source: "rjf" }, host)).toBe("rjf");
    expect(widgetUtmSource({ ...DEFAULT_WIDGET, source: "rjf" }, host)).toBe("rjf");
    expect(widgetUtmSource(DEFAULT_WIDGET, host)).toBe(host);
    const links = [
      widgetPostingHref("greenhouse:acme:1", widgetUtmSource(SC, host)),
      widgetBoardHref(SC, host),
      widgetAlertsHref(SC, host),
      widgetPoweredByHref(widgetUtmSource(SC, host)),
    ];
    for (const l of links) {
      expect(new URL(l).searchParams.get("utm_source"), l).toBe("partner-sc");
      expect(l).not.toContain("realjobs");
    }
  });

  it("is not even handed to the frame: embed.js sends no host and no referrer for a list or source board", () => {
    const js = readFileSync("public/embed.js", "utf8");
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list="scbc" data-location="Houston, TX"></div><div class="${WIDGET_CLASS}" data-source="rjf"></div><div class="${WIDGET_CLASS}"></div>`;
    // eslint-disable-next-line no-new-func
    new Function(js)();
    const frames = Array.from(document.querySelectorAll("iframe"));
    expect(frames).toHaveLength(3);
    const [a, b, c] = frames.map((f) => new URL(f.src));
    expect(a.searchParams.get("list")).toBe("scbc");
    expect(a.searchParams.get("location")).toBe("Houston, TX");
    expect(a.searchParams.has("host")).toBe(false);
    expect(frames[0].getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(b.searchParams.get("source")).toBe("rjf");
    expect(b.searchParams.has("host")).toBe(false);
    expect(frames[1].getAttribute("referrerpolicy")).toBe("no-referrer");
    // jsdom's hostname is "localhost": the ordinary board still names it.
    expect(c.searchParams.get("host")).toBe("localhost");
    expect(frames[2].hasAttribute("referrerpolicy")).toBe(false);
    stopEmbed();
  });

  it("mounts a board div added after the script ran, and one inside an added wrapper", async () => {
    document.body.innerHTML = "";
    // eslint-disable-next-line no-new-func
    new Function(readFileSync("public/embed.js", "utf8"))();
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
    const late = document.createElement("div");
    late.className = WIDGET_CLASS;
    late.setAttribute("data-list", "scbc");
    document.body.appendChild(late);
    const wrap = document.createElement("section");
    wrap.innerHTML = `<p>intro</p><div class="${WIDGET_CLASS}" data-field="healthcare"></div>`;
    document.body.appendChild(wrap);
    await new Promise((r) => setTimeout(r, 0));
    const frames = Array.from(document.querySelectorAll("iframe"));
    expect(frames).toHaveLength(2);
    expect(new URL(frames[0].src).searchParams.get("list")).toBe("scbc");
    expect(new URL(frames[1].src).searchParams.get("field")).toBe("healthcare");
    // Mounting its own iframe does not mount anything twice.
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll("iframe")).toHaveLength(2);
    stopEmbed();
  });
});

function stopEmbed() {
  const w = window as unknown as { __resumeboosterJobs?: { stop?: () => void } };
  w.__resumeboosterJobs?.stop?.();
  delete w.__resumeboosterJobs;
  document.body.innerHTML = "";
}

describe("the framed list board", () => {
  const rows = [
    { id: "workday:cvs:1", title: "Pharmacy Technician", company: "CVS Health", token: "cvshealth~wd1~CVS_Health_Careers", location: "Houston, TX", postedAt: "2026-12-26T00:00:00Z" },
    { id: "workday:other:2", title: "Stray Row", company: "Somebody Else", token: "acme", location: "Houston, TX", postedAt: "2026-12-26T00:00:00Z" },
  ];
  const mount = (qs: string) => {
    window.history.replaceState(null, "", `/embed/jobs?${qs}`);
    return render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
  };

  it("asks for the list, shows the notice with its source, tags listed rows, and links with the neutral tag", async () => {
    answer = () => ({ total: 2, jobs: rows });
    mount("list=scbc&location=Houston,%20TX&host=realjobs.example");
    await screen.findByText("Pharmacy Technician");
    expect(invoked[0].companies).toEqual(listTokens(SCBC_LIST));
    expect(invoked[0].location).toBe("Houston, TX");
    const notice = document.querySelector("[data-embed-list-notice='scbc']")!;
    expect(notice.textContent).toContain("Employers listed here are members of the Second Chance Business Coalition");
    expect(notice.textContent).toContain("a background check may still apply");
    expect(notice.textContent).toContain("List checked");
    expect(notice.textContent).not.toMatch(/\{\{|%%/);
    expect(notice.querySelector("a")!.getAttribute("href")).toBe(SCBC_LIST.sourceUrl);
    const tags = document.querySelectorAll("[data-embed-list-tag]");
    expect(tags).toHaveLength(1);
    expect(tags[0].closest("li")!.textContent).toContain("Pharmacy Technician");
    expect(tags[0].getAttribute("title")).toContain("Not a statement about this job");
    expect(document.body.textContent!.toLowerCase()).not.toContain("felon");
    const hrefs = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    for (const h of hrefs.filter((x) => x.includes("resumebooster.work"))) expect(new URL(h).searchParams.get("utm_source"), h).toBe("partner-sc");
    expect(hrefs.join(" ")).not.toContain("realjobs");
    // The board's own page and alerts cannot carry the whole list.
    expect(document.querySelector("[data-embed-see-all]")).toBeNull();
    expect(document.querySelector("[data-embed-alerts]")).toBeNull();
  });

  const job = (id: string, token: string, company: string) => ({ id, title: `Role ${id}`, company, token, location: "Houston, TX" });
  const A = "cvshealth~wd1~CVS_Health_Careers", B = "target~wd5~targetcareers", C = "homedepot~wd5~careerdepot";
  const shownIds = () => Array.from(document.querySelectorAll("li a > span:first-child > span:first-child")).map((el) => (el.textContent ?? "").replace(/^Role /, ""));

  it("asks a wide page and shows its employers in turns", async () => {
    answer = () => ({ total: 6, hasMore: false, jobs: [job("a1", A, "CVS Health"), job("a2", A, "CVS Health"), job("a3", A, "CVS Health"), job("b1", B, "Target"), job("b2", B, "Target"), job("c1", C, "The Home Depot")] });
    mount("list=scbc&limit=3");
    await screen.findByText("Role a1");
    expect(invoked[0]).toMatchObject({ limit: WIDGET_LIST_PAGE, country: "US", offset: 0 });
    expect(shownIds()).toEqual(["a1", "b1", "c1"]);
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    await screen.findByText("Role a2");
    // The rest came from the page it already had: no second read.
    expect(invoked).toHaveLength(1);
    expect(shownIds()).toEqual(["a1", "b1", "c1", "a2", "b2", "a3"]);
    await waitFor(() => expect(document.querySelector("[data-embed-more]")).toBeNull());
  });

  it("pages on from the board's own next offset, never repeats a row, and keeps Show more through a page of repeats", async () => {
    const first = [job("a1", A, "CVS Health"), job("b1", B, "Target"), job("c1", C, "The Home Depot")];
    answer = (b) => {
      const off = Number(b.offset);
      if (off === 0) return { total: 9, hasMore: true, nextOffset: 3, jobs: first };
      if (off < 9) return { total: 9, hasMore: true, nextOffset: off + 2, jobs: first.slice(0, 2) };
      return { total: 9, hasMore: false, nextOffset: off + 2, jobs: [first[0], job("a2", A, "CVS Health"), job("d1", "jpmc~~CX_1001", "JPMorgan Chase")] };
    };
    mount("list=scbc&limit=3");
    await screen.findByText("Role a1");
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    // Three pages of nothing new: the button stays, the rows do not change.
    await waitFor(() => expect(invoked).toHaveLength(4));
    await waitFor(() => expect((document.querySelector("[data-embed-more]") as HTMLButtonElement | null)?.disabled).toBe(false));
    expect(shownIds()).toEqual(["a1", "b1", "c1"]);
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    await screen.findByText("Role d1");
    expect(invoked.map((b) => b.offset)).toEqual([0, 3, 5, 7, 9]);
    const ids = shownIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["a1", "b1", "c1", "a2", "d1"]);
    await waitFor(() => expect(document.querySelector("[data-embed-more]")).toBeNull());
  });

  it("an older search's page never lands in a newer one", async () => {
    let release: (a: Answer) => void = () => {};
    answer = (b) => {
      if (b.location) return { total: 0, hasMore: false, jobs: [] };
      if (Number(b.offset) === 0) return { total: 9, hasMore: true, nextOffset: 3, jobs: [job("a1", A, "CVS Health"), job("b1", B, "Target"), job("c1", C, "The Home Depot")] };
      return new Promise<Answer>((r) => { release = r; });
    };
    mount("list=scbc&limit=3&location=Nowhere,%20ND");
    await waitFor(() => expect(document.querySelector("[data-embed-anywhere]")).toBeTruthy());
    fireEvent.click(document.querySelector("[data-embed-anywhere]")!);
    await screen.findByText("Role a1");
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    await waitFor(() => expect(invoked.some((b) => Number(b.offset) === 3)).toBe(true));
    // Back to the place while that page is still loading.
    fireEvent.click(document.querySelector("[data-embed-back] button")!);
    await waitFor(() => expect(document.querySelector("[data-embed-empty]")).toBeTruthy());
    release({ total: 9, hasMore: false, jobs: [job("stale1", A, "CVS Health")] });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Role stale1")).toBeNull();
    expect(document.querySelector("[data-embed-empty]")).toBeTruthy();
  });

  it("says so when a place has none, and offers the same search without the place", async () => {
    answer = (b) => (b.location ? { total: 0, jobs: [] } : { total: 1, jobs: [rows[0]] });
    mount("list=scbc&location=Nowhere,%20ND");
    const empty = await waitFor(() => {
      const el = document.querySelector("[data-embed-empty]");
      if (!el) throw new Error("not yet");
      return el;
    });
    expect(empty.textContent).toContain("Nowhere, ND");
    expect(document.querySelector("[data-embed-list-notice]")).toBeTruthy();
    fireEvent.click(document.querySelector("[data-embed-anywhere]")!);
    await screen.findByText("Pharmacy Technician");
    expect(invoked[1].location).toBeUndefined();
    expect(invoked[1].companies).toEqual(listTokens(SCBC_LIST));
    // And a way back to the place it was set for.
    const back = document.querySelector("[data-embed-back] button")!;
    expect(back.textContent).toContain("Nowhere, ND");
    fireEvent.click(back);
    await waitFor(() => expect(document.querySelector("[data-embed-empty]")).toBeTruthy());
    expect(invoked[2].location).toBe("Nowhere, ND");
    expect(document.querySelector("[data-embed-back]")).toBeNull();
  });

  it("an unknown list fails closed: no rows, one line saying so, never the general board", async () => {
    answer = () => ({ total: 1, jobs: [rows[0]] });
    mount("list=scbs&host=realjobs.example");
    const line = await waitFor(() => {
      const el = document.querySelector("[data-embed-list-unknown]");
      if (!el) throw new Error("not yet");
      return el;
    });
    expect(line.textContent).toContain("don't recognise");
    await new Promise((r) => setTimeout(r, 20));
    expect(invoked).toHaveLength(0);
    expect(document.querySelectorAll("li")).toHaveLength(0);
    expect(screen.queryByText("Pharmacy Technician")).toBeNull();
    expect(document.querySelector("[data-embed-see-all]")).toBeNull();
    expect(document.querySelector("[data-embed-alerts]")).toBeNull();
    expect(document.body.innerHTML).not.toContain("realjobs");
  });

  it("names no sentence per row for a screen reader, and the frame's skip link has its target", async () => {
    answer = () => ({ total: 2, jobs: rows });
    mount("list=scbc");
    await screen.findByText("Pharmacy Technician");
    expect(document.querySelector("[data-embed-list-tag] .sr-only")).toBeNull();
    expect(document.getElementById("main-content")?.hasAttribute("data-embed-board")).toBe(true);
  });
});

describe("the code a partner pastes", () => {
  it("is the div with data-list and the script", () => {
    expect(widgetSnippet({ ...SC, location: "Houston, TX" }, "Jobs on Resume Booster")).toBe(
      `<div class="resumebooster-jobs" data-location="Houston, TX" data-list="scbc">\n  <a href="https://resumebooster.work/jobs?location=Houston%2C+TX&amp;utm_source=partner-sc&amp;utm_medium=widget&amp;utm_campaign=job_board_widget">Jobs on Resume Booster</a>\n</div>\n<script src="https://resumebooster.work/embed.js" async></script>`,
    );
  });

  it("the builder offers the list and prints data-list=\"scbc\"", () => {
    render(<HelmetProvider><MemoryRouter><JobWidgetPage /></MemoryRouter></HelmetProvider>);
    const code = () => document.querySelector("[data-widget-code]")!.textContent!;
    expect(code()).not.toContain("data-list");
    fireEvent.change(screen.getByLabelText("Employers"), { target: { value: "scbc" } });
    expect(code()).toContain('data-list="scbc"');
    const note = document.querySelector("[data-widget-list-note]")!;
    expect(note.textContent).toContain(`we carry ${SCBC_LIST.employers.length} of its members`);
    expect(document.querySelector("[data-widget-csp]")!.textContent).toContain("https://resumebooster.work in its script-src and frame-src");
    expect(document.querySelector("[data-widget-preview]")!.getAttribute("src")).toContain("list=scbc");
    const ready = document.querySelector("[data-ready-board='Second-chance employers (Second Chance Business Coalition)'] textarea") as HTMLTextAreaElement;
    expect(ready.value).toContain('data-list="scbc"');
  });
});

describe("the strings, in every language", () => {
  const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
  const load = (l: string) => JSON.parse(readFileSync(`src/i18n/shards/job-widget/${l}.json`, "utf8")).jobWidget;
  const en = load("en");
  const keys = [
    ...Object.keys(en.list).map((k) => ["list", k] as const),
    ...["readyList", "employers", "employersAll", "employersListNote", "csp"].map((k) => ["page", k] as const),
  ];
  const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
  it("German says which employers' jobs and keeps the term second chance", () => {
    const de = load("de");
    expect(de.list.anywhere).toBe("Stellen dieser Arbeitgeber an allen Orten zeigen");
    expect(de.page.readyList).toContain("Second-Chance-Arbeitgeber");
  });
  for (const l of LANGS) {
    it(`${l} carries every list string with English's placeholders, no digits, and no "felon"`, () => {
      const d = load(l);
      for (const [g, k] of keys) {
        const v = d[g][k];
        expect(typeof v, `${l} ${g}.${k}`).toBe("string");
        expect(ph(v), `${l} ${g}.${k}`).toEqual(ph(en[g][k]));
        expect(v, `${l} ${g}.${k}`).not.toMatch(/\d/);
        expect(v.toLowerCase(), `${l} ${g}.${k}`).not.toContain("felon");
      }
    });
  }
});
