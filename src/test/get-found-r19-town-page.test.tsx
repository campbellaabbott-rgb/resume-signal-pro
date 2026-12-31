/**
 * THE REACT TOWN PAGE PRINTS WHAT THE BAKE PRINTS (get-found round 19). The
 * board answers are mocked; what is held is the page's own behaviour: it sends
 * the town's two requests (the city pages' own), prints the count line, the
 * fields, the employers and the rows with the bake's words, links up to its
 * metro; on a load of the baked file it prints exactly the baked read and
 * links (asking the board nothing, writing no robots tag); a metro page lists
 * the towns its baked read names; an address that names no town page is the
 * not-found page.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { CITY_PAGE_DATA_ID, CITY_PAGE_ROUTE, cityPageBakedScript, cityPageFacetBody, cityPageListBody } from "@/data/city-pages";
import { TOWN_PAGE_DATA_ID, TOWN_PAGE_ROUTE, townPageBakedScript, townPageOf } from "@/data/town-pages";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import TownJobs, { resetTownPageBakedForTests } from "@/pages/TownJobs";
import CityJobs, { resetCityPageBakedForTests } from "@/pages/CityJobs";

const AURORA = townPageOf("denver-co", "aurora-co")!;
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acmehealth:${5000 + i}`, title: `Registered Nurse ${i}`, company: "Acme Health", token: "acmehealth",
  location: i === 0 ? "Aurora, IL" : "Aurora, CO", country: "US", postedAt: "2026-12-29T08:00:00Z",
}));
const list = (total: number, n: number) => ({ total, jobs: rows(n), locationSearched: ["Aurora, CO", "Aurora, Colorado", "CO - Aurora"] });
const facet = { categories: { healthcare: 210 }, facetSource: "filters", appliedSignature: JSON.stringify({ location: "Aurora, CO", country: "US", category: null }) };
const answer = (listBody: unknown) => (o: { body: Record<string, unknown> }) => Promise.resolve({ data: o.body.facetCounts ? facet : listBody, error: null });

const mount = (path: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={CITY_PAGE_ROUTE} element={<CityJobs />} />
        <Route path={TOWN_PAGE_ROUTE} element={<TownJobs />} />
      </Routes>
    </MemoryRouter>
  </HelmetProvider>,
);
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;
const bake = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
  resetTownPageBakedForTests();
  resetCityPageBakedForTests();
};

afterEach(() => {
  cleanup();
  invoke.mockReset();
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove());
  document.getElementById(TOWN_PAGE_DATA_ID)?.remove();
  document.getElementById(CITY_PAGE_DATA_ID)?.remove();
  resetTownPageBakedForTests();
  resetCityPageBakedForTests();
});

describe("the town page in React", () => {
  it("sends the town's two requests, prints its own count and rows (never the namesake's), and links up to its metro", async () => {
    await i18n.changeLanguage("en");
    invoke.mockImplementation(answer(list(572, 30)));
    mount(AURORA.path);
    expect(invoke).toHaveBeenCalledWith({ body: cityPageListBody(AURORA) });
    expect(invoke).toHaveBeenCalledWith({ body: cityPageFacetBody(AURORA) });
    await screen.findByText(/^572 live openings in Aurora, CO, counted \d{4}-\d{2}-\d{2}\./, undefined, { timeout: 4000 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jobs in Aurora, CO");
    expect(screen.queryByRole("link", { name: "Registered Nurse 0" })).toBeNull();
    expect(screen.getByRole("link", { name: "Registered Nurse 1" }).getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "Healthcare & Clinical: 210" }).getAttribute("href")).toMatch(/^\/jobs\?.*location=Aurora/);
    expect(screen.getByRole("link", { name: "All jobs in Denver, CO" }).getAttribute("href")).toBe("/jobs/in/denver-co");
    // Live, the app cannot know the metro's state or the shared rows: only the baked head may index (review L).
    expect(robots()).toMatch(/^noindex/);
  });

  it("on a load of the baked file prints the bake's read and links, asks nothing, and leaves the robots to the baked head", async () => {
    await i18n.changeLanguage("en");
    const read = { total: 940, atLeast: false, rows: rows(3).slice(1).map((r) => ({ id: r.id, title: r.title, company: r.company, token: r.token, place: r.location, postedOn: "2026-12-29" })), towns: [], places: [], employers: [], sampled: 60, fields: null, fieldsOn: null, zipNamed: 1 };
    const mclean = townPageOf("washington-dc", "mclean-va")!;
    bake(townPageBakedScript({ path: mclean.path, state: "duplicate", at: "2026-12-30", read, metro: null, towns: ["/jobs/in/washington-dc/arlington-va"], employers: [] }));
    mount(mclean.path);
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.getByText("Openings matching McLean, VA when this page was counted (2026-12-30): 940. The live board has every opening.")).toBeTruthy();
    expect(screen.getByText(/1 of these state only a ZIP code: each is placed in McLean, VA by the US Census Bureau's 2020 ZIP-to-place table\./)).toBeTruthy();
    // The metro was not indexed in that bake: no link up.
    expect(screen.queryByRole("link", { name: "All jobs in Washington, DC" })).toBeNull();
    expect(screen.getByRole("link", { name: "Jobs in Arlington, VA" }).getAttribute("href")).toBe("/jobs/in/washington-dc/arlington-va");
    expect(screen.queryByRole("link", { name: "Jobs in Reston, VA" })).toBeNull();
    expect(robots()).toBeNull();
  });

  it("a metro page lists the towns its baked read names", async () => {
    await i18n.changeLanguage("en");
    bake(cityPageBakedScript({ path: "/jobs/in/denver-co", state: "uncounted", at: null, read: null, pairs: [], cities: [], employers: [], townPages: [AURORA.path] }));
    mount("/jobs/in/denver-co");
    expect(screen.getByRole("heading", { name: "Towns near Denver" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Jobs in Aurora, CO" }).getAttribute("href")).toBe(AURORA.path);
  });

  it("draws the not-found page at a town no page is for", async () => {
    await i18n.changeLanguage("en");
    mount("/jobs/in/denver-co/boulder-co");
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Jobs in Boulder/ })).toBeNull();
    await i18n.changeLanguage("en");
  });
});
