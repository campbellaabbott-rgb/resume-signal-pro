// @vitest-environment jsdom
/**
 * ROUND 15 (r14 review L8): /companies' kept-for-later company, through the
 * page's own wiring (Companies.tsx), not only the store's functions.
 *
 * Round 14 stored the company a full comparison kept (rb.companies.compareKept.v1)
 * so a visit to a company page and back offers it again. Its tests drove
 * readStoredKept / writeStoredKept / planArrival directly; these mount the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
    from: vi.fn(),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "v", postTrackEvent: () => undefined }));
vi.mock("@/components/companies/well-known", () => ({
  KNOWN_CATEGORIES: ["ai", "tech", "finance", "health", "retail", "consumer", "industry", "government"],
  WELL_KNOWN: [],
}));

import { COMPARE_KEPT_STORE_KEY, COMPARE_STORE_KEY } from "@/components/companies/compare-model";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";
import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const LIST = { companies: [{ token: "acme", name: "Acme", open: 120 }, { token: "bolt", name: "Bolt", open: 80 }, { token: "cora", name: "Cora", open: 60 }, { token: "dart", name: "Dart", open: 40 }], companiesOpenCount: 4, refreshedAt: minsAgo(20) };
const fact = (tok: string) => ({
  company_token: tok, company: tok, field_open_n: null, read_n: 40, remote_n: 10, hybrid_n: 0, onsite_n: 30, pay_n: 30,
  agency: false, top_category: "engineering", top_category_n: 25, countries: [{ country: "US", n: 30 }], read_at: minsAgo(1),
  fields: [{ category: "engineering", n: 25 }], open_n: null, open_at: null,
});
const THREE = [{ token: "acme", name: "Acme", scope: ["acme"] }, { token: "bolt", name: "Bolt", scope: ["bolt"] }, { token: "cora", name: "Cora", scope: ["cora"] }];
const stored = () => window.sessionStorage.getItem(COMPARE_KEPT_STORE_KEY);
const mount = (path = "/companies") => render(<MemoryRouter initialEntries={[path]}><Companies /></MemoryRouter>);

beforeEach(() => {
  window.sessionStorage.clear(); invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders();
  rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => (fn === "get_company_directory_facts" ? { data: ((args?.p_tokens as string[]) ?? []).map(fact) } : { data: [] }));
  invoke.mockResolvedValue({ data: LIST, error: null });
});
afterEach(() => { cleanup(); window.sessionStorage.clear(); clearBoardBudgetRefusal(); });

describe("the kept company, on the page", () => {
  it("a full comparison's arrival is written to this tab's store", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify(THREE));
    mount("/companies?compare=dart&name=Dart");
    await waitFor(() => expect(document.querySelector('[data-compare-chip="cora"]')).not.toBeNull(), SLOW);
    await waitFor(() => expect(JSON.parse(stored() ?? "null")).toEqual({ token: "dart", name: "Dart", scope: ["dart"] }));
  });

  it("coming back with no address parameter offers it again once a place frees", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify(THREE));
    window.sessionStorage.setItem(COMPARE_KEPT_STORE_KEY, JSON.stringify({ token: "dart", name: "Dart", scope: ["dart"] }));
    mount();
    await waitFor(() => expect(document.querySelector('[data-compare-chip="cora"]')).not.toBeNull(), SLOW);
    // Coming back says nothing new, and the full comparison offers nothing yet; the store still holds it.
    expect(document.querySelector("[data-compare-said]")!.textContent).toBe("");
    expect(document.querySelector("[data-compare-kept]")).toBeNull();
    expect(stored()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove Bolt from the comparison" }));
    await waitFor(() => expect(document.querySelector('[data-compare-kept="dart"]')).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Add Dart" }));
    await waitFor(() => expect(document.querySelector('[data-compare-chip="dart"]')).not.toBeNull());
    // Added: nothing waits, here or in the store.
    await waitFor(() => expect(stored()).toBeNull());
  });

  it("Don't add drops it from the store too", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify(THREE.slice(0, 2)));
    window.sessionStorage.setItem(COMPARE_KEPT_STORE_KEY, JSON.stringify({ token: "dart", name: "Dart", scope: ["dart"] }));
    mount();
    await waitFor(() => expect(document.querySelector('[data-compare-kept="dart"]')).not.toBeNull(), SLOW);
    fireEvent.click(screen.getByRole("button", { name: "Don't add Dart" }));
    await waitFor(() => expect(document.querySelector("[data-compare-kept]")).toBeNull());
    await waitFor(() => expect(stored()).toBeNull());
  });

  it("a kept company already in the comparison waits no more, and is erased", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify(THREE));
    window.sessionStorage.setItem(COMPARE_KEPT_STORE_KEY, JSON.stringify({ token: "cora", name: "Cora", scope: ["cora"] }));
    mount();
    await waitFor(() => expect(document.querySelector('[data-compare-chip="cora"]')).not.toBeNull(), SLOW);
    await waitFor(() => expect(stored()).toBeNull());
    expect(document.querySelector("[data-compare-kept]")).toBeNull();
  });
});
