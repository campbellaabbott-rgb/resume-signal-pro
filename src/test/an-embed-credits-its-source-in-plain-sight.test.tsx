/**
 * AN EMBED CREDITS ITS SOURCE IN PLAIN SIGHT (get-found round 26, 2026-12-31).
 *
 * The board is a frame, so none of its links is a link on the host's page.
 * The code a site owner copies ends with one credit line on their own page,
 * held to Google's link-spam policy (widgets: no keyword-rich, hidden or
 * low-quality links; widely distributed template links):
 *   - brand words only, the same on every board, the brand the only link;
 *   - visible: outside the board's div, and embed.js never hides a credit;
 *   - rel="nofollow" always, plus noreferrer on a quiet (list or source) board;
 *   - nothing a host or a translation can inject;
 *   - the chat tool (agent-mcp make_job_board_widget) prints the same line;
 *   - embed.js marks a hidden fallback link nofollow, gives a quiet board's
 *     links noreferrer, and leaves a pre-credit board working as before;
 *   - the builder page says what the line is, shows it under the preview, and
 *     has a partner section whose second-chance copy is about the employer's
 *     commitment, never a promise.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import {
  DEFAULT_WIDGET, WIDGET_BRAND, WIDGET_CLASS, WIDGET_CREDIT_DEFAULT, WIDGET_CREDIT_HREF, WIDGET_HEIGHT_MESSAGE,
  widgetCredit, widgetCreditRel, widgetCreditWords, widgetScriptTag, widgetSnippet, type WidgetConfig,
} from "@/lib/job-widget";
import { SCBC_LIST } from "@/lib/second-chance-list";
import JobWidgetPage, { snippetFor } from "@/pages/JobWidgetPage";
import { WIDGET_CREDIT_LINE, WIDGET_SCRIPT_TAG, widgetCode, readWidgetArgs } from "../../supabase/functions/agent-mcp/widget-tool";

const ROOT = resolve(__dirname, "../..");
const JS = readFileSync(resolve(ROOT, "public/embed.js"), "utf8");
const ORIGIN = "https://resumebooster.work";
const SHARDS = resolve(ROOT, "src/i18n/shards/job-widget");
const LOCALES = readdirSync(SHARDS).filter((f) => f.endsWith(".json"));

const parse = (html: string) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
};

describe("the credit line", () => {
  it("is a visible paragraph whose only link is the brand, to the job board, nofollow", () => {
    const html = widgetCredit(DEFAULT_WIDGET);
    expect(html).toBe(`<p class="resumebooster-credit" data-rb-credit="">Jobs from <a href="https://resumebooster.work/jobs?utm_source=widget&amp;utm_medium=widget&amp;utm_campaign=credit" rel="nofollow">Resume Booster</a></p>`);
    const p = parse(html).firstElementChild as HTMLElement;
    expect(p.tagName).toBe("P");
    expect(p.hasAttribute("hidden")).toBe(false);
    expect(p.getAttribute("style")).toBeNull();
    const links = p.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe(WIDGET_BRAND);
    // The job board, no keyword path; round 28 (owner: "Carry a campaign tag"): the credit's own campaign tag.
    expect(links[0].getAttribute("href")).toBe(`${WIDGET_CREDIT_HREF}?utm_source=widget&utm_medium=widget&utm_campaign=credit`);
    expect(WIDGET_CREDIT_HREF).toBe(`${ORIGIN}/jobs`);
  });

  it("is the same words and link on every board; only a quiet board adds noreferrer", () => {
    const healthcare: WidgetConfig = { ...DEFAULT_WIDGET, field: "healthcare", q: "nurse", location: "Austin, TX" };
    expect(widgetCredit(healthcare))
      .toBe(widgetCredit(DEFAULT_WIDGET));
    expect(widgetCreditRel(DEFAULT_WIDGET)).toBe("nofollow");
    expect(widgetCreditRel({ list: SCBC_LIST.id, source: "" })).toBe("nofollow noreferrer");
    expect(widgetCreditRel({ list: null, source: "partner-x" })).toBe("nofollow noreferrer");
    expect(widgetCreditRel({ list: null, source: "Not A Tag!" })).toBe("nofollow");
    expect(widgetCredit({ list: SCBC_LIST.id, source: "" })).toContain('rel="nofollow noreferrer"');
  });

  it("cannot be turned into markup or into a keyword link by its words", () => {
    const evil = widgetCredit(DEFAULT_WIDGET, `<img src=x onerror=alert(1)> Resume Booster "><script>`);
    expect(evil).not.toContain("<img");
    expect(evil).not.toContain("<script>");
    expect(parse(evil).querySelectorAll("a")).toHaveLength(1);
    expect(parse(evil).querySelector("a")!.textContent).toBe(WIDGET_BRAND);
    // Words without the brand, or with it twice, fall back to the English line.
    expect(widgetCredit(DEFAULT_WIDGET, "Best cheap jobs online")).toBe(widgetCredit(DEFAULT_WIDGET));
    expect(widgetCredit(DEFAULT_WIDGET, "Resume Booster Resume Booster")).toBe(widgetCredit(DEFAULT_WIDGET));
    // The builder's preview uses the same words the code carries.
    expect(widgetCreditWords("Resume Booster Resume Booster")).toBe(WIDGET_CREDIT_DEFAULT);
    expect(widgetCreditWords("Jobs von Resume Booster")).toBe("Jobs von Resume Booster");
  });

  it("holds the brand once in every language, and the note quotes the line", () => {
    expect(LOCALES).toHaveLength(9);
    for (const f of LOCALES) {
      const page = JSON.parse(readFileSync(resolve(SHARDS, f), "utf8")).jobWidget.page;
      expect(page.credit.split("{{brand}}"), f).toHaveLength(2);
      expect(page.creditNote, f).toContain("{{credit}}");
      expect(page.creditNote, f).toContain('rel="nofollow"');
      for (const k of ["partnersTitle", "partnersLead", "partnersBasis", "partnersPrivacy"]) expect(typeof page[k], `${f} ${k}`).toBe("string");
      expect(page.partnersLead, f).toContain("{{list}}");
      expect(page.partnersBasis, f).toContain("{{list}}");
      const all = JSON.stringify(page).toLowerCase();
      expect(all, f).not.toMatch(/felon/);
      expect(all, f).not.toMatch(/gemini|copilot|perplexity|cursor|usajobs/);
    }
  });
});

describe("the code a site owner copies", () => {
  const link = () => "Jobs";
  it("carries the credit once, after the boards and before the script, in every mode", () => {
    for (const code of [
      snippetFor("all", DEFAULT_WIDGET, "healthcare", [], link),
      snippetFor("one", DEFAULT_WIDGET, "healthcare", [], link),
      snippetFor("each", DEFAULT_WIDGET, "healthcare", ["engineering", "healthcare", "sales"], link),
      widgetSnippet(DEFAULT_WIDGET, "Jobs"),
    ]) {
      expect(code.match(/resumebooster-credit/g)).toHaveLength(1);
      const credit = code.indexOf("resumebooster-credit");
      expect(credit).toBeGreaterThan(code.lastIndexOf("</div>"));
      expect(credit).toBeLessThan(code.indexOf("<script "));
      // Outside every board div, so no embed.js (old or new) ever hides it.
      const host = parse(code.replace(/<script[^>]*><\/script>/, ""));
      expect(host.querySelector(`.${WIDGET_CLASS} .resumebooster-credit`)).toBeNull();
    }
    // A div alone (the builder's each-board pieces) carries no credit.
    expect(widgetSnippet(DEFAULT_WIDGET, "Jobs", false)).not.toContain("resumebooster-credit");
  });

  it("marks the div's own link nofollow, and noreferrer on a list board", () => {
    expect(widgetSnippet(DEFAULT_WIDGET, "Jobs", false)).toContain('rel="nofollow">Jobs</a>');
    expect(widgetSnippet({ ...DEFAULT_WIDGET, list: SCBC_LIST.id }, "Jobs", false)).toContain('rel="nofollow noreferrer">Jobs</a>');
  });

  it("loads the script without a referrer, so a page with a list board never names itself", () => {
    expect(widgetScriptTag()).toBe('<script src="https://resumebooster.work/embed.js" async referrerpolicy="no-referrer"></script>');
    expect(WIDGET_SCRIPT_TAG).toBe(widgetScriptTag());
  });

  it("is the same from the chat tool", () => {
    expect(WIDGET_CREDIT_LINE).toBe(widgetCredit(DEFAULT_WIDGET));
    const r = readWidgetArgs({ fields: ["healthcare", "sales"] });
    if (r.ok === false) throw new Error(r.message);
    expect(widgetCode(r.boards).match(/resumebooster-credit/g)).toHaveLength(1);
  });
});

describe("public/embed.js and the credit", () => {
  const withModules = () => Object.defineProperty(HTMLScriptElement.prototype, "noModule", { configurable: true, value: false });
  const embed = () => {
    new Function(JS)();
    return (window as unknown as { __resumeboosterJobs?: { scan: () => void; stop: () => void } }).__resumeboosterJobs!;
  };
  const speak = (f: HTMLIFrameElement, height: number) =>
    window.dispatchEvent(new MessageEvent("message", { origin: ORIGIN, source: f.contentWindow, data: { type: WIDGET_HEIGHT_MESSAGE, id: new URL(f.src).searchParams.get("wid"), height } }));
  beforeEach(() => withModules());
  afterEach(() => {
    const w = window as unknown as { __resumeboosterJobs?: { stop?: () => void } };
    w.__resumeboosterJobs?.stop?.();
    delete w.__resumeboosterJobs;
    document.body.innerHTML = "";
  });

  it("never hides a credit, inside the div or after it; the hidden fallback becomes nofollow", () => {
    document.body.innerHTML = `${widgetSnippet(DEFAULT_WIDGET, "Jobs", false).replace("</div>", `${widgetCredit(DEFAULT_WIDGET)}</div>`)}${widgetCredit(DEFAULT_WIDGET)}`;
    embed();
    const f = document.querySelector("iframe")!;
    speak(f, 300);
    const credits = document.querySelectorAll<HTMLElement>(".resumebooster-credit");
    expect(credits).toHaveLength(2);
    for (const c of credits) { expect(c.hidden).toBe(false); expect(c.style.display).toBe(""); }
    const fallback = document.querySelector<HTMLElement>(`.${WIDGET_CLASS} > a`)!;
    expect(fallback.hidden).toBe(true);
    expect(fallback.getAttribute("rel")).toBe("nofollow");
  });

  it("a board pasted before the credit works as before, its hidden link marked nofollow", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"><a href="${ORIGIN}/jobs" id="old">Jobs on Resume Booster</a></div>`;
    embed();
    const old = document.getElementById("old")!;
    expect(old.hasAttribute("rel")).toBe(false);
    expect(old.hidden).toBe(false);
    speak(document.querySelector("iframe")!, 300);
    expect(old.hidden).toBe(true);
    expect(old.getAttribute("rel")).toBe("nofollow");
    expect(document.querySelector("iframe")!.style.visibility).toBe("visible");
  });

  it("a board made quiet by hand gives the page's credit line noreferrer too", () => {
    document.body.innerHTML = `${widgetSnippet(DEFAULT_WIDGET, "Jobs", false).replace('class="resumebooster-jobs"', 'class="resumebooster-jobs" data-source="partner-x"')}\n${widgetCredit(DEFAULT_WIDGET)}`;
    embed();
    expect(document.querySelector(".resumebooster-credit a")!.getAttribute("rel")).toBe("nofollow noreferrer");
  });

  it("a credit drawn after a quiet board mounted, or marked only by its attribute, sends no referrer either", async () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list="scbc"></div>`;
    embed();
    const late = document.createElement("p");
    late.setAttribute("data-rb-credit", "");
    late.innerHTML = `Jobs from <a href="${ORIGIN}/jobs" rel="nofollow">Resume Booster</a>`;
    document.body.appendChild(late);
    await new Promise((r) => setTimeout(r, 0));
    expect(late.querySelector("a")!.getAttribute("rel")).toBe("nofollow noreferrer");
  });

  it("gives a quiet board's links noreferrer and keeps rel tokens already there", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list="scbc"><a href="${ORIGIN}/jobs" rel="noopener" id="q">Jobs</a></div><div class="${WIDGET_CLASS}"><a href="${ORIGIN}/jobs" id="loud">Jobs</a></div>`;
    embed();
    expect(document.getElementById("q")!.getAttribute("rel")).toBe("noopener noreferrer");
    expect(document.getElementById("loud")!.hasAttribute("rel")).toBe(false);
    const f = document.querySelector<HTMLIFrameElement>(`[data-list] > iframe`)!;
    speak(f, 300);
    expect(document.getElementById("q")!.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  });
});

describe("the builder page", () => {
  afterEach(() => cleanup());
  const page = () => render(<HelmetProvider><MemoryRouter><JobWidgetPage /></MemoryRouter></HelmetProvider>);

  it("says what the credit is, shows it under the preview, and prints it in the code", () => {
    page();
    expect(document.querySelector("[data-widget-credit-note]")!.textContent).toContain(`“${WIDGET_CREDIT_DEFAULT}”`);
    expect(document.querySelector("[data-widget-credit-note]")!.textContent).toContain("Keep it or delete it");
    const shown = document.querySelector("[data-widget-preview-credit]")!;
    expect(shown.textContent).toBe(WIDGET_CREDIT_DEFAULT);
    expect(shown.querySelector("a")!.getAttribute("rel")).toBe("nofollow noopener");
    expect(document.querySelector("[data-widget-code]")!.textContent).toContain(widgetCredit(DEFAULT_WIDGET));
    fireEvent.change(screen.getByLabelText("Employers"), { target: { value: "scbc" } });
    expect(document.querySelector("[data-widget-code]")!.textContent).toContain('rel="nofollow noreferrer">Resume Booster</a>');
    expect(document.querySelector("[data-widget-preview-credit] a")!.getAttribute("rel")).toBe("nofollow noreferrer noopener");
  });

  it("every ready-made board's code carries the credit once", () => {
    page();
    const codes = [...document.querySelectorAll<HTMLTextAreaElement>("[data-ready-board] textarea")].map((t) => t.value);
    expect(codes.length).toBeGreaterThan(2);
    for (const c of codes) expect(c.match(/resumebooster-credit/g)).toHaveLength(1);
  });

  it("has a partner section whose second-chance copy is the employer's commitment, never a promise", () => {
    page();
    const s = document.getElementById("partners")!;
    expect(s).not.toBeNull();
    const text = s.textContent!;
    expect(text).toContain(SCBC_LIST.name);
    expect(text).toContain("not a promise of any job");
    expect(text).toContain("background check may still apply");
    expect(text.toLowerCase()).not.toContain("felon");
    expect(text).not.toMatch(/guarantee/i);
  });
});
