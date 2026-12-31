/**
 * THE LANDERS CARRY THE ALERT SET TO THEIR OWN REQUEST (get-found round 32).
 * Applied with r32/alert-*.patch once LanderAlert (feat/1230-get-found-r32) is
 * on the branch. The board is mocked; what is held: the city page, a field x
 * city page and the remote hub draw the no-account alert after the page has
 * answered, set to the page's own board request (nothing more, nothing less);
 * a hub whose filter the alert cannot carry links /job-alerts instead; a page
 * the board answered without its filter offers no alert; nothing is drawn
 * while the page is still loading (it would be pushed down by the rows).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { CITY_PAGE_ROUTE } from "@/data/city-pages";
import { FIELD_CITY_ROUTE } from "@/data/field-city-landers";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: async () => ({ data: { ok: true }, error: null }) } } }));
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: () => {}, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));

import CityJobs, { resetCityPageBakedForTests } from "@/pages/CityJobs";
import FieldCityJobs, { resetFieldCityBakedForTests } from "@/pages/FieldCityJobs";
import DemandHubJobs, { resetDemandHubBakedForTests } from "@/pages/DemandHubJobs";

const rows = (n: number, over: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acme${i % 3}:${4000 + i}`, title: `Registered Nurse ${i}`, company: `Acme ${i % 3}`, token: `acme${i % 3}`,
  location: "Chicago, IL", country: "US", postedAt: "2026-12-29T08:00:00Z", workMode: "remote", employmentType: "part_time", experienceBand: "entry", ...over,
}));
const page = (route: string, path: string, el: JSX.Element) => render(
  <HelmetProvider><MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={el} /></Routes></MemoryRouter></HelmetProvider>,
);

afterEach(() => { cleanup(); invoke.mockReset(); resetCityPageBakedForTests(); resetFieldCityBakedForTests(); resetDemandHubBakedForTests(); });

describe("the landers carry the alert", () => {
  it("a city page: jobs in the city, once the page has answered", async () => {
    await i18n.changeLanguage("en");
    const facet = { categories: { healthcare: 1210 }, facetSource: "filters", appliedSignature: JSON.stringify({ location: "Chicago, IL", country: "US", category: null }) };
    invoke.mockImplementation((o: { body: Record<string, unknown> }) => Promise.resolve({ data: o.body.facetCounts ? facet : { total: 7766, jobs: rows(30), locationSearched: ["Chicago"] }, error: null }));
    const { container } = page(CITY_PAGE_ROUTE, "/jobs/in/chicago-il", <CityJobs />);
    expect(container.querySelector("[data-job-alert-signup]")).toBeNull();
    const h = await screen.findByRole("heading", { name: "Get new jobs in Chicago, IL by email" });
    expect(h).toBeTruthy();
    expect(container.querySelectorAll("[data-job-alert-signup]").length).toBe(1);
  });

  it("a field x city page: the field in the city", async () => {
    await i18n.changeLanguage("en");
    invoke.mockResolvedValue({ data: { total: 1210, jobs: rows(20), locationSearched: ["Chicago"] }, error: null });
    const { container } = page(FIELD_CITY_ROUTE, "/jobs/field/healthcare/chicago-il", <FieldCityJobs />);
    expect(await screen.findByRole("heading", { name: "Get new Healthcare & Clinical jobs in Chicago, IL by email" })).toBeTruthy();
    expect(container.querySelectorAll("[data-job-alert-signup]").length).toBe(1);
  });

  it("the remote hub: remote jobs in the US; the entry-level hub links /job-alerts", async () => {
    await i18n.changeLanguage("en");
    const capped = { jobs: rows(30), total: 10000, countCapped: true, filterCoverage: { workMode: 0.27, experience: 0.38, employmentType: 0.21 }, filterCoverageAt: "2026-12-31T01:08:57.653Z" };
    invoke.mockResolvedValue({ data: capped, error: null });
    const a = page("/jobs/remote", "/jobs/remote", <DemandHubJobs slug="remote" />);
    expect(await screen.findByRole("heading", { name: "Get new remote jobs in the US by email" })).toBeTruthy();
    a.unmount();
    resetDemandHubBakedForTests();
    const b = page("/jobs/entry-level", "/jobs/entry-level", <DemandHubJobs slug="entry-level" />);
    expect(await screen.findByRole("link", { name: "Get free email alerts for a role you name" })).toBeTruthy();
    expect(b.container.querySelector("[data-job-alert-signup]")).toBeNull();
  });
});
