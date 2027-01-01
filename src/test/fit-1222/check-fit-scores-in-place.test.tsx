/**
 * CHECK FIT SCORES IN PLACE (owner, 2026-12-22: "The check fit button isn't
 * working. It gives an error message and looks like it has a clunky process
 * ... make this as easy as possible, like a couple of clicks").
 *
 * The scorer (scoreOneJob) and the panel (FitCheckPanel), on their own:
 *  - one posting is scored by the board's own scorer, job-fit fit-batch with
 *    ids [id]; a posting it holds no description for is scored from the
 *    posting's own text by application-fit; the hourly or daily allowance is
 *    said as itself; anything else is a failure with a retry, never a throw;
 *  - with a résumé held, the panel opens already scoring and shows the tier,
 *    the keywords matched and missing, "Tailor my résumé for this" and
 *    "Full report", announced in a polite live region;
 *  - with none, it asks once (file, drop, paste, the LinkedIn route), scores
 *    the moment the résumé is read, and hands the résumé to the page;
 *  - Escape closes it; a failed hand-off to the full report says so in place.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => ({}) },
}));

import { FitCheckPanel, type FitCheckPanelProps } from "@/components/jobs/fit/FitCheckPanel";
import { scoreOneJob, stashTailorHere, takeTailorHere, type FitOutcome } from "@/components/jobs/fit/fit-check";
import { takeJdHandoff, writeJdHandoff } from "@/lib/jd-handoff";

const RESUME = "Jordan Rivera. Senior data analyst. SQL, Tableau, Python, Snowflake, forecasting, A/B testing. ".repeat(3);
const JOB = { id: "greenhouse:acme:1", title: "Senior Data Analyst", company: "Acme" };

/** A supabase-js style refusal: error.context is the Response. */
const refusal = (status: number, body: unknown) => ({ message: "non-2xx", context: new Response(JSON.stringify(body), { status }) });

describe("scoreOneJob: one posting, the board's scorer", () => {
  it("asks job-fit fit-batch for exactly this id and reads its score and keywords", async () => {
    const invoke = vi.fn(async () => ({ data: { fits: { [JOB.id]: 23 }, matched: { [JOB.id]: ["sql", "tableau"] }, missing: { [JOB.id]: ["dbt"] } }, error: null }));
    const o = await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, invoke });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("job-fit", { body: { action: "fit-batch", resumeText: RESUME, ids: [JOB.id] } });
    expect(o).toEqual({ kind: "score", pct: 23, matched: ["sql", "tableau"], missing: ["dbt"] });
  });

  it("a posting with no stored description is scored from its own text by application-fit", async () => {
    const invoke = vi.fn(async (fn: string, _opts: { body: unknown }) => fn === "job-fit"
      ? { data: { fits: { [JOB.id]: null }, unscored: { [JOB.id]: "no_description" } }, error: null }
      : { data: { success: true, data: { pct: 14, matched: ["python"], missing: ["r"] } }, error: null });
    const description = vi.fn(async () => "Senior data analyst. Python, SQL, R and Tableau for clinical dashboards. ".repeat(3));
    const o = await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, description, invoke });
    expect(description).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[1][0]).toBe("application-fit");
    expect((invoke.mock.calls[1][1] as { body: { jobId: string } }).body.jobId).toBe(JOB.id);
    expect(o).toEqual({ kind: "score", pct: 14, matched: ["python"], missing: ["r"] });
  });

  it("an id the scorer holds no row for is scored the same way; with no description it is an honest no-score", async () => {
    const invoke = vi.fn(async () => ({ data: { fits: {} }, error: null }));
    expect(await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, description: async () => null, invoke })).toEqual({ kind: "unscored", reason: "no_description" });
  });

  it("a posting whose terms the scorer could not read is a no-score with that reason, and nothing else is asked", async () => {
    const invoke = vi.fn(async () => ({ data: { fits: { [JOB.id]: 4 } }, error: null }));
    invoke.mockResolvedValueOnce({ data: { fits: { [JOB.id]: null }, unscored: { [JOB.id]: "no_recognised_terms" } }, error: null } as never);
    const description = vi.fn(async () => "x".repeat(400));
    expect(await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, description, invoke })).toEqual({ kind: "unscored", reason: "no_recognised_terms" });
    expect(description).not.toHaveBeenCalled();
  });

  it("the allowance is said as the allowance, with its window", async () => {
    const day = vi.fn(async () => ({ data: null, error: refusal(429, { error: "rate_limited", window: "24h" }) }));
    expect(await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, invoke: day })).toMatchObject({ kind: "limited", window: "24h" });
    const hour = vi.fn(async () => ({ data: null, error: refusal(429, { error: "rate_limited", window: "1h" }) }));
    expect(await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, invoke: hour })).toMatchObject({ kind: "limited", window: "1h" });
  });

  it("a 503, a 200 with an error body and a thrown network error are failures, never a throw", async () => {
    for (const invoke of [
      vi.fn(async () => ({ data: null, error: refusal(503, { error: "limiter_unavailable" }) })),
      vi.fn(async () => ({ data: { code: "WORKER_RESOURCE_LIMIT" }, error: null })),
      vi.fn(async () => { throw new TypeError("Failed to fetch"); }),
    ]) {
      expect(await scoreOneJob({ jobId: JOB.id, resumeText: RESUME, invoke: invoke as never })).toMatchObject({ kind: "failed" });
    }
  });
});

