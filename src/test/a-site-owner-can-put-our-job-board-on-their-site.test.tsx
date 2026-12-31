/**
 * A SITE OWNER CAN PUT OUR JOB BOARD ON THEIR SITE (owner, 2026-12-13: "make it
 * super easy for people to post a widget on their site to our job board ...
 * make sure they can post a general job board and a job board per specialty").
 *
 * Held here:
 *   - an embed address is read defensively: an unknown field is the general
 *     board, the size is clamped, text is trimmed and capped, the host is a
 *     hostname or nothing;
 *   - the board asks for the field, words, place and remote it was given, and
 *     every link out opens our pages tagged with the host site;
 *   - the builder page leads with ready-made boards (general, then one per
 *     specialty), each a whole code in its own field with its own Copy button;
 *   - its own builder prints one div per board (general, one specialty, or one
 *     per specialty picked) and the script line once;
 *   - public/embed.js reads the same attributes, sends the same height message,
 *     and sizes a frame only for a message from its own origin and frame;
 *   - the framed board draws the rows and posts its height;
 *   - the routes exist, are disallowed in robots.txt, and the header links the builder (the footer types no path but /explore: sitemap-prerender-parity B04).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const invoked: Array<{ fn: string; body: Record<string, unknown> }> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: async (fn: string, o: { body: Record<string, unknown> }) => {
        invoked.push({ fn, body: o.body });
        return {
          data: {
            total: 412,
            jobs: [
              { id: "greenhouse:acme:123", title: "Registered Nurse", company: "Acme Health", location: "Austin, TX", postedAt: "2026-12-10T00:00:00Z" },
              { id: "lever:beta:abc-def", title: "ICU Nurse", company: "Beta Clinic", location: null, workMode: "remote", postedAt: "2026-12-11T00:00:00Z" },
              { id: "breezy:gamma:9", title: "Night Nurse", company: "Gamma Care", location: "Remote", workMode: "remote", postedAt: "2026-12-12T00:00:00Z" },
            ],
          },
          error: null,
        };
      },
    },
  },
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import {
  WIDGET_ATTRS, WIDGET_CLASS, WIDGET_FIELDS, WIDGET_HEIGHT_MESSAGE, WIDGET_LIMIT_DEFAULT, WIDGET_LIMIT_MAX, WIDGET_LIMIT_MIN, DEFAULT_WIDGET,
  parseWidgetParams, widgetBoardHref, widgetEmbedSrc, widgetListBody, widgetPostingHref, widgetSnippet,
} from "@/lib/job-widget";
import EmbedJobs from "@/pages/EmbedJobs";
import JobWidgetPage, { snippetFor } from "@/pages/JobWidgetPage";

afterEach(() => { cleanup(); invoked.length = 0; });

describe("reading an embed address", () => {
  it("falls back to the general board and the default size on anything malformed", () => {
    const c = parseWidgetParams(new URLSearchParams("field=astrology&limit=9999&theme=neon&host=evil.com/<x>&remote=maybe"));
    expect(c.field).toBeNull();
    expect(c.limit).toBe(WIDGET_LIMIT_MAX);
    expect(c.theme).toBe("light");
    expect(c.host).toBe("");
    expect(c.remote).toBe(false);
    expect(parseWidgetParams(new URLSearchParams("limit=1")).limit).toBe(WIDGET_LIMIT_MIN);
    expect(parseWidgetParams(new URLSearchParams("limit=abc")).limit).toBe(WIDGET_LIMIT_DEFAULT);
  });

  it("keeps a real field, trims and caps the text, and accepts a hostname", () => {
    const c = parseWidgetParams(new URLSearchParams(`field=healthcare&q=${"  nurse  ".repeat(30)}&location=%20Austin,%20TX%20&remote=1&host=Clinic-Jobs.example.org`));
    expect(c.field).toBe("healthcare");
    expect(c.q.length).toBeLessThanOrEqual(80);
    expect(c.q.startsWith("nurse nurse")).toBe(true);
    expect(c.location).toBe("Austin, TX");
    expect(c.remote).toBe(true);
    expect(c.host).toBe("clinic-jobs.example.org");
  });
});

describe("what a board asks and where it links", () => {
  it("asks the board for its field, words, place and remote, newest first", () => {
    expect(widgetListBody({ ...DEFAULT_WIDGET, field: "healthcare", q: "nurse", location: "Austin, TX", remote: true, limit: 5 })).toMatchObject({
      action: "list", sort: "newest", limit: 5, category: "healthcare", q: "nurse", location: "Austin, TX", workMode: "remote", excludeAgencies: true,
    });
    const general = widgetListBody(DEFAULT_WIDGET);
    expect(general.category).toBeUndefined();
    expect(general.q).toBeUndefined();
  });

  it("tags every link out with the host site", () => {
    const row = new URL(widgetPostingHref("greenhouse:acme:123", "clinic.example.org"));
    expect(row.pathname).toBe("/jobs/posting/greenhouse/acme/123");
    expect(row.searchParams.get("utm_source")).toBe("clinic.example.org");
    expect(row.searchParams.get("utm_medium")).toBe("widget");
    const all = new URL(widgetBoardHref({ ...DEFAULT_WIDGET, field: "engineering", remote: true }, ""));
    expect(all.pathname).toBe("/jobs");
    expect(all.searchParams.get("category")).toBe("engineering");
    expect(all.searchParams.get("mode")).toBe("remote");
    expect(all.searchParams.get("utm_source")).toBe("widget");
  });

  it("frames /embed/jobs with the settings, the host and nothing at its default", () => {
    expect(widgetEmbedSrc(DEFAULT_WIDGET, "")).toBe("https://resumebooster.work/embed/jobs");
    expect(widgetEmbedSrc({ ...DEFAULT_WIDGET, field: "sales", limit: 5 }, "a.example")).toBe("https://resumebooster.work/embed/jobs?field=sales&limit=5&host=a.example");
  });
});

describe("the code a site owner pastes", () => {
  const link = () => "Jobs";
  it("is one div and the script for the general board, with no field", () => {
    const code = snippetFor("all", DEFAULT_WIDGET, "healthcare", [], link);
    expect(code.match(new RegExp(`class="${WIDGET_CLASS}"`, "g"))).toHaveLength(1);
    expect(code).not.toContain("data-field");
    expect(code.match(/<script /g)).toHaveLength(1);
    expect(code).toContain('<script src="https://resumebooster.work/embed.js" async referrerpolicy="no-referrer"></script>');
  });

  it("is one div per specialty picked, and the script once", () => {
    const code = snippetFor("each", DEFAULT_WIDGET, "healthcare", ["engineering", "healthcare", "sales"], link);
    expect(code.match(new RegExp(`class="${WIDGET_CLASS}"`, "g"))).toHaveLength(3);
    for (const f of ["engineering", "healthcare", "sales"]) expect(code).toContain(`data-field="${f}"`);
    expect(code.match(/<script /g)).toHaveLength(1);
  });

  it("escapes what the owner typed", () => {
    const div = widgetSnippet({ ...DEFAULT_WIDGET, q: `"><script>alert(1)</script>` }, "x", false);
    expect(div).not.toContain("<script>");
    expect(div).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("public/embed.js", () => {
  const js = readFileSync("public/embed.js", "utf8");
  // jsdom runs no module scripts; every browser the board runs in does, and embed.js checks (it keeps the link otherwise).
  Object.defineProperty(HTMLScriptElement.prototype, "noModule", { configurable: true, value: false });
  it("reads the same attributes and class, and sends the same height message", () => {
    expect(js).toContain(`var ATTRS = ${JSON.stringify([...WIDGET_ATTRS]).replace(/,/g, ", ")};`);
    expect(js).toContain(`var CLASS = "${WIDGET_CLASS}";`);
    expect(js).toContain(`var MESSAGE = "${WIDGET_HEIGHT_MESSAGE}";`);
    expect(js).toContain('"/embed/jobs?"');
  });

  it("turns each div into its own frame and sizes it only from its own origin and frame", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-field="healthcare"><a href="#">x</a></div><div class="${WIDGET_CLASS}"></div>`;
    // eslint-disable-next-line no-new-func
    new Function(js)();
    const frames = Array.from(document.querySelectorAll("iframe"));
    expect(frames).toHaveLength(2);
    const src0 = new URL(frames[0].src);
    expect(src0.origin).toBe("https://resumebooster.work");
    expect(src0.pathname).toBe("/embed/jobs");
    expect(src0.searchParams.get("field")).toBe("healthcare");
    expect(new URL(frames[1].src).searchParams.get("field")).toBeNull();
    const wid = src0.searchParams.get("wid")!;
    const send = (origin: string, source: Window | null, height: number) =>
      window.dispatchEvent(new MessageEvent("message", { origin, source, data: { type: WIDGET_HEIGHT_MESSAGE, id: wid, height } }));
    // Flat and hidden until its own frame speaks (the div's link shows meanwhile).
    send("https://evil.example", frames[0].contentWindow, 900);
    expect(frames[0].style.height).toBe("0px");
    expect(frames[0].style.visibility).toBe("hidden");
    send("https://resumebooster.work", frames[1].contentWindow, 900);
    expect(frames[0].style.height).toBe("0px");
    send("https://resumebooster.work", frames[0].contentWindow, 512);
    expect(frames[0].style.height).toBe("512px");
    expect(frames[0].style.visibility).toBe("visible");
    // A second copy of the script on the page mounts nothing twice.
    new Function(js)();
    expect(document.querySelectorAll("iframe")).toHaveLength(2);
    document.body.innerHTML = "";
    delete (window as unknown as { __resumeboosterJobs?: unknown }).__resumeboosterJobs;
  });
});

describe("the framed board", () => {
  it("draws the rows, links each to its page in a new tab, and posts its height to the host", async () => {
    window.history.replaceState(null, "", "/embed/jobs?field=healthcare&limit=5&host=clinic.example.org&wid=rbj-1");
    const parent = { postMessage: vi.fn() };
    const spy = vi.spyOn(window, "parent", "get").mockReturnValue(parent as unknown as Window);
    render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(screen.getByText("Registered Nurse")).toBeTruthy());
    expect(invoked[0]).toMatchObject({ fn: "job-board", body: { category: "healthcare", limit: 5 } });
    const a = screen.getByText("Registered Nurse").closest("a")!;
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("href")).toContain("/jobs/posting/greenhouse/acme/123?utm_source=clinic.example.org");
    expect(screen.getByText(/See all 412 jobs/)).toBeTruthy();
    const alerts = screen.getByText("Get these jobs by email").closest("a")!;
    expect(alerts.getAttribute("target")).toBe("_blank");
    expect(alerts.getAttribute("href")).toMatch(/^https:\/\/resumebooster\.work\/job-alerts\?field=healthcare&utm_source=clinic\.example\.org&utm_medium=widget/);
    await waitFor(() => expect(parent.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: WIDGET_HEIGHT_MESSAGE, id: "rbj-1" }), "*"));
    spy.mockRestore();
    window.history.replaceState(null, "", "/");
  });
});

describe("the framed board's dates and places follow our own cards' rules (2026-12-20)", () => {
  const rowText = async (title: string) => {
    render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
    return (await screen.findByText(title)).closest("a")!.textContent ?? "";
  };
  afterEach(() => vi.unstubAllEnvs());

  it("prints the employer's own day to a reader west of London, not the day before", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(new Date("2026-12-10T00:00:00Z").getDate(), "the zone did not take").toBe(9);
    expect(await rowText("Registered Nurse")).toContain("Posted Dec 10");
  });

  it("prints no posted date for a system that moves its dates, and says Remote once", async () => {
    const text = await rowText("Night Nurse");
    expect(text).not.toContain("Posted");
    expect(text.match(/Remote/g)).toHaveLength(1);
  });
});

describe("the builder page", () => {
  it("offers a general board, one specialty, or one per specialty, and prints the code for each", () => {
    render(<HelmetProvider><MemoryRouter><JobWidgetPage /></MemoryRouter></HelmetProvider>);
    const code = () => document.querySelector("[data-widget-code]")!.textContent!;
    expect(code()).not.toContain("data-field");
    fireEvent.click(screen.getByLabelText("One specialty"));
    fireEvent.change(screen.getByLabelText("Specialty"), { target: { value: "education" } });
    expect(code()).toContain('data-field="education"');
    fireEvent.click(screen.getByLabelText("A separate board for each specialty I pick"));
    expect(code().match(new RegExp(`class="${WIDGET_CLASS}"`, "g"))).toHaveLength(3);
    expect(document.querySelector("[data-widget-preview]")!.getAttribute("src")).toContain("/embed/jobs?field=engineering");
  });
});

describe("the ready-made boards", () => {
  it("are a general board first and one per specialty, each a whole, working code in its own field with its own Copy button", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => { written.push(s); } } });
    render(<HelmetProvider><MemoryRouter><JobWidgetPage /></MemoryRouter></HelmetProvider>);
    const cards = Array.from(document.querySelectorAll("[data-ready-boards] [data-ready-board]"));
    // The general board, the second-chance employers' board (2026-12-28), then one per specialty.
    expect(cards).toHaveLength(2 + WIDGET_FIELDS.length);
    expect(cards[0].getAttribute("data-ready-board")).toBe("General job board (every field)");
    expect(cards[1].getAttribute("data-ready-board")).toBe("Second-chance employers (Second Chance Business Coalition)");
    const general = (cards[0].querySelector("textarea") as HTMLTextAreaElement).value;
    expect(general).not.toContain("data-field");
    expect(general).toContain('<script src="https://resumebooster.work/embed.js" async referrerpolicy="no-referrer"></script>');
    const health = screen.getByLabelText("Healthcare & Clinical job board") as HTMLTextAreaElement;
    expect(health.readOnly).toBe(true);
    expect(health.value).toContain('data-field="healthcare"');
    expect(health.value).toContain("embed.js");
    fireEvent.click(screen.getByRole("button", { name: "Copy Healthcare & Clinical job board code" }));
    await waitFor(() => expect(written).toEqual([health.value]));
  });
});

describe("the site around it", () => {
  it("routes both pages, keeps them out of crawlers, and links the builder from the header", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain('<Route path="/job-board-widget" element={<JobWidgetPage />} />');
    expect(app).toContain('<Route path="/embed/jobs" element={<EmbedJobs />} />');
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots.match(/^Disallow: \/embed\/jobs$/gm)?.length).toBe(robots.match(/^Disallow: \/job-alerts$/gm)?.length);
    expect(robots.match(/^Disallow: \/job-board-widget$/gm)?.length).toBe(robots.match(/^Disallow: \/job-alerts$/gm)?.length);
    expect(readFileSync("src/components/Footer.tsx", "utf8")).not.toContain("/job-board-widget");
    expect(readFileSync("src/components/Header.tsx", "utf8")).toContain('{ to: "/job-board-widget", label: t("header.jobWidget", "Job board for your site"), icon: LayoutList }');
    // Nothing of ours inside someone else's page but the board.
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toContain("const embedded = /^\\/embed\\//i.test(window.location.pathname);");
    expect(main).toContain("if (!embedded) {");
    expect(readFileSync("src/components/FloatingHelpButton.tsx", "utf8")).toContain('if (pathname.startsWith("/embed/")) return null;');
  });
});

describe("the builder fits a phone", () => {
  // 2026-12-14: at 375 px the page measured 1,082 px wide. A one-column grid
  // track sizes to its widest child's min-content, and the code block's
  // longest line set it. Every grid on the page lets its children shrink, so
  // the code scrolls inside its own box instead of widening the page.
  it("lets every grid's children shrink below their longest line", () => {
    const page = readFileSync("src/pages/JobWidgetPage.tsx", "utf8");
    const grids = [...page.matchAll(/className="(grid [^"]*)"/g)].map((m) => m[1]).filter((c) => /cols-/.test(c) && !/grid-cols-1 /.test(c));
    expect(grids.length).toBeGreaterThan(1);
    const outer = grids.filter((c) => /lg:grid-cols/.test(c));
    for (const c of outer) expect(c, c).toContain("[&>*]:min-w-0");
    expect(page).toMatch(/<pre className="[^"]*overflow-auto[^"]*" data-widget-code/);
  });
});
