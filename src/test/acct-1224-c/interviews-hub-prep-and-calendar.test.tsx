/**
 * EACH UPCOMING INTERVIEW IS ONE TAP FROM ITS PREP AND ITS CALENDAR
 * (2026-12-24, audit upgrade 8). The Interviews card links each row at
 * Interviewing to that row's prep sheet (#prep-<id>, which opens the
 * Applications view and the panel), saves an .ics built in the browser, and
 * offers a Google Calendar link with only the role, company and date.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => ({ data: [], error: null }), functions: { invoke: async () => ({ data: null, error: null }) } },
}));
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));

import i18n, { loadLocale } from "@/i18n";
import { InterviewsHub } from "@/components/account/InterviewsHub";
import { InterviewPrepPanel, type PrepRow } from "@/components/account-tools/InterviewPrepPanel";
import type { TrackerIntel } from "@/components/account/TrackerRowIntel";
import { OPEN_PREP_EVENT, accountViewOf, isPrepAnchor, prepAnchorId } from "@/lib/account-views";

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const row = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, company: `Acme ${id}`, role: "Analyst", status, interview_at: day(3),
  applied_at: "2026-10-01T00:00:00Z", lifecycle_outcome: null, posting_closed_at: null, ...extra,
});
const intel = { curveOf: () => undefined, growthOf: () => undefined, layoffOf: () => undefined, verdict: () => "unknown" } as unknown as TrackerIntel;

let fetchSpy: ReturnType<typeof vi.fn>;
let blobs: Blob[];
beforeEach(() => {
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  blobs = [];
  (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => { blobs.push(b); return "blob:x"; };
  (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
  await i18n.changeLanguage("en");
});

describe("the prep link", () => {
  it("a row at Interviewing links to its own prep anchor; an Offer row has no prep to link", () => {
    render(<InterviewsHub applications={[row("a1", "interviewing"), row("b2", "offer")]} />);
    const links = screen.getAllByText("Prep sheet");
    expect(links).toHaveLength(1);
    expect(links[0].closest("a")!.getAttribute("href")).toBe("#prep-a1");
  });

  it("#prep-<id> opens the Applications view", () => {
    expect(accountViewOf("", `#${prepAnchorId("a1")}`)).toBe("applications");
    expect(accountViewOf("?view=today", "#prep-0d9f-xx")).toBe("applications");
    expect(isPrepAnchor("#prep-")).toBe(false);
    expect(accountViewOf("", "#prep-<script>")).toBe("today");
  });

  it("the row's prep panel carries that id and opens when the address names it", () => {
    const app: PrepRow = { id: "a1", company: "Acme", role: "Analyst", status: "interviewing", job_id: null, interview_at: day(3), job_posting: null };
    history.replaceState(null, "", "/account#prep-a1");
    render(<InterviewPrepPanel app={app} resumeText={null} intel={intel} />);
    expect(document.getElementById("prep-a1")).not.toBeNull();
    expect(screen.getByText("Hide interview prep")).toBeTruthy();
  });

  it("clicking the link opens an already-mounted panel, and only that row's", () => {
    const mk = (id: string): PrepRow => ({ id, company: "Acme", role: "Analyst", status: "interviewing", job_id: null, interview_at: day(3), job_posting: null });
    render(<>
      <InterviewsHub applications={[row("a1", "interviewing")]} />
      <InterviewPrepPanel app={mk("a1")} resumeText={null} intel={intel} />
      <InterviewPrepPanel app={mk("z9")} resumeText={null} intel={intel} />
    </>);
    expect(screen.queryByText("Hide interview prep")).toBeNull();
    fireEvent.click(screen.getByText("Prep sheet"));
    expect(screen.getAllByText("Hide interview prep")).toHaveLength(1);
    expect(document.getElementById("prep-a1")!.textContent).toContain("Hide interview prep");
    expect(OPEN_PREP_EVENT).toBe("account:open-prep");
  });
});

describe("add to calendar", () => {
  it("saves an all-day .ics titled in the reader's language and sends nothing", async () => {
    await loadLocale("de");
    await i18n.changeLanguage("de");
    render(<InterviewsHub applications={[row("a1", "interviewing")]} />);
    fireEvent.click(screen.getByText("Zum Kalender hinzufügen"));
    expect(blobs).toHaveLength(1);
    const text = await blobs[0].text();
    expect(blobs[0].type).toMatch(/^text\/calendar/);
    expect(text).toContain("SUMMARY:Vorstellungsgespräch: Analyst bei Acme a1\r\n");
    expect(text).toContain(`DTSTART;VALUE=DATE:${day(3).replace(/-/g, "")}\r\n`);
    expect(text).toContain("UID:interview-a1@");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a row with no role says only the company", async () => {
    render(<InterviewsHub applications={[row("a1", "interviewing", { role: "" })]} />);
    fireEvent.click(screen.getByText("Add to calendar"));
    expect(await blobs[0].text()).toContain("SUMMARY:Interview at Acme a1\r\n");
  });

  it("the Google Calendar link holds only the title and the dates, and opens in a new tab", () => {
    render(<InterviewsHub applications={[row("a1", "interviewing", { job_posting: "secret posting text", label: "my note" })]} />);
    const a = screen.getByText("Google Calendar").closest("a")!;
    const u = new URL(a.getAttribute("href")!);
    expect(u.hostname).toBe("calendar.google.com");
    expect([...u.searchParams.keys()].sort()).toEqual(["action", "dates", "text"]);
    expect(u.searchParams.get("text")).toBe("Interview: Analyst at Acme a1");
    expect(a.getAttribute("rel")).toContain("noopener");
    expect(a.getAttribute("target")).toBe("_blank");
  });
});
