// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * A CLICK TO A PAGE NOT YET LOADED KEEPS THE CURRENT PAGE ON SCREEN (SH-01).
 *
 * WHAT WAS WRONG. Every route is a lazy chunk inside one Suspense whose
 * fallback is nothing, and the router's navigations were ordinary updates. So
 * the first click from any page to a page whose chunk had not arrived yet
 * suspended the routes: React put the empty fallback up, and the page being
 * read, its header and its footer, left the screen for as long as the chunk
 * took to download. On a slow phone connection that is a white screen after
 * every first click.
 *
 * WHAT HOLDS NOW, through App.tsx's own router with the whole app mounted
 * (only the database client faked, and the privacy page's chunk held back
 * until the test lets it go):
 *   - after a click from /terms to /privacy, while the privacy chunk is still
 *     loading, the terms page, its header and its footer are still mounted and
 *     shown;
 *   - once the chunk arrives the privacy page replaces it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import i18n from "@/i18n";

vi.mock("@/integrations/supabase/client", () => {
  const table = () => {
    const th: Record<string, unknown> = {};
    const self = () => th;
    for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "limit", "range", "or", "ilike"]) th[k] = self;
    th.maybeSingle = async () => ({ data: null });
    th.single = async () => ({ data: null });
    th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
    return th;
  };
  return {
    supabase: {
      functions: { invoke: async () => ({ data: null, error: { name: "x", message: "offline" } }) },
      from: () => table(),
      rpc: async () => ({ data: null, error: { message: "offline" } }),
      auth: {
        getSession: async () => ({ data: { session: null } }),
        getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});

/**
 * The privacy page's chunk, held back: its module resolves only once the test
 * opens the gate, the way a real chunk resolves only once it has downloaded.
 */
const chunk = vi.hoisted(() => {
  let open: () => void = () => {};
  const arrived = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { requested: 0, arrived, open: () => open() };
});
vi.mock("../pages/Privacy", async (importOriginal) => {
  chunk.requested += 1;
  await chunk.arrived;
  return importOriginal();
});

import App from "../App";

const SLOW = { timeout: 9000 } as const;
vi.setConfig({ testTimeout: 25_000 });

Element.prototype.scrollIntoView = function scrollIntoView() {};

afterEach(() => {
  cleanup();
});

/** In the document, and no ancestor hides it (React hides suspended content with display: none). */
function onScreen(el: Element | null): boolean {
  if (!el || !el.isConnected) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node instanceof HTMLElement && (node.hidden || node.style.display === "none")) return false;
  }
  return true;
}

const heading = (text: string) =>
  [...document.querySelectorAll("h1")].find((h) => h.textContent?.trim() === text) ?? null;

describe("a click to a page whose chunk has not arrived", () => {
  it("leaves the page being read, its header and its footer on screen until the new page can render", async () => {
    window.history.replaceState(null, "", "/terms");
    render(<App />);

    const termsTitle = i18n.t("terms.title");
    const privacyTitle = i18n.t("privacy.title");
    expect(termsTitle, "the terms title key resolves to text").not.toBe("terms.title");
    expect(privacyTitle, "the privacy title key resolves to text").not.toBe("privacy.title");

    await waitFor(() => expect(heading(termsTitle)).not.toBeNull(), SLOW);
    const terms = heading(termsTitle)!;
    const header = document.querySelector('header[role="banner"]');
    const footer = document.querySelector('footer[role="contentinfo"]');
    expect(onScreen(header), "the terms page renders the site header").toBe(true);
    expect(onScreen(footer), "the terms page renders the site footer").toBe(true);
    expect(chunk.requested, "nothing asked for the privacy chunk before the click").toBe(0);

    const link = footer!.querySelector('a[href="/privacy"]');
    expect(link, "the footer links the privacy page").not.toBeNull();
    fireEvent.click(link!);

    // The click went through: the address moved and the privacy chunk was asked for.
    await waitFor(() => expect(chunk.requested).toBe(1), SLOW);
    expect(window.location.pathname).toBe("/privacy");

    // While it downloads, what was on screen stays on screen.
    expect(onScreen(terms), "the terms page left the screen while the privacy chunk loaded").toBe(true);
    expect(onScreen(header), "the header left the screen while the privacy chunk loaded").toBe(true);
    expect(onScreen(footer), "the footer left the screen while the privacy chunk loaded").toBe(true);
    expect(heading(privacyTitle)).toBeNull();

    // The chunk arrives: the privacy page takes over.
    await act(async () => {
      chunk.open();
    });
    await waitFor(() => expect(onScreen(heading(privacyTitle))).toBe(true), SLOW);
    expect(terms.isConnected, "the terms page is gone once the privacy page renders").toBe(false);
    expect(onScreen(document.querySelector('header[role="banner"]'))).toBe(true);
  });
});
