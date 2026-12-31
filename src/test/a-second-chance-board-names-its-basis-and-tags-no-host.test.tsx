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
 *   - embed.js mounts divs added after load, a div that gains the class, and a
 *     clone of a mounted div, forgets frames taken off the page, and passes an
 *     empty data-list through (that board fails closed and is quiet);
 *   - every control puts focus where its answer lands, one polite live region
 *     says how many more jobs came, "Show more" stays mixed between employers
 *     while the board has more, reads at most three pages a press, and the
 *     board says when it has shown everything (or the newest hundred);
 *   - the builder prints data-list="scbc" and says what a list board does not do;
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

// jsdom runs no module scripts; every browser the board runs in does, and embed.js checks (it keeps the link otherwise).
Object.defineProperty(HTMLScriptElement.prototype, "noModule", { configurable: true, value: false });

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
    // A list asked for but left empty or blank names no list we hold: unknown, never every employer.
    for (const qs of ["list=", "list=%20%20", "list"]) {
      expect(parseWidgetParams(new URLSearchParams(qs)).list, qs).toBeNull();
      expect(parseWidgetParams(new URLSearchParams(qs)).listUnknown, qs).toBe(true);
    }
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

  const embed = () => {
    // eslint-disable-next-line no-new-func
    new Function(readFileSync("public/embed.js", "utf8"))();
    return (window as unknown as { __resumeboosterJobs: { count: () => number } }).__resumeboosterJobs;
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it("passes an empty or blank data-list through, quiet, and names the frame for the list", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list=""></div><div class="${WIDGET_CLASS}" data-list="  "></div><div class="${WIDGET_CLASS}" data-list="scbc"></div><div class="${WIDGET_CLASS}" data-list="scbc" data-title="Fair-chance jobs"></div><div class="${WIDGET_CLASS}"></div>`;
    embed();
    const frames = Array.from(document.querySelectorAll("iframe"));
    const [a, b] = frames.map((f) => new URL(f.src));
    expect(a.searchParams.has("list")).toBe(true);
    expect(a.searchParams.get("list")).toBe("");
    expect(a.searchParams.has("host")).toBe(false);
    expect(b.searchParams.get("list")).toBe("  ");
    expect(b.searchParams.has("host")).toBe(false);
    for (const f of frames.slice(0, 2)) expect(f.getAttribute("referrerpolicy")).toBe("no-referrer");
    // The board reads both as a list it does not hold.
    expect(parseWidgetParams(a.searchParams).listUnknown).toBe(true);
    expect(parseWidgetParams(b.searchParams).listUnknown).toBe(true);
    expect(frames.map((f) => f.title)).toEqual(["Jobs", "Jobs", "Second Chance Business Coalition employers' jobs", "Fair-chance jobs", "Jobs"]);
    stopEmbed();
  });

  it("mounts a clone of a mounted div again, mounts a div that gains the class, and forgets frames taken off the page", async () => {
    document.body.innerHTML = `<div id="one" class="${WIDGET_CLASS}" data-list="scbc"></div><div id="later" data-field="healthcare"></div>`;
    const api = embed();
    expect(api.count()).toBe(1);
    const one = document.getElementById("one")!;
    // A page builder's deep copy carries the mark and a copy of the frame, but not the frame we made.
    const deep = one.cloneNode(true) as HTMLElement;
    deep.id = "deep";
    // A shallow copy carries the mark and no frame at all.
    const shallow = one.cloneNode(false) as HTMLElement;
    shallow.id = "shallow";
    document.body.append(deep, shallow);
    await tick();
    for (const id of ["one", "deep", "shallow"]) expect(document.querySelectorAll(`#${id} > iframe`), id).toHaveLength(1);
    const ids = ["one", "deep", "shallow"].map((id) => new URL(document.querySelector<HTMLIFrameElement>(`#${id} > iframe`)!.src).searchParams.get("wid"));
    expect(new Set(ids).size).toBe(3);
    expect(api.count()).toBe(3);
    // Mounted once: the observer sees its own frames and does nothing more.
    await tick();
    expect(document.querySelectorAll("iframe")).toHaveLength(3);
    // A div that gains the class later.
    document.getElementById("later")!.classList.add(WIDGET_CLASS);
    await tick();
    expect(document.querySelectorAll("#later > iframe")).toHaveLength(1);
    expect(api.count()).toBe(4);
    // Taken off the page: forgotten.
    deep.remove();
    shallow.remove();
    await tick();
    expect(api.count()).toBe(2);
    stopEmbed();
  });

  it("a height message for a frame no longer on the page forgets it, even with the observer stopped", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"></div>`;
    const api = embed();
    (window as unknown as { __resumeboosterJobs: { stop: () => void } }).__resumeboosterJobs.stop();
    const f = document.querySelector("iframe")!;
    const id = new URL(f.src).searchParams.get("wid");
    f.parentElement!.remove();
    expect(api.count()).toBe(1);
    window.dispatchEvent(new MessageEvent("message", { origin: "https://resumebooster.work", data: { type: "resumebooster-jobs:height", id, height: 500 } }));
    expect(api.count()).toBe(0);
    // An id that names the prototype is nobody's frame.
    expect(() => window.dispatchEvent(new MessageEvent("message", { origin: "https://resumebooster.work", data: { type: "resumebooster-jobs:height", id: "__proto__", height: 500 } }))).not.toThrow();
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
      if (off < 11) return { total: 9, hasMore: true, nextOffset: off + 2, jobs: first.slice(0, 2) };
      return { total: 9, hasMore: false, nextOffset: off + 2, jobs: [first[0], job("a2", A, "CVS Health"), job("d1", "jpmc~~CX_1001", "JPMorgan Chase")] };
    };
    mount("list=scbc&limit=3");
    await screen.findByText("Role a1");
    // The first step read a second page to have two steps in hand (it was all repeats).
    expect(invoked.map((b) => b.offset)).toEqual([0, 3]);
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    // Three pages of nothing new, and no more than three: the button stays, the rows do not change.
    await waitFor(() => expect(invoked).toHaveLength(5));
    await waitFor(() => expect(document.querySelector("[data-embed-more]")?.getAttribute("aria-disabled")).toBeNull());
    expect(invoked).toHaveLength(5);
    expect(shownIds()).toEqual(["a1", "b1", "c1"]);
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    await screen.findByText("Role d1");
    expect(invoked.map((b) => b.offset)).toEqual([0, 3, 5, 7, 9, 11]);
    const ids = shownIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["a1", "b1", "c1", "a2", "d1"]);
    await waitFor(() => expect(document.querySelector("[data-embed-more]")).toBeNull());
  });

  it("an older search's page never lands in a newer one", async () => {
    let release: (a: Answer) => void = () => {};
    answer = (b) => {
      if (b.location) return { total: 0, hasMore: false, jobs: [] };
      // Two steps in hand at first, so the first step needs no second read.
      if (Number(b.offset) === 0) return { total: 9, hasMore: true, nextOffset: 6, jobs: [job("a1", A, "CVS Health"), job("b1", B, "Target"), job("c1", C, "The Home Depot"), job("a2", A, "CVS Health"), job("b2", B, "Target"), job("c2", C, "The Home Depot")] };
      return new Promise<Answer>((r) => { release = r; });
    };
    mount("list=scbc&limit=3&location=Nowhere,%20ND");
    await waitFor(() => expect(document.querySelector("[data-embed-anywhere]")).toBeTruthy());
    fireEvent.click(document.querySelector("[data-embed-anywhere]")!);
    await screen.findByText("Role a1");
    fireEvent.click(document.querySelector("[data-embed-more]")!);
    await waitFor(() => expect(invoked.some((b) => Number(b.offset) === 6)).toBe(true));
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
    expect(line.textContent).toContain("don't recognize");
    await new Promise((r) => setTimeout(r, 20));
    expect(invoked).toHaveLength(0);
    expect(document.querySelectorAll("li")).toHaveLength(0);
    expect(screen.queryByText("Pharmacy Technician")).toBeNull();
    expect(document.querySelector("[data-embed-see-all]")).toBeNull();
    expect(document.querySelector("[data-embed-alerts]")).toBeNull();
    expect(document.body.innerHTML).not.toContain("realjobs");
  });

  it("says the notice once, never per row, explains the tag in visible text, and labels the board by its heading", async () => {
    answer = () => ({ total: 2, jobs: rows });
    mount("list=scbc");
    await screen.findByText("Pharmacy Technician");
    const main = document.getElementById("main-content")!;
    expect(main.hasAttribute("data-embed-board")).toBe(true);
    const h1 = document.querySelector("h1")!;
    expect(main.getAttribute("aria-labelledby")).toBe(h1.id);
    expect(h1.id).not.toBe("");
    // The tag's meaning is in the notice, visible, once.
    const note = document.querySelector("[data-embed-list-notice] [data-embed-tag-note]")!;
    expect(note.textContent).toContain("Second Chance Business Coalition member");
    expect(note.textContent).toContain("not a statement about the job");
    expect(note.closest(".sr-only")).toBeNull();
    // No row carries any of it: no hidden text, no description, no label, and no words from the notice.
    const phrases = ["background check", "criminal record", "statement about", "by law", "commit", "employer-level", "List checked", "Second Chance Business Coalition, "];
    for (const li of Array.from(document.querySelectorAll("li"))) {
      expect(li.querySelector(".sr-only, [aria-describedby], [aria-label], [aria-description]"), li.textContent!).toBeNull();
      for (const ph of phrases) expect(li.textContent, ph).not.toContain(ph);
    }
    // The tag keeps its hover title, and the rows' text is only title, employer, place, date and tag.
    const tagged = document.querySelector("[data-embed-list-tag]")!.closest("li")!;
    expect(tagged.textContent).toMatch(/^Pharmacy TechnicianCVS HealthHouston, TX(Posted [A-Za-z]+ \d+)?Second Chance Business Coalition member$/);
    expect(document.querySelector("[data-embed-list-tag]")!.getAttribute("title")).toContain("Not a statement about this job");
    // The notice names the legal limit concretely.
    expect(document.querySelector("[data-embed-list-notice]")!.textContent).toContain("US federal law bars banks and insurers from employing people with certain convictions unless a regulator consents");
  });

  it("an empty data-list is an unknown list: the notice for it, a neutral heading, no call, no host", async () => {
    answer = () => ({ total: 1, jobs: [rows[0]] });
    for (const qs of ["list=", "list=%20%20"]) {
      mount(`${qs}&host=realjobs.example`);
      const line = await waitFor(() => {
        const el = document.querySelector("[data-embed-list-unknown]");
        if (!el) throw new Error("not yet");
        return el;
      });
      expect(line.textContent).toContain("don't recognize");
      expect(document.querySelector("h1")!.textContent).toBe("Jobs");
      expect(document.body.innerHTML).not.toContain("realjobs");
      expect(document.querySelector("[data-embed-see-all]")).toBeNull();
      cleanup();
    }
    await new Promise((r) => setTimeout(r, 20));
    expect(invoked).toHaveLength(0);
  });
});

