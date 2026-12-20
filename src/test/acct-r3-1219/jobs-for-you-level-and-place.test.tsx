/**
 * JOBS FOR YOU, ROUND 3 (2026-12-19): how senior, and how near.
 *
 *  1  A nine-year engineer's top six held "Software Engineer (Early Career)"
 *     and "Software Engineer II". A résumé with six or more years now sees
 *     every title in reach first; an entry, "I" or "II" title is DEMOTED
 *     below all of them (never hidden: it still shows when nothing else does).
 *  2  A Columbus, OH nurse was shown Dayton and Beachwood: fit-terms answers a
 *     US city as its whole state. The card now searches "Columbus, OH" first
 *     (the board reads "City, ST" as that city, or its metro where
 *     METRO_STATE names one), widens to the state only when the city is thin,
 *     and the card says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  lists: [] as Row[],
  byLocation: {} as Record<string, { jobs: Row[]; total: number }>,
  fits: {} as Record<string, number>,
  years: 9 as number | null,
  place: null as Row | null,
  placeSearch: null as Row | null,
  terms: ["Software Engineer"] as string[],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => { throw new Error("no table read expected"); },
    functions: {
      invoke: vi.fn(async (fn: string, { body }: { body: Row }) => {
        if (fn === "job-fit" && body.action === "fit-terms") {
          return { data: { terms: h.terms, place: h.place, placeSearch: h.placeSearch, years: h.years }, error: null };
        }
        if (fn === "job-fit" && body.action === "fit-batch") {
          return { data: { fits: Object.fromEntries((body.ids as string[]).map((id) => [id, h.fits[id] ?? 30])) }, error: null };
        }
        return { data: null, error: null };
      }),
    },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Row }) => {
    if (body.action === "list") {
      h.lists.push(body);
      const hit = h.byLocation[String(body.location ?? "")];
      return { data: hit ?? { jobs: [], total: 0 }, error: null };
    }
    if (body.action === "verify") return { data: { live: {} }, error: null };
    if (body.action === "fill-curves" || body.action === "company-fill-curves") return { data: { curves: [] }, error: null };
    return { data: null, error: null };
  }),
}));

import { findResumeMatches, metroOf, outOfReach } from "@/lib/resume-matches";
import { JobsForYouCard } from "@/components/account/JobsForYouCard";

const RESUME = "Senior software engineer, nine years building distributed systems in Go and Python. ".repeat(3);
const job = (id: string, title: string, location = "Remote, US") => ({ id: `greenhouse:acme:${id}`, company: `Co ${id}`, title, location, applyUrl: `https://x.example/${id}`, postedAt: null, category: "software" });

beforeEach(() => {
  h.lists = []; h.byLocation = {}; h.fits = {}; h.years = 9; h.terms = ["Software Engineer"];
  h.place = null; h.placeSearch = null;
  sessionStorage.clear();
});
afterEach(cleanup);

describe("1. a résumé with six or more years is not shown entry or I/II titles first", () => {
  it("reads early career, entry, intern, I and II as out of reach at six years and more", () => {
    for (const t of ["Software Engineer (Early Career)", "Software Engineer, Early-Career", "Software Engineer (Entry)", "Software Engineer Intern", "Software Engineer I", "Software Engineer II", "Engineer II - Platform"]) {
      expect(outOfReach(t, 9), t).toBe(true);
    }
    for (const t of ["Software Engineer", "Senior Software Engineer", "Staff Software Engineer", "Data Entry Clerk"]) {
      expect(outOfReach(t, 9), t).toBe(false);
    }
    // Under six years a "II" is in reach, and a missing years read changes nothing.
    expect(outOfReach("Software Engineer II", 4)).toBe(false);
    expect(outOfReach("Software Engineer (Early Career)", null)).toBe(false);
  });

  it("sorts every in-reach title above every out-of-reach one, whatever the fit", async () => {
    h.placeSearch = { kind: "remote", label: "US", filter: { workMode: "remote", country: "US" }, wider: null };
    const rows = [
      job("1", "Software Engineer (Early Career)"), job("2", "Software Engineer II"), job("3", "Software Engineer I"),
      job("4", "Senior Software Engineer"), job("5", "Software Engineer"), job("6", "Software Engineer Intern"),
      job("7", "Staff Software Engineer"),
    ];
    h.byLocation[""] = { jobs: rows, total: 7 };
    // The entry rows score far higher: the old 0.6 demotion left 90 * 0.6 = 54 above 40.
    Object.assign(h.fits, { "greenhouse:acme:1": 90, "greenhouse:acme:2": 85, "greenhouse:acme:3": 80, "greenhouse:acme:6": 75, "greenhouse:acme:4": 40, "greenhouse:acme:5": 35, "greenhouse:acme:7": 30 });
    const r = await findResumeMatches(RESUME, "technology", { top: 6 });
    expect(r.matches.slice(0, 3).map((m) => m.title)).toEqual(["Senior Software Engineer", "Software Engineer", "Staff Software Engineer"]);
    // Demoted, not filtered: they fill the rest of the six.
    expect(r.matches.slice(3).map((m) => m.title)).toEqual(["Software Engineer (Early Career)", "Software Engineer II", "Software Engineer I"]);
  });
});

describe("2. the résumé's city before its state", () => {
  const OHIO = { kind: "near", label: "Ohio", filter: { location: "Ohio", country: "US" }, wider: { label: "US", filter: { workMode: "remote", country: "US" } } };
  const nurse = (id: string, location: string) => job(id, "Registered Nurse", location);

  beforeEach(() => {
    h.terms = ["Registered Nurse"]; h.years = 6;
    h.place = { city: "Columbus", state: "OH", country: "US", source: "header" };
    h.placeSearch = OHIO;
  });

  it("reads Columbus, OH as the city to search, and Chicago, IL as a metro", () => {
    const place = { kind: "near" as const, label: "Ohio", filter: { location: "Ohio", country: "US" }, wider: null };
    expect(metroOf(h.place, place)).toEqual({ label: "Columbus, OH", filter: { location: "Columbus, OH", country: "US" }, area: false });
    expect(metroOf({ city: "Chicago", state: "IL", country: "US" }, { ...place, label: "Illinois", filter: { location: "Illinois", country: "US" } })?.area).toBe(true);
    // A remote seeker, a place with no city, or a country the state does not belong to: no city search.
    expect(metroOf(h.place, { ...place, kind: "remote" })).toBeNull();
    expect(metroOf({ state: "OH", country: "US" }, place)).toBeNull();
    expect(metroOf({ city: "London", country: "GB" }, place)).toBeNull();
  });

  it("searches Columbus first and keeps it when it holds enough", async () => {
    h.byLocation["Columbus, OH"] = { jobs: Array.from({ length: 12 }, (_, i) => nurse(`c${i}`, "Columbus, OH")), total: 140 };
    h.byLocation["Ohio"] = { jobs: [nurse("d1", "Dayton, OH"), nurse("b1", "Beachwood, OH")], total: 900 };
    const r = await findResumeMatches("Registered Nurse in Columbus, OH with six years on med-surg. ".repeat(3), "healthcare");
    expect(h.lists[0]).toMatchObject({ q: "Registered Nurse", location: "Columbus, OH", country: "US" });
    expect(h.lists).toHaveLength(1);
    expect(r.matches.every((m) => m.location === "Columbus, OH")).toBe(true);
    expect(r.retrieval).toEqual({ by: "resume", role: "Registered Nurse", place: { kind: "near", label: "Columbus, OH" } });
    expect(r.search).toMatchObject({ location: "Columbus, OH" });
    expect(r.boardTotal).toBe(140);
  });

  it("widens to the state when the city is thin, and the card says so", async () => {
    h.byLocation["Columbus, OH"] = { jobs: [nurse("c1", "Columbus, OH")], total: 3 };
    h.byLocation["Ohio"] = { jobs: Array.from({ length: 12 }, (_, i) => nurse(`o${i}`, "Dayton, OH")), total: 900 };
    const text = "Registered Nurse in Columbus, OH with six years on med-surg. ".repeat(3);
    const r = await findResumeMatches(text, "healthcare");
    expect(h.lists.map((b) => b.location)).toEqual(["Columbus, OH", "Ohio"]);
    expect(r.retrieval).toEqual({ by: "resume", role: "Registered Nurse", place: { kind: "near", label: "Ohio", widenedFrom: "Columbus, OH" } });
    sessionStorage.clear(); h.lists = [];
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={text} industry="healthcare" trackedJobIds={new Set()} /></MemoryRouter>);
    expect(await screen.findByText("Few Registered Nurse jobs in Columbus, OH right now, so these are from all of Ohio, ranked by how well your résumé fits.")).toBeTruthy();
  });

  it("a city search that fails falls back to the state without claiming it was thin", async () => {
    const { invokeJobBoard } = await import("@/lib/invoke-job-board");
    (invokeJobBoard as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => { throw new Error("down"); });
    h.byLocation["Ohio"] = { jobs: Array.from({ length: 12 }, (_, i) => nurse(`o${i}`, "Dayton, OH")), total: 900 };
    const r = await findResumeMatches("Registered Nurse in Columbus, OH with six years on med-surg. ".repeat(3), "healthcare");
    expect(r.retrieval).toEqual({ by: "resume", role: "Registered Nurse", place: { kind: "near", label: "Ohio" } });
    expect(r.matches.length).toBeGreaterThan(0);
  });
});
