/**
 * THE REACT LETTER PAGE PRINTS WHAT THE BAKE PRINTS (get-found round 14).
 * /companies/:letter on a load of the baked file prints the head script's rows
 * with the company shard's words (the bake test holds the baked page to the
 * same words, src/test/get-found-r14-company-letters.test.ts), keeps the page
 * indexable, and asks for nothing; on an SPA navigation it reads
 * /companies-letters.json; a letter too small for a page is marked noindex
 * and points to /companies; an address that names no letter is not found.
 * /companies links the letter pages too (CompanyLetterNav).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";
import EN_COMPANY from "@/i18n/shards/company/en.json";
import { COMPANIES_LETTER_DATA_ID, COMPANIES_LETTERS_JSON, companyLetterBakedScript, companyLetterCopy, resetCompanyLettersForTests, type CompanyLetterRow } from "@/lib/company/letters";

vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/pages/NotFound", () => ({ default: () => <p>not found page</p> }));

import CompaniesLetter, { resetCompaniesLetterBakedForTests } from "@/pages/CompaniesLetter";
import { CompanyLetterNav } from "@/components/companies/CompanyLetterNav";

const tEn = (key: string, defaultValue: string, vars: Record<string, unknown> = {}) => {
  const found = key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), EN_COMPANY);
  return String(typeof found === "string" ? found : defaultValue).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars[k] !== undefined ? String(vars[k]) : all));
};

const rows: CompanyLetterRow[] = [
  ...Array.from({ length: 11 }, (_, i) => ({ href: `/jobs/company/acme${i}`, name: `Acme ${i}`, kind: null, open: 1000 + i })),
  { href: "/jobs/company/agency1", name: "Agency One", kind: "agency" as const, open: 40 },
];
const letters = [{ slug: "a", n: rows.length, page: true }, { slug: "b", n: 14, page: true }, { slug: "q", n: 2, page: false }];

const mount = (path: string) => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/companies/:letter" element={<CompaniesLetter />} />
        <Route path="/companies" element={<CompanyLetterNav />} />
      </Routes>
    </MemoryRouter>
  </HelmetProvider>,
);
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;
const bake = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.head.appendChild(holder.firstElementChild!);
  resetCompaniesLetterBakedForTests();
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove());
  document.getElementById(COMPANIES_LETTER_DATA_ID)?.remove();
  resetCompaniesLetterBakedForTests();
  resetCompanyLettersForTests();
});

describe("the letter page in React", () => {
  it("on the baked file prints the baked rows in the bake's words, indexable, and fetches nothing", async () => {
    await i18n.changeLanguage("en");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    bake(companyLetterBakedScript({ slug: "a", at: "2026-12-31", rows, letters }));
    mount("/companies/a");
    const words = companyLetterCopy({ slug: "a", n: "12", day: "2026-12-31", t: tEn });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(words.h1);
    expect(screen.getByText(words.intro)).toBeTruthy();
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const r of rows) expect(hrefs).toContain(r.href);
    const first = screen.getByRole("link", { name: "Acme 0" }).closest("li")!;
    expect(first.textContent).toBe(`Acme 0 — ${words.openRoles("1,000")}`);
    expect(screen.getByRole("link", { name: "Agency One" }).closest("li")!.textContent).toBe(`Agency One (${words.kindAgency}) — ${words.openRoles("40")}`);
    // Other letters with a page, never one without.
    expect(screen.getByRole("link", { name: "B" }).getAttribute("href")).toBe("/companies/b");
    expect(screen.queryByRole("link", { name: "Q" })).toBeNull();
    expect(screen.getByRole("link", { name: words.back }).getAttribute("href")).toBe("/companies");
    await waitFor(() => expect(document.title).toBe(words.title));
    expect(robots()).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("on a navigation reads the letters file the bake wrote", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ at: "2026-12-31", letters, rows: { a: rows, b: [], q: [] } }) });
    vi.stubGlobal("fetch", fetcher);
    mount("/companies/a");
    await screen.findByRole("link", { name: "Acme 3" });
    expect(fetcher).toHaveBeenCalledWith(COMPANIES_LETTERS_JSON);
    expect(robots()).toBeNull();
  });

  it("marks a letter too small for a page noindex and points to /companies", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ at: null, letters, rows: { a: rows, b: [], q: [{ href: "/jobs/company/qux", name: "Qux", open: 9 }] } }) }));
    mount("/companies/q");
    await screen.findByRole("link", { name: "Qux" });
    expect(screen.getByText(/Too few companies file under Q/)).toBeTruthy();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
  });

  it("an unread letters file is no page: noindex, says so, and the next visit reads again (review M1)", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    mount("/companies/b");
    await screen.findByText(/The list could not be read just now/);
    expect(screen.queryByText(/Too few companies/)).toBeNull();
    await waitFor(() => expect(robots()).toMatch(/noindex/));
    cleanup();
    fetcher.mockResolvedValue({ ok: true, json: async () => ({ at: null, letters, rows: { a: rows, b: rows.map((r) => ({ ...r, href: `${r.href}b`, name: `B${r.name}` })), q: [] } }) });
    mount("/companies/b");
    await screen.findByRole("link", { name: "BAcme 0" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("an address that names no letter is the not-found page", () => {
    vi.stubGlobal("fetch", vi.fn());
    mount("/companies/zz");
    expect(screen.getByText("not found page")).toBeTruthy();
  });

  it("/companies links each letter that has a page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ at: null, letters, rows: {} }) }));
    mount("/companies");
    expect((await screen.findByRole("link", { name: "A" })).getAttribute("href")).toBe("/companies/a");
    expect(screen.getByRole("link", { name: "B" }).getAttribute("href")).toBe("/companies/b");
    expect(screen.queryByRole("link", { name: "Q" })).toBeNull();
  });
});
