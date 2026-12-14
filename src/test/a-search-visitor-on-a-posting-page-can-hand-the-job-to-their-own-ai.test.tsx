/**
 * A SEARCH VISITOR ON A POSTING PAGE CAN HAND THE JOB TO THEIR OWN AI (owner,
 * 2026-12-08: "promote agent activity on the site but also be safe and
 * secure"; "continue with our plg motion").
 *
 * The board's pane has the hand-off; the standalone posting page, where search
 * visitors land, had none. PostingAgentHandoff is the same hand-off. Held here:
 * the copied prompt is the board's agentPrompt (it names the posting, asks the
 * AI to stop before Submit); a system the connector withholds draws nothing;
 * the click is counted as the board counts it, marked surface "page"; and the
 * page loads it lazily into PostingDetail's agentHandoff slot.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
const copied: string[] = [];
vi.mock("@/lib/agent-handoff", async (orig) => ({ ...(await orig<typeof import("@/lib/agent-handoff")>()), copyText: async (s: string) => { copied.push(s); return true; } }));

import PostingAgentHandoff from "@/components/jobs/listing/PostingAgentHandoff";
import { agentPrompt } from "@/lib/agent-handoff";

const JOB = { id: "greenhouse:acme:123", applyUrl: "https://boards.greenhouse.io/acme/jobs/123", title: "Staff Nurse", company: "Acme Health" };

afterEach(() => { cleanup(); posted.length = 0; copied.length = 0; });

describe("the hand-off", () => {
  it("copies the board's own prompt for this posting and counts it with surface page", async () => {
    render(<MemoryRouter><PostingAgentHandoff job={JOB} source="greenhouse" /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toBe(agentPrompt(JOB));
    expect(copied[0]).toContain(JOB.id);
    expect(posted).toEqual([expect.objectContaining({ testName: "job_board", variant: "agent_handoff_job", eventType: "view", metadata: expect.objectContaining({ id: JOB.id, surface: "page" }) })]);
  });

  it("offers a way to set the connector up", () => {
    render(<MemoryRouter><PostingAgentHandoff job={JOB} source="greenhouse" /></MemoryRouter>);
    expect(screen.getByRole("link").getAttribute("href")).toMatch(/^\/agents/);
  });

  it("draws nothing for a system the connector withholds", () => {
    const { container } = render(<MemoryRouter><PostingAgentHandoff job={{ ...JOB, id: "smartrecruiters:acme:1" }} source="smartrecruiters" /></MemoryRouter>);
    expect(container.innerHTML).toBe("");
  });
});

describe("the page", () => {
  const src = readFileSync("src/pages/JobPosting.tsx", "utf8");
  it("loads it lazily, after first paint", () => {
    expect(src).toMatch(/const PostingAgentHandoff = lazy\(\(\) => import\("@\/components\/jobs\/listing\/PostingAgentHandoff"\)\);/);
    expect(src).not.toMatch(/^import .*PostingAgentHandoff/m);
  });
  it("puts it in PostingDetail's agentHandoff slot with the posting's source", () => {
    expect(src).toMatch(/agentHandoff: \(\s*<Suspense fallback=\{null\}>\s*<PostingAgentHandoff[\s\S]*?source=\{postingSource\(shown\)\}/);
  });
});
