/**
 * THE SCAN REPORT'S LIVE MATCHES, ON REAL DATA (2026-12-19).
 *
 * Account round 3 taught Jobs for you to search the résumé's city before its
 * state and to sink entry, early-career, "I" and "II" titles for a résumé
 * with six or more years. The scan report's card ran its own copy of the old
 * pipeline: the whole state, and only the 0.6 seniority penalty, so a
 * Columbus, OH nurse saw Dayton and Beachwood and a nine-year engineer saw
 * "Early Career" roles. The card now runs findResumeMatches itself.
 *
 * The five résumés and the board's answers are the account-tools harness's
 * real-data fixtures (fixtures/account-tools-usefulness-2026-12-19), replayed
 * the same way: fit-terms is answered by this branch's job-fit code, every
 * other call by its recorded answer, and a call the fixture lacks is listed
 * (HARNESS_RECORD=1 writes wanted-livematch.json) and answered as a failure.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { resumeRoleTerms, resumeYears } from "../../../supabase/functions/_shared/fit-score";
import { placeSearch, readResumePlace } from "../../../supabase/functions/job-fit/resume-place";

const h = vi.hoisted(() => ({ wanted: [] as Array<Record<string, unknown>> }));
const FX = path.resolve(__dirname, "../fixtures/account-tools-usefulness-2026-12-19");
const responses: Record<string, { status: number; data: unknown }> = JSON.parse(fs.readFileSync(path.join(FX, "responses.json"), "utf8"));
const resumes: Record<string, string> = JSON.parse(fs.readFileSync(path.join(FX, "resumes.json"), "utf8"));
const keyOf = (fn: string, body: unknown) => crypto.createHash("sha1").update(fn + "\n" + JSON.stringify(body)).digest("hex").slice(0, 20);

function replay(fn: string, body: unknown): { data: unknown; error: unknown } {
  const b = body as { action?: string; resumeText?: string };
  if (fn === "job-fit" && b?.action === "fit-terms") {
    const place = readResumePlace(b.resumeText ?? "");
    return { data: { terms: resumeRoleTerms(b.resumeText ?? "", 4), place, placeSearch: placeSearch(place), years: resumeYears(b.resumeText ?? "") }, error: null };
  }
  const key = keyOf(fn, body);
  const hit = responses[key];
  if (!hit) {
    h.wanted.push({ key, fn, body });
    return { data: null, error: { name: "FunctionsHttpError", context: { status: 503, json: async () => ({}) } } };
  }
  if (hit.status >= 400) return { data: null, error: { name: "FunctionsHttpError", context: { status: hit.status, json: async () => hit.data, clone() { return this; } } } };
  return { data: hit.data, error: null };
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async (fn: string, opts: { body?: unknown }) => replay(fn, opts?.body ?? {}) },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async (opts: { body?: unknown }) => replay("job-board", opts?.body ?? {}),
  BOARD_COUNTED_ACTIONS: new Set(["list"]),
}));

import { LiveMatches } from "@/components/LiveMatches";

const INDUSTRY: Record<string, string> = { nurse: "healthcare", accountant: "finance", engineer: "technology", warehouse: "logistics", marketing: "marketing" };

type Shown = { subtitle: string; rows: Array<{ title: string; where: string }> };
async function card(persona: string): Promise<Shown> {
  const { container } = render(<MemoryRouter><LiveMatches resumeText={resumes[persona]} industry={INDUSTRY[persona]} /></MemoryRouter>);
  await waitFor(() => expect(screen.queryByText(/Ranking live openings/)).toBeNull(), { timeout: 4000 });
  const rows = [...container.querySelectorAll("li")].map((li) => {
    const [title, where] = [...li.querySelectorAll("p")].map((p) => p.textContent ?? "");
    return { title, where };
  });
  const subtitle = container.querySelector("h3 + p, div > p.text-xs")?.textContent ?? "";
  if (process.env.HARNESS_OUT) fs.appendFileSync(process.env.HARNESS_OUT, JSON.stringify({ persona, subtitle, rows }) + "\n");
  return { subtitle, rows };
}

afterEach(() => {
  cleanup();
  if (process.env.HARNESS_RECORD) fs.writeFileSync(path.join(FX, "wanted-livematch.json"), JSON.stringify(h.wanted, null, 1));
});

describe("the scan report's live matches, on five real job searches", () => {
  it("shows a Columbus, OH nurse openings in Columbus, and says it searched there", async () => {
    const s = await card("nurse");
    expect(s.subtitle).toMatch(/near Columbus, OH/);
    expect(s.rows.length).toBeGreaterThan(0);
    for (const r of s.rows) expect(r.where, r.title).toMatch(/Columbus, OH/);
  });

  it("says when the résumé's city was too thin and it searched the whole state", async () => {
    const s = await card("warehouse");
    expect(s.subtitle).toMatch(/Dallas, TX/);
    expect(s.subtitle).toMatch(/Texas/);
  });

  it("shows a nine-year engineer no entry, early-career, I or II title", async () => {
    const s = await card("engineer");
    expect(s.rows.length).toBeGreaterThan(0);
    for (const r of s.rows) expect(r.title).not.toMatch(/early[- ]career|\bentry\b|intern|\bII?\b(?!I)/i);
  });

  it("answered every call from the recorded fixtures", async () => {
    for (const p of ["accountant", "marketing"]) await card(p);
    expect(h.wanted.map((w) => `${w.fn} ${JSON.stringify(w.body).slice(0, 80)}`)).toEqual([]);
  });
});