describe("a list board's controls: focus, the live region, variety, and where it ends", () => {
  const A = "cvshealth~wd1~CVS_Health_Careers", B = "target~wd5~targetcareers", C = "homedepot~wd5~careerdepot";
  const TOK: Record<string, string> = { A, B, C };
  const job = (id: string) => ({ id, title: `Role ${id}`, company: `Employer ${id[0]}`, token: TOK[id[0]], location: "New York, NY" });
  const mount = (qs: string) => {
    window.history.replaceState(null, "", `/embed/jobs?${qs}`);
    return render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
  };
  const rowLinks = () => Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-embed-row]"));
  const ids = () => rowLinks().map((a) => (a.querySelector("span > span")!.textContent ?? "").replace(/^Role /, ""));
  const moreBtn = () => document.querySelector<HTMLButtonElement>("[data-embed-more]");
  const live = () => (document.querySelector("[data-embed-live]")!.textContent ?? "").replace(/\u00a0/g, "").trim();
  const press = (el: HTMLElement) => { el.focus(); fireEvent.click(el); };
  const broken = { total: 0, jobs: null } as unknown as Answer;

  /**
   * A board of three employers where A dominates: its first page is 45 A, 3 B and 2 C; every later page is
   * 48 A, one B and one C. Fifty rows a page, twelve pages, the board's own next offset and hasMore.
   */
  const lopsided = () => {
    const all: string[] = [];
    for (let p = 0; p < 12; p++) {
      for (let i = 0; i < 50; i++) {
        const e = p === 0 ? ([1, 10, 20].includes(i) ? "B" : [5, 30].includes(i) ? "C" : "A") : i === 7 ? "B" : i === 40 ? "C" : "A";
        all.push(`${e}-${p}-${i}`);
      }
    }
    return (b: Record<string, unknown>): Answer => {
      const off = Number(b.offset);
      const page = all.slice(off, off + Number(b.limit));
      return { total: all.length, jobs: page.map(job), hasMore: off + page.length < all.length, nextOffset: off + page.length };
    };
  };

  it("stays mixed at every step while the board has more, in at most two reads a press, and stops at the hundredth row", async () => {
    answer = lopsided();
    mount("list=scbc&limit=10&location=New%20York,%20NY");
    await screen.findByText("Role A-0-0");
    const steps: string[][] = [ids()];
    for (let k = 1; k < 10; k++) {
      const before = invoked.length;
      press(moreBtn()!);
      await waitFor(() => expect(rowLinks()).toHaveLength(10 * (k + 1)));
      expect(invoked.length - before, `step ${k}`).toBeLessThanOrEqual(2);
      steps.push(ids().slice(10 * k));
      // Focus lands on the first new row, and the live region says how many came.
      await waitFor(() => expect(document.activeElement).toBe(rowLinks()[10 * k]));
      expect(live()).toBe("10 more jobs");
    }
    for (const [k, step] of steps.entries()) expect(new Set(step.map((id) => id[0])).size, `step ${k}: ${step.join(",")}`).toBeGreaterThan(1);
    const all = ids();
    expect(new Set(all).size).toBe(100);
    // The hundredth row: no more button, and the line that says so.
    expect(moreBtn()).toBeNull();
    const end = document.querySelector("[data-embed-end]")!;
    expect(end.getAttribute("data-embed-end")).toBe("cap");
    expect(end.textContent).toBe("That's the newest 100 jobs. Add role words to narrow it.");
  });

  it("at twenty-five a step, the cap is four presses and its end line", async () => {
    answer = lopsided();
    mount("list=scbc&limit=25");
    await screen.findByText("Role A-0-0");
    for (let k = 1; k < 4; k++) {
      press(moreBtn()!);
      await waitFor(() => expect(rowLinks()).toHaveLength(25 * (k + 1)));
    }
    expect(moreBtn()).toBeNull();
    expect(document.querySelector("[data-embed-end]")!.getAttribute("data-embed-end")).toBe("cap");
  });

  it("when the board says it has no more, it shows what it has and says that is every job", async () => {
    answer = () => ({ total: 5, hasMore: false, jobs: ["A1", "B1", "C1", "A2", "B2"].map(job) });
    mount("list=scbc&limit=10");
    await screen.findByText("Role A1");
    expect(rowLinks()).toHaveLength(5);
    expect(moreBtn()).toBeNull();
    const end = document.querySelector("[data-embed-end]")!;
    expect(end.getAttribute("data-embed-end")).toBe("all");
    expect(end.textContent).toBe("That's every job we have for this search.");
    expect(invoked).toHaveLength(1);
    expect(live()).toBe("");
  });

  it("an ordinary board shows no end line", async () => {
    answer = () => ({ total: 1, jobs: [job("A1")] });
    mount("limit=10");
    await screen.findByText("Role A1");
    expect(document.querySelector("[data-embed-end]")).toBeNull();
  });

  it("says one more job, singular, and the step's count each time", async () => {
    answer = () => ({ total: 4, hasMore: false, jobs: ["A1", "B1", "C1", "A2"].map(job) });
    mount("list=scbc&limit=3");
    await screen.findByText("Role A1");
    const live1 = document.querySelector("[data-embed-live]")!;
    expect(live1.getAttribute("aria-live")).toBe("polite");
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(1);
    press(moreBtn()!);
    await screen.findByText("Role A2");
    expect(live()).toBe("1 more job");
    await waitFor(() => expect(document.activeElement).toBe(rowLinks()[3]));
    // The board ended with that step: the end line follows the rows.
    expect(document.querySelector("[data-embed-end]")!.getAttribute("data-embed-end")).toBe("all");
  });

  it("reads at most three pages a press, and after two presses that brought nothing new it ends", async () => {
    const first = ["A1", "B1", "C1"].map(job);
    answer = (b) => (Number(b.offset) === 0
      ? { total: 99, hasMore: true, nextOffset: 3, jobs: first }
      : { total: 99, hasMore: true, nextOffset: Number(b.offset) + 3, jobs: first });
    mount("list=scbc&limit=3");
    await screen.findByText("Role A1");
    expect(invoked).toHaveLength(2);
    press(moreBtn()!);
    await waitFor(() => expect(live()).toBe("No jobs found"));
    expect(invoked).toHaveLength(5);
    // Nothing came: the button stays, with focus on it.
    expect(moreBtn()).toBeTruthy();
    expect(document.activeElement).toBe(moreBtn());
    expect(moreBtn()!.getAttribute("aria-disabled")).toBeNull();
    press(moreBtn()!);
    await waitFor(() => expect(moreBtn()).toBeNull());
    expect(invoked).toHaveLength(8);
    const end = document.querySelector<HTMLElement>("[data-embed-end]")!;
    expect(end.getAttribute("data-embed-end")).toBe("all");
    await waitFor(() => expect(document.activeElement).toBe(end));
    expect(ids()).toEqual(["A1", "B1", "C1"]);
  });

  it("while it reads, Show more stays focusable (aria-disabled, not disabled) and a second press does nothing", async () => {
    let release: (a: Answer) => void = () => {};
    answer = (b) => (Number(b.offset) === 0
      ? { total: 99, hasMore: true, nextOffset: 6, jobs: ["A1", "B1", "C1", "A2", "B2", "C2"].map(job) }
      : new Promise<Answer>((r) => { release = r; }));
    mount("list=scbc&limit=3");
    await screen.findByText("Role A1");
    press(moreBtn()!);
    // It had six in hand: three shown, three left, so it reads on for a second step's worth.
    await waitFor(() => expect(moreBtn()!.getAttribute("aria-disabled")).toBe("true"));
    expect(moreBtn()!.disabled).toBe(false);
    expect(document.activeElement).toBe(moreBtn());
    const calls = invoked.length;
    fireEvent.click(moreBtn()!);
    fireEvent.click(moreBtn()!);
    expect(invoked).toHaveLength(calls);
    release({ total: 99, hasMore: false, jobs: ["A3", "B3"].map(job) });
    await screen.findByText("Role A2");
    expect(moreBtn()!.getAttribute("aria-disabled")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(rowLinks()[3]));
  });

  it("an initial load that fails offers Retry; Retry lands focus on the first row once the rows come", async () => {
    let n = 0;
    answer = () => (n++ < 2 ? broken : { total: 3, hasMore: false, jobs: ["A1", "B1", "C1"].map(job) });
    mount("list=scbc&limit=3");
    const retry = await waitFor(() => {
      const el = document.querySelector<HTMLButtonElement>("[data-embed-retry]");
      if (!el) throw new Error("not yet");
      return el;
    });
    // Fails again: focus on the new Retry.
    press(retry);
    await waitFor(() => expect(invoked).toHaveLength(2));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-embed-retry]")));
    press(document.querySelector<HTMLButtonElement>("[data-embed-retry]")!);
    await screen.findByText("Role A1");
    await waitFor(() => expect(document.activeElement).toBe(rowLinks()[0]));
  });

  it("a Show more that fails says so on the button, and pressing it again lands focus on the first new row", async () => {
    let fails = 2;
    answer = (b) => {
      if (Number(b.offset) === 0) return { total: 99, hasMore: true, nextOffset: 3, jobs: ["A1", "B1", "C1"].map(job) };
      if (fails > 0) { fails--; return broken; }
      return { total: 99, hasMore: false, nextOffset: 9, jobs: ["A2", "B2", "C2"].map(job) };
    };
    mount("list=scbc&limit=3");
    // The first step's extra read (only for variety) fails: the step it has still shows.
    await screen.findByText("Role A1");
    expect(invoked).toHaveLength(2);
    expect(document.querySelector("[data-embed-retry]")).toBeNull();
    // The next step needs its read, and it fails: the button says so, nothing is lost.
    press(moreBtn()!);
    await waitFor(() => expect(moreBtn()!.textContent).toContain("More jobs could not load"));
    expect(rowLinks()).toHaveLength(3);
    expect(document.activeElement).toBe(moreBtn());
    press(moreBtn()!);
    await screen.findByText("Role A2");
    expect(rowLinks()).toHaveLength(6);
    await waitFor(() => expect(document.activeElement).toBe(rowLinks()[3]));
    expect(live()).toBe("3 more jobs");
  });

  it("Show their jobs in every place, and Back, put focus on the heading; an empty answer is announced", async () => {
    answer = (b) => (b.location ? { total: 0, hasMore: false, jobs: [] } : { total: 2, hasMore: false, jobs: ["A1", "B1"].map(job) });
    mount("list=scbc&location=Nowhere,%20ND");
    const anywhere = await waitFor(() => {
      const el = document.querySelector<HTMLButtonElement>("[data-embed-anywhere]");
      if (!el) throw new Error("not yet");
      return el;
    });
    const h1 = document.querySelector("h1")!;
    expect(h1.getAttribute("tabindex")).toBe("-1");
    press(anywhere);
    expect(document.activeElement).toBe(h1);
    await screen.findByText("Role A1");
    expect(document.activeElement).toBe(h1);
    press(document.querySelector<HTMLButtonElement>("[data-embed-back] button")!);
    expect(document.activeElement).toBe(h1);
    await waitFor(() => expect(document.querySelector("[data-embed-empty]")).toBeTruthy());
    expect(document.activeElement).toBe(h1);
    await waitFor(() => expect(live()).toBe("No jobs found"));
  });

  it("lets the place line wrap under the heading instead of cutting it", async () => {
    answer = () => ({ total: 1, jobs: [job("A1")] });
    mount("list=scbc&location=Los%20Angeles,%20CA");
    await screen.findByText("Role A1");
    const where = document.querySelector("[data-embed-where]")!;
    expect(where.textContent).toBe("Los Angeles, CA");
    expect(where.className).not.toContain("truncate");
    expect(where.parentElement!.className).toContain("flex-wrap");
  });
});