function panel(over: Partial<FitCheckPanelProps> = {}) {
  const props: FitCheckPanelProps = {
    job: JOB,
    onClose: vi.fn(),
    phone: false,
    findResume: vi.fn(async () => RESUME),
    onResumeAdded: vi.fn(),
    onTailor: vi.fn(),
    signedIn: true,
    onFullReport: vi.fn(async () => true),
    score: vi.fn(async (): Promise<FitOutcome> => ({ kind: "score", pct: 22, matched: ["sql", "tableau"], missing: ["dbt", "looker"] })),
    ...over,
  };
  render(<FitCheckPanel {...props} />);
  return props;
}

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => cleanup());

describe("the panel, with a résumé already held: one click", () => {
  it("opens scoring and shows the tier, the keywords, and the next steps, in a live region", async () => {
    const p = panel();
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" });
    const status = within(dialog).getByRole("status");
    await waitFor(() => expect(status.textContent).toContain("Strong match"));
    expect(status.getAttribute("aria-live")).toBe("polite");
    // Round 4: the tier alone, as on the card; the score is its tooltip.
    expect(status.querySelector("[data-fit-tier]")?.getAttribute("title")).toMatch(/^Keyword fit score 22 out of 100:/);
    expect(status.textContent).toContain("sql");
    expect(status.textContent).toContain("looker");
    expect(p.score).toHaveBeenCalledWith(expect.objectContaining({ jobId: JOB.id, resumeText: RESUME }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Tailor my résumé for this" }));
    expect(p.onTailor).toHaveBeenCalledWith(JOB);
    fireEvent.click(within(dialog).getByRole("button", { name: "Full report" }));
    await waitFor(() => expect(p.onFullReport).toHaveBeenCalledWith(JOB, RESUME));
  });

  it("an answer the page already holds is shown at once, with no second call on the allowance", async () => {
    const p = panel({ known: { kind: "score", pct: 11, matched: ["excel"], missing: ["sap"] } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Possible match"));
    expect(screen.getByRole("status").textContent).toContain("sap");
    expect(p.score).not.toHaveBeenCalled();
  });

  it("a posting with nothing in common offers no tailoring, only the full report", async () => {
    panel({ score: vi.fn(async (): Promise<FitOutcome> => ({ kind: "score", pct: 0, matched: [], missing: ["retail"] })) });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Stretch"));
    expect(screen.queryByRole("button", { name: "Tailor my résumé for this" })).toBeNull();
    expect(screen.getByRole("button", { name: "Full report" })).toBeTruthy();
  });

  it("every answer reaches the page, for the card", async () => {
    const onScored = vi.fn();
    panel({ onScored });
    await waitFor(() => expect(onScored).toHaveBeenCalledWith(JOB.id, expect.objectContaining({ kind: "score", pct: 22 }), RESUME));
  });

  it("a failure says so in place and Try again asks again", async () => {
    const score = vi.fn(async (): Promise<FitOutcome> => ({ kind: "failed" }));
    panel({ score });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("status").textContent).toContain("We couldn't score this just now");
    score.mockResolvedValueOnce({ kind: "score", pct: 12, matched: ["python"], missing: [] });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Possible match"));
    expect(score).toHaveBeenCalledTimes(2);
  });

  it("the allowance is said with the full report still offered, and no retry inside the window", async () => {
    panel({ score: vi.fn(async (): Promise<FitOutcome> => ({ kind: "limited", window: "1h" })) });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("this hour's free fit checks"));
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Full report" })).toBeTruthy();
  });

  it("a full report that could not be handed over says so in place", async () => {
    panel({ onFullReport: vi.fn(async () => false) });
    fireEvent.click(await screen.findByRole("button", { name: "Full report" }));
    expect((await screen.findByRole("alert")).textContent).toContain("couldn't load this posting's description");
  });

  it("Escape closes it", async () => {
    const p = panel();
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
  });

  it("on a phone it is a bottom sheet with the same answer", async () => {
    panel({ phone: true });
    const sheet = await screen.findByRole("dialog", { name: "Your fit for this job" });
    expect(sheet.getAttribute("data-side")).toBe("bottom");
    await waitFor(() => expect(within(sheet).getByRole("status").textContent).toContain("Strong match"));
  });
});

describe("the panel, with no résumé: two clicks", () => {
  it("asks once, with a file, the LinkedIn route and paste; nothing is scored yet", async () => {
    const p = panel({ findResume: vi.fn(async () => null) });
    expect(await screen.findByText("Add your résumé once")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose your résumé file" })).toBeTruthy();
    expect(screen.getByText(/On LinkedIn open your profile → More → Save to PDF, then drop that PDF here\./)).toBeTruthy();
    // Signed out it is kept in this browser without a press since round 5.
    expect(screen.getByText(/Kept in this browser for 7 days so you add it once/)).toBeTruthy();
    expect(p.score).not.toHaveBeenCalled();
  });

  it("pasted text is handed to the page and scored at once", async () => {
    const p = panel({ findResume: vi.fn(async () => null), addedNote: "Every job on the board now shows your fit." });
    await screen.findByText("Add your résumé once");
    fireEvent.change(screen.getByLabelText("Your résumé text"), { target: { value: RESUME } });
    fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Strong match"));
    expect(p.onResumeAdded).toHaveBeenCalledWith(RESUME.trim());
    expect(p.score).toHaveBeenCalledWith(expect.objectContaining({ resumeText: RESUME.trim() }));
    // After the panel's buttons since round 5, not in the status line.
    expect(screen.getByRole("dialog").textContent).toContain("Every job on the board now shows your fit.");
  });

  it("a text file is read in the browser and scored at once", async () => {
    const p = panel({ findResume: vi.fn(async () => null) });
    await screen.findByText("Add your résumé once");
    const file = new File([RESUME], "resume.txt", { type: "text/plain" });
    fireEvent.change(screen.getByTestId("fit-file-input"), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Strong match"));
    expect(p.onResumeAdded).toHaveBeenCalledWith(RESUME.trim());
  });

  it("a dropped file is read the same way", async () => {
    const p = panel({ findResume: vi.fn(async () => null) });
    await screen.findByText("Add your résumé once");
    const file = new File([RESUME], "resume.txt", { type: "text/plain" });
    const zone = document.querySelector("[data-fit-drop]") as HTMLElement;
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    await waitFor(() => expect(p.onResumeAdded).toHaveBeenCalled());
  });

  it("too little text is refused in place, and nothing is kept", async () => {
    const p = panel({ findResume: vi.fn(async () => null) });
    await screen.findByText("Add your résumé once");
    fireEvent.change(screen.getByLabelText("Your résumé text"), { target: { value: "Jordan, analyst" } });
    fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Not enough text");
    expect(p.onResumeAdded).not.toHaveBeenCalled();
  });

  it("an unsupported file is refused in place", async () => {
    const p = panel({ findResume: vi.fn(async () => null) });
    await screen.findByText("Add your résumé once");
    fireEvent.change(screen.getByTestId("fit-file-input"), { target: { files: [new File(["x"], "cv.pages", { type: "application/octet-stream" })] } });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Unsupported file type/);
    expect(p.onResumeAdded).not.toHaveBeenCalled();
  });
});

describe("the hand-offs", () => {
  it("the full report carries the résumé, so the scanner does not ask again", () => {
    expect(writeJdHandoff({ jd: "A posting. ".repeat(20), title: "T", company: "C", resumeText: RESUME })).toBe(true);
    expect(takeJdHandoff()?.resumeText).toBe(RESUME);
    expect(writeJdHandoff({ jd: "A posting. ".repeat(20) })).toBe(true);
    expect(takeJdHandoff()?.resumeText).toBeUndefined();
  });

  it("Tailor from a posting page, signed out, is kept in this tab for that posting and runs once (round 2: in place, not via the board)", () => {
    stashTailorHere(JOB.id, 1000);
    expect(takeTailorHere("another", 1001)).toBe(false);
    expect(takeTailorHere(JOB.id, 1001)).toBe(true);
    expect(takeTailorHere(JOB.id, 1002), "once").toBe(false);
    stashTailorHere(JOB.id, 0);
    expect(takeTailorHere(JOB.id, 31 * 60_000), "past its half hour").toBe(false);
  });

  it("the board's tracker links open the pipeline, as the bookmark does", () => {
    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    expect(jobs).not.toMatch(/window\.location\.href = "\/account"/);
    expect(jobs).not.toMatch(/<Link to="\/account" /);
    expect(jobs).toContain('label: t("jobsPage.paSaved", "My saved jobs & tracker"), run: () => navigate("/account#pipeline")');
  });
});
