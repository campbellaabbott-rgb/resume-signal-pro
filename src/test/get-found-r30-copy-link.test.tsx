/**
 * GET FOUND, ROUND 30: ONE SHARE CONTROL, AND THE LINK IT PASSES ON IS THE
 * PAGE'S CANONICAL, CLEAN.
 *
 * Held here:
 *   - the link: the site's own origin, the canonical's path in the bake's
 *     spelling, no query, no tag but its family's (SHARE_TAGS: only the posting
 *     page's pre-round-30 utm_source=share&utm_medium=posting_link; every other
 *     family none),
 *     tagging), no fragment but a plain element id the page names;
 *   - the head publishes its canonical and noindex for the control; a noindex
 *     head draws no control; an entry published under another address is
 *     never read;
 *   - Copy link: the Clipboard API, the textarea fallback when it refuses, and
 *     the link in a selected box when both do; "Copied" shown and said in a
 *     polite live region; the two labels share one grid cell (no width jump);
 *   - Share…: drawn only where navigator.share exists; closing the sheet says
 *     and counts nothing;
 *   - counting: job_board views page_share (method, family, page), a variant
 *     the writer admits; the posting keeps posting_share;
 *   - nine languages for the control's strings; the bake draws no control.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: null, error: null })) } }));
const toasts: Array<Record<string, unknown>> = [];
vi.mock("@/hooks/use-toast", () => ({ toast: (t: Record<string, unknown>) => { toasts.push(t); }, useToast: () => ({ toasts: [], toast: () => {}, dismiss: () => {} }) }));
const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));

import ShareLink, { COPIED_FOR_MS, sharedLinkHere } from "@/components/share/ShareLink";
import { SHARE_SITE, SHARE_TAGS, copyToClipboard, shareUrlFor } from "@/components/share/share-url";
import { __resetPageAddressForTests, currentPageAddress, publishPageAddress } from "@/components/share/page-address";
import { SEO } from "@/components/seo/SEO";
import { resetBakedHeadForTests } from "@/components/seo/baked-head";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";
import { MemoryRouter } from "react-router-dom";
import { buildLanderModel, type LanderInput } from "@/lib/company/lander-model";
import { CompanyLanderHeader } from "@/components/jobs/company/CompanyLander";
import { setLanderManifestForTests } from "@/lib/seo/lander-manifest";

const ROOT = resolve(__dirname, "../..");
const read = (f: string) => readFileSync(resolve(ROOT, f), "utf8");

const writes: string[] = [];
let clipboardRefuses = false;
let execOk = true;
const installClipboard = () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (s: string) => { if (clipboardRefuses) throw new Error("NotAllowedError"); writes.push(s); } },
  });
  (document as unknown as { execCommand: (c: string) => boolean }).execCommand = vi.fn(() => execOk);
};

beforeEach(() => {
  clipboardRefuses = false;
  execOk = true;
  installClipboard();
  resetBakedHeadForTests();
  window.history.replaceState(null, "", "/jobs/field/healthcare?q=nurse&utm_source=newsletter#top");
});
afterEach(() => {
  cleanup();
  __resetPageAddressForTests();
  posted.length = 0;
  writes.length = 0;
  toasts.length = 0;
  delete (navigator as { share?: unknown }).share;
  vi.useRealTimers();
});

describe("the link a share passes on", () => {
  it("is the canonical's path on the site's origin, with no query, tag or stray fragment", () => {
    expect(SHARE_TAGS).toEqual({ posting: { utm_source: "share", utm_medium: "posting_link" } });
    expect(shareUrlFor("https://resumebooster.work/jobs/company/acme?q=nurse&utm_source=x#top")).toBe("https://resumebooster.work/jobs/company/acme");
    expect(shareUrlFor("http://localhost:8080/jobs/remote")).toBe("https://resumebooster.work/jobs/remote");
    expect(shareUrlFor("https://preview--x.lovable.app/hiring-trends?ref=1")).toBe("https://resumebooster.work/hiring-trends");
    expect(shareUrlFor("/jobs/field/healthcare/boston-ma")).toBe("https://resumebooster.work/jobs/field/healthcare/boston-ma");
  });

  it("the posting family carries exactly its two tags; no other family carries any", () => {
    const posting = new URL(shareUrlFor("https://resumebooster.work/jobs/posting/greenhouse/acme/1?q=x&utm_source=y#top", "frag", "posting"));
    expect(posting.origin + posting.pathname).toBe("https://resumebooster.work/jobs/posting/greenhouse/acme/1");
    expect([...posting.searchParams.entries()]).toEqual([["utm_source", "share"], ["utm_medium", "posting_link"]]);
    for (const path of ["/jobs/company/acme", "/jobs/field/healthcare", "/jobs/field/healthcare/boston-ma", "/jobs/remote", "/jobs/second-chance", "/pay-transparency", "/research/ats-score-benchmarks", "/jobs/posting/greenhouse/acme/1"]) {
      expect(new URL(shareUrlFor(`https://resumebooster.work${path}?utm_source=x&q=y`)).search, path).toBe("");
    }
  });

  it("keeps the bake's spelling of a dotted last segment", () => {
    expect(shareUrlFor("https://resumebooster.work/jobs/company/acme.inc")).toBe("https://resumebooster.work/jobs/company/acme.inc/");
  });

  it("carries a study's edition anchor, and only a plain element id", () => {
    expect(shareUrlFor("https://resumebooster.work/pay-transparency", "study-2026-12")).toBe("https://resumebooster.work/pay-transparency#study-2026-12");
    expect(shareUrlFor("https://resumebooster.work/pay-transparency", "#study-2026-12")).toBe("https://resumebooster.work/pay-transparency#study-2026-12");
    expect(shareUrlFor("https://resumebooster.work/pay-transparency", "x?utm_source=a")).toBe("https://resumebooster.work/pay-transparency");
    expect(shareUrlFor("https://resumebooster.work/pay-transparency", "")).toBe("https://resumebooster.work/pay-transparency");
  });

  it("is the head's canonical when the head published one for this address, else this address's path", () => {
    expect(sharedLinkHere()).toBe("https://resumebooster.work/jobs/field/healthcare");
    publishPageAddress({ url: "https://resumebooster.work/jobs/company/primary", noIndex: false, title: "T", pathname: "/jobs/field/healthcare" });
    expect(sharedLinkHere()).toBe("https://resumebooster.work/jobs/company/primary");
  });

  it("never reads an entry published under another address", () => {
    publishPageAddress({ url: "https://resumebooster.work/jobs/company/old", noIndex: true, title: "T", pathname: "/jobs/company/old" });
    expect(currentPageAddress()).toBeNull();
    expect(sharedLinkHere()).toBe("https://resumebooster.work/jobs/field/healthcare");
  });

  it("a withdrawn entry leaves only a newer one standing", () => {
    const a = publishPageAddress({ url: `${SHARE_SITE}/a`, noIndex: false, title: "A", pathname: "/jobs/field/healthcare" });
    const b = publishPageAddress({ url: `${SHARE_SITE}/b`, noIndex: false, title: "B", pathname: "/jobs/field/healthcare" });
    a();
    expect(currentPageAddress()?.url).toBe(`${SHARE_SITE}/b`);
    b();
    expect(currentPageAddress()).toBeNull();
  });
});

describe("the head publishes its canonical", () => {
  it("SEO's canonicalPath is the link copied", async () => {
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" canonicalPath="/jobs/field/healthcare" /><ShareLink /></HelmetProvider>);
    await waitFor(() => expect(currentPageAddress()?.url).toBe("https://resumebooster.work/jobs/field/healthcare"));
    fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/field/healthcare"]));
  });

  it("a noindex head draws no control", async () => {
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" noIndex /><ShareLink /></HelmetProvider>);
    await waitFor(() => expect(currentPageAddress()?.noIndex).toBe(true));
    expect(screen.queryByRole("button", { name: /copy link/i })).toBeNull();
    expect(document.querySelector("[data-share-control]")).toBeNull();
  });

  it("the entry goes with the page", async () => {
    const { unmount } = render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" /></HelmetProvider>);
    await waitFor(() => expect(currentPageAddress()).not.toBeNull());
    unmount();
    expect(currentPageAddress()).toBeNull();
  });
});

describe("a page that is not its own page (review H1)", () => {
  let baked: Element[] = [];
  const bake = (robots: string, canonical: string) => {
    const tpl = document.createElement("template");
    tpl.innerHTML = `<meta name="x-prerendered" content="1"><title>Baked</title><link rel="canonical" href="https://resumebooster.work${canonical}">${robots ? `<meta name="robots" content="${robots}">` : ""}`;
    baked = Array.from(tpl.content.children);
    for (const n of baked) document.head.appendChild(n);
    resetBakedHeadForTests();
  };
  afterEach(() => { for (const n of baked) n.remove(); baked = []; resetBakedHeadForTests(); });

  it("a stub the bake wrote noindex offers no control, though React passed no noIndex", async () => {
    window.history.replaceState(null, "", "/jobs/posting/greenhouse/acme/1");
    bake("noindex, follow", "/jobs/posting/greenhouse/acme/1");
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/posting/greenhouse/acme/1" canonicalPath="/jobs/posting/greenhouse/acme/1" /><ShareLink /></HelmetProvider>);
    expect(currentPageAddress()?.noIndex).toBe(true);
    expect(screen.queryByRole("button", { name: /copy link/i })).toBeNull();
    expect(document.querySelector("[data-share-control-placeholder]")).not.toBeNull();
  });

  it("a duplicate whose page names its twin shares the twin", async () => {
    window.history.replaceState(null, "", "/jobs/posting/greenhouse/acme/2");
    bake("", "/jobs/posting/greenhouse/acme/1");
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/posting/greenhouse/acme/2" canonicalPath="/jobs/posting/greenhouse/acme/1" /><ShareLink /></HelmetProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/posting/greenhouse/acme/1"]));
  });

  it("the head's entry is filled before paint and follows a new address under the same canonical (review M3)", () => {
    const { rerender } = render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" /></HelmetProvider>);
    expect(currentPageAddress()?.pathname).toBe("/jobs/field/healthcare");
    window.history.replaceState(null, "", "/jobs/field/healthcare/");
    rerender(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" /></HelmetProvider>);
    expect(currentPageAddress()?.pathname).toBe("/jobs/field/healthcare/");
  });

  it("a page that marks it hidden keeps only the row's space", () => {
    render(<ShareLink hidden className="mb-4" />);
    expect(screen.queryByRole("button")).toBeNull();
    const ph = document.querySelector("[data-share-control-placeholder]")!;
    expect(ph.getAttribute("aria-hidden")).toBe("true");
    expect(ph.className).toMatch(/h-9 coarse:h-11 mb-4/);
  });
});

describe("Copy link", () => {
  it("is a labelled button in a labelled group, copies, shows Copied and says it, then reads Copy link again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<ShareLink />);
    expect(screen.getByRole("group", { name: "Share this page" })).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Copy link" });
    expect(btn.getAttribute("type")).toBe("button");
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    fireEvent.click(btn);
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/field/healthcare"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy());
    expect(screen.getByRole("status").textContent).toBe("Link copied");
    await act(async () => { vi.advanceTimersByTime(COPIED_FOR_MS + 10); });
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("a second copy is said again (the live region's text changes)", async () => {
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Link copied"));
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    await waitFor(() => expect(writes).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Link copied\u200b"));
  });

  it("draws both labels in one grid cell, so the button keeps its width", () => {
    render(<ShareLink />);
    const btn = screen.getByRole("button", { name: "Copy link" });
    const cells = btn.querySelectorAll(".grid > span");
    expect(cells).toHaveLength(2);
    for (const c of Array.from(cells)) expect(c.className).toMatch(/col-start-1 row-start-1/);
    expect(cells[1].className).toMatch(/invisible/);
  });

  it("counts a copy as job_board views page_share with its family and page", async () => {
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual(expect.objectContaining({
      testName: "job_board", variant: "page_share", eventType: "view",
      metadata: { method: "copy", family: "field-healthcare", page: "/jobs/field/healthcare" },
    }));
  });

  it("falls back to the textarea when the Clipboard API refuses", async () => {
    clipboardRefuses = true;
    expect(await copyToClipboard("x")).toBe(true);
    expect((document as unknown as { execCommand: ReturnType<typeof vi.fn> }).execCommand).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("when both refuse, puts the link in a focused, selected, labelled box and says so", async () => {
    clipboardRefuses = true;
    execOk = false;
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    const box = (await screen.findByRole("textbox", { name: "Link to this page" })) as HTMLInputElement;
    expect(box.value).toBe("https://resumebooster.work/jobs/field/healthcare");
    expect(box.readOnly).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(screen.getByRole("status").textContent).toMatch(/couldn't copy/i);
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "manual" }) }));
  });
});

describe("Share…", () => {
  it("is not drawn where the browser has no share sheet", () => {
    render(<ShareLink />);
    expect(screen.queryByRole("button", { name: /^share/i })).toBeNull();
  });

  it("opens the sheet with the clean link and the head's title, and counts it", async () => {
    publishPageAddress({ url: "https://resumebooster.work/jobs/field/healthcare", noIndex: false, title: "Healthcare jobs", pathname: "/jobs/field/healthcare" });
    const share = vi.fn(async () => {});
    (navigator as { share?: unknown }).share = share;
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Share…" }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: "Healthcare jobs", url: "https://resumebooster.work/jobs/field/healthcare" }));
    await waitFor(() => expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ method: "native" }) })));
    expect(writes).toHaveLength(0);
  });

  it("closing the sheet says and counts nothing; any other refusal copies instead", async () => {
    (navigator as { share?: unknown }).share = vi.fn(async () => { throw Object.assign(new Error("closed"), { name: "AbortError" }); });
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Share…" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(posted).toHaveLength(0);
    expect(writes).toHaveLength(0);
    cleanup();
    (navigator as { share?: unknown }).share = vi.fn(async () => { throw Object.assign(new Error("no"), { name: "NotAllowedError" }); });
    render(<ShareLink />);
    fireEvent.click(screen.getByRole("button", { name: "Share…" }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/field/healthcare"]));
  });

  it("a study's share carries its edition anchor", async () => {
    window.history.replaceState(null, "", "/pay-transparency");
    render(<ShareLink hash="study-2026-12" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/pay-transparency#study-2026-12"]));
    expect(posted[0]).toEqual(expect.objectContaining({ metadata: expect.objectContaining({ family: "study-pay" }) }));
  });
});

describe("a company page", () => {
  const input = (o: Partial<LanderInput> = {}): LanderInput => ({
    token: "acme", storedName: "Acme", bakedName: null, cachedName: null,
    listTotal: 12, listFloor: false, feedTotal: 12, feedFloor: false, feedAsOf: null,
    boardReadAt: new Date().toISOString(), source: "greenhouse", agency: false, collision: null, isUsajobs: false,
    loading: false, error: false, budgetRefusal: false, gated: { verdict: "unknown", withheld: null },
    verdict: "unknown", growth: "unknown", layoffRows: 0, visitorFilters: [], ...o,
  });
  const header = (m: ReturnType<typeof buildLanderModel>, token = "acme") => render(
    <MemoryRouter><CompanyLanderHeader model={m} token={token} labelOf={() => "Greenhouse"} source="greenhouse" boardReadAt={null} onWatch={() => {}} onShowOnly={() => {}} /></MemoryRouter>,
  );
  beforeEach(() => {
    setLanderManifestForTests("*");
    window.history.replaceState(null, "", "/jobs/company/acme?q=nurse&job=greenhouse%3Aacme%3A1&utm_source=x");
  });

  it("draws the share control under its header, and it copies the page's canonical, clean", async () => {
    header(buildLanderModel(input()));
    expect(document.querySelector("[data-company-header] + [data-share-control]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/company/acme"]));
    expect(posted[0]).toEqual(expect.objectContaining({ variant: "page_share", metadata: expect.objectContaining({ family: "company", page: "/jobs/company/acme" }) }));
  });

  it("hands the header's ⋯ Copy link the same clean copy, never the address bar's", () => {
    // The menu item itself is a Radix item (no pointer events in jsdom); the wiring is held in the source.
    const src = read("src/components/jobs/company/CompanyLander.tsx");
    expect(src).toMatch(/<CompanyLanderHeaderOf \{\.\.\.p\} onCopyLink=\{p\.onCopyLink \?\? copyCanonical\} \/>/);
    expect(src).toMatch(/const url = sharedLinkHere\(null, pageUrl\);\s*void copyToClipboard\(url\)/);
  });

  it("a secondary board shares the primary's page the manifest names, also with no baked head (re-review M)", async () => {
    setLanderManifestForTests({ acme: "/jobs/company/acme-primary" });
    header(buildLanderModel(input()));
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writes).toEqual(["https://resumebooster.work/jobs/company/acme-primary"]));
  });

  it("a board the bake wrote no page for keeps only the row's space", () => {
    setLanderManifestForTests({});
    header(buildLanderModel(input()));
    expect(document.querySelector("[data-share-control]")).toBeNull();
    expect(document.querySelector("[data-company-header] + [data-share-control-placeholder]")).not.toBeNull();
  });

  it("an uncarried name (a noindex page) draws no share control", () => {
    const m = buildLanderModel(input({ token: "notcarried", storedName: null, listTotal: 0, feedTotal: 0, carried: false }));
    expect(m.variant).toBe("uncarried");
    header(m, "notcarried");
    expect(document.querySelector("[data-company-header]")).not.toBeNull();
    expect(document.querySelector("[data-share-control]")).toBeNull();
  });
});

describe("the contracts it keeps", () => {
  it("the writer admits both share variants", () => {
    expect(admits("job_board", "page_share", "view")).toBe(true);
    expect(admits("job_board", "posting_share", "view")).toBe(true);
  });

  it("the control's strings exist in all nine languages, translated", () => {
    const keys = ["group", "copy", "copied", "copiedSaid", "native", "failed", "failedShort", "manualLabel", "email", "emailHint", "emailBody", "emailBodyPosting"];
    const en = JSON.parse(read("src/i18n/shards/site-shell/en.json")).siteShell.share;
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = JSON.parse(read(`src/i18n/shards/site-shell/${lng}.json`)).siteShell.share;
      expect(Object.keys(s).sort(), lng).toEqual([...keys].sort());
      if (!lng.startsWith("en")) for (const k of ["group", "copy", "failed"]) expect(s[k], `${lng} ${k}`).not.toBe(en[k]);
    }
  });

  it("the ATS score study draws it; the bake draws none", () => {
    expect(read("src/pages/ScoreStudy.tsx")).toMatch(/<ShareLink className="mb-8" \/>/);
    for (const f of ["scripts/prerender-seo.mjs", "scripts/prerender-pages.mjs"]) expect(read(f)).not.toMatch(/data-share-control|ShareLink/);
  });
});
