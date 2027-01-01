// A GONE POSTING SAYS WHERE TO LOOK NEXT (full debug D2, 2026-12-31, the
// round's UI pass). A reader who arrives from a search engine at a posting
// that has closed was offered one button that opened an empty search. The
// page now offers the same role on the live board, the employer's other open
// roles and the field's page, from the board's row where it still has one and
// from the address where it has none. Never on USAJOBS or a shared token,
// where a token-wide list is not one employer's roles.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [] }),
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

import JobPosting from "@/pages/JobPosting";

const PATH = "/jobs/posting/workday/acme~wd3~Careers/JR1";
const row = (over: Record<string, unknown> = {}) => ({
  id: "workday:acme~wd3~Careers:JR1",
  source: "workday",
  title: "Staff Nurse",
  company: "Acme Health",
  location: "Leeds",
  country: "GB",
  token: "acme~wd3~Careers",
  category: "healthcare",
  postedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  missingSince: new Date().toISOString(),
  applyUrl: "https://acme.example/jobs/JR1",
  salary: null,
  ...over,
});

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} />
        <Route path="/jobs" element={<div>THE BOARD</div>} />
      </Routes>
    </MemoryRouter>,
  );

const nextLinks = async () => {
  const nav = await screen.findByRole("navigation", { name: "Where to look next" });
  return within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
};

beforeEach(() => { invoke.mockReset(); });

describe("a gone posting's next steps", () => {
  it("offers the same role, the employer's open roles and the field, when the board still has the row", async () => {
    invoke.mockResolvedValue({ data: { job: row(), description: "x" }, error: null });
    at(PATH);
    expect(await screen.findByRole("heading", { level: 1, name: /no longer live/i })).toBeTruthy();
    expect(await nextLinks()).toEqual([
      ["Search “Staff Nurse” on the live board", "/jobs?q=Staff+Nurse"],
      ["Every open role at Acme Health", "/jobs?company=acme%7Ewd3%7ECareers"],
      ["More Healthcare & Clinical jobs", "/jobs/field/healthcare"],
    ]);
  });

  it("offers the employer's board from the address when the board no longer holds the row", async () => {
    invoke.mockResolvedValue({ data: { job: null, description: null }, error: null });
    at(PATH);
    expect(await screen.findByRole("heading", { level: 1, name: /no longer live/i })).toBeTruthy();
    expect(await nextLinks()).toEqual([["Every open role at this employer", "/jobs?company=acme%7Ewd3%7ECareers"]]);
  });

  it("never offers a token-wide list on USAJOBS", async () => {
    invoke.mockResolvedValue({ data: { job: row({ id: "usajobs:usajobs:898319300", source: "usajobs", token: "usajobs", category: null }), description: "x" }, error: null });
    at("/jobs/posting/usajobs/usajobs/898319300");
    expect(await screen.findByRole("heading", { level: 1, name: /no longer live/i })).toBeTruthy();
    expect(await nextLinks()).toEqual([["Search “Staff Nurse” on the live board", "/jobs?q=Staff+Nurse"]]);
  });
});
