/**
 * THE BOARD DRAWS THE LINKS THE BAKE WROTE (SEO audit 2026-11-28, upgrade 5;
 * CRAWL18B-4).
 *
 * React's first commit removes the baked sections, so the page Google renders
 * lost the written posting pages and, on a field page, the other fields. The
 * board now draws them below its list: the field's written pages on a field
 * page, the board's on a company page, every written page on /jobs, and on a
 * field page all sixteen other fields. Nothing is drawn before the manifest
 * names a page, and no link names a page the manifest does not list.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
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

import Jobs from "../pages/Jobs";
import { setPostingManifestForTests } from "../lib/seo/posting-manifest";
import { setLanderManifestForTests } from "../lib/seo/lander-manifest";
import { BOARD_CATEGORY_SLUGS } from "../lib/job-board-categories";

vi.setConfig(MOUNT_TEST_BUDGET);

const ROWS = [
  { path: "/jobs/posting/greenhouse/acme/1", title: "Staff Nurse", company: "Acme Health", token: "acme", field: "healthcare" },
  { path: "/jobs/posting/greenhouse/acme/2", title: "Robotics Engineer", company: "Acme Health", token: "acme", field: "engineering" },
  { path: "/jobs/posting/lever/beta/3", title: "Clinical Pharmacist", company: "Beta Care", token: "beta", field: "healthcare" },
];
const UNLISTED = "/jobs/posting/lever/beta/4";

function mount(path: string, route: string) {
  rpc.mockImplementation(async () => ({ data: [], error: null }));
  invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-board" && b.action === "list") {
      if (b.facetCounts) return { data: { categories: {} } };
      if (b.countOnly) return { data: { total: 0 } };
      return { data: { jobs: [], total: 0, totalAllCompanies: 0, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false } };
    }
    return { data: {} };
  });
  window.history.replaceState({}, "", path);
  return render(<HelmetProvider><MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={<Jobs />} /></Routes></MemoryRouter></HelmetProvider>);
}
const section = () => document.querySelector("[data-board-lander-links]");
const postingHrefs = () => [...(section()?.querySelectorAll("[data-baked-posting-links] a") ?? [])].map((a) => a.getAttribute("href"));
const fieldHrefs = () => [...(section()?.querySelectorAll("nav a") ?? [])].map((a) => a.getAttribute("href"));

describe("the board draws the bake's links below its list", () => {
  beforeEach(() => {
    try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
    invoke.mockReset(); rpc.mockReset();
    setLanderManifestForTests("*");
    setPostingManifestForTests([...ROWS.map((r) => r.path)], [...ROWS, { path: UNLISTED, title: "Retired", company: "Beta Care", token: "beta", field: "healthcare" }]);
  });
  afterEach(() => { cleanup(); setPostingManifestForTests(null); });

  it("a field page: the field's written pages, and the sixteen other fields", async () => {
    mount("/jobs/field/healthcare", "/jobs/field/:category");
    await waitFor(() => expect(postingHrefs().length).toBeGreaterThan(0), SLOW);
    expect(postingHrefs().sort()).toEqual(["/jobs/posting/greenhouse/acme/1", "/jobs/posting/lever/beta/3"]);
    const expected = BOARD_CATEGORY_SLUGS.filter((s) => s !== "healthcare").map((s) => `/jobs/field/${s}`);
    expect(fieldHrefs()).toEqual(expected);
    expect(fieldHrefs()).toHaveLength(16);
  });

  it("a company page: only that board's written pages, and no field list", async () => {
    mount("/jobs/company/acme", "/jobs/company/:companyToken");
    await waitFor(() => expect(postingHrefs().length).toBeGreaterThan(0), SLOW);
    expect(postingHrefs().sort()).toEqual(["/jobs/posting/greenhouse/acme/1", "/jobs/posting/greenhouse/acme/2"]);
    expect(fieldHrefs()).toEqual([]);
  });

  it("/jobs: every written page, never one the manifest does not list as live", async () => {
    mount("/jobs", "/jobs");
    await waitFor(() => expect(postingHrefs().length).toBe(3), SLOW);
    expect(postingHrefs()).not.toContain(UNLISTED);
  });

  it("before the manifest names a page, no posting section is drawn", async () => {
    setPostingManifestForTests(null);
    mount("/jobs/field/healthcare", "/jobs/field/:category");
    await waitFor(() => expect(fieldHrefs()).toHaveLength(16), SLOW);
    expect(section()?.querySelector("[data-baked-posting-links]")).toBeNull();
  });
});
