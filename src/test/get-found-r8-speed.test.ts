/**
 * GET FOUND, ROUND 8: SPEED (Core Web Vitals), 2026-12-30.
 *
 * Measured first (~/.config/resumebooster/get-found-1230/round8.md): the four
 * templates (/, /jobs, a posting, an employer page) already paint from their
 * own HTML with the critical CSS inline and the stylesheet off the critical
 * path, never preload a font (the self-hosted faces are inline and
 * font-display optional, so text paints in the fallback at once), and carry
 * no image. What the repo cannot measure
 * is where real visitors' slow paints, shifts and taps come from, so the field
 * vitals now carry it (src/lib/web-vitals.ts, "WHERE EACH METRIC CAME FROM").
 * These tests hold that attribution to its rules (tag and id only, never
 * text; never stops a metric; fits the writer's metadata cap) and hold the
 * templates' measured state: every image the app renders states its size.
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { skipWithoutDist } from "./helpers/built-output";
import { describeElement, elementFrom, startWebVitals, worstShiftAt } from "@/lib/web-vitals";
import { TRACK_METADATA_MAX_CHARS, VISIT_STAMP_KEYS } from "@/lib/track-transport";

const ROOT = resolve(__dirname, "../..");
const DIST = resolve(ROOT, "dist");

describe("an element is named by its tag and id only", () => {
  it("tag, then #id when it has one", () => {
    const h1 = document.createElement("h1");
    expect(describeElement(h1)).toBe("h1");
    const input = document.createElement("input");
    input.id = "board-search";
    expect(describeElement(input)).toBe("input#board-search");
  });
  it("never its text, classes or address, and an id is cut to safe characters", () => {
    const a = document.createElement("a");
    a.className = "secret-class";
    a.href = "https://example.com/?email=a@b.c";
    a.textContent = "Jane Doe's résumé";
    a.id = 'x"><script>' + "y".repeat(80);
    const d = describeElement(a)!;
    expect(d.startsWith("a#xscript")).toBe(true);
    expect(d.length).toBeLessThanOrEqual(2 + 40);
    expect(d).not.toMatch(/secret|example|Jane|[<>"]/);
  });
  it("an id that names a person or a row is folded, never sent (review M1)", () => {
    const input = document.createElement("input");
    input.id = "goal-3f2b9c1e-8a4d-4b6e-9f00-123456789abc";
    expect(describeElement(input)).toBe("input#goal-*");
    const row = document.createElement("div");
    row.id = "app-row-48213977";
    expect(describeElement(row)).toBe("div#app-row-*");
    const hex = document.createElement("div");
    hex.id = "fit-box-a1b2c3d4e5f6";
    expect(describeElement(hex)).toBe("div#fit-box-*");
  });
    it("anything that is not an element is null", () => {
    expect(describeElement(null)).toBeNull();
    expect(describeElement(document.createTextNode("x"))).toBeNull();
    expect(describeElement({ nodeType: 1 })).toBeNull();
  });
  it("the module reads no text, class, value or address from the page", () => {
    const code = codeOf(readFileSync(resolve(ROOT, "src/lib/web-vitals.ts"), "utf8"));
    for (const read of ["textContent", "innerText", "innerHTML", "outerHTML", "className", "classList", "nodeValue", "getAttribute", "dataset", ".currentSrc", ".alt"]) {
      expect(code, read).not.toContain(read);
    }
  });
});

describe("which copy of the page an element was in", () => {
  const page = () => {
    const root = document.createElement("div");
    root.id = "root";
    const mount = document.createElement("div");
    mount.setAttribute("data-app-mount", "");
    const app = document.createElement("main");
    mount.appendChild(app);
    const baked = document.createElement("h1");
    root.append(mount, baked);
    const banner = document.createElement("div");
    document.body.replaceChildren(root, banner);
    return { app, baked, banner };
  };
  it("app inside the mount, baked beside it, other outside #root, removed once gone", () => {
    const { app, baked, banner } = page();
    expect(elementFrom(app, true)).toBe("app");
    expect(elementFrom(baked, true)).toBe("baked");
    expect(elementFrom(banner, true)).toBe("other");
    baked.remove();
    expect(elementFrom(baked, true)).toBe("removed");
  });
  it("on a page served unbaked, what is in #root is the app's", () => {
    const { baked } = page();
    expect(elementFrom(baked, false)).toBe("app");
  });
  it("null for what is not an element", () => {
    expect(elementFrom(null, true)).toBeNull();
    expect(elementFrom(document.createTextNode("x"), true)).toBeNull();
  });
});

describe("the CLS attribution is the largest shift of the worst window", () => {
  it("the window clsOf would pick, and its largest shift", () => {
    const shifts = [{ startTime: 0, value: 0.02 }, { startTime: 3000, value: 0.05 }, { startTime: 3500, value: 0.09 }, { startTime: 3900, value: 0.01 }];
    const at = [{ el: "a" }, { el: "b" }, { el: "c" }, { el: "d" }];
    expect(worstShiftAt(shifts, at)).toEqual({ el: "c" });
    expect(worstShiftAt([], [])).toEqual({});
  });
});

/** A browser double: PerformanceObserver, a document with the page's markup, navigation timing. */
function fakeBrowser(prerendered: boolean) {
  const observers: Array<{ type: string; cb: (l: { getEntries: () => unknown[] }) => void }> = [];
  class PO {
    static supportedEntryTypes = ["largest-contentful-paint", "layout-shift", "event"];
    cb: (l: { getEntries: () => unknown[] }) => void;
    constructor(cb: (l: { getEntries: () => unknown[] }) => void) { this.cb = cb; }
    observe(o: { type: string }) { observers.push({ type: o.type, cb: this.cb }); }
  }
  document.head.replaceChildren();
  if (prerendered) {
    const m = document.createElement("meta");
    m.setAttribute("name", "x-prerendered");
    m.setAttribute("content", "1");
    document.head.appendChild(m);
  }
  const listeners: Record<string, Array<() => void>> = {};
  const doc = Object.assign(document, {});
  const win = {
    PerformanceObserver: PO,
    location: { pathname: "/jobs/company/x~wd1~Y" },
    document: doc,
    performance: { getEntriesByType: (t: string) => (t === "navigation" ? [{ responseStart: 412.6 }] : []) },
    addEventListener: (t: string, f: () => void) => { (listeners[t] ??= []).push(f); },
  };
  const emit = (type: string, entries: unknown[]) => observers.filter((o) => o.type === type).forEach((o) => o.cb({ getEntries: () => entries }));
  const hide = () => (listeners.pagehide ?? []).forEach((f) => f());
  return { win, emit, hide };
}

