/**
 * INTERVIEW QUESTIONS AND TAILORING TIPS KNOW THE POSTING AND THE READER'S
 * LANGUAGE (debug round, 2026-12-20).
 *
 * The Prepare dialog asked the interview coach with the job title alone. The
 * coach reads the posting, the company and the page's language (S10-060), so a
 * German reader with the posting open got English questions for a job title.
 * The tailoring writer writes its tips in the page's language and was never
 * told it, so they came back in English on every page.
 *
 * The whole board mounted, in German; only the backend is faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [], error: null }),
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1" } } } }),
      getUser: async () => ({ data: { user: { id: "u1" } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", email: "sam@example.com" }, session: { access_token: "t", user: { id: "u1", email: "sam@example.com" } }, loading: false }),
  safeNextPath: (s: string) => s,
}));
function stubTable() {
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is", "upsert", "delete"]) th[k] = () => th;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs, { forgetKeptWriting } from "../pages/Jobs";
import { forgetKeptDrafts } from "@/components/apply/ApplicationAnswers";

vi.setConfig(MOUNT_TEST_BUDGET);

const RESUME = "Sam Park, Software Engineer, Initech, 2019-2024: built billing services in Go and Postgres, led a team of four, cut invoice failures by half.";
const DAY = 86_400_000;
const row = (n: number, token: string, title: string) => ({
  id: `greenhouse:${token}:${n}`, source: "greenhouse", token, company: token[0].toUpperCase() + token.slice(1),
  title, location: "Leeds, UK", country: "GB", salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
  workMode: "onsite", employmentType: "full_time", experienceBand: "mid", minYears: 3, category: "engineering", department: null,
  postedAt: new Date(Date.now() - n * DAY).toISOString(), lastSeen: new Date().toISOString(), recheckedAt: new Date().toISOString(),
  applyUrl: `https://apply.example/${token}/${n}`, remote: false,
});
const ROWS = [row(1, "acme", "Staff Engineer"), row(2, "beta", "Warehouse Associate")];
const postings: Record<string, string> = {};

const letter = (text: string) => ({ data: { success: true, data: { coverLetter: text } }, error: null });
const written = (summary: string) => ({
  data: { success: true, professionalSummary: summary, keySkills: ["go"], experienceHighlights: [], suggestedJobTitle: "Staff Engineer", coverLetterOpening: "Hello.", applicationTips: [], jobTitle: "Staff Engineer", jobCompany: "Acme" },
  error: null,
});
let letterAnswer: () => unknown;
let resumeAnswer: () => unknown;

let matchMedia: typeof window.matchMedia;
beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  sessionStorage.setItem("rb_board_resume", RESUME);
  for (const r of ROWS) postings[r.id] = `The posting for ${r.title}, with enough words to read.`;
  matchMedia = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: /min-width:\s*1024px/.test(q), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  letterAnswer = () => letter("Dear Acme, the first letter.");
  resumeAnswer = () => written("The first summary.");
  invoke.mockReset();
  invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "generate-cover-letter") return letterAnswer();
    if (fn === "generate-tailored-resume") return resumeAnswer();
    if (fn === "generate-interview-coach") return { data: { success: true, data: { questions: [{ category: "Technisch", question: "Wie haben Sie Go eingesetzt?" }] } }, error: null };
    if (fn === "generate-application-answers") return { data: { answers: [], skipped: [], inferred: true, undrafted: [] }, error: null };
    if (fn !== "job-board") return { data: {} };
    if (b.action === "detail") return { data: { job: ROWS.find((r) => r.id === b.id) ?? null, description: postings[String(b.id)] ?? "" } };
    if (b.action === "list") {
      if (b.facetCounts) return { data: { categories: {} } };
      if (b.countOnly) return { data: { total: ROWS.length } };
      return { data: { jobs: ROWS, total: ROWS.length, totalAllCompanies: ROWS.length, companies: [], companiesCount: 2, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false } };
    }
    return { data: {} };
  });
});
afterEach(async () => {
  cleanup();
  window.matchMedia = matchMedia;
  forgetKeptWriting();
  forgetKeptDrafts();
  if (i18n.language !== "en") await i18n.changeLanguage("en");
});

const mount = () => render(<MemoryRouter initialEntries={["/jobs"]}><Jobs /></MemoryRouter>);
async function openPrepare(prep: RegExp = /Prep answers/) {
  fireEvent.click(await screen.findByRole("button", { name: prep }, SLOW));
  await screen.findByRole("dialog", {}, SLOW);
  await screen.findByRole("button", { name: /Draft a cover letter|Open your cover letter|Anschreiben/ }, SLOW);
}
const button = (name: RegExp) => screen.getByRole("button", { name });
const bodyOf = (fn: string) => (invoke.mock.calls.find(([f]) => f === fn)?.[1] as { body: Record<string, unknown> } | undefined)?.body;

describe("the Prepare dialog's writers, on the German page", () => {
  it("the interview coach is sent the open posting, its employer and the page's language", async () => {
    await i18n.changeLanguage("de");
    mount();
    await openPrepare(/Antworten vorbereiten/);
    fireEvent.click(button(/Interviewfragen vorbereiten/));
    await waitFor(() => expect(bodyOf("generate-interview-coach")).toBeTruthy(), SLOW);
    expect(bodyOf("generate-interview-coach")).toMatchObject({
      targetRole: "Staff Engineer", jobCompany: "Acme", jobDescription: postings[ROWS[0].id], language: "de", mode: "generate",
    });
  });

  it("the tailoring writer is sent the page's language, for its tips", async () => {
    await i18n.changeLanguage("de");
    mount();
    await openPrepare(/Antworten vorbereiten/);
    fireEvent.click(button(/Lebenslauf auf diese Stelle zuschneiden/));
    await waitFor(() => expect(bodyOf("generate-tailored-resume")).toBeTruthy(), SLOW);
    expect(bodyOf("generate-tailored-resume")).toMatchObject({ jobTitle: "Staff Engineer", language: "de" });
  });
});
