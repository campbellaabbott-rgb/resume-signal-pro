// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * THE REACT PAGES LINK WHAT THE BAKED PAGES LINK (get-found round 7).
 *
 * A crawler that runs scripts reads the page React draws over the baked one,
 * so each loop the bake writes must survive the render:
 *   - a posting links its "<field> jobs in <city>" page exactly when its baked
 *     file says the pair cleared the bar (the rb-posting-field-city head
 *     script), and never on a navigation inside the app, where nothing says;
 *   - a posting's trail is Job board / its field / the posting, as the
 *     bake's trail and its BreadcrumbList state it;
 *   - a field x city page links only the sibling pairs its baked read names
 *     (`linked`: those over the bar), and drops a heading with none under it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { setLanderManifestForTests } from "@/lib/seo/lander-manifest";
import i18n from "@/i18n";
import enListing from "@/i18n/shards/listing/en.json";
import { FIELD_CITY_DATA_ID, FIELD_CITY_ROUTE, POSTING_FIELD_CITY_ID, fieldCityBakedScript, postingFieldCityScript } from "@/data/field-city-landers";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: [] }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import JobPosting from "@/pages/JobPosting";
import FieldCityJobs, { resetFieldCityBakedForTests } from "@/pages/FieldCityJobs";
import type { PostingRow } from "@/components/jobs/posting-page";

const PATH = "/jobs/posting/greenhouse/acme3/700201";
const PAIR = "/jobs/field/healthcare/chicago-il";
const DESC = "You will care for patients across the unit with a team that plans each shift together and reviews every handover. ".repeat(3);
const row = (over: Partial<PostingRow> = {}): PostingRow => ({
  id: "greenhouse:acme3:700201", title: "Registered Nurse", company: "Acme Fixture", token: "acme3", source: "greenhouse",
  location: "Chicago, IL", country: "US", workMode: null, postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), missingSince: null,
  applyUrl: "https://boards.greenhouse.io/acme3/jobs/700201", salary: null, agency: false, category: "healthcare", ...over,
});

/** A head script, put where the bake puts it. */
const headScript = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
};

const posting = () => render(
  <MemoryRouter initialEntries={[PATH]}>
    <Routes><Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  invoke.mockReset();
  clearBoardBudgetRefusal();
  i18n.addResourceBundle("en", "translation", enListing, true, true);
});
afterEach(() => {
  cleanup();
  clearBoardBudgetRefusal();
  setLanderManifestForTests(null);
  document.getElementById(POSTING_FIELD_CITY_ID)?.remove();
  document.getElementById(FIELD_CITY_DATA_ID)?.remove();
  resetFieldCityBakedForTests();
});

describe("a posting links its field x city page as its baked file says", () => {
  it("links the pair the bake named, under the pair's own heading", async () => {
    await i18n.changeLanguage("en");
    headScript(postingFieldCityScript(PATH, PAIR));
    invoke.mockResolvedValue({ data: { job: row(), description: DESC }, error: null });
    posting();
    await screen.findByRole("heading", { level: 1, name: "Registered Nurse" });
    const link = screen.getByRole("link", { name: "Healthcare & Clinical jobs in Chicago, IL" });
    expect(link.getAttribute("href")).toBe(PAIR);
    expect(link.getAttribute("rel")).toBeNull();
    expect(screen.getByRole("link", { name: "More Healthcare & Clinical jobs" }).getAttribute("href")).toBe("/jobs/field/healthcare");
  });

  it("links none with no script, with another posting's script, or with a pair of another field", async () => {
    for (const script of [null, postingFieldCityScript("/jobs/posting/greenhouse/acme3/1", PAIR), postingFieldCityScript(PATH, "/jobs/field/finance/chicago-il")]) {
      if (script) headScript(script);
      invoke.mockResolvedValue({ data: { job: row(), description: DESC }, error: null });
      posting();
      await screen.findByRole("heading", { level: 1, name: "Registered Nurse" });
      expect(document.querySelector("[data-field-city-link]"), String(script)).toBeNull();
      cleanup();
      document.getElementById(POSTING_FIELD_CITY_ID)?.remove();
    }
  });
});

describe("a posting's trail", () => {
  const steps = () => [...screen.getByRole("navigation", { name: "Breadcrumb" }).querySelectorAll("li")].map((li) => li.textContent).filter(Boolean);
  it("is Job board / its field / the posting, as the baked trail and its BreadcrumbList are", async () => {
    setLanderManifestForTests("*");
    invoke.mockResolvedValue({ data: { job: row(), description: DESC }, error: null });
    posting();
    await screen.findByRole("heading", { level: 1, name: "Registered Nurse" });
    expect(steps()).toEqual(["Job board", "Healthcare & Clinical jobs", "Registered Nurse"]);
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Healthcare & Clinical jobs" }).getAttribute("href")).toBe("/jobs/field/healthcare");
    // Never the employer: whether its page stays indexable is the bake's to decide after the postings.
    expect(within(crumbs).queryByRole("link", { name: "Acme Fixture" })).toBeNull();
  });

  it("a posting with no field page: Job board / the posting", async () => {
    invoke.mockResolvedValue({ data: { job: row({ category: "other" }), description: DESC }, error: null });
    posting();
    await screen.findByRole("heading", { level: 1, name: "Registered Nurse" });
    expect(steps()).toEqual(["Job board", "Registered Nurse"]);
  });

  it("prints the title as the bake's heading does (a title typed in capitals in title case)", async () => {
    invoke.mockResolvedValue({ data: { job: row({ title: "REGISTERED NURSE" }), description: DESC }, error: null });
    posting();
    const crumbs = await screen.findByRole("navigation", { name: "Breadcrumb" });
    await screen.findByText("Registered Nurse", { selector: "li" });
    expect(crumbs.textContent).not.toContain("REGISTERED NURSE");
  });
});

describe("a field x city page links only the siblings its baked read names", () => {
  const mount = (path: string) => render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={FIELD_CITY_ROUTE} element={<FieldCityJobs />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
  const sibling = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/jobs/field/"]')].map((a) => a.getAttribute("href")).filter((h) => /^\/jobs\/field\/[^/]+\/[^/]+$/.test(h ?? ""));

  it("the baked list, and no heading over an empty one", async () => {
    await i18n.changeLanguage("en");
    const path = "/jobs/field/design/phoenix-az";
    headScript(fieldCityBakedScript({ path, state: "thin", at: "2026-12-31", read: { total: 8, rows: [], towns: [] }, linked: ["/jobs/field/design/new-york-ny", "/jobs/field/design/chicago-il"] }));
    resetFieldCityBakedForTests();
    mount(path);
    await screen.findByRole("heading", { level: 1, name: "Design jobs in Phoenix, AZ" });
    expect(sibling().sort()).toEqual(["/jobs/field/design/chicago-il", "/jobs/field/design/new-york-ny"]);
    expect(screen.queryByRole("heading", { name: "Other fields in Phoenix, AZ" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Design jobs in other cities" })).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });
});
