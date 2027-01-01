// THE REPORT'S LIVE-MATCHES CARD SEARCHES WHERE THE READER CAN WORK
// (match bench, 2026-12-19).
//
// The card listed {action: "list", q, limit: 30} with no place: 91.7% of its
// rows were in places the reader cannot work, P@5 6.7%. It now sends the
// résumé's place that fit-terms answers, widens the PLACE when the pool is
// thin, leaves description-only filler out, and sinks titles out of reach for
// the résumé's years.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import { LiveMatches } from "../components/LiveMatches";

type Body = Record<string, unknown>;
const NEAR_OH = {
  kind: "near", label: "Ohio", filter: { location: "Ohio", country: "US" },
  wider: { kind: "remote", label: "US", filter: { workMode: "remote", country: "US" } },
};
const job = (id: string, title: string, matchScope?: string) => ({ id, company: "Mercy", title, location: "Columbus, OH", salary: null, applyUrl: `https://x/${id}`, ...(matchScope ? { matchScope } : {}) });
const lists = () => invoke.mock.calls.filter(([fn, o]) => fn === "job-board" && (o as { body: Body }).body.action === "list").map(([, o]) => (o as { body: Body }).body);

let fitTerms: Record<string, unknown>;
let near: { jobs: unknown[]; total: number };
let wide: { jobs: unknown[]; total: number };
let fits: Record<string, number>;
beforeEach(() => {
  invoke.mockReset();
  fitTerms = { terms: ["registered nurse"], placeSearch: NEAR_OH, years: 1 };
  near = { jobs: [job("a", "Registered Nurse"), job("b", "Senior Registered Nurse"), job("c", "RN Med Surg"), job("d", "Registered Nurse II"), job("e", "Registered Nurse PRN"), job("f", "Forklift Operator", "description")], total: 40 };
  wide = { jobs: [], total: 0 };
  fits = { a: 30, b: 45, c: 20, d: 25, e: 10, f: 90 };
  invoke.mockImplementation(async (fn: string, o: { body: Body }) => {
    const b = o.body;
    if (fn === "job-fit" && b.action === "fit-terms") return { data: fitTerms, error: null };
    if (fn === "job-fit" && b.action === "fit-batch") return { data: { fits: Object.fromEntries((b.ids as string[]).map((id) => [id, fits[id] ?? 1])) }, error: null };
    if (fn === "job-board" && b.action === "list") return { data: b.workMode === "remote" ? wide : near, error: null };
    if (fn === "job-board" && b.action === "verify") return { data: { live: {} }, error: null };
    return { data: null, error: null };
  });
});

const mount = () => render(<MemoryRouter><LiveMatches resumeText={"Registered nurse, new graduate. ".repeat(10)} industry="healthcare" /></MemoryRouter>);

describe("the report card's search", () => {
  it("sends the résumé's place in the list body and says so", async () => {
    mount();
    await waitFor(() => expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0));
    expect(lists()[0]).toMatchObject({ action: "list", q: "registered nurse", location: "Ohio", country: "US" });
    expect(screen.getByText(/near Ohio/)).toBeInTheDocument();
  });

  it("leaves the description-only row out, even with the best fit", async () => {
    mount();
    await waitFor(() => expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0));
    expect(screen.queryByText("Forklift Operator")).toBeNull();
  });

  it("sinks a senior title for a new grad below a lower-scored one in reach, and keeps it listed", async () => {
    mount();
    await waitFor(() => expect(screen.getAllByRole("listitem").length).toBe(5));
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    // 45 x 0.6 = 27 < 30: the plain RN (30) leads, the senior one follows.
    expect(items[0]).toContain("Registered Nurse");
    expect(items[0]).not.toContain("Senior");
    expect(items.some((t) => t.includes("Senior Registered Nurse"))).toBe(true);
  });

  it("a thin pool asks again for the same role, remote in the same country", async () => {
    near = { jobs: [job("a", "Registered Nurse")], total: 1 };
    wide = { jobs: [job("r1", "Registered Nurse (Remote)"), job("r2", "Telehealth Registered Nurse")], total: 2 };
    mount();
    await waitFor(() => expect(screen.getByText("Telehealth Registered Nurse")).toBeInTheDocument());
    expect(lists()[1]).toMatchObject({ q: "registered nurse", workMode: "remote", country: "US" });
    expect(lists()[1].location).toBeUndefined();
  });

  it("positive control: an answer with no place sends no place", async () => {
    fitTerms = { terms: ["registered nurse"] };
    mount();
    await waitFor(() => expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0));
    expect(lists()[0]).toEqual({ action: "list", q: "registered nurse", limit: 30 });
  });
});
