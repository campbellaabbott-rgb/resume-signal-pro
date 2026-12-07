/**
 * THE BOARD LINKS THE PAGES THE BAKE WROTE (SEO audit 2026-11-28, upgrade 4;
 * CRAWL-1).
 *
 * Every board card linked /jobs?job=<id>, a followed link, and opening a
 * posting rewrote the page's canonical to that ?job= address and wrote a
 * JobPosting whose url was it. The ?job= list left the sitemap long ago, so
 * Google was offered up to a million board-with-a-pane addresses as pages,
 * each contradicting the canonical the server sent, while the posting pages the
 * bake actually wrote were never linked from the board.
 *
 * Now a card whose posting the manifest lists as live links that page,
 * followed; every other card keeps ?job= with rel="nofollow". With the pane
 * open, an unwritten posting leaves the served canonical alone and writes no
 * JobPosting; a written one names its page as both canonical and markup url.
 * A plain click still opens the pane in both cases.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in"]) th[k] = self;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs, { boardCardLink } from "../pages/Jobs";
import { postingPagePath } from "../components/jobs/posting-page";
import { bakedPostingPath, setPostingManifestForTests } from "../lib/seo/posting-manifest";

vi.setConfig(MOUNT_TEST_BUDGET);

const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const SITE = "https://resumebooster.work";
const SERVED = `${SITE}/jobs`;

const row = (key: string, title: string) => ({
  id: `greenhouse:acme:${key}`, source: "greenhouse", token: "acme", company: "Acme Robotics",
  title, location: "Austin, TX, United States", country: "US", remote: false, workMode: null,
  employmentType: null, department: null, category: "engineering",
  postedAt: ago(2), lastSeen: ago(1), recheckedAt: ago(0), missingSince: null,
  applyUrl: `https://boards.greenhouse.io/acme/jobs/${key}`,
  salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
  experienceBand: null, minYears: null, agency: false,
});
const WRITTEN = row("4001", "Robotics Software Engineer");
const UNWRITTEN = row("4002", "Firmware Engineer");
const WRITTEN_PATH = postingPagePath(WRITTEN.id)!;
const TEXT = "Acme Robotics builds warehouse robots. You will write the motion-planning software that moves them safely among people, and own it in production.";

describe("boardCardLink", () => {
  afterEach(() => setPostingManifestForTests(null));

  it("a written page is the href, followed; any other posting keeps ?job= with nofollow", () => {
    setPostingManifestForTests([WRITTEN_PATH]);
    expect(boardCardLink(WRITTEN.id, bakedPostingPath)).toEqual({ href: WRITTEN_PATH });
    expect(boardCardLink(UNWRITTEN.id, bakedPostingPath)).toEqual({ href: `/jobs?job=${encodeURIComponent(UNWRITTEN.id)}`, rel: "nofollow" });
  });

  it("before the manifest loads, nothing is claimed as written", () => {
    setPostingManifestForTests(null);
    expect(boardCardLink(WRITTEN.id, bakedPostingPath).rel).toBe("nofollow");
  });
});

describe("the board's cards and pane", () => {
  function mount(open: typeof WRITTEN | null) {
    window.history.replaceState({}, "", open ? `/jobs?job=${encodeURIComponent(open.id)}` : "/jobs");
    rpc.mockImplementation(async () => ({ data: [], error: null }));
    invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
      const b = o?.body ?? {};
      if (fn === "job-board" && b.action === "detail") {
        const job = [WRITTEN, UNWRITTEN].find((j) => j.id === b.id) ?? open ?? WRITTEN;
        return { data: { job, description: TEXT } };
      }
      if (fn === "job-board" && b.action === "list") {
        if (b.facetCounts) return { data: { categories: {} } };
        if (b.countOnly) return { data: { total: 2 } };
        return { data: { jobs: [WRITTEN, UNWRITTEN], total: 2, totalAllCompanies: 2, companies: [], companiesCount: 1, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false } };
      }
      return { data: {} };
    });
    return render(<MemoryRouter><Jobs /></MemoryRouter>);
  }
  const tag = () => document.getElementById("job-posting-ld");
  const canonical = () => document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
  const titleLink = (title: string) =>
    [...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) => (a.textContent ?? "").trim() === title) ?? null;

  beforeEach(() => {
    document.head.innerHTML = `<link rel="canonical" href="${SERVED}">`;
    try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
    invoke.mockReset(); rpc.mockReset();
    setPostingManifestForTests([WRITTEN_PATH]);
  });
  afterEach(() => setPostingManifestForTests(null));

  it("a written posting's card links its page with no rel; the other card links ?job= with nofollow", async () => {
    const v = mount(null);
    await waitFor(() => expect(titleLink(UNWRITTEN.title)).not.toBeNull(), SLOW);
    const written = titleLink(WRITTEN.title)!;
    expect(written.getAttribute("href")).toBe(WRITTEN_PATH);
    expect(written.getAttribute("rel")).toBeNull();
    const other = titleLink(UNWRITTEN.title)!;
    expect(other.getAttribute("href")).toBe(`/jobs?job=${encodeURIComponent(UNWRITTEN.id)}`);
    expect(other.getAttribute("rel")).toBe("nofollow");
    v.unmount();
  });

  it("a plain click on the written posting's card opens the pane, not its page", async () => {
    const v = mount(null);
    await waitFor(() => expect(titleLink(WRITTEN.title)).not.toBeNull(), SLOW);
    fireEvent.click(titleLink(WRITTEN.title)!);
    await waitFor(() => expect(document.body.textContent ?? "").toContain("motion-planning software"), SLOW);
    expect(window.location.pathname).toBe("/jobs");
    v.unmount();
  });

  it("an unwritten posting's pane keeps the served canonical and writes no JobPosting", async () => {
    const v = mount(UNWRITTEN);
    await waitFor(() => expect(document.body.textContent ?? "").toContain("motion-planning software"), SLOW);
    expect(canonical()).toBe(SERVED);
    expect(tag()).toBeNull();
    v.unmount();
  });

  it("a written posting's pane names its page as the canonical and as the JobPosting's url", async () => {
    const v = mount(WRITTEN);
    await waitFor(() => expect(tag()).not.toBeNull(), SLOW);
    expect(canonical()).toBe(`${SITE}${WRITTEN_PATH}`);
    expect(JSON.parse(tag()!.textContent ?? "{}").url).toBe(`${SITE}${WRITTEN_PATH}`);
    v.unmount();
  });
});
