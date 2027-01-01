/**
 * GET FOUND, ROUND 31: SEND TO A FRIEND. "Email it" in the share control is a
 * plain mailto: link the reader's own mail app opens.
 *
 * Held here:
 *   - no recipient; subject = the page's title; body = one line in the
 *     reader's language, a blank line, and exactly the link Copy link copies
 *     (a posting's keeps its tag; every other page's is the clean canonical);
 *   - encoded so the link's own ?, & and = stay in the body; CRLF breaks;
 *     length-safe (subject cut first, the link never);
 *   - a noindex head, or a page that marks the control hidden, draws no link;
 *   - it is a link (role link, an accessible name that says it opens the
 *     mail app), focusable, never a new tab;
 *   - a click counts as method "email": page_share elsewhere, posting_share on
 *     a posting, both admitted by the writer;
 *   - nothing on our side sends mail: the control calls no function and
 *     imports no client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: null, error: null })) } }));
const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));

import ShareLink, { sharedLinkHere } from "@/components/share/ShareLink";
import PostingShare from "@/components/jobs/listing/PostingShare";
import { MAILTO_MAX, MAILTO_SUBJECT_MAX, mailtoFor } from "@/components/share/share-url";
import { __resetPageAddressForTests, currentPageAddress, publishPageAddress } from "@/components/share/page-address";
import { SEO } from "@/components/seo/SEO";
import { resetBakedHeadForTests } from "@/components/seo/baked-head";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";

const ROOT = resolve(__dirname, "../..");
const read = (f: string) => readFileSync(resolve(ROOT, f), "utf8");

/** The fields of a mailto: href, decoded the way a mail app reads them. */
const parse = (href: string) => {
  expect(href.startsWith("mailto:?")).toBe(true);
  const fields: Record<string, string> = {};
  for (const part of href.slice("mailto:?".length).split("&")) {
    const i = part.indexOf("=");
    fields[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
  }
  return fields;
};

const emailLink = () => screen.getByRole("link", { name: /email it/i }) as HTMLAnchorElement;

beforeEach(() => {
  resetBakedHeadForTests();
  window.history.replaceState(null, "", "/jobs/field/healthcare?q=nurse&utm_source=newsletter#top");
});
afterEach(() => {
  cleanup();
  __resetPageAddressForTests();
  posted.length = 0;
});

describe("mailtoFor", () => {
  it("has no recipient, the title as subject and the line, a blank line and the link as body", () => {
    const href = mailtoFor("Staff Nurse at Acme", "I found this job:", "https://resumebooster.work/jobs/a/1?utm_source=share&utm_medium=posting_link");
    expect(href.startsWith("mailto:?subject=")).toBe(true);
    expect(parse(href)).toEqual({
      subject: "Staff Nurse at Acme",
      body: "I found this job:\r\n\r\nhttps://resumebooster.work/jobs/a/1?utm_source=share&utm_medium=posting_link",
    });
    // The link's own ? & = are encoded, so the mail app sees two fields only.
    expect(href).toContain("%3Futm_source%3Dshare%26utm_medium%3Dposting_link");
    expect(href).toContain("%0D%0A%0D%0A");
    expect(href).not.toMatch(/[ \r\n#]/);
  });

  it("encodes characters a mailto would misread, and other languages", () => {
    const f = parse(mailtoFor("R&D Lead #2 — 100% remote? Ça va / नौकरी", "J'ai trouvé ceci :", "https://resumebooster.work/x"));
    expect(f.subject).toBe("R&D Lead #2 — 100% remote? Ça va / नौकरी");
    expect(f.body).toBe("J'ai trouvé ceci :\r\n\r\nhttps://resumebooster.work/x");
  });

  it("a title cut mid-emoji upstream (a lone surrogate) does not throw", () => {
    const link = "https://resumebooster.work/jobs/a/1";
    expect(() => mailtoFor("Nurse \ud83d", "x", link)).not.toThrow();
    expect(parse(mailtoFor("Nurse \ud83d", "x", link)).subject).toBe("Nurse \ufffd");
    expect(() => mailtoFor("\ude00 Nurse", "x \ud83d", link)).not.toThrow();
  });

  it("folds control characters and runs of space in the title", () => {
    expect(parse(mailtoFor("  A\r\nB\t C ", "x", "https://resumebooster.work/")).subject).toBe("A B C");
  });

  it("is length-safe: the subject is cut first, by whole characters, and the link never", () => {
    const link = "https://resumebooster.work/jobs/posting/greenhouse/acme/1?utm_source=share&utm_medium=posting_link";
    const long = "😀".repeat(400);
    const href = mailtoFor(long, "I found this job on Resume Booster and thought of you:", link);
    expect(href.length).toBeLessThanOrEqual(MAILTO_MAX);
    const f = parse(href);
    expect(f.body.endsWith(link)).toBe(true);
    expect(Array.from(f.subject).length).toBeLessThanOrEqual(MAILTO_SUBJECT_MAX);
    expect(f.subject.endsWith("…")).toBe(true);
    expect(f.subject).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/); // no half of a pair
    const intro = "x".repeat(3000);
    const g = parse(mailtoFor("Title", intro, link));
    expect(g.body).toBe(link);
  });
});

describe("the Email it link", () => {
  it("is a link with the head's title and the same link Copy link copies, clean off postings", async () => {
    render(<HelmetProvider><SEO title="Healthcare jobs" description="D." path="/jobs/field/healthcare" canonicalPath="/jobs/field/healthcare" /><ShareLink /></HelmetProvider>);
    await waitFor(() => expect(currentPageAddress()?.url).toBe("https://resumebooster.work/jobs/field/healthcare"));
    const a = emailLink();
    const f = parse(a.getAttribute("href")!);
    expect(f.subject).toBe(currentPageAddress()!.title);
    expect(f.subject).toMatch(/Healthcare jobs/);
    expect(f.body).toBe(`I found this on Resume Booster and thought of you:\r\n\r\n${sharedLinkHere()}`);
    expect(f.body.endsWith("https://resumebooster.work/jobs/field/healthcare")).toBe(true);
    expect(f.body).not.toMatch(/utm_|q=nurse|#top/);
  });

  it("a posting's carries the posting's tag and its own line", () => {
    window.history.replaceState(null, "", "/jobs/acme/staff-nurse/123?q=nurse#top");
    render(<PostingShare id="greenhouse:acme:123" title="Staff Nurse at Acme" />);
    const f = parse(emailLink().getAttribute("href")!);
    expect(f.subject).toBe("Staff Nurse at Acme");
    expect(f.body).toBe("I found this job on Resume Booster and thought of you:\r\n\r\nhttps://resumebooster.work/jobs/acme/staff-nurse/123?utm_source=share&utm_medium=posting_link");
  });

  it("a study's edition anchor rides along, as with Copy link", () => {
    render(<ShareLink hash="study-2026-12" title="Pay study" />);
    expect(parse(emailLink().getAttribute("href")!).body.endsWith("/jobs/field/healthcare#study-2026-12")).toBe(true);
  });

  it("is accessible: names the mail app, focusable, opens no new tab, no recipient", () => {
    render(<ShareLink title="T" />);
    const a = emailLink();
    expect(a).toHaveAccessibleName(/email it.*opens your email app/i);
    expect(a.getAttribute("target")).toBeNull();
    a.focus();
    expect(document.activeElement).toBe(a);
    expect(a.closest('[role="group"]')).not.toBeNull();
    expect(a.getAttribute("href")!.startsWith("mailto:?")).toBe(true);
  });

  it("a noindex head, or a hidden control, draws no Email it", async () => {
    render(<HelmetProvider><SEO title="T" description="D." path="/jobs/field/healthcare" noIndex /><ShareLink /></HelmetProvider>);
    await waitFor(() => expect(currentPageAddress()?.noIndex).toBe(true));
    expect(screen.queryByRole("link", { name: /email it/i })).toBeNull();
    cleanup();
    render(<ShareLink hidden />);
    expect(screen.queryByRole("link", { name: /email it/i })).toBeNull();
    expect(document.querySelector("a[href^='mailto:']")).toBeNull();
  });

  it("a click counts page_share with method email; a posting's posting_share", () => {
    publishPageAddress({ url: "https://resumebooster.work/jobs/field/healthcare", noIndex: false, title: "Healthcare jobs", pathname: "/jobs/field/healthcare" });
    render(<ShareLink />);
    const a = emailLink();
    a.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(a);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ testName: "job_board", variant: "page_share", eventType: "view", metadata: { method: "email", page: "/jobs/field/healthcare" } });
    expect(admits("job_board", "page_share", "view")).toBe(true);
    cleanup();
    posted.length = 0;
    render(<PostingShare id="greenhouse:acme:123" title="Staff Nurse" />);
    const b = emailLink();
    b.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(b);
    expect(posted[0]).toMatchObject({ variant: "posting_share", metadata: { method: "email", id: "greenhouse:acme:123", surface: "page" } });
    expect(admits("job_board", "posting_share", "view")).toBe(true);
  });
});

describe("nothing is sent from our servers", () => {
  it("the share control calls no function and opens no client", () => {
    for (const f of ["src/components/share/ShareLink.tsx", "src/components/share/share-url.ts", "src/components/jobs/listing/PostingShare.tsx"]) {
      const src = read(f);
      expect(src, f).not.toMatch(/functions\.invoke|supabase|send-email|process-email|fetch\(/);
    }
  });

  it("Email it's strings exist in all nine languages, translated", () => {
    const en = JSON.parse(read("src/i18n/shards/site-shell/en.json")).siteShell.share;
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = JSON.parse(read(`src/i18n/shards/site-shell/${lng}.json`)).siteShell.share;
      for (const k of ["email", "emailHint", "emailBody", "emailBodyPosting"]) {
        expect(typeof s[k], `${lng} ${k}`).toBe("string");
        if (!lng.startsWith("en")) expect(s[k], `${lng} ${k}`).not.toBe(en[k]);
        if (k.startsWith("emailBody")) expect(s[k], `${lng} ${k}`).toMatch(/Resume Booster/);
      }
    }
  });
});
