// @vitest-environment jsdom
/**
 * COMPANIES ROUND 16 (2027-01-01): THE COMPANY PAGE'S HEADER, AND WHAT A
 * SCREEN READER HEARS.
 *
 * WHAT WAS WRONG.
 *  1. The header's "Pay stated on" fact never printed: the page handed the
 *     header no reading (Jobs passes payStated: null), although the page held
 *     one since round 15 (the directory's facts reader, profile.payRead). When
 *     it had printed, "k of n" did not say n was the newest roles read, not
 *     the page's open roles.
 *  2. The header showed the employer's first letter in a grey box, and none
 *     on a phone; the directory shows the employer's own logo (public/logos/).
 *  3. A headcount band said "startup-size": the owner's word for these
 *     companies is not "startup" (2026-12-31), and a small headcount is not a
 *     startup. Now "small company".
 *  4. (round 9 LOW) A screen reader read the trend's "120 → 140" as "120
 *     right arrow 140", on the tile and in the comparison.
 *  5. (round 11 review L7) Signed out, every tile's Follow mounted its own
 *     closed alert dialog: ~200 dialogs no one opened. It mounts on first use.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/i18n";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
const dialogRenders = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/components/ui/dialog", async (orig) => {
  const real = await orig<typeof import("@/components/ui/dialog")>();
  return { ...real, Dialog: (p: Parameters<typeof real.Dialog>[0]) => { dialogRenders.n += 1; return createElement(real.Dialog, p); } };
});
vi.mock("@/components/jobs/JobAlertSignup", async (orig) => {
  const real = await orig<typeof import("@/components/jobs/JobAlertSignup")>();
  return { ...real, JobAlertSignup: () => null };
});

import { buildLanderModel, type LanderInput } from "@/lib/company/lander-model";
import { CompanyHeader } from "@/components/jobs/company/CompanyHeader";
import { CompanyLanderHeader, type CompanyProfileData } from "@/components/jobs/company/CompanyLander";
import { TileInsights } from "@/components/companies/TileInsights";
import { compareCellText } from "@/components/companies/CompareTray";
import { FollowCompany } from "@/components/companies/FollowCompany";
import { readFactsRow, type BoardFacts, type DirectoryRow } from "@/components/companies/directory-model";

afterEach(() => { cleanup(); dialogRenders.n = 0; });

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const input = (o: Partial<LanderInput> = {}): LanderInput => ({
  token: "anthropic", storedName: "Anthropic", bakedName: null, cachedName: null,
  listTotal: 216, listFloor: false, feedTotal: 216, feedFloor: false, feedAsOf: minsAgo(30),
  boardReadAt: minsAgo(46), source: "greenhouse", agency: false, collision: null, isUsajobs: false,
  loading: false, error: false, budgetRefusal: false, gated: { verdict: "no-pattern", withheld: null },
  verdict: "positive", growth: "grew", layoffRows: 0, visitorFilters: [], ...o,
});
const profile = (payRead: CompanyProfileData["payRead"]): CompanyProfileData => ({
  intel: { intel: null, loading: false, readAt: null } as unknown as CompanyProfileData["intel"],
  perks: null, financials: null, lca: null, similar: [], payRead,
});
const landerHeader = (payRead: CompanyProfileData["payRead"], o: Partial<LanderInput> = {}) => render(createElement(MemoryRouter, null, createElement(CompanyLanderHeader, {
  model: buildLanderModel(input(o)), token: o.token ?? "anthropic", labelOf: () => "Greenhouse", source: "greenhouse",
  profile: profile(payRead), boardReadAt: minsAgo(46), onWatch: () => {}, onShowOnly: () => {},
})));
const fact = (k: string) => document.querySelector(`[data-fact="${k}"]`);

describe("the header's pay fact", () => {
  it("prints the page's own reading of its newest roles, and says they are the newest", () => {
    landerHeader({ k: 194, n: 217, asOf: "2026-12-31T09:00:00Z" });
    const f = fact("pay");
    expect(f).not.toBeNull();
    expect(f!.textContent).toContain("194 of its 217 newest roles");
    expect(f!.textContent).toMatch(/read 31 Dec 2026|read Dec 31, 2026/);
  });

  it("a group says the roles are across its boards", () => {
    landerHeader({ k: 40, n: 300, asOf: "2026-12-31T09:00:00Z", boards: 3 });
    expect(fact("pay")!.textContent).toContain("40 of the 300 newest roles across its 3 boards");
  });

  it("no reading, or one with no read time, prints no pay fact", () => {
    landerHeader(null);
    expect(fact("pay")).toBeNull();
    cleanup();
    landerHeader({ k: 4, n: 20, asOf: null });
    expect(fact("pay")).toBeNull();
  });

  it("a reading still being read holds its place, unseen, so the row never moves when it lands (review M1)", () => {
    render(createElement(MemoryRouter, null, createElement(CompanyLanderHeader, {
      model: buildLanderModel(input()), token: "anthropic", labelOf: () => null, source: null,
      profile: { ...profile(null), payPending: true }, boardReadAt: minsAgo(46), onWatch: () => {}, onShowOnly: () => {},
    })));
    const held = fact("pay");
    expect(held).not.toBeNull();
    expect(held!.getAttribute("aria-hidden")).toBe("true");
    expect(held!.className).toContain("invisible");
    // Said to no one: no figure is printed while it is read.
    expect(held!.textContent).not.toMatch(/\d/);
  });

  it("a reading the page hands in wins over the profile's", () => {
    render(createElement(MemoryRouter, null, createElement(CompanyLanderHeader, {
      model: buildLanderModel(input()), token: "anthropic", labelOf: () => null, source: null,
      profile: profile({ k: 194, n: 217, asOf: "2026-12-31T09:00:00Z" }), payStated: { k: 5, n: 50, asOf: "2026-12-31T09:00:00Z" },
      boardReadAt: minsAgo(46), onWatch: () => {}, onShowOnly: () => {},
    })));
    expect(fact("pay")!.textContent).toContain("5 of its 50 newest roles");
  });
});

const header = (o: Partial<LanderInput> = {}, extra: Partial<Parameters<typeof CompanyHeader>[0]> = {}) =>
  render(createElement(MemoryRouter, null, createElement(CompanyHeader, { model: buildLanderModel(input(o)), token: o.token ?? "anthropic", system: null, boardReadAt: minsAgo(46), onWatch: () => {}, ...extra })));

describe("the header's logo", () => {
  it("is the employer's own logo from our host, as on the directory, at every width", async () => {
    header();
    const box = document.querySelector("[data-company-header-logo]");
    expect(box).not.toBeNull();
    // Shown on a phone too: no hidden-below-sm class on it or its box.
    expect(box!.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    await waitFor(() => expect(box!.querySelector("img[data-company-logo]")?.getAttribute("src")).toBe("/logos/anthropic.png"));
    expect(box!.querySelector("img")!.getAttribute("alt")).toBe("");
  });

  it("a board with no logo shows its tinted initials, never a guessed logo", async () => {
    header({ token: "acme-widgets", storedName: "Acme Widgets" });
    const box = document.querySelector("[data-company-header-logo]")!;
    await waitFor(() => expect(box.querySelector("[data-company-mark]")?.textContent).toBe("AW"));
    expect(box.querySelector("img")).toBeNull();
  });

  it("a group page looks for a logo across the boards it counts, its own first (review L4)", async () => {
    header({ token: "acme-widgets", storedName: "Anthropic" }, { logoTokens: ["acme-widgets", "anthropic"] });
    const box = document.querySelector("[data-company-header-logo]")!;
    await waitFor(() => expect(box.querySelector("img[data-company-logo]")?.getAttribute("src")).toBe("/logos/anthropic.png"));
  });

  it("a generic board label draws no logo", () => {
    header({ token: "careers", storedName: null, bakedName: null, cachedName: null });
    expect(document.querySelector("[data-company-header-logo]")).toBeNull();
  });
});

describe("the headcount band", () => {
  it("never calls a small employer a startup, in any language", () => {
    header({}, { headcount: { n: 40, asOf: "2026-12-01", basis: "public_records" } });
    const f = fact("headcount");
    expect(f).not.toBeNull();
    expect(f!.textContent).not.toMatch(/startup/i);
    expect(f!.textContent).toContain("small company");
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = i18n.getFixedT(lng)("companyProfile.facts.bandSmall");
      expect(s, lng).not.toBe("companyProfile.facts.bandSmall");
      expect(s, lng).not.toMatch(/startup|स्टार्टअप/i);
    }
  });
});

const SERIES = [120, 124, 130, 128, 135, 139, 140];
const facts = (): BoardFacts => readFactsRow({
  company_token: "acme", company: "Acme", field_open_n: null, read_n: 40, remote_n: 4, hybrid_n: 0, onsite_n: 30, pay_n: 10,
  agency: false, top_category: "engineering", top_category_n: 30, countries: [{ country: "US", n: 40 }], read_at: minsAgo(1), entry_n: 0,
  trend_day: "2026-12-29", trend_n: SERIES,
})!;

describe("the trend's arrow", () => {
  it("the tile's line is read as words, and still shows the arrow", () => {
    render(createElement(MemoryRouter, null, createElement(TileInsights, { facts: facts(), trend: facts().trend })));
    const btn = document.querySelector('[data-tile-line="trend"] button')!;
    expect(btn.textContent).toBe("Our daily count: 120 → 140 in the 30 days to 29 Dec 2026, up 20");
    expect(btn.getAttribute("aria-label")).toBe("Our daily count: 120 to 140 in the 30 days to 29 Dec 2026, up 20");
  });

  it("the comparison's cell says it in words for a screen reader, in every language", () => {
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const t = i18n.getFixedT(lng);
      const c = compareCellText(t, { kind: "trend", from: 10, to: 16, change: 6, direction: "up", start: "2026-11-30", end: "2026-12-30" }, lng);
      expect(c.value, lng).toContain("→");
      expect(c.spoken, lng).toBeTruthy();
      expect(c.spoken!, lng).not.toContain("→");
      expect(c.spoken!, lng).toContain(t("companyProfile.directory.arrowSpoken"));
    }
    const en = compareCellText(i18n.getFixedT("en"), { kind: "trend", from: 10, to: 16, change: 6, direction: "up", start: "2026-11-30", end: "2026-12-30" }, "en");
    expect(en.spoken).toBe("10 to 16, up 6");
  });
});

describe("Follow, signed out", () => {
  const row = (token: string): DirectoryRow => ({ token, name: token, scope: [token], open: 10, group: false, collided: false } as DirectoryRow);

  it("mounts no alert dialog until one is opened, then keeps it", async () => {
    render(createElement("div", null, ...["a", "b", "c"].map((t) => createElement(FollowCompany, { key: t, row: row(t) }))));
    expect(dialogRenders.n).toBe(0);
    fireEvent.click(document.querySelector('[data-follow-company="b"]')!);
    await waitFor(() => expect(document.querySelector("[data-follow-dialog]")).not.toBeNull());
    expect(dialogRenders.n).toBeGreaterThan(0);
  });

  it("closing the alert hands focus back to the Follow button that opened it (review L7)", async () => {
    render(createElement(FollowCompany, { row: row("b") }));
    const btn = document.querySelector('[data-follow-company="b"]') as HTMLButtonElement;
    btn.focus();
    fireEvent.click(btn);
    const dlg = await waitFor(() => { const d = document.querySelector("[data-follow-dialog]"); expect(d).not.toBeNull(); return d as HTMLElement; });
    fireEvent.keyDown(dlg, { key: "Escape" });
    await waitFor(() => expect(document.querySelector("[data-follow-dialog]")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(btn));
  });
});
