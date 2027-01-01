/**
 * THE REACT CITY PAGE PRINTS WHAT THE BAKE PRINTS (get-found round 16). The
 * board answers are mocked; what is held is the page's own behaviour: it sends
 * the city's two requests, prints the count line, the towns, the fields, the
 * employers and the rows with the bake's words, prints exactly the baked read
 * and links on a load of the baked file (asking the board nothing, writing no
 * robots tag), marks an unconfirmed place or a count under the bar noindex,
 * and draws the not-found page at an address that names no city.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { CITY_PAGE_DATA_ID, CITY_PAGE_ROUTE, cityPageBakedScript, cityPageFacetBody, cityPageListBody, cityPageOf, cityReadFrom } from "@/data/city-pages";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import CityJobs, { resetCityPageBakedForTests } from "@/pages/CityJobs";

const CHICAGO = cityPageOf("chicago-il")!;
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acmehealth:${4000 + i}`, title: `Registered Nurse ${i}`, company: "Acme Health", token: "acmehealth",
  location: "Naperville, IL", country: "US", postedAt: "2026-12-29T08:00:00Z",
}));
const list = (total: number, n: number, extra: Record<string, unknown> = {}) => ({ total, jobs: rows(n), locationSearched: ["Chicago", "Naperville"], ...extra });
const facet = { categories: { healthcare: 1210, operations: 1036 }, facetSource: "filters", appliedSignature: JSON.stringify({ location: "Chicago, IL", country: "US", category: null }) };
const answer = (listBody: unknown, facetBody: unknown = facet) => (o: { body: Record<string, unknown> }) =>
  Promise.resolve({ data: o.body.facetCounts ? facetBody : listBody, error: null });

const mount = (path: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={CITY_PAGE_ROUTE} element={<CityJobs />} /></Routes>
    </MemoryRouter>
  </HelmetProvider>,
);
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;

afterEach(() => {
  cleanup();
  invoke.mockReset();
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove());
  document.getElementById(CITY_PAGE_DATA_ID)?.remove();
  resetCityPageBakedForTests();
});

const bake = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
  resetCityPageBakedForTests();
};

describe("the city page in React", () => {
  it("sends the city's two requests and prints the count, towns, fields, employers and rows, indexable", async () => {
    await i18n.changeLanguage("en");
    invoke.mockImplementation(answer(list(7766, 30)));
    mount("/jobs/in/chicago-il");
    expect(invoke).toHaveBeenCalledWith({ body: cityPageListBody(CHICAGO) });
    expect(invoke).toHaveBeenCalledWith({ body: cityPageFacetBody(CHICAGO) });
    await screen.findByText(/^7,766 live openings in Chicago, IL, counted \d{4}-\d{2}-\d{2}\./);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jobs in Chicago, IL");
    expect(screen.getByText(/nearby towns the board counts with it \(Naperville\)/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Healthcare & Clinical: 1,210" }).getAttribute("href")).toBe("/jobs/field/healthcare/chicago-il");
    // Live, the app cannot know which company pages are indexed: the board's filter, unfollowed (review L3).
    const live = screen.getByRole("link", { name: "Acme Health: 30 of them" });
    expect(live.getAttribute("href")).toBe("/jobs?company=acmehealth");
    expect(live.getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("heading", { name: "The newest 25, taking turns between employers" })).toBeTruthy();
    const first = screen.getByRole("link", { name: "Registered Nurse 0" });
    expect(first.getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "See all 7,766 on the live board, with every filter" }).getAttribute("href")).toMatch(/^\/jobs\?.*location=Chicago/);
    expect(robots()).toBeNull();
  });

  it("names where the rows are when the board searched towns with the city (round 17), and nothing for one place", async () => {
    await i18n.changeLanguage("en");
    const mixed = rows(30).map((r, i) => ({ ...r, location: i % 3 ? "Chicago, IL" : "Naperville, IL 60540" }));
    invoke.mockImplementation(answer({ total: 7766, jobs: mixed, locationSearched: ["Chicago", "Naperville"] }));
    mount("/jobs/in/chicago-il");
    await screen.findByRole("heading", { name: "Where the newest 30 openings are" });
    expect(screen.getByText("Chicago: 20")).toBeTruthy();
    expect(screen.getByText("Naperville: 10")).toBeTruthy();
    cleanup();
    invoke.mockReset();
    invoke.mockImplementation(answer(list(7766, 30)));
    mount("/jobs/in/chicago-il");
    await screen.findByText(/^7,766 live openings in Chicago, IL/);
    expect(screen.queryByRole("heading", { name: /Where the newest/ })).toBeNull();
  });

  it("an answer that did not confirm the place lists nothing and is noindex", async () => {
    invoke.mockImplementation(answer(list(7766, 30, { ignoredFilters: ["location"] })));
    mount("/jobs/in/chicago-il");
    await screen.findByText(/The board did not confirm it searched Chicago, IL/);
    expect(screen.queryByText("Registered Nurse 0")).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("a count under the bar is a label, not a promise, and noindex", async () => {
    invoke.mockImplementation(answer({ total: 300, jobs: rows(30).map((r) => ({ ...r, location: "Detroit, MI" })), locationSearched: ["Detroit, MI", "MI - Detroit"] }, null));
    mount("/jobs/in/detroit-mi");
    await screen.findByText(/Openings matching Detroit, MI when this page was counted \(.+\): 300\./);
    expect(screen.queryByText(/See all/)).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("on a load of the baked file prints the bake's read and links, asks the board nothing and writes no robots tag", async () => {
    const read = cityReadFrom(CHICAGO, 200, list(7766, 30), { status: 200, body: facet, on: "2026-12-30" })!;
    bake(cityPageBakedScript({
      path: CHICAGO.path, state: "indexed", at: "2026-12-30", read,
      pairs: [],
      cities: ["/jobs/in/dallas-tx"],
      employers: [{ name: "Acme Health", n: 30, href: "/jobs?company=acmehealth", follow: false }],
    }));
    mount("/jobs/in/chicago-il");
    await screen.findByText("7,766 live openings in Chicago, IL, counted 2026-12-30. Each one is read from the hiring system that published it, and you apply on the employer's own site.");
    expect(invoke).not.toHaveBeenCalled();
    // The bake linked no pair in the city, so the field goes to the live board.
    expect(screen.getByRole("link", { name: "Healthcare & Clinical: 1,210" }).getAttribute("href")).toMatch(/^\/jobs\?.*category=healthcare/);
    const emp = screen.getByRole("link", { name: "Acme Health: 30 of them" });
    expect(emp.getAttribute("href")).toBe("/jobs?company=acmehealth");
    expect(emp.getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "Jobs in Dallas, TX" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Jobs in Houston, TX" })).toBeNull();
    expect(robots()).toBeNull();
  });

  it("an address that names no city is the not-found page", () => {
    mount("/jobs/in/gotham-ny");
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Jobs in/ })).toBeNull();
  });
});
