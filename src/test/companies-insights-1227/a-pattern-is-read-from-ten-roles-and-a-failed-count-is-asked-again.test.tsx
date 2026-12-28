// @vitest-environment jsdom
/**
 * A PATTERN IS READ FROM TEN ROLES, AND A FAILED COUNT IS ASKED AGAIN
 * (review of feat/1227-companies-insights, 2026-12-28).
 *
 *   - "Mostly <field>" and "Mostly in <country>" print only over at least
 *     TILE_MIN_READ roles read; below that a tile says its sector and a card
 *     says neither.
 *   - A group whose week is capped on one board says so in its basis.
 *   - The fallback count reader asks a failed batch once more by itself, and
 *     asks its failed tokens again when retryKey moves (the page's quiet
 *     retry), so a tile dropped for want of a count can return.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { readFactsRow, sumFacts, type BoardFacts, type DirectoryRow, type KnownTile } from "@/components/companies/directory-model";
import { CompanyCard } from "@/components/companies/CompanyCard";
import { KnownEmployers } from "@/components/companies/KnownEmployers";
import { TileInsights } from "@/components/companies/TileInsights";
import { RETRY_BACKOFF_MS, resetDirectoryReaders, useBoardCounts } from "@/components/companies/use-directory-facts";

afterEach(() => { cleanup(); rpc.mockReset(); resetDirectoryReaders(); vi.useRealTimers(); });

const NOW = new Date(Date.now() - 60_000).toISOString();
const facts = (o: Record<string, unknown>): BoardFacts => readFactsRow({
  company_token: "acme", company: "Acme", field_open_n: null, read_n: 3, remote_n: 1, hybrid_n: 0, onsite_n: 2, pay_n: 3,
  agency: false, top_category: "engineering", top_category_n: 3, countries: [{ country: "US", n: 3 }], read_at: NOW, ...o,
})!;
const row = (o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token: "acme", name: "Acme", scope: ["acme"], open: 40, group: false, collided: false, openAt: NOW, ...o } as DirectoryRow);

describe("a pattern needs TILE_MIN_READ roles", () => {
  it("a card says no 'Mostly' field or place from three roles", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={facts({})} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-directory-field]")).toBeNull();
    expect(document.querySelector("[data-directory-country]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Mostly/);
  });

  it("a card says them from ten", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={facts({ read_n: 10, top_category_n: 8, countries: [{ country: "US", n: 9 }] })} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-directory-field]")?.textContent).toBe("Mostly Engineering & IT");
    expect(document.querySelector("[data-directory-country]")?.textContent).toMatch(/^Mostly in /);
  });

  it("a well-known tile says its sector instead of a field read from three roles", () => {
    const tile: KnownTile = { name: "OpenAI", tier: 1, tokens: ["acme"], row: row({ name: "OpenAI" }), loading: false };
    render(
      <MemoryRouter>
        <KnownEmployers tiles={[tile]} factsOf={() => facts({})} countedAt={NOW} more={false} onMore={() => {}} category="" onCategory={() => {}} />
      </MemoryRouter>,
    );
    expect(document.querySelector("[data-known-hook]")?.textContent).toBe("AI");
  });
});

describe("a group's capped week", () => {
  it("says the floor holds on at least one of its boards", () => {
    const g = sumFacts([
      facts({ company_token: "a", read_n: 400, posted_7d_n: 400, posted_7d_capped: true }),
      facts({ company_token: "b", read_n: 20, posted_7d_n: 3, posted_7d_capped: false }),
    ])!;
    render(<TileInsights facts={g} />);
    const btn = document.querySelector('[data-tile-stat="week"] button')!;
    const basis = document.getElementById(btn.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(btn.textContent).toContain("403+");
    expect(basis).toMatch(/^On at least one of its boards, every one of the 400 newest open roles/);
    expect(basis).toContain("at least 403");
  });
});

describe("the fallback count reader", () => {
  const fail = { data: null, error: { code: "57014", message: "timeout" } };
  const ok = { data: [{ company_token: "acme", open_roles: 12 }] };

  it("asks a failed batch once more by itself", async () => {
    rpc.mockResolvedValueOnce(fail).mockResolvedValueOnce(ok);
    const { result } = renderHook(() => useBoardCounts(["acme"], true, 0));
    await waitFor(() => expect(result.current.byToken.acme?.open).toBe(12), { timeout: RETRY_BACKOFF_MS + 3000 });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(result.current.failed).toBe(false);
  });

  it("failing twice, lists the token as failed, and asks it again when retryKey moves", async () => {
    rpc.mockResolvedValueOnce(fail).mockResolvedValueOnce(fail).mockResolvedValueOnce(ok);
    const { result, rerender } = renderHook(({ k }) => useBoardCounts(["acme"], true, k), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.failedTokens.has("acme")).toBe(true), { timeout: RETRY_BACKOFF_MS + 3000 });
    expect(rpc).toHaveBeenCalledTimes(2);
    await act(async () => { rerender({ k: 1 }); });
    await waitFor(() => expect(result.current.byToken.acme?.open).toBe(12), { timeout: 3000 });
    expect(result.current.failed).toBe(false);
  });
});
