/**
 * A POSTING PAGE READER CAN SHARE THE JOB (owner, 2026-12-12: "continue with
 * our plg motion").
 *
 * The standalone posting page, where search engines send people, had no way
 * to pass a job on. PostingShare (since get found round 30 the site's one
 * share control, src/components/share/ShareLink.tsx): Copy link everywhere,
 * the device's share sheet where the browser has one, the link in a selected
 * box to copy by hand when the clipboard refuses. The link is the posting's
 * canonical, never its query or hash, tagged exactly as before round 30
 * (utm_source=share&utm_medium=posting_link, SHARE_TAGS.posting) and with no
 * other parameter; each share is counted as job_board views posting_share
 * with its method.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
const copied: string[] = [];
let copyOk = true;
vi.mock("@/components/share/share-url", async (orig) => ({ ...(await orig<typeof import("@/components/share/share-url")>()), copyToClipboard: async (s: string) => { copied.push(s); return copyOk; } }));

import PostingShare, { sharedPostingUrl } from "@/components/jobs/listing/PostingShare";
import { publishPageAddress, __resetPageAddressForTests } from "@/components/share/page-address";

const ID = "greenhouse:acme:123";
const setPointer = (coarse: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: coarse && q.includes("coarse"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};

beforeEach(() => { copyOk = true; setPointer(false); window.history.replaceState(null, "", "/jobs/acme/staff-nurse/123?q=nurse#top"); });
afterEach(() => { cleanup(); __resetPageAddressForTests(); posted.length = 0; copied.length = 0; delete (navigator as { share?: unknown }).share; });

describe("the shared link", () => {
  it("is the posting's canonical path on the site with exactly the posting share tag, never its own query or hash", () => {
    expect(sharedPostingUrl("https://resumebooster.work", "/jobs/acme/staff-nurse/123"))
      .toBe("https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
    expect(sharedPostingUrl("http://localhost:8080", "/jobs/acme/staff-nurse/123?utm_source=x#top"))
      .toBe("https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
    const u = new URL(sharedPostingUrl("http://localhost:8080", "/jobs/acme/staff-nurse/123?q=nurse&job=x&utm_campaign=y#top"));
    expect([...u.searchParams.keys()]).toEqual(["utm_source", "utm_medium"]);
    expect(u.hash).toBe("");
  });

  it("a noindex stub shares nothing, tag or not", async () => {
    publishPageAddress({ url: "https://resumebooster.work/jobs/acme/staff-nurse/123", noIndex: true, title: "Gone", pathname: window.location.pathname });
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    expect(screen.queryByRole("button", { name: /copy link/i })).toBeNull();
    expect(copied).toHaveLength(0);
  });
});

describe("the button", () => {
  it("copies the clean link and counts it", async () => {
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
    await waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toBe("https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual(expect.objectContaining({ testName: "job_board", variant: "posting_share", eventType: "view", metadata: expect.objectContaining({ method: "copy", id: ID, surface: "page" }) }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/copied/i));
  });

  it("copies the canonical the head wrote: a duplicate shares its twin", async () => {
    publishPageAddress({ url: "https://resumebooster.work/jobs/acme/staff-nurse/99", noIndex: false, title: "Staff Nurse at Acme", pathname: window.location.pathname });
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
    await waitFor(() => expect(copied).toEqual(["https://resumebooster.work/jobs/acme/staff-nurse/99?utm_source=share&utm_medium=posting_link"]));
  });

  it("puts the link in a selected box to copy by hand when the clipboard refuses", async () => {
    copyOk = false;
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
    const box = await screen.findByRole("textbox", { name: /link to this page/i });
    expect((box as HTMLInputElement).value).toBe("https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
    expect(screen.getByRole("status").textContent).toMatch(/couldn't copy/i);
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "manual" }) }));
  });

  it("opens the device's share sheet where there is one, and copies nothing", async () => {
    setPointer(true);
    const share = vi.fn(async () => {});
    (navigator as { share?: unknown }).share = share;
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /^share/i }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith({ title: "Staff Nurse at Acme", url: "https://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link" });
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "native" }) }));
    expect(copied).toHaveLength(0);
  });

  it("says nothing and counts nothing when the reader closes the share sheet", async () => {
    setPointer(true);
    (navigator as { share?: unknown }).share = vi.fn(async () => { throw Object.assign(new Error("closed"), { name: "AbortError" }); });
    render(<PostingShare id={ID} title="Staff Nurse at Acme" />);
    fireEvent.click(screen.getByRole("button", { name: /^share/i }));
    await new Promise((r) => setTimeout(r, 20));
    expect(posted).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toBe("");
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
