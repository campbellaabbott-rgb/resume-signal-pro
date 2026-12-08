/**
 * A READER CAN SHARE THE SEARCH THEY ARE LOOKING AT (owner, 2026-12-08:
 * "continue with our plg motion").
 *
 * The board's address is the search, so "Copy a link to this search" copies
 * it, tagged utm_source=share&utm_medium=search_link so the visit it brings is
 * counted, and records one job_board view, share_search_copy. Held here: the
 * link keeps every filter and drops what is not the search (an open posting, a
 * save request, old campaign tags, the fragment); the click copies it and
 * says so; the strings exist in all nine languages; the board shows it only
 * once a search or filter is set.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
const copied: string[] = [];
const clipboard = { refuses: false };
vi.mock("@/lib/agent-handoff", () => ({ copyText: async (s: string) => { copied.push(s); return !clipboard.refuses; } }));

import { ShareSearchLink, shareSearchUrl } from "@/components/jobs/JobAlertSignup";

afterEach(() => { cleanup(); posted.length = 0; copied.length = 0; clipboard.refuses = false; });

describe("the link", () => {
  it("keeps every filter and drops what is not the search", () => {
    const u = new URL(shareSearchUrl("https://resumebooster.work/jobs?q=nurse&location=Boston&mode=remote&category=healthcare&job=greenhouse%3Aa%3A1&save=1&utm_source=email&utm_medium=job_alert#top"));
    expect(u.pathname).toBe("/jobs");
    expect(u.searchParams.get("q")).toBe("nurse");
    expect(u.searchParams.get("location")).toBe("Boston");
    expect(u.searchParams.get("mode")).toBe("remote");
    expect(u.searchParams.get("category")).toBe("healthcare");
    for (const k of ["job", "save", "utm_campaign"]) expect(u.searchParams.has(k), k).toBe(false);
    expect(u.searchParams.get("utm_source")).toBe("share");
    expect(u.searchParams.get("utm_medium")).toBe("search_link");
    expect(u.hash).toBe("");
  });

  it("works on a field or company lander", () => {
    expect(shareSearchUrl("https://resumebooster.work/jobs/field/healthcare")).toBe("https://resumebooster.work/jobs/field/healthcare?utm_source=share&utm_medium=search_link");
  });
});

describe("the button", () => {
  it("copies the tagged address, says so, and records share_search_copy", async () => {
    window.history.replaceState(null, "", "/jobs?q=welder&job=x");
    render(<ShareSearchLink />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toMatch(/\/jobs\?q=welder&utm_source=share&utm_medium=search_link$/);
    expect(posted).toEqual([expect.objectContaining({ testName: "job_board", variant: "share_search_copy", eventType: "view" })]);
    await waitFor(() => expect(screen.getByRole("status").textContent).not.toBe(""));
  });

  it("the variant fits the event writer's job_board rule", () => {
    expect("share_search_copy").toMatch(/^[a-z][a-z0-9_]{0,29}$/);
  });
});

describe("the strings and the board", () => {
  it("exist in all nine languages", () => {
    const dir = "src/i18n/shards/job-alerts";
    const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    expect(files).toHaveLength(9);
    for (const f of files) {
      const j = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")).jobAlerts;
      for (const k of ["shareSearch", "shareCopied", "shareFailed"]) expect(typeof j[k] === "string" && j[k].trim().length > 0, `${f} ${k}`).toBe(true);
    }
  });

  it("the board shows it only once a search or filter is set", () => {
    const src = readFileSync("src/pages/Jobs.tsx", "utf8");
    expect(src).toMatch(/\{\(q\.trim\(\) \|\| category \|\| company \|\| country \|\| workMode \|\| location\.trim\(\)\) && \(\n\s*<div className="container mt-10">\n\s*<ShareSearchLink \/>/);
  });
});

describe("a browser that refuses the clipboard", () => {
  it("still gets the link, shown to copy by hand", async () => {
    clipboard.refuses = true;
    window.history.replaceState(null, "", "/jobs?q=welder");
    render(<ShareSearchLink />);
    fireEvent.click(screen.getByRole("button"));
    const box = await waitFor(() => {
      const el = document.querySelector("[data-share-search-url]") as HTMLInputElement | null;
      expect(el).not.toBeNull();
      return el!;
    });
    expect(box.value).toMatch(/\/jobs\?q=welder&utm_source=share&utm_medium=search_link$/);
  });
});
