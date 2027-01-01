/**
 * THE JOB BOARD KEEPS ITS BAKED ROWS UNTIL ITS FIRST READ LANDS (owner,
 * 2026-12-08: "content on the site takes a long time to load for users").
 *
 * Measured live (Playwright, 2026-12-08): /jobs showed the baked board with
 * 467 posting rows, then React's first commit replaced it with skeleton rows
 * until the board's reads answered. useHoldBakedPage (src/lib/hold-baked-page.ts)
 * keeps the page hidden and marked pending beside the baked page until the
 * first read settles, so the reader goes from the baked rows straight to the
 * live ones.
 *
 * Held here with a real React root mounted beside a baked page the way
 * main.tsx mounts it: the baked page stays while unsettled, the settling commit
 * swaps the pages in one step (no recorded frame with both or neither), the cap
 * releases a read that never answers, a page with nothing baked is never
 * hidden, a released page is never hidden again, and the board wires the hold
 * to its first list read on its outermost element.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { mountBesidePrerendered } from "@/lib/keep-prerendered-page";
import { useHoldBakedPage } from "@/lib/hold-baked-page";

const BAKED = `<main class="baked"><h1>Live jobs</h1><ul><li><a href="/jobs/posting/greenhouse/acme/1">Baked row</a></li></ul></main>`;

function Board({ settled, capMs }: { settled: boolean; capMs?: number }) {
  const hold = useHoldBakedPage(settled, capMs);
  return (
    <div className="min-h-screen" {...hold}>
      <main>{settled ? <ul><li>Live row</li></ul> : <div className="animate-pulse">skeleton</div>}</main>
    </div>
  );
}

let root: Root | null = null;
let frames: string[] = [];
let recorder: MutationObserver | null = null;

/** What a reader could see: the text of every element of #root not hidden. */
const visible = (): string => {
  const out: string[] = [];
  const walk = (el: Element) => {
    if (el.hasAttribute("hidden")) return;
    if (el.children.length === 0) { const t = el.textContent?.trim(); if (t) out.push(t); return; }
    for (const c of Array.from(el.children)) walk(c);
  };
  const r = document.getElementById("root");
  if (r) walk(r);
  return out.join(" | ");
};

function setup(baked: boolean) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.head.innerHTML = baked ? `<meta name="x-prerendered" content="1" />` : "";
  document.body.innerHTML = `<div id="root">${baked ? BAKED : ""}</div>`;
  const container = document.getElementById("root")!;
  const mount = mountBesidePrerendered(document, container);
  frames = [];
  recorder = new MutationObserver(() => frames.push(visible()));
  recorder.observe(container, { childList: true, subtree: true, attributes: true });
  root = createRoot(mount);
  return root;
}

afterEach(() => {
  recorder?.disconnect();
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});

describe("the board holds the baked page until its first read settles", () => {
  it("keeps the baked rows while the read is pending, then swaps to the live rows in one step", async () => {
    const r = setup(true);
    await act(async () => r.render(<Board settled={false} />));
    expect(visible()).toContain("Baked row");
    expect(visible()).not.toContain("skeleton");
    await act(async () => r.render(<Board settled />));
    expect(visible()).toContain("Live row");
    expect(visible()).not.toContain("Baked row");
    for (const f of frames) {
      expect(f.includes("Baked row") && f.includes("Live row"), f).toBe(false);
      expect(f.includes("skeleton"), f).toBe(false);
      expect(f.trim(), "a frame with neither page").not.toBe("");
    }
  });

  it("a read that never answers is released at the cap, so the app is never kept off the screen", async () => {
    vi.useFakeTimers();
    const r = setup(true);
    await act(async () => r.render(<Board settled={false} capMs={1000} />));
    expect(visible()).toContain("Baked row");
    await act(async () => { vi.advanceTimersByTime(1001); });
    expect(visible()).toContain("skeleton");
    expect(visible()).not.toContain("Baked row");
  });

  it("with nothing baked (a client-side navigation) the page is never hidden", async () => {
    const r = setup(false);
    await act(async () => r.render(<Board settled={false} />));
    expect(visible()).toContain("skeleton");
  });

  it("once released it never hides again, so a later reload of the rows shows the page's own loading state", async () => {
    const r = setup(true);
    await act(async () => r.render(<Board settled />));
    await act(async () => r.render(<Board settled={false} />));
    expect(visible()).toContain("skeleton");
  });
});

describe("the board wires it", () => {
  const src = readFileSync("src/pages/Jobs.tsx", "utf8");
  it("to its first list read, on the board's outermost element", () => {
    expect(src).toMatch(/const holdBaked = useHoldBakedPage\(!loading\);/);
    expect(src).toMatch(/return \(\n    <div className="min-h-screen bg-background" \{\.\.\.holdBaked\}>\n      <SEO/);
  });
});
