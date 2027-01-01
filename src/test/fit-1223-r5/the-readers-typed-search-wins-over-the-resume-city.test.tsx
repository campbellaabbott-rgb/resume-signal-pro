// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 5: THE READER'S TYPED SEARCH WINS OVER THE RÉSUMÉ'S CITY.
 *
 * Walked 2026-12-23 as a returning visitor (a Seattle accountant's résumé
 * kept in the browser): /jobs?q=Softwareentwickler became
 * ?q=Softwareentwickler&location=Seattle, WA and showed 0 openings; /jobs?q=nurse
 * became nurse in Seattle. The résumé's place now goes only with the
 * résumé's own search, onto a box the reader left empty.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { render, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "../helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/hooks/use-toast", () => ({
  toast: () => ({ id: "1", dismiss() {}, update() {} }),
  useToast: () => ({ toast: () => ({}), dismiss() {}, toasts: [] }),
}));
function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is"]) th[k] = self;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs from "@/pages/Jobs";
import { keepOnDevice } from "@/components/jobs/fit/fit-check";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;
const RESUME = "Jordan Lee, Seattle, WA. Senior accountant, CPA: month-end close, GAAP, SOX, SAP, reconciliations. ".repeat(6);
const NEAR_WA = { kind: "near", label: "Washington", filter: { location: "Washington", country: "US" }, wider: null };
const row = (i: number) => ({
  id: `greenhouse:acme:${1000 + i}`, token: "acme", company: "Acme", title: `Accountant ${i}`, category: "finance",
  location: "Seattle, WA", country: "US", salary: null, applyUrl: `https://x/${i}`, source: "greenhouse",
  postedAt: new Date(Date.now() - 86400000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
});
const listBodies = () => invoke.mock.calls
  .filter(([fn, o]) => fn === "job-board" && (o as { body?: Body })?.body?.action === "list" && !(o as { body?: Body }).body?.countOnly && !(o as { body?: Body }).body?.facetCounts)
  .map(([, o]) => (o as { body: Body }).body);
const fitTermsAsked = () => invoke.mock.calls.some(([fn, o]) => fn === "job-fit" && (o as { body: Body }).body.action === "fit-terms");

beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  invoke.mockReset();
  clearBoardBudgetRefusal();
  keepOnDevice(RESUME);
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-fit" && b.action === "fit-terms") return { data: { terms: ["accountant"], placeSearch: NEAR_WA, years: 7 }, error: null };
    if (fn === "job-fit" && b.action === "fit-batch") {
      const ids = (b.ids as string[]) ?? [];
      return { data: { fits: Object.fromEntries(ids.map((id) => [id, 20])), missing: {}, matched: {} }, error: null };
    }
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "list") {
      if (b.countOnly) return { data: { total: 40 }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      return { data: { jobs: [row(0), row(1)], total: 40, totalAllCompanies: 40, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    return { data: null, error: null };
  });
});

const arrive = async (url: string) => {
  window.history.replaceState({}, "", url);
  render(<MemoryRouter><Jobs /></MemoryRouter>);
  await waitFor(() => expect(fitTermsAsked()).toBe(true), SLOW);
  await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
};

it("a typed search keeps its own place: no résumé city is added under it", async () => {
  await arrive("/jobs?q=Softwareentwickler");
  expect(listBodies().length).toBeGreaterThan(0);
  expect(listBodies().some((b) => b.location || b.country), "the résumé's place was added to the reader's search").toBe(false);
  expect(listBodies().at(-1)?.q).toBe("Softwareentwickler");
  expect(window.location.search).not.toMatch(/location=/);
});

it("positive control: with the box empty, the résumé's own search still carries its place", async () => {
  await arrive("/jobs");
  await waitFor(() => expect(listBodies().some((b) => b.q === "accountant" && b.location === "Washington" && b.country === "US")).toBe(true), SLOW);
});