describe("each metric is sent with where it came from", () => {
  it("LCP: the element, its copy, text or image, and the first byte; CLS: the node that moved; INP: the event, target and its three parts", async () => {
    vi.resetModules();
    const { startWebVitals: start } = await import("@/lib/web-vitals");
    const { win, emit, hide } = fakeBrowser(true);
    const root = document.createElement("div");
    root.id = "root";
    const h1 = document.createElement("h1");
    const mount = document.createElement("div");
    mount.setAttribute("data-app-mount", "");
    const button = document.createElement("button");
    button.id = "apply";
    mount.appendChild(button);
    root.append(mount, h1);
    document.body.replaceChildren(root);
    const send = vi.fn();
    start(send, win as never);
    emit("largest-contentful-paint", [{ startTime: 900, element: h1 }]);
    emit("layout-shift", [{ startTime: 1000, value: 0.12, hadRecentInput: false, sources: [{ node: button, previousRect: { width: 10, height: 10 }, currentRect: { width: 10, height: 10 } }, { node: h1, previousRect: { width: 300, height: 40 }, currentRect: { width: 300, height: 40 } }] }]);
    emit("event", [{ interactionId: 3, name: "click", target: button, startTime: 2000, processingStart: 2120, processingEnd: 2300, duration: 350 }]);
    hide();
    expect(send).toHaveBeenCalledWith("lcp", 900, "company", { el: "h1", from: "baked", kind: "text", ttfb: 413 });
    expect(send).toHaveBeenCalledWith("cls", 0.12, "company", { el: "h1", from: "baked" });
    expect(send).toHaveBeenCalledWith("inp", 350, "company", { event: "click", el: "button#apply", delay: 120, proc: 180, pres: 50 });
  });

  it("a page served by the fallback (meta but no baked markup, React straight into #root) reports app, not baked (review M2)", async () => {
    vi.resetModules();
    const { startWebVitals: start } = await import("@/lib/web-vitals");
    const { win, emit, hide } = fakeBrowser(true);
    const root = document.createElement("div");
    root.id = "root";
    const h1 = document.createElement("h1");
    root.append(h1);
    document.body.replaceChildren(root);
    const send = vi.fn();
    start(send, win as never);
    emit("largest-contentful-paint", [{ startTime: 1200, element: h1 }]);
    hide();
    expect(send).toHaveBeenCalledWith("lcp", 1200, "company", { el: "h1", from: "app", kind: "text", ttfb: 413 });
  });

  it("an LCP whose node Chrome no longer returns (baked markup replaced) is sent as removed, named by the entry's id", async () => {
    vi.resetModules();
    const { startWebVitals: start } = await import("@/lib/web-vitals");
    const { win, emit, hide } = fakeBrowser(true);
    const root = document.createElement("div");
    root.id = "root";
    const mount = document.createElement("div");
    mount.setAttribute("data-app-mount", "");
    root.append(mount);
    document.body.replaceChildren(root);
    const send = vi.fn();
    start(send, win as never);
    emit("largest-contentful-paint", [{ startTime: 800, element: null, id: "board-heading" }]);
    emit("event", [{ interactionId: 2, name: "click", startTime: 100, processingStart: 110, processingEnd: 190, duration: 88 }]);
    hide();
    expect(send).toHaveBeenCalledWith("lcp", 800, "company", { el: "#board-heading", from: "removed", kind: "text", ttfb: 413 });
    expect(send).toHaveBeenCalledWith("inp", 88, "company", { event: "click", delay: 10, proc: 80, pres: 0 });
  });

    it("an attribution that cannot be read sends the value alone", async () => {
    vi.resetModules();
    const { startWebVitals: start } = await import("@/lib/web-vitals");
    const { win, emit, hide } = fakeBrowser(false);
    const send = vi.fn();
    start(send, win as never);
    const hostile = { nodeType: 1, get tagName() { throw new Error("no"); } };
    emit("largest-contentful-paint", [{ startTime: 700, element: hostile, url: "https://x/y.png" }]);
    emit("event", [{ interactionId: 1, name: "keydown", startTime: 10, duration: 80 }]);
    hide();
    expect(send).toHaveBeenCalledWith("lcp", 700, "company", {});
    expect(send).toHaveBeenCalledWith("inp", 80, "company", { event: "keydown" });
  });

  it("the largest attribution, with the visit stamp, fits the writer's metadata cap many times over", () => {
    const worst = {
      event: "pointerdown".padEnd(20, "x"), el: `${"x".repeat(20)}#${"y".repeat(40)}`, delay: 99999, proc: 99999, pres: 99999,
      from: "removed", kind: "image", ttfb: 99999, metric: "inp", value: 99999, page: "posting",
    };
    const stamped = { ...worst, ...Object.fromEntries(VISIT_STAMP_KEYS.map((k) => [k, "z".repeat(40)])) };
    expect(JSON.stringify(stamped).length).toBeLessThan(TRACK_METADATA_MAX_CHARS / 4);
  });

  it("startWebVitals is still exported and still the only thing main.tsx starts", () => {
    expect(typeof startWebVitals).toBe("function");
    expect(readFileSync(resolve(ROOT, "src/main.tsx"), "utf8")).toMatch(/import\("\.\/lib\/web-vitals"\)\.then\(\(m\) => m\.startWebVitals\(\)\)/);
  });
});

