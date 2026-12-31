/**
 * THE REACT DEMAND HUB PRINTS WHAT THE BAKE PRINTS (get-found round 6). The
 * board answer is mocked; what is held is the page's own behaviour: it sends
 * the hub's one request, prints the count (a floor as a floor), what the
 * filter means and its coverage, the rows with the bake's words and links;
 * keeps an indexed page indexable; marks noindex a page under the bar or an
 * answer that did not apply the filter (and lists nothing then); on a load of
 * the baked file prints the bake's read; and draws the not-found page for a
 * slug that names no hub.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { DEMAND_HUB_DATA_ID, demandHubBakedScript, demandHubBoardBody, demandHubOf, demandHubReadFrom } from "@/data/demand-hubs";
import { listTokens, SCBC_LIST } from "@/lib/second-chance-list";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import DemandHubJobs, { resetDemandHubBakedForTests } from "@/pages/DemandHubJobs";

const rows = (n: number, over: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acme${i % 3}:${4000 + i}`, title: `Support Associate ${i}`, company: `Acme ${i % 3}`, token: `acme${i % 3}`,
  location: "Remote - USA", country: "US", postedAt: "2026-12-31T08:00:00Z", workMode: "remote", employmentType: "part_time", experienceBand: "entry", ...over,
}));
const capped = (n: number, extra: Record<string, unknown> = {}) => ({
  jobs: rows(n), total: 10000, countCapped: true,
  filterCoverage: { workMode: 0.271, experience: 0.384, employmentType: 0.213 }, filterCoverageAt: "2026-12-31T01:08:57.653Z", ...extra,
});

const mount = (path: string, slug: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={path} element={<DemandHubJobs slug={slug} />} /></Routes>
    </MemoryRouter>
  </HelmetProvider>,
);

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;

afterEach(() => {
  cleanup();
  invoke.mockReset();
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove());
  document.getElementById(DEMAND_HUB_DATA_ID)?.remove();
  resetDemandHubBakedForTests();
});

const bake = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
  resetDemandHubBakedForTests();
};

describe("a demand hub in React", () => {
  it("sends the hub's request and prints the floor, what the filter means, its coverage and the rows, indexable", async () => {
    await i18n.changeLanguage("en");
    invoke.mockResolvedValue({ data: capped(30), error: null });
    mount("/jobs/remote", "remote");
    expect(invoke).toHaveBeenCalledWith({ body: demandHubBoardBody(demandHubOf("remote")!) });
    await screen.findByText(/^10,000\+ live openings in the US say they are remote, counted \d{4}-\d{2}-\d{2}\./);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Remote jobs in the US");
    expect(screen.getByText("The board stopped counting at 10,000, so 10,000+ is a floor, not a count.")).toBeTruthy();
    expect(screen.getByText(/^Remote here means the posting itself says so/)).toBeTruthy();
    expect(screen.getByText(/^27\.1% of the board's postings state this at all \(measured 2026-12-31\)/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "The newest 25, taking turns between employers" })).toBeTruthy();
    const first = screen.getByRole("link", { name: "Support Associate 0" });
    expect(first.getAttribute("href")).toBe("/jobs/posting/greenhouse/acme0/4000");
    expect(first.getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "See all 10,000+ on the live board, with every filter" }).getAttribute("href")).toBe("/jobs?mode=remote&country=US");
    expect(screen.getByRole("link", { name: "Part-time jobs in the US" }).getAttribute("href")).toBe("/jobs/part-time");
    expect(screen.queryByRole("link", { name: /no degree/i })).toBeNull();
    await waitFor(() => expect(document.title).toMatch(/^10,000\+ Remote Jobs in the US/));
    expect(robots()).toBeNull();
  });

  it("an answer that did not apply the filter lists nothing and is noindex", async () => {
    invoke.mockResolvedValue({ data: capped(25, { ignoredFilters: ["employmentType"] }), error: null });
    mount("/jobs/part-time", "part-time");
    await screen.findByText(/^The board does not apply this filter yet/);
    expect(screen.queryByText(/Support Associate/)).toBeNull();
    expect(screen.queryByText(/See all/)).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("no degree: today's board answers without the echo, so the page lists nothing and is noindex", async () => {
    invoke.mockResolvedValue({ data: capped(25), error: null });
    mount("/jobs/no-degree", "no-degree");
    expect(invoke).toHaveBeenCalledWith({ body: expect.objectContaining({ noDegree: true }) });
    await screen.findByText(/^The board does not apply this filter yet/);
    expect(screen.queryByText(/Support Associate/)).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("marks a page under the bar noindex", async () => {
    invoke.mockResolvedValue({ data: { jobs: rows(8), total: 8 }, error: null });
    mount("/jobs/entry-level", "entry-level");
    await screen.findByText(/^Openings that matched when this page was counted \(.+\): 8\./);
    expect(screen.queryByText(/See all/)).toBeNull();
    expect(screen.getByRole("link", { name: /Entry-Level Index/ }).getAttribute("href")).toBe("/entry-level-index");
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("says it could not count when the board does not answer, and marks nothing", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "429" } });
    mount("/jobs/remote", "remote");
    await screen.findByText(/have not been counted recently/);
    expect(robots()).toBeNull();
  });

  it("second chance: names the list, its date and the background-check caveat, and only the list's employers' rows", async () => {
    const tokens = listTokens(SCBC_LIST);
    const scRows = Array.from({ length: 20 }, (_, i) => ({ ...rows(1)[0], id: `workday:${tokens[i % tokens.length]}:R${i}`, token: tokens[i % tokens.length], company: "Listed Employer", title: `Listed role ${i}` }));
    invoke.mockResolvedValue({ data: { jobs: [...scRows, ...rows(3)], total: 1450 }, error: null });
    mount("/jobs/second-chance", "second-chance");
    await screen.findByText(/^1,450 live US openings at the coalition's members we carry/);
    expect(screen.getByText(/member list checked 2026-12-28\)\. This is about the company, not any one job: a background check may still apply/)).toBeTruthy();
    expect(screen.getByText(/^The members we carry: Accenture, Allstate/)).toBeTruthy();
    expect(screen.queryByText(/Support Associate/)).toBeNull();
    expect(screen.getByRole("link", { name: /job board widget/ }).getAttribute("href")).toBe("/job-board-widget");
    expect(screen.queryByText(/See all/)).toBeNull();
  });

  it("on a load of the baked file prints the bake's read, asks the board nothing and writes no robots tag", async () => {
    const hub = demandHubOf("part-time")!;
    const read = demandHubReadFrom(hub, 200, { ...capped(18), jobs: rows(18).map((r, i) => (i === 0 ? { ...r, title: "Cashier </script><b>x" } : r)) })!;
    bake(demandHubBakedScript({ path: hub.path, state: "indexed", at: "2026-12-29", read }));
    mount("/jobs/part-time", "part-time");
    await screen.findByText(/^10,000\+ live part-time openings in the US, counted 2026-12-29\./);
    expect(screen.getByRole("link", { name: "Cashier </script><b>x" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "The newest 18, taking turns between employers" })).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
    expect(robots()).toBeNull();
  });

  it("a baked unfiltered page keeps the bake's verdict and asks nothing", async () => {
    bake(demandHubBakedScript({ path: "/jobs/no-degree", state: "unfiltered", at: null, read: null }));
    mount("/jobs/no-degree", "no-degree");
    await screen.findByText(/^The board does not apply this filter yet/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("draws the not-found page for a slug that names no hub, and asks the board nothing", async () => {
    await i18n.changeLanguage("en");
    mount("/jobs/felon-friendly", "felon-friendly");
    await screen.findByRole("heading", { level: 1, name: String(i18n.t("notFound.code")) });
    expect(invoke).not.toHaveBeenCalled();
  });
});
