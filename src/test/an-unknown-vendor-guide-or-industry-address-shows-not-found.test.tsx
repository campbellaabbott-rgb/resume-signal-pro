// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * AN UNKNOWN VENDOR, GUIDE OR INDUSTRY ADDRESS SHOWS NOT FOUND (SH-05).
 *
 * WHAT WAS WRONG. Three page families answered an address with nothing behind
 * it by quietly sending the reader somewhere else: /ats/<made-up> went to the
 * homepage, /guides/<made-up> to the guides list and /es/industrias/<made-up>
 * to the English industries list. A reader who followed a stale or mistyped
 * link never learned the page did not exist, and a crawler read a normal page
 * at an address that should be gone (a soft 404). The role pages already
 * answered with the not-found page.
 *
 * WHAT HOLDS NOW, through App.tsx's own router with the whole app mounted
 * (only the database client faked):
 *   - each made-up address stays where it is and renders the not-found page,
 *     marked noindex;
 *   - the Spanish not-found answer does not claim Spanish on <html>, because
 *     it is written in the reader's language, and a reader who moves from a
 *     real Spanish page to a made-up one gets the language handed back;
 *   - a real address in each family still renders its page (the control).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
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

import App from "../App";
import { VENDORS } from "@/data/ats-vendors";
import { GUIDES } from "@/data/guides";
import { ES_INDUSTRIES } from "@/data/es-industries";

const SLOW = { timeout: 9000 } as const;
vi.setConfig({ testTimeout: 25_000 });

Element.prototype.scrollIntoView = function scrollIntoView() {};

beforeEach(() => {
  document.documentElement.lang = "en";
});
afterEach(() => {
  cleanup();
});

const path = () => window.location.pathname;
const noindex = () => document.head.querySelector('meta[name="robots"][content="noindex"]') !== null;
const notFoundShown = () => [...document.querySelectorAll("h1")].some((h) => h.textContent?.trim() === i18n.t("notFound.code"));
const pageHeading = () => [...document.querySelectorAll("h1")].find((h) => h.textContent?.trim() !== i18n.t("notFound.code")) ?? null;

function mountAt(address: string) {
  window.history.replaceState(null, "", address);
  return render(<App />);
}

/** Settles on whichever comes first: the not-found page, or the address moving. */
async function settle(address: string) {
  await waitFor(() => expect(notFoundShown() || path() !== address).toBe(true), SLOW);
}

const MADE_UP: Array<[family: string, address: string]> = [
  ["vendor guide", "/ats/made-up-vendor"],
  ["guide", "/guides/made-up-guide"],
  ["Spanish industry page", "/es/industrias/made-up-industry"],
];

describe("an address with nothing behind it answers not found where it is", () => {
  it("the made-up addresses have nothing behind them", () => {
    expect(VENDORS["made-up-vendor"]).toBeUndefined();
    expect(GUIDES["made-up-guide"]).toBeUndefined();
    expect(ES_INDUSTRIES["made-up-industry"]).toBeUndefined();
  });

  for (const [family, address] of MADE_UP) {
    it(`a made-up ${family} address (${address}) stays put and renders the not-found page, noindex`, async () => {
      mountAt(address);
      await settle(address);
      expect(path(), `${address} was sent elsewhere instead of answering not found`).toBe(address);
      expect(notFoundShown(), `${address} did not render the not-found page`).toBe(true);
      expect(i18n.t("notFound.code")).toBe("404");
      await waitFor(() => expect(noindex(), `${address} is not marked noindex`).toBe(true), SLOW);
    });
  }

  it("the Spanish not-found answer leaves <html lang> on the reader's language", async () => {
    mountAt("/es/industrias/made-up-industry");
    await settle("/es/industrias/made-up-industry");
    expect(notFoundShown()).toBe(true);
    expect(document.documentElement.lang).toBe("en");
  });

  it("a reader who moves from a real Spanish page to a made-up one gets the not-found page and their language back", async () => {
    const real = Object.keys(ES_INDUSTRIES)[0];
    mountAt(`/es/industrias/${real}`);
    await waitFor(() => expect(document.documentElement.lang).toBe("es"), SLOW);
    expect(notFoundShown()).toBe(false);

    await act(async () => {
      window.history.pushState(null, "", "/es/industrias/made-up-industry");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await settle("/es/industrias/made-up-industry");
    expect(path()).toBe("/es/industrias/made-up-industry");
    expect(notFoundShown()).toBe(true);
    expect(document.documentElement.lang).not.toBe("es");
  });
});

describe("a real address in each family still renders its page (the control)", () => {
  const real: Array<[family: string, address: string]> = [
    ["vendor guide", `/ats/${Object.keys(VENDORS)[0]}`],
    ["guide", `/guides/${Object.keys(GUIDES)[0]}`],
    ["Spanish industry page", `/es/industrias/${Object.keys(ES_INDUSTRIES)[0]}`],
  ];
  for (const [family, address] of real) {
    it(`a real ${family} address (${address}) renders its own heading, not the not-found page`, async () => {
      mountAt(address);
      await waitFor(() => expect(pageHeading()).not.toBeNull(), SLOW);
      expect(path()).toBe(address);
      expect(notFoundShown()).toBe(false);
      expect(noindex()).toBe(false);
    });
  }
});
