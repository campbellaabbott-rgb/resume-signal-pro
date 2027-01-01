/**
 * THE CLICKED JOB DOES NOT JUMP WHEN THE PANEL CLOSES (Check fit round 3).
 *
 * On a phone, closing the panel after adding a résumé swapped the résumé's
 * search in: the page shrank, the scroll clamped to the footer, and the
 * clicked job (now first in the list) came back a screen away. Measured live
 * on 2026-12-22 at 375px: the card's top went from 313px to -824px. Now
 * holdCardInView keeps the card at its height on screen through the swap
 * (each DOM change, before the paint), holds the page's height so there is no
 * footer to clamp to, and lets go when the reader scrolls or after 8 seconds.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { holdCardInView } from "@/components/jobs/fit/hold-card-in-view";

// jsdom has no layout: each card's top is its index × 200 minus the scroll.
let scrollY = 0;
function layout() {
  document.querySelectorAll<HTMLElement>("[data-job-id]").forEach((el, i) => {
    el.getBoundingClientRect = () => ({ top: 100 + i * 200 - scrollY } as DOMRect);
  });
}
function list(ids: string[]) {
  document.body.innerHTML = `<ul>${ids.map((id) => `<li data-job-id="${id}">${id}</li>`).join("")}</ul>`;
  layout();
}
Object.defineProperty(window, "scrollY", { get: () => scrollY, configurable: true });
window.scrollTo = ((o: ScrollToOptions) => { scrollY = o.top ?? 0; layout(); }) as typeof window.scrollTo;

afterEach(() => { vi.useRealTimers(); scrollY = 0; document.body.innerHTML = ""; document.body.style.minHeight = ""; });

describe("holdCardInView", () => {
  it("keeps the clicked card where it was while the list behind it swaps", async () => {
    list(["a", "b", "c", "clicked", "d"]);
    scrollY = 500; layout();
    const before = document.querySelector<HTMLElement>('[data-job-id="clicked"]')!.getBoundingClientRect().top; // 100 + 600 - 500 = 200
    const release = holdCardInView("clicked");
    expect(document.body.style.minHeight, "the page keeps its height while it holds").not.toBe("");
    list(["clicked", "x", "y"]); // the résumé's search, the clicked job pinned first
    await Promise.resolve(); await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector<HTMLElement>('[data-job-id="clicked"]')!.getBoundingClientRect().top).toBe(before);
    release();
    expect(document.body.style.minHeight).toBe("");
  });

  it("lets go when the reader scrolls themselves, and after 8 seconds", async () => {
    vi.useFakeTimers();
    list(["a", "clicked"]);
    holdCardInView("clicked");
    vi.advanceTimersByTime(1);
    window.dispatchEvent(new Event("wheel"));
    expect(document.body.style.minHeight).toBe("");
    holdCardInView("clicked");
    expect(document.body.style.minHeight).not.toBe("");
    vi.advanceTimersByTime(8000);
    expect(document.body.style.minHeight).toBe("");
  });

  it("does nothing for a card that is not on the page", () => {
    list(["a"]);
    holdCardInView("gone")();
    expect(document.body.style.minHeight).toBe("");
  });

  it("the board holds the clicked job when the panel closes on a résumé added there", () => {
    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    expect(jobs).toMatch(/if \(text && job && text === fitResume\.current\) \{[\s\S]{0,200}holdCardInView\(job\.id\);\s*void rankForAddedResume\(text, job\);/);
  });
});
