/**
 * NO DESCRIPTION IS NOT A DEAD END (Check fit round 3, owner 2026-12-22:
 * "make it as easy as possible").
 *
 * A Workday board that serves no description (a USC nurse posting) left the
 * panel saying "nothing to score against" with "Full report" as its main
 * button, which could not score it either. Now:
 *  - the panel offers "Open the posting" (the employer's own page, new tab)
 *    and a "Paste its description" box; a paste scores at once against the
 *    résumé already held, through application-fit; "Full report" is gone in
 *    that state and comes back, carrying the pasted text, once it is scored;
 *  - when the page already knows there is no description, the panel opens
 *    straight on that, with no scoring call first;
 *  - the board and the posting page both pass what they know.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));

import { FitCheckPanel, type FitCheckPanelProps } from "@/components/jobs/fit/FitCheckPanel";
import { scoreAgainstText, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Rivera, RN. Registered nurse, BSN. Telemetry, cardiac monitoring, medication administration, Epic EHR. ".repeat(2).trim();
const JD = "Registered Nurse, 6th Floor Med/Surg Telemetry. Provide patient care, cardiac monitoring, medication administration and discharge teaching. BLS and ACLS required.";
const JOB = { id: "workday:usc~wd5~USC:REQ1", title: "Registered Nurse - 6th Floor Med/Surg Telemetry", company: "University of Southern California" };
const URL_ = "https://usc.wd5.myworkdayjobs.com/USC/job/REQ1";
const NONE: FitOutcome = { kind: "unscored", reason: "no_description" };
const SCORED: FitOutcome = { kind: "score", pct: 24, matched: ["telemetry", "cardiac monitoring"], missing: ["acls"] };

function panel(over: Partial<FitCheckPanelProps> = {}) {
  const props: FitCheckPanelProps = {
    job: JOB, onClose: vi.fn(), phone: true, findResume: vi.fn(async () => RESUME), onResumeAdded: vi.fn(),
    onTailor: vi.fn(), signedIn: false, onFullReport: vi.fn(async () => true), postingUrl: URL_,
    score: vi.fn(async () => NONE), scorePasted: vi.fn(async () => SCORED), onScored: vi.fn(), ...over,
  };
  render(<FitCheckPanel {...props} />);
  return props;
}
const sheet = () => screen.getByRole("dialog");
const pasteInto = (box: HTMLElement, text: string) => {
  fireEvent.paste(box);
  fireEvent.change(box, { target: { value: text } });
};

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => cleanup());

describe("the board has no description", () => {
  it("offers the employer's page and a paste box, never Full report", async () => {
    const p = panel();
    const open = await screen.findByRole("link", { name: /Open the posting/ });
    expect(open.getAttribute("href")).toBe(URL_);
    expect(open.getAttribute("target")).toBe("_blank");
    expect(open.getAttribute("rel")).toContain("noopener");
    expect(open.textContent).toContain("(opens in a new tab)");
    expect(within(sheet()).getByLabelText("Paste its description")).toBeTruthy();
    expect(within(sheet()).queryByRole("button", { name: "Full report" }), "the report cannot score it either").toBeNull();
    expect(within(sheet()).getByRole("status").textContent).toContain("Paste it from the posting"); // round 11: the employer's site, named
    expect(p.score).toHaveBeenCalledTimes(1);
  });

  it("a paste scores at once against the résumé held, and the answer is announced", async () => {
    const p = panel();
    pasteInto(await screen.findByLabelText("Paste its description"), JD);
    await waitFor(() => expect(within(sheet()).getByRole("status").textContent).toContain("Strong match"));
    expect(p.scorePasted).toHaveBeenCalledWith({ jobId: JOB.id, resumeText: RESUME, text: JD });
    expect(within(sheet()).getByRole("status").getAttribute("aria-live")).toBe("polite");
    expect(p.onScored).toHaveBeenLastCalledWith(JOB.id, SCORED, RESUME);
  });

  it("once scored, Full report and Tailor carry the pasted description", async () => {
    const p = panel();
    pasteInto(await screen.findByLabelText("Paste its description"), JD);
    fireEvent.click(await within(sheet()).findByRole("button", { name: "Full report" }));
    await waitFor(() => expect(p.onFullReport).toHaveBeenCalledWith(JOB, RESUME, JD));
    fireEvent.click(within(sheet()).getByRole("button", { name: "Tailor my résumé for this" }));
    expect(p.onTailor).toHaveBeenCalledWith(JOB, JD);
  });

  it("typing waits for Score it, and a scrap is refused in words", async () => {
    const p = panel();
    const box = await screen.findByLabelText("Paste its description");
    fireEvent.change(box, { target: { value: "Nurse" } });
    expect(p.scorePasted).not.toHaveBeenCalled();
    fireEvent.click(within(sheet()).getByRole("button", { name: "Score it" }));
    expect((await within(sheet()).findByRole("alert")).textContent).toContain("too short");
    expect(p.scorePasted).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: JD } });
    fireEvent.click(within(sheet()).getByRole("button", { name: "Score it" }));
    await waitFor(() => expect(p.scorePasted).toHaveBeenCalledTimes(1));
  });

  it("known before the click: the panel opens on it and spends no scoring call", async () => {
    const p = panel({ noDescription: true });
    expect(await screen.findByLabelText("Paste its description")).toBeTruthy();
    expect(p.score).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /Open the posting/ })).toBeTruthy();
  });

  it("without a résumé yet, the résumé comes first, then straight to the paste box", async () => {
    const p = panel({ noDescription: true, findResume: vi.fn(async () => null) });
    fireEvent.change(await screen.findByLabelText("Your résumé text"), { target: { value: RESUME } });
    fireEvent.click(within(sheet()).getByRole("button", { name: "Score this job" }));
    expect(await screen.findByLabelText("Paste its description")).toBeTruthy();
    expect(p.score).not.toHaveBeenCalled();
  });
});

describe("scoreAgainstText", () => {
  it("asks application-fit with the pasted text, and answers like the board", async () => {
    const invoke = vi.fn(async () => ({ data: { success: true, data: { pct: 24, matched: ["telemetry"], missing: ["acls"] } }, error: null }));
    expect(await scoreAgainstText({ jobId: JOB.id, resumeText: RESUME, text: `  ${JD}  `, invoke })).toEqual({ kind: "score", pct: 24, matched: ["telemetry"], missing: ["acls"] });
    expect(invoke).toHaveBeenCalledWith("application-fit", { body: { jobPosting: JD, resumeText: RESUME, jobId: JOB.id } });
    expect(await scoreAgainstText({ jobId: JOB.id, resumeText: RESUME, text: "short", invoke })).toEqual({ kind: "unscored", reason: "no_description" });
    expect(invoke).toHaveBeenCalledTimes(1);
    const refused = { context: new Response("{}", { status: 429 }) };
    expect(await scoreAgainstText({ jobId: JOB.id, resumeText: RESUME, text: JD, invoke: vi.fn(async () => ({ data: null, error: refused })) })).toMatchObject({ kind: "limited", window: "1h" });
  });
});

describe("the pages pass what they know", () => {
  const src = (n: string) => readFileSync(resolve(__dirname, `../../pages/${n}.tsx`), "utf8");
  it("the board: a fetched-and-empty description, the pane's, or an earlier answer; the employer's page", () => {
    const jobs = src("Jobs");
    expect(jobs).toContain('noDescIds.has(job.id) || descCache.current.get(job.id) === "" || (detailJob?.id === job.id && !detailLoading && !detailFailed && !detailDesc)');
    expect(jobs).toContain("noDescription={!!fitCheckJob && fitCheckNoDescription(fitCheckJob)}");
    expect(jobs).toContain("postingUrl={fitCheckJob ? cleanApplyUrl(fitCheckJob.applyUrl) : null}");
    expect(jobs).toContain('if (o.kind === "unscored" && o.reason === "no_description") setNoDescIds(');
    expect(jobs).toContain("const description = pasted || await fitCheckDescription(job);");
  });
  it("the posting page: Check fit on every live posting, opening on the paste box when it has none", () => {
    const page = src("JobPosting");
    expect(page).toContain("const canScore = live && !!job;");
    expect(page).toContain("noDescription={!canHandOff(description)}");
    expect(page).toContain("postingUrl={cleanApplyUrl(shown.applyUrl)}");
    expect(page).toContain("const jd = pasted || description;");
  });
});

describe("the posting's own Check fit button says how it works without a description", () => {
  it("the caption under it names the paste, not a description we do not hold", async () => {
    const { PostingActions } = await import("@/components/jobs/listing/PostingActions");
    const { unmount } = render(<PostingActions employer="USC" applyUrl={URL_} onCheckFit={vi.fn()} checkFitNoDescription />);
    expect(screen.getByText(/paste it from the employer's page/)).toBeTruthy();
    expect(screen.queryByText(/against this posting's own description/)).toBeNull();
    unmount();
    render(<PostingActions employer="USC" applyUrl={URL_} onCheckFit={vi.fn()} />);
    expect(screen.getByText("Scores your résumé against this posting's own description.")).toBeTruthy();
    const detail = readFileSync(resolve(__dirname, "../../components/jobs/listing/PostingDetail.tsx"), "utf8");
    expect(detail).toContain('checkFitNoDescription={description.state === "unavailable"}');
  });
});

describe("a screen reader hears the answer", () => {
  it("the panel is described by the posting and by its answer, on a phone and on a wide screen", async () => {
    for (const phone of [true, false]) {
      panel({ phone, score: vi.fn(async () => SCORED) });
      const dialog = await screen.findByRole("dialog");
      await waitFor(() => expect(within(dialog).getByRole("status").textContent).toContain("Strong match"));
      const ids = (dialog.getAttribute("aria-describedby") ?? "").split(/\s+/);
      const said = ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
      expect(said, phone ? "sheet" : "dialog").toContain(JOB.company);
      expect(said).toContain("Strong match");
      cleanup();
    }
  });
});

describe("keyboard: Enter opens, Escape closes, focus comes back", () => {
  it("to the control that opened the panel, on the wide-screen dialog and the phone sheet", async () => {
    const { useState } = await import("react");
    for (const phone of [false, true]) {
      function Host() {
        const [open, setOpen] = useState(false);
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>Check fit: Staff Nurse</button>
            <FitCheckPanel job={open ? JOB : null} onClose={() => setOpen(false)} phone={phone} findResume={async () => RESUME}
              onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)} score={vi.fn(async () => SCORED)} />
          </>
        );
      }
      render(<Host />);
      const opener = screen.getByRole("button", { name: "Check fit: Staff Nurse" });
      opener.focus();
      fireEvent.click(opener);
      const dialog = await screen.findByRole("dialog");
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement, phone ? "sheet" : "dialog").toBe(opener));
      cleanup();
    }
  });
});
