/**
 * THE REACT "<FIELD> JOBS IN <CITY>" PAGE PRINTS WHAT THE BAKE PRINTS
 * (get-found round 5). The board answer is mocked; what is held is the page's
 * own behaviour: it sends the pair's one request, prints the count line, the
 * towns and the rows with the bake's words and links, keeps an indexed page
 * indexable, marks a page under the bar noindex, and draws the not-found page
 * at an address that names no pair.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import { FIELD_CITY_ROUTE, fieldCityBoardBody, fieldCityPairOf } from "@/data/field-city-landers";

const invoke = vi.fn();
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (o: unknown) => invoke(o) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import FieldCityJobs from "@/pages/FieldCityJobs";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `greenhouse:acmehealth:${2000 + i}`, title: `Registered Nurse ${i}`, company: "Acme Health", token: "acmehealth",
  location: "Naperville, IL", postedAt: "2026-12-29T08:00:00Z",
}));

const mount = (path: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={FIELD_CITY_ROUTE} element={<FieldCityJobs />} /></Routes>
    </MemoryRouter>
  </HelmetProvider>,
);

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;

afterEach(() => { cleanup(); invoke.mockReset(); document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove()); });

describe("the field x city page in React", () => {
  it("sends the pair's request and prints the count, the towns and the rows, indexable", async () => {
    await i18n.changeLanguage("en");
    invoke.mockResolvedValue({ data: { total: 1210, jobs: rows(20), locationSearched: ["Chicago", "Naperville"] }, error: null });
    mount("/jobs/field/healthcare/chicago-il");
    expect(invoke).toHaveBeenCalledWith({ body: fieldCityBoardBody(fieldCityPairOf("healthcare", "chicago-il")!) });
    await screen.findByText(/^1,210 live Healthcare & Clinical openings in Chicago, IL, counted \d{4}-\d{2}-\d{2}\./);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Healthcare & Clinical jobs in Chicago, IL");
    expect(screen.getByText(/nearby towns the board counts with it \(Naperville\)/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "The newest 20" })).toBeTruthy();
    const first = screen.getByRole("link", { name: "Registered Nurse 0" });
    expect(first.getAttribute("href")).toBe("/jobs/posting/greenhouse/acmehealth/2000");
    expect(first.getAttribute("rel")).toBe("nofollow");
    expect(screen.getByRole("link", { name: "See all 1,210 on the live board, with every filter" }).getAttribute("href")).toMatch(/^\/jobs\?.*category=healthcare/);
    await waitFor(() => expect(document.title).toMatch(/Healthcare & Clinical Jobs in Chicago, IL/));
    expect(robots()).toBeNull();
  });

  it("marks a page under the bar noindex and prints its count as a label, not a promise", async () => {
    invoke.mockResolvedValue({ data: { total: 12, jobs: rows(12) }, error: null });
    mount("/jobs/field/design/phoenix-az");
    await screen.findByText(/Design openings matching Phoenix, AZ when this page was counted \(.+\): 12\./);
    expect(screen.queryByText(/See all/)).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("says it could not count when the board does not answer, noindex", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "429" } });
    mount("/jobs/field/finance/boston-ma");
    await screen.findByText(/have not been counted recently/);
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("draws the not-found page at an address that names no pair, and asks the board nothing", async () => {
    mount("/jobs/field/legal/chicago-il");
    await waitFor(() => expect(invoke).not.toHaveBeenCalled());
    expect(screen.queryByText(/jobs in Chicago, IL/)).toBeNull();
  });
});