/** Every .tsx under src the site ships (no tests, no previews). */
function shippedTsx(dir = resolve(ROOT, "src")): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "test" || name === "preview" ? [] : shippedTsx(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

describe("no image the app renders can shift the page (CLS)", () => {
  it("every <img> in the shipped components states its width and height", () => {
    const missing: string[] = [];
    let seen = 0;
    for (const file of shippedTsx()) {
      const code = codeOf(readFileSync(file, "utf8"));
      for (const m of code.matchAll(/<img\b(?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*\/?>/g)) {
        seen++;
        if (!/\bwidth=/.test(m[0]) || !/\bheight=/.test(m[0])) missing.push(`${file.slice(ROOT.length + 1)}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(seen, "the scan found the app's images (a scan that finds none proves nothing)").toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});

const BUILT = existsSync(join(DIST, "jobs/index.html")) && existsSync(join(DIST, "index.html"));

describe.skipIf(skipWithoutDist(BUILT))("the built templates (dist guard)", () => {
  const pages = (): string[] => {
    const out = [join(DIST, "index.html"), join(DIST, "jobs/index.html")];
    for (const sub of ["jobs/posting", "jobs/company"]) {
      const walk = (d: string, depth: number): void => {
        if (!existsSync(d) || out.length > 60) return;
        for (const n of readdirSync(d)) {
          const p = join(d, n);
          if (statSync(p).isDirectory()) { if (depth < 4) walk(p, depth + 1); }
          else if (n === "index.html") out.push(p);
          if (out.length > 60) return;
        }
      };
      walk(join(DIST, sub), 0);
    }
    return out;
  };
  it("every image a baked template carries states its size", () => {
    const missing: string[] = [];
    for (const f of pages()) {
      for (const m of readFileSync(f, "utf8").matchAll(/<img\b[^>]*>/g)) {
        if (!(/\bwidth=/.test(m[0]) && /\bheight=/.test(m[0])) && !/aspect-ratio/.test(m[0])) missing.push(`${f.slice(DIST.length + 1)}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it("no baked template blocks text on a web font (no font preload or font link, every face font-display optional)", () => {
    // The faces are declared inline in the head, self-hosted and optional
    // (seo-speed-fonts-never-block-the-first-paint): text lays out in the
    // metric-matched fallback at once and a late face never swaps in. What
    // would block or shift text is a preloaded font, a font stylesheet or a
    // face that may swap.
    for (const f of pages()) {
      const head = readFileSync(f, "utf8").split("</head>")[0];
      expect(head, f).not.toMatch(/rel="?preload"?[^>]*as="?font|fonts\.googleapis|fonts\.gstatic|<link\b[^>]*\.woff2?\b/);
      const faces = [...head.matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0]).filter((face) => /url\(/.test(face));
      for (const face of faces) expect(face, f).toMatch(/font-display:\s*optional/);
    }
  });
});