describe("the code a partner pastes", () => {
  it("is the div with data-list and the script", () => {
    expect(widgetSnippet({ ...SC, location: "Houston, TX" }, "Jobs on Resume Booster")).toBe(
      `<div class="resumebooster-jobs" data-location="Houston, TX" data-list="scbc">\n  <a href="https://resumebooster.work/jobs?location=Houston%2C+TX&amp;utm_source=partner-sc&amp;utm_medium=widget&amp;utm_campaign=job_board_widget" rel="nofollow noreferrer">Jobs on Resume Booster</a>\n</div>\n<p class="resumebooster-credit" data-rb-credit="">Jobs from <a href="https://resumebooster.work/jobs/second-chance?utm_source=partner-sc&amp;utm_medium=widget&amp;utm_campaign=credit" rel="nofollow noreferrer">Resume Booster</a></p>\n<script src="https://resumebooster.work/embed.js" async referrerpolicy="no-referrer"></script>`,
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
    const limits = document.querySelector("[data-widget-list-limits]")!.textContent!;
    expect(limits).toContain("US-only");
    expect(limits).toContain("up to 100 jobs");
    expect(limits).toContain("no email alerts");
    expect(limits).toContain('data-source="your-tag"');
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
    ...["readyList", "employers", "employersAll", "employersListNote", "employersListLimits", "csp"].map((k) => ["page", k] as const),
  ];
  const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
  it("German says which employers' jobs and keeps the term second chance", () => {
    const de = load("de");
    expect(de.list.anywhere).toBe("Stellen dieser Arbeitgeber überall anzeigen");
    expect(de.page.readyList).toBe("Arbeitgeber mit Second-Chance-Zusage ({{list}})");
  });
  // The notice names the legal limit as it stands (review round 3, 2026-12-29): US federal law, banks and
  // insurers, certain convictions, and a regulator's consent; never a flat "cannot hire".
  const LAW: Record<string, string> = {
    en: "a background check may still apply, and US federal law bars banks and insurers from employing people with certain convictions unless a regulator consents. List checked {{date}}.",
    "en-GB": "a background check may still apply, and US federal law bars banks and insurers from employing people with certain convictions unless a regulator consents. List checked {{date}}.",
    de: "und nach US-Bundesrecht dürfen Banken und Versicherer Menschen mit bestimmten Vorstrafen nur mit Zustimmung einer Aufsichtsbehörde beschäftigen. Liste geprüft am {{date}}.",
    es: "y la ley federal de EE. UU. prohíbe a bancos y aseguradoras emplear a personas con ciertas condenas sin el consentimiento de un organismo regulador. Lista revisada el {{date}}.",
    fr: "et la loi fédérale américaine interdit aux banques et aux assureurs d’employer des personnes ayant certaines condamnations sans l’accord d’une autorité de contrôle. Liste vérifiée le {{date}}.",
    hi: "और अमेरिकी संघीय कानून के तहत बैंक और बीमा कंपनियाँ कुछ दोषसिद्धियों वाले लोगों को नियामक की सहमति के बिना नौकरी पर नहीं रख सकतीं। सूची {{date}} को जाँची गई।",
    nl: "en volgens de Amerikaanse federale wet mogen banken en verzekeraars mensen met bepaalde veroordelingen alleen met toestemming van een toezichthouder in dienst nemen. Lijst gecontroleerd op {{date}}.",
    pt: "e a lei federal dos EUA proíbe bancos e seguradoras de empregar pessoas com certas condenações sem o consentimento de um órgão regulador. Lista verificada em {{date}}.",
    tl: "at ayon sa pederal na batas ng US, hindi maaaring kumuha ang mga bangko at insurer ng mga taong may ilang conviction nang walang pahintulot ng regulator. Sinuri ang listahan noong {{date}}.",
  };
  const OLD_LAW = ["cannot hire", "some roles have legal limits", "nicht einstellen", "no pueden contratar", "d'embaucher", "d’embaucher", "कुछ भूमिकाओं में", "niet aannemen", "não podem contratar", "hindi puwedeng kunin"];
  for (const l of LANGS) {
    it(`${l} says in its notice that US federal law bars banks and insurers from employing some convictions without a regulator's consent`, () => {
      const n = load(l).list.notice as string;
      expect(n.endsWith(LAW[l]), `${l}: ${n}`).toBe(true);
      expect(ph(n)).toEqual(["date", "list"]);
      for (const w of OLD_LAW) expect(n, `${l} ${w}`).not.toContain(w);
    });
  }
  it("es, fr and pt also carry the many form of the count", () => {
    for (const l of ["es", "fr", "pt"]) expect(ph(load(l).list.moreCount_many), l).toEqual(["count"]);
    for (const l of LANGS) for (const k of ["moreCount_one", "moreCount_other"]) expect(ph(load(l).list[k]), `${l} ${k}`).toEqual(["count"]);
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
