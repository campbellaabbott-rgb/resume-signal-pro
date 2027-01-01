// THE CHART DRAWS AT THE WIDTH IT IS SHOWN, AND LABELS A SETTLED BAR
// (indexes round 3, 2027-01-01).
//
// 1. WeeklyBars drew a fixed 640-unit picture and let the browser shrink it:
//    on a 375 px phone (a 343 px card) its 10-unit axis text rendered near
//    5 px. It now draws at its measured width. Red before: viewBox 640 wide.
// 2. The direct value label went on the tallest bar and was skipped when that
//    bar was muted (a partial week), so the chart then labelled nothing. It
//    now goes on the tallest settled bar. Red before: no label.
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { WeeklyBars } from "@/components/DataViz";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("WeeklyBars", () => {
  it("draws at the width of its box on a phone", () => {
    class RO { constructor(private cb: () => void) {} observe() { this.cb(); } disconnect() {} }
    vi.stubGlobal("ResizeObserver", RO);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 343, height: 200, top: 0, left: 0, right: 343, bottom: 200, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    const { container } = render(<WeeklyBars seriesA="New" data={[{ label: "Dec 7", a: 10 }, { label: "Dec 14", a: 12 }]} />);
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 343 180");
  });

  it("keeps its 640-unit drawing where nothing can be measured", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = render(<WeeklyBars seriesA="New" data={[{ label: "Dec 7", a: 10 }]} />);
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 640 180");
  });

  it("labels the tallest settled bar when the tallest bar is a partial week", () => {
    const { container } = render(<WeeklyBars seriesA="New" data={[
      { label: "Dec 7", a: 100 }, { label: "Dec 14", a: 137 }, { label: "Dec 21", a: 190, muted: true },
    ]} />);
    const texts = [...container.querySelectorAll("svg text")].map((t) => t.textContent);
    expect(texts).toContain("137");
    expect(texts).not.toContain("190");
  });

  it("labels every k-th week, newest always, once the weeks are too narrow for one label each", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const data = Array.from({ length: 26 }, (_, i) => ({ label: `W${i}`, a: 10 + i }));
    const { container } = render(<WeeklyBars seriesA="New" data={data} />);
    const texts = [...container.querySelectorAll("svg text")].map((t) => t.textContent ?? "").filter((t) => /^W\d+$/.test(t));
    expect(texts).toContain("W25");
    expect(texts.length).toBeLessThan(26);
    expect(texts.length).toBeGreaterThan(5);
  });
});
