/**
 * A POSTING PAGE READER CAN SHARE THE JOB (owner, 2026-12-12: "continue with
 * our plg motion").
 *
 * The standalone posting page, where search engines send people, had no way
 * to pass a job on. PostingShare: the device's share sheet on a touch screen
 * that has one, the copied link everywhere else, the link printed to copy by
 * hand when the clipboard refuses. The link is the page's own address tagged
 * utm_source=share&utm_medium=posting_link, never its query or hash, and each
 * share is counted as job_board views posting_share with its method.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
const copied: string[] = [];
let copyOk = true;
vi.mock("@/lib/agent-handoff", async (orig) => ({ ...(await orig<typeof import("@/lib/agent-handoff")>()), copyText: async (s: string) => { copied.push(s); return copyOk; } }));
const toasts: Array<Record<string, unknown>> = [];
vi.mock("@/hooks/use-toast", () => ({ toast: (t: Record<string, unknown>) => { toasts.push(t); } }));

import PostingShare, { sharedPostingUrl } from "@/components/jobs/listing/PostingShare";

const ID = "greenhouse:acme:123";
const setPointer = (coarse: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: coarse && q.includes("coarse"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};

beforeEach(() => { copyOk = true; setPointer(false); window.history.replaceState(null, "", "/jobs/acme/staff-nurse/123?q=nurse#top"); });
afterEach(() => { cleanup(); posted.length = 0; copied.length = 0; toasts.length = 0; delete (navigator as { share?: unknown }).share; });

describe("the shared link", () => {
  it("is the page's own address with the share tags, never its query or hash", () => {
    expect(sharedPostingUrl("https://resumebooster.work", "/jobs/acme/staff-nurse/123"))
      .toBe("https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
  });
});

describe("the button", () => {
  it("copies the tagged link on a desktop and counts it", async () => {
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toBe(`${window.location.origin}/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link`);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual(expect.objectContaining({ testName: "job_board", variant: "posting_share", eventType: "view", metadata: expect.objectContaining({ method: "copy", id: ID, surface: "page" }) }));
    expect(toasts[0].title).toMatch(/copied/i);
  });

  it("prints the link to copy by hand when the clipboard refuses", async () => {
    copyOk = false;
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0].title).toMatch(/couldn't copy/i);
    const { container } = render(<>{toasts[0].description as JSX.Element}</>);
    expect(container.textContent).toContain("utm_medium=posting_link");
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "manual" }) }));
  });

  it("opens the device's share sheet on a touch screen, and copies nothing", async () => {
    setPointer(true);
    const share = vi.fn(async () => {});
    (navigator as { share?: unknown }).share = share;
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith({ title: "Staff Nurse at Acme", url: expect.stringContaining("utm_source=share") });
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "native" }) }));
    expect(copied).toHaveLength(0);
  });

  it("says nothing and counts nothing when the reader closes the share sheet", async () => {
    setPointer(true);
    (navigator as { share?: unknown }).share = vi.fn(async () => { throw Object.assign(new Error("closed"), { name: "AbortError" }); });
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await new Promise((r) => setTimeout(r, 20));
    expect(posted).toHaveLength(0);
    expect(toasts).toHaveLength(0);
    expect(copied).toHaveLength(0);
  });
});

describe("the page", () => {
  const src = readFileSync("src/pages/JobPosting.tsx", "utf8");
  it("loads it lazily and draws it beside the AI hand-off, with the page's own title", () => {
    expect(src).toMatch(/const PostingShare = lazy\(\(\) => import\("@\/components\/jobs\/listing\/PostingShare"\)\);/);
    expect(src).not.toMatch(/^import .*PostingShare/m);
    expect(src).toMatch(/<PostingShare id=\{shown\.id\} title=\{seoTitle\} \/>/);
  });
});
