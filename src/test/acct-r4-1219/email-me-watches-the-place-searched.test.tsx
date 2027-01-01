/**
 * "EMAIL ME NEW MATCHES" WATCHES THE PLACE THE CARD SEARCHED (account round 4,
 * 2026-12-19).
 *
 * Jobs for you and the scan report's live-matches card search the résumé's
 * city first, then its state, then remote in its country (lib/resume-matches).
 * The scan report's signed-out alert box watched the occupation alone, so a
 * Columbus, OH nurse who had just seen Columbus openings was signed up for
 * Registered Nurse jobs anywhere in the world. Both email buttons now carry the
 * place the rows came from, and the two digests (job-alerts for the box,
 * send-search-digest for a saved search) list with the same filters.
 *
 * Real data: the five résumés and the board's recorded answers from the
 * account-tools harness (fixtures/account-tools-usefulness-2026-12-19);
 * fit-terms is answered by this branch's job-fit code.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { resumeRoleTerms, resumeYears } from "../../../supabase/functions/_shared/fit-score";
import { placeSearch, readResumePlace } from "../../../supabase/functions/job-fit/resume-place";
import { normaliseAlertParams } from "../../../supabase/functions/job-alerts/alert";

const h = vi.hoisted(() => ({
  wanted: [] as string[],
  inserts: [] as Array<Record<string, unknown>>,
  alerts: [] as Array<Record<string, unknown>>,
  session: null as unknown,
}));
const FX = path.resolve(__dirname, "../fixtures/account-tools-usefulness-2026-12-19");
const responses: Record<string, { status: number; data: unknown }> = JSON.parse(fs.readFileSync(path.join(FX, "responses.json"), "utf8"));
const resumes: Record<string, string> = JSON.parse(fs.readFileSync(path.join(FX, "resumes.json"), "utf8"));
const keyOf = (fn: string, body: unknown) => crypto.createHash("sha1").update(fn + "\n" + JSON.stringify(body)).digest("hex").slice(0, 20);

function replay(fn: string, body: unknown): { data: unknown; error: unknown } {
  const b = body as { action?: string; resumeText?: string; params?: unknown };
  if (fn === "job-fit" && b?.action === "fit-terms") {
    const place = readResumePlace(b.resumeText ?? "");
    return { data: { terms: resumeRoleTerms(b.resumeText ?? "", 4), place, placeSearch: placeSearch(place), years: resumeYears(b.resumeText ?? "") }, error: null };
  }
  if (fn === "job-alerts") {
    h.alerts.push(body as Record<string, unknown>);
    return { data: { ok: true }, error: null };
  }
  const hit = responses[keyOf(fn, body)];
  if (!hit) {
    h.wanted.push(`${fn} ${JSON.stringify(body).slice(0, 100)}`);
    return { data: null, error: { name: "FunctionsHttpError", context: { status: 503, json: async () => ({}) } } };
  }
  if (hit.status >= 400) return { data: null, error: { name: "FunctionsHttpError", context: { status: hit.status, json: async () => hit.data, clone() { return this; } } } };
  return { data: hit.data, error: null };
}

function table() {
  const q: Record<string, unknown> = {};
  const self = () => q;
  for (const k of ["select", "eq", "order", "limit", "update", "in", "is", "not"]) q[k] = self;
  q.insert = (row: Record<string, unknown>) => { h.inserts.push(row); return Promise.resolve({ data: null, error: null }); };
  q.maybeSingle = async () => ({ data: null, error: null });
  q.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return q;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => table(),
    functions: { invoke: async (fn: string, opts: { body?: unknown }) => replay(fn, opts?.body ?? {}) },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async (opts: { body?: unknown }) => replay("job-board", opts?.body ?? {}),
  BOARD_COUNTED_ACTIONS: new Set(["list"]),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: h.session, user: null, loading: false }) }));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "visitor-0001", postTrackEvent: () => {} }));

import { LiveMatches } from "@/components/LiveMatches";
import { JobsForYouCard } from "@/components/account/JobsForYouCard";

const INDUSTRY: Record<string, string> = { nurse: "healthcare", accountant: "finance", engineer: "technology", warehouse: "logistics", marketing: "marketing" };

beforeEach(() => {
  h.wanted = []; h.inserts = []; h.alerts = []; h.session = null;
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
});
afterEach(cleanup);

async function scanAlert(persona: string) {
  render(<MemoryRouter><LiveMatches resumeText={resumes[persona]} industry={INDUSTRY[persona]} /></MemoryRouter>);
  await waitFor(() => expect(document.querySelector("[data-job-alert-signup]")).not.toBeNull(), { timeout: 4000 });
  const box = document.querySelector("[data-job-alert-signup]")!;
  const subtitle = [...document.querySelectorAll("p.text-xs")].map((p) => p.textContent ?? "")[0] ?? "";
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /Email me new jobs/ }));
  await waitFor(() => expect(h.alerts.length).toBe(1));
  return { params: h.alerts[0].params as Record<string, unknown>, label: String(h.alerts[0].label ?? ""), boxText: box.textContent ?? "", subtitle };
}

describe("the scan report's email box watches the place the card searched", () => {
  it("Columbus, OH nurse: the card searched Columbus, and so does the alert", async () => {
    const a = await scanAlert("nurse");
    expect(a.subtitle).toMatch(/near Columbus, OH/);
    expect(a.params).toEqual({ q: expect.any(String), location: "Columbus, OH", country: "US" });
    expect(a.label).toMatch(/jobs in Columbus, OH/);
    // The digest keeps every field the box sends: nothing is widened on the way in.
    expect(normaliseAlertParams(a.params)).toEqual(a.params);
  });

  it("Dallas warehouse lead: the city was thin, the card searched Texas, and the alert watches Texas", async () => {
    const a = await scanAlert("warehouse");
    expect(a.subtitle).toMatch(/all of Texas/);
    expect(a.params).toMatchObject({ location: "Texas", country: "US" });
  });

  it("remote engineer: remote roles in the US, not remote roles anywhere", async () => {
    const a = await scanAlert("engineer");
    expect(a.params).toMatchObject({ workMode: "remote", country: "US" });
    expect(a.params.location).toBeUndefined();
    expect(a.label).toMatch(/^remote /);
  });

  it("never sends the résumé, and every call was answered from the recording", async () => {
    const a = await scanAlert("accountant");
    expect(JSON.stringify(h.alerts)).not.toContain(resumes.accountant.slice(0, 40));
    expect(a.params.location ?? a.params.workMode).toBeTruthy();
    expect(h.wanted).toEqual([]);
  });
});

describe("Jobs for you's \"Email me new matches like these\" saves the same place", () => {
  it("the nurse's saved search is Registered Nurse in Columbus, OH, under a name that says so", async () => {
    h.session = { user: { id: "u1" } };
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={resumes.nurse} industry="healthcare" trackedJobIds={new Set()} /></MemoryRouter>);
    const button = await screen.findByRole("button", { name: /Email me new matches like these/ }, { timeout: 4000 });
    fireEvent.click(button);
    await waitFor(() => expect(h.inserts.some((r) => "digest_opt_in" in r)).toBe(true));
    const row = h.inserts.find((r) => "digest_opt_in" in r)!;
    expect(row.params).toMatchObject({ location: "Columbus, OH", country: "US" });
    expect(String(row.name)).toContain("Columbus, OH");
    expect(row.digest_opt_in).toBe(true);
  });
});

describe("the digests list with the place they were given", () => {
  const src = (p: string) => fs.readFileSync(path.resolve(__dirname, "../../..", p), "utf8");
  it("job-alerts' send and send-search-digest pass location, country and work mode to the board's list", () => {
    // Since accounts round 4 the send spreads alert.ts's alertBoardFilters, which names them.
    expect(src("supabase/functions/job-alerts/index.ts")).toMatch(/action: "list", \.\.\.alertBoardFilters\(p\)/);
    expect(src("supabase/functions/job-alerts/alert.ts")).toMatch(/country: p\.country, workMode: p\.workMode, location: p\.location/);
    const digest = src("supabase/functions/send-search-digest/index.ts");
    for (const f of ["location: p.location", "workMode: p.workMode", "country: p.country"]) expect(digest).toContain(f);
  });
});
