/**
 * ACCT ROUND 8 (X18): YOUR SAVED SEARCHES ARE ALWAYS ON TODAY.
 *
 * BEFORE. Today showed the saved searches only on a day with news; with
 * nothing new it showed nothing, so the searches felt switched off, and the
 * only way to them was Settings. The news lines were 36px.
 * NOW. With nothing new, one quiet line names the searches (each opens its
 * search on the board) and Manage searches goes to #searches. It names no
 * count, because a count the board did not answer is not zero. The news lines
 * are 44px and carry Manage searches too. No read beyond the two Today made.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { db, resetDb } from "../../acct-1224-b/fake-db";

const h = vi.hoisted(() => ({ n: {} as Record<string, number>, asked: 0 }));
vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined, success: () => undefined }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("../../acct-1224-b/fake-db")).supabaseModule);
vi.mock("@/lib/saved-search-news", async (orig) => ({
  ...(await orig<typeof import("@/lib/saved-search-news")>()),
  newSinceCounts: async (rows: Array<{ id: string }>) => { h.asked++; return Object.fromEntries(rows.map((r) => [r.id, { n: h.n[r.id] ?? 0, capped: false }])); },
}));

import { SavedSearchNews } from "@/components/account/SavedSearchNews";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { resetHiddenSavedSearches } from "@/lib/saved-search-hidden";

const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
let at = "";
function Where() { at = useLocation().pathname + useLocation().search; return null; }
const mount = () => render(<MemoryRouter initialEntries={["/account"]}><SavedSearchNews /><Where /></MemoryRouter>);

beforeEach(() => {
  resetDb(); resetSavedSearchesRead(); resetHiddenSavedSearches();
  sessionStorage.clear();
  h.n = {}; h.asked = 0;
  db.tables.user_job_searches = [
    { id: "s1", name: "Product designer", params: { q: "Product designer" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily" },
    { id: "s2", name: "Remote UX", params: { q: "UX", remote: true }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "daily" },
  ];
});
afterEach(cleanup);

describe("X18: Today always shows the saved searches", () => {
  it("with nothing new: one line of names that open each search, and Manage searches, no count claimed", async () => {
    mount();
    await settle();
    const line = document.querySelector<HTMLElement>("[data-search-quiet]");
    expect(line, "Today said nothing about the searches").not.toBeNull();
    expect(line!.textContent).toContain("Your saved searches:");
    expect(line!.textContent).not.toMatch(/\d+ new|no new/i);
    const manage = screen.getByRole("link", { name: "Manage searches" });
    expect(manage.getAttribute("href")).toBe("#searches");
    const open = screen.getByRole("button", { name: "Open the search Product designer" });
    expect(open.className).toContain("min-h-11");
    fireEvent.click(open);
    await settle();
    expect(at).toMatch(/^\/jobs\?/);
    expect(h.asked, "the quiet line asked the board again").toBe(1);
  });

  it("with news: the counted lines, 44px, with Manage searches beside them", async () => {
    h.n = { s2: 4 };
    mount();
    await settle();
    expect(document.querySelector("[data-search-quiet]")).toBeNull();
    const line = document.querySelector<HTMLElement>('[data-search-news-row="s2"]')!;
    expect(line.textContent).toContain("4 new");
    expect(line.className).toContain("min-h-11");
    expect(line.className).not.toContain("min-h-9");
    expect(screen.getByRole("link", { name: "Manage searches" }).getAttribute("href")).toBe("#searches");
  });

  it("no saved searches: nothing", async () => {
    db.tables.user_job_searches = [];
    const { container } = mount();
    await settle();
    expect(container.textContent).toBe("");
  });
});
