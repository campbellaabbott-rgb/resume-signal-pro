/**
 * THE REACT CITY x HUB PAGE PRINTS WHAT THE BAKE PRINTS (get-found round 20).
 * The board answers are mocked; what is held is the page's own behaviour: it
 * sends the pair's one request (the city page's plus the hub's filter), prints
 * only the rows with the hub's value, the hub's own "means" sentence, the
 * count line, links up to its city page and national hub, and is noindex
 * live; on a load of the baked file it prints exactly the baked read and
 * links (asking the board nothing, writing no robots tag); the city page and
 * the national hub list the pairs their baked reads name; an address that
 * names no pair is the not-found page.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { CITY_PAGE_DATA_ID, CITY_PAGE_ROUTE, cityPageBakedScript } from "@/data/city-pages";
import { DEMAND_HUB_DATA_ID, demandHubBakedScript } from "@/data/demand-hubs";
import { CITY_HUB_DATA_ID, cityHubListBody, cityHubPageBakedScript, cityHubPageOf } from "@/data/city-hub-pages";
import { SCBC_LIST } from "@/lib/second-chance-list";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/jobs/LanderAlert", () => ({ default: () => null }));

import CityHubJobs, { resetCityHubPageBakedForTests } from "@/pages/CityHubJobs";
import CityJobs, { resetCityPageBakedForTests } from "@/pages/CityJobs";
import DemandHubJobs, { resetDemandHubBakedForTests } from "@/pages/DemandHubJobs";

const REMOTE_CHI = cityHubPageOf("remote", "chicago-il")!;
const SC_CHI = cityHubPageOf("second-chance", "chicago-il")!;
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acme${i % 6}:${5000 + i}`, title: `Remote Analyst ${i}`, company: `Acme ${i % 6}`, token: `acme${i % 6}`,
  location: "Chicago, IL", country: "US", workMode: i === 0 ? "hybrid" : "remote", postedAt: "2026-12-29T08:00:00Z",
}));
const list = (total: number, n: number) => ({ total, jobs: rows(n), locationSearched: ["Chicago", "Naperville"] });

const mount = (path: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={CITY_PAGE_ROUTE} element={<CityJobs />} />
        <Route path="/jobs/remote" element={<DemandHubJobs slug="remote" />} />
        <Route path="/jobs/remote/:city" element={<CityHubJobs hub="remote" />} />
        <Route path="/jobs/second-chance/:city" element={<CityHubJobs hub="second-chance" />} />
      </Routes>
    </MemoryRouter>
  </HelmetProvider>,
);
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;
const resetAll = () => { resetCityHubPageBakedForTests(); resetCityPageBakedForTests(); resetDemandHubBakedForTests(); };
const bake = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
  resetAll();
};

afterEach(() => {
  cleanup();
  invoke.mockReset();
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove());
  for (const id of [CITY_HUB_DATA_ID, CITY_PAGE_DATA_ID, DEMAND_HUB_DATA_ID]) document.getElementById(id)?.remove();
  resetAll();
});

describe("the city x hub page in React", () => {
  it("sends the pair's one request, prints only rows with the hub's value, links up, and is noindex live", async () => {
    await i18n.changeLanguage("en");
    invoke.mockImplementation(() => Promise.resolve({ data: list(300, 30), error: null }));
    mount(REMOTE_CHI.path);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith({ body: cityHubListBody(REMOTE_CHI) });
    await screen.findByText(/^300 live openings in Chicago, IL say they are remote, counted \d{4}-\d{2}-\d{2}\./, undefined, { timeout: 4000 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Remote jobs in Chicago, IL");
    expect(screen.getByText(/^Remote here means the posting itself says so/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Remote Analyst 0" })).toBeNull();
    expect(screen.getByRole("link", { name: "Remote Analyst 1" }).getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "All jobs in Chicago, IL" }).getAttribute("href")).toBe("/jobs/in/chicago-il");
    expect(screen.getByRole("link", { name: "All of them in the US: Remote jobs in the US" }).getAttribute("href")).toBe("/jobs/remote");
    expect(robots()).toMatch(/^noindex/);
  });

  it("an answer that did not apply the filter lists nothing", async () => {
    await i18n.changeLanguage("en");
    invoke.mockImplementation(() => Promise.resolve({ data: { ...list(300, 30), ignoredFilters: ["workMode"] }, error: null }));
    mount(REMOTE_CHI.path);
    await screen.findByText(/^The board does not apply this filter yet/, undefined, { timeout: 4000 });
    expect(screen.queryByRole("link", { name: /Remote Analyst/ })).toBeNull();
  });

  it("on a load of the baked file prints the bake's read and links, asks nothing, and leaves the robots to the baked head", async () => {
    await i18n.changeLanguage("en");
    const read = { total: 391, atLeast: false, rows: rows(3).slice(1).map((r) => ({ id: r.id, title: r.title, company: r.company, token: r.token, place: r.location, postedOn: "2026-12-29" })), towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null };
    bake(cityHubPageBakedScript({ path: SC_CHI.path, state: "duplicate", at: "2026-12-30", read, city: null, hub: "/jobs/second-chance", sameCity: [REMOTE_CHI.path], sameHub: [], employers: [] }));
    mount(SC_CHI.path);
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jobs at Second Chance Business Coalition members in Chicago, IL");
    expect(screen.getByText("Openings matching Chicago, IL and this page's filter when it was counted (2026-12-30): 391. The live board has every opening.")).toBeTruthy();
    // The second-chance rules ride along: the company's commitment, the day the list was checked, the members.
    expect(screen.getByText(new RegExp(`member list checked ${SCBC_LIST.checked}\\)\\. This is about the company, not any one job`))).toBeTruthy();
    expect(screen.getByText(/^The members we carry: Accenture/)).toBeTruthy();
    // The city page was not indexed in that bake: no link up to it; the hub was.
    expect(screen.queryByRole("link", { name: "All jobs in Chicago, IL" })).toBeNull();
    expect(screen.getByRole("link", { name: /^All of them in the US:/ }).getAttribute("href")).toBe("/jobs/second-chance");
    expect(screen.getByRole("link", { name: "Remote jobs in Chicago, IL" }).getAttribute("href")).toBe(REMOTE_CHI.path);
    expect(screen.queryByRole("link", { name: "Entry-level jobs in Chicago, IL" })).toBeNull();
    expect(robots()).toBeNull();
  });

  it("the city page and the national hub list the pairs their baked reads name", async () => {
    await i18n.changeLanguage("en");
    bake(cityPageBakedScript({ path: "/jobs/in/chicago-il", state: "uncounted", at: null, read: null, pairs: [], cities: [], employers: [], townPages: [], hubPages: [REMOTE_CHI.path] }));
    mount("/jobs/in/chicago-il");
    expect(screen.getByRole("heading", { name: "More ways to search jobs in Chicago" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Remote jobs in Chicago, IL" }).getAttribute("href")).toBe(REMOTE_CHI.path);
    expect(screen.queryByRole("link", { name: "Part-time jobs in Chicago, IL" })).toBeNull();
    cleanup();
    document.getElementById(CITY_PAGE_DATA_ID)?.remove();
    bake(demandHubBakedScript({ path: "/jobs/remote", state: "uncounted", at: null, read: null, cities: [], cityHubs: [REMOTE_CHI.path] }));
    mount("/jobs/remote");
    expect(screen.getByRole("heading", { name: "Remote jobs by city" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Remote jobs in Chicago, IL" }).getAttribute("href")).toBe(REMOTE_CHI.path);
    expect(screen.queryByRole("link", { name: "Remote jobs in New York, NY" })).toBeNull();
  });

  it("draws the not-found page at a pair no page is for", async () => {
    await i18n.changeLanguage("en");
    mount("/jobs/remote/boise-id");
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Remote jobs in Boise/ })).toBeNull();
  });
});
