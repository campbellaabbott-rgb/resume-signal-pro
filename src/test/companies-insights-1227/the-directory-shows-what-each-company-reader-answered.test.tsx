// @vitest-environment jsdom
/**
 * /COMPANIES SHOWS WHAT EACH COMPANY READER ANSWERED, AND NOTHING ELSE
 * (feat/1227-companies-insights).
 *
 * Rendered from fixtures: every figure on a card is the fixture's, in the
 * card's exact words; a board the facts reader read nothing for prints no
 * share; growth prints only for "grew"; the links carry the scope (and the
 * field) the figure was counted over; the field mode asks the server for the
 * boards hiring most in the field; a fact filter hides a board it cannot
 * decide; and a facts reader that fails hides the controls that need it and
 * says so, with the list still whole.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
const tracked = vi.fn();
vi.mock("@/lib/track-transport", async (orig) => ({ ...(await orig<typeof import("@/lib/track-transport")>()), postTrackEvent: (b: unknown) => tracked(b) }));

import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const REPLY = {
  companies: [
    { token: "acme", name: "Acme", open: 120 },
    { token: "quiet", name: "Quiet Co", open: 40 },
    { token: "pwc-us", name: "PwC", open: 500, tokens: ["pwc-us", "pwc-uk"] },
  ],
  companiesOpenCount: 3,
  refreshedAt: minsAgo(20),
};
const FACTS: Record<string, Record<string, unknown>> = {
  acme: {
    company_token: "acme", company: "Acme", field_open_n: null, read_n: 10, remote_n: 3, hybrid_n: 2, onsite_n: 1, pay_n: 6,
    agency: false, top_category: "engineering", top_category_n: 3, countries: [{ country: "US", n: 7 }, { country: "GB", n: 2 }, { country: "DE", n: 1 }], read_at: minsAgo(1),
  },
  quiet: {
    company_token: "quiet", company: "Quiet Co", field_open_n: null, read_n: 0, remote_n: null, hybrid_n: null, onsite_n: null, pay_n: null,
    agency: null, top_category: null, top_category_n: null, countries: [], read_at: minsAgo(1),
  },
  "pwc-us": {
    company_token: "pwc-us", company: "PwC", field_open_n: null, read_n: 4, remote_n: 0, hybrid_n: 4, onsite_n: 0, pay_n: 0,
    agency: true, top_category: "finance", top_category_n: 4, countries: [{ country: "US", n: 4 }], read_at: minsAgo(1),
  },
  "pwc-uk": {
    company_token: "pwc-uk", company: "PwC", field_open_n: null, read_n: 2, remote_n: 0, hybrid_n: 2, onsite_n: 0, pay_n: 2,
    agency: false, top_category: "finance", top_category_n: 2, countries: [{ country: "GB", n: 2 }], read_at: minsAgo(1),
  },
};
const FIELD_SALES = [
  { ...FACTS.acme, company_token: "sellco", company: "SellCo raw", field_open_n: 12, top_category: "sales" },
];

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error?: unknown }>;
function mount(opts: { facts?: "ok" | "fail"; field?: "ok" | "fail"; entry?: boolean } = {}) {
  const withEntry = (r: Record<string, unknown>) => (opts.entry ? { ...r, entry_n: Number(r.read_n) > 0 ? 2 : null } : r);
  const impl: Rpc = async (fn, args) => {
    if (fn === "get_company_directory_facts") {
      if (opts.facts === "fail") return { data: null, error: { code: "PGRST202", message: "not found" } };
      if (args?.p_category === "sales") return opts.field === "fail" ? { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } } : { data: FIELD_SALES.map(withEntry) };
      return { data: ((args?.p_tokens as string[]) ?? []).map((t) => FACTS[t]).filter(Boolean).map(withEntry) };
    }
    if (fn === "get_company_growth") {
      return {
        data: ((args?.p_tokens as string[]) ?? []).map((t) => t === "acme"
          ? { company_token: t, verdict: "grew", rate: 0.25, baseline_day: "2026-12-20", latest_day: "2026-12-27", baseline_served: 80, latest_served: 100 }
          : { company_token: t, verdict: "no-growth", rate: 0, baseline_day: "2026-12-20", latest_day: "2026-12-27", baseline_served: 40, latest_served: 40 }),
      };
    }
    return { data: [] };
  };
  rpc.mockImplementation(impl);
  invoke.mockResolvedValue({ data: REPLY, error: null });
  return render(<MemoryRouter><Companies /></MemoryRouter>);
}
const card = (token: string) => document.querySelector(`[data-directory-card="${token}"]`) as HTMLElement | null;

beforeEach(() => { invoke.mockReset(); rpc.mockReset(); tracked.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders(); });
afterEach(() => { cleanup(); clearBoardBudgetRefusal(); });

describe("a card prints its fixture exactly", () => {
  it("field, countries, work mode, pay and basis", async () => {
    mount();
    await waitFor(() => expect(card("acme")?.querySelector("[data-directory-facts]") ?? null).not.toBeNull(), SLOW);
    const c = card("acme")!;
    expect(c.querySelector("[data-directory-field]")?.textContent).toBe("Most often Engineering & IT");
    expect(c.querySelector("[data-directory-country]")?.textContent).toBe("Mostly in United States, also United Kingdom, Germany");
    expect(c.querySelector("[data-directory-modes] p")?.textContent).toBe("3 remote2 hybrid1 on-site4 not stated");
    expect(c.querySelector("[data-directory-pay]")?.textContent).toBe("Pay stated on 6 of 10");
    expect(c.querySelector("[data-directory-basis]")?.textContent).toBe("Of its 10 newest dated open roles");
    expect(c.querySelector("[data-directory-open]")?.textContent).toBe("120 open roles");
    expect(c.querySelector("[data-directory-roles]")?.textContent).toBe("See open roles");
  });

  it("growth prints only for a board that grew, with both counts and dates", async () => {
    mount();
    await waitFor(() => expect(card("acme")?.querySelector("[data-directory-growth]") ?? null).not.toBeNull(), SLOW);
    expect(card("acme")!.querySelector("[data-directory-growth]")?.textContent).toBe("Up 25% in our daily count of its roles: 80 on 20 Dec 2026, 100 on 27 Dec 2026.");
    expect(within(card("acme")!).getByText("Growing")).toBeTruthy();
    expect(card("quiet")!.querySelector("[data-directory-growth]")).toBeNull();
    expect(within(card("quiet")!).queryByText("Growing")).toBeNull();
  });

  it("a board with nothing read shows no share and no zero", async () => {
    mount();
    await waitFor(() => expect(card("acme")?.querySelector("[data-directory-facts]") ?? null).not.toBeNull(), SLOW);
    const q = card("quiet")!;
    expect(q.querySelector("[data-directory-facts]")).toBeNull();
    expect(q.querySelector("[data-directory-facts-loading]")).toBeNull();
    expect(q.textContent).not.toMatch(/\b0\b/);
    expect(q.textContent).toContain("40 open roles");
  });

  it("a group sums its boards' facts and carries the staffing flag any board carries", async () => {
    mount();
    await waitFor(() => expect(card("pwc-us")?.querySelector("[data-directory-pay]") ?? null).not.toBeNull(), SLOW);
    const p = card("pwc-us")!;
    expect(p.querySelector("[data-directory-pay]")?.textContent).toBe("Pay stated on 2 of 6");
    expect(within(p).getByText("Staffing agency")).toBeTruthy();
    // Growth is per board, never summed across a group.
    expect(p.querySelector("[data-directory-growth]")).toBeNull();
  });
});

describe("links carry the right scope", () => {
  it("the roles link serves the group the figure counted; the name opens the company page", async () => {
    mount();
    await waitFor(() => expect(card("pwc-us") ?? null).not.toBeNull(), SLOW);
    expect(card("pwc-us")!.querySelector("[data-directory-roles]")?.getAttribute("href")).toBe("/jobs?company=pwc-us%2Cpwc-uk");
    expect(card("acme")!.querySelector("[data-directory-roles]")?.getAttribute("href")).toBe("/jobs?company=acme");
    const profile = card("acme")!.querySelector("[data-directory-profile]")!;
    expect(profile.getAttribute("href")).toBe("/jobs/company/acme");
    expect(profile.textContent).toBe("Acme");
  });
});

describe("filters", () => {
  it("'Have remote roles' keeps only boards whose newest roles include one", async () => {
    mount();
    await waitFor(() => expect(screen.queryByLabelText("Have remote roles")).not.toBeNull(), SLOW);
    fireEvent.click(screen.getByLabelText("Have remote roles"));
    await waitFor(() => expect(card("quiet")).toBeNull(), SLOW);
    expect(card("acme")).not.toBeNull();
    expect(card("pwc-us")).toBeNull();
    expect(document.querySelector("[data-directory-status]")?.textContent).toBe("1 of the 3 companies read so far match.");
  });

  it("the name search finds a company by name", async () => {
    mount();
    await waitFor(() => expect(card("pwc-us") ?? null).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "pwc" } });
    await waitFor(() => expect(card("acme")).toBeNull(), SLOW);
    expect(card("pwc-us")).not.toBeNull();
  });

  it("a field asks the server for the boards hiring most in it, and the card counts that field", async () => {
    mount();
    await waitFor(() => expect(screen.queryByLabelText("Field")).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Field"), { target: { value: "sales" } });
    await waitFor(() => expect(card("sellco") ?? null).not.toBeNull(), SLOW);
    expect(rpc).toHaveBeenCalledWith("get_company_directory_facts", { p_tokens: null, p_category: "sales", p_open_for: null });
    const s = card("sellco")!;
    expect(s.querySelector("[data-directory-roles]")?.textContent).toBe("12 open roles in Sales & Partnerships");
    expect(s.querySelector("[data-directory-roles]")?.getAttribute("href")).toBe("/jobs?company=sellco&category=sales");
    expect(screen.getByRole("heading", { level: 2, name: "Boards hiring most in Sales & Partnerships" })).toBeTruthy();
  });
});

describe("a facts reader that fails", () => {
  it("hides the controls that need it, keeps the list, tells the owner's analytics and not the visitor", async () => {
    mount({ facts: "fail" });
    await waitFor(() => expect(tracked).toHaveBeenCalledWith(expect.objectContaining({ testName: "job_board", variant: "directory_facts_missing", eventType: "view" })), SLOW);
    expect(document.body.textContent).not.toMatch(/couldn.t load|Try again/);
    expect(screen.queryByLabelText("Field")).toBeNull();
    expect(screen.queryByLabelText("Have remote roles")).toBeNull();
    expect(card("acme")!.querySelector("[data-directory-facts]")).toBeNull();
    expect(card("acme")!.querySelector("[data-directory-facts-loading]")).toBeNull();
    expect(card("acme")!.textContent).toContain("120 open roles");
  });
});

describe("at a glance", () => {
  it("says nothing over two boards: '1 of 2' is not a finding", async () => {
    mount();
    await waitFor(() => expect(card("acme")!.querySelector("[data-directory-facts]")).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-glance]")).toBeNull();
  });
});

describe("the roles link names its company", () => {
  it("every 'See N open roles' link has an accessible name with the company in it", async () => {
    mount();
    await waitFor(() => expect(card("pwc-us") ?? null).not.toBeNull(), SLOW);
    expect(card("acme")!.querySelector("[data-directory-roles]")?.getAttribute("aria-label")).toBe("See 120 open roles at Acme");
    expect(screen.getByRole("link", { name: "See 40 open roles at Quiet Co" })).toBeTruthy();
    const names = Array.from(document.querySelectorAll("[data-directory-roles]")).map((a) => a.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("a reader that is not deployed is asked once a session", () => {
  it("typing does not ask it again", async () => {
    mount({ facts: "fail" });
    await waitFor(() => expect(rpc.mock.calls.some((c) => c[0] === "get_company_directory_facts")).toBe(true), SLOW);
    await new Promise((r) => setTimeout(r, 50));
    const asked = () => rpc.mock.calls.filter((c) => c[0] === "get_company_directory_facts").length;
    const before = asked();
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "p" } });
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(asked()).toBe(before);
  });
});

describe("the early-career controls (round 8)", () => {
  const toggle = () => screen.queryByText("Have early-career roles");
  it("a reader without the count offers no early-career filter or sort, in the list or in field mode", async () => {
    mount();
    await waitFor(() => expect(screen.queryByLabelText("Field")).not.toBeNull(), SLOW);
    expect(toggle()).toBeNull();
    expect(document.querySelector('option[value="entry"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("Field"), { target: { value: "sales" } });
    await waitFor(() => expect(card("sellco") ?? null).not.toBeNull(), SLOW);
    expect(toggle()).toBeNull();
    expect(document.querySelector('option[value="entry"]')).toBeNull();
  });

  it("a reader with it offers both, and the filter keeps the boards that have early-career roles", async () => {
    mount({ entry: true });
    await waitFor(() => expect(toggle()).not.toBeNull(), SLOW);
    expect(document.querySelector('option[value="entry"]')).not.toBeNull();
    expect(card("acme")?.querySelector('[data-tile-line="entry"] button')?.textContent).toBe("Early-career: 2 of its 10 newest roles");
    fireEvent.click(toggle()!);
    await waitFor(() => expect(card("quiet")).toBeNull(), SLOW);
    expect(card("acme")).not.toBeNull();
  });
});

describe("field mode", () => {
  it("a field read that fails says so in its own words, with Try again", async () => {
    mount({ field: "fail" });
    await waitFor(() => expect(screen.queryByLabelText("Field")).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Field"), { target: { value: "sales" } });
    await waitFor(() => expect(document.querySelector("[data-directory-field-failed]")).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-field-failed]")!.textContent).toContain("The boards hiring most in this field couldn't load.");
    expect(document.querySelector("[data-directory-empty]")).toBeNull();
  });

  it("Clear filters also leaves the field", async () => {
    mount();
    await waitFor(() => expect(screen.queryByLabelText("Field")).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Field"), { target: { value: "sales" } });
    await waitFor(() => expect(card("sellco") ?? null).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "zzz" } });
    await waitFor(() => expect(document.querySelector("[data-directory-clear]")).not.toBeNull(), SLOW);
    fireEvent.click(document.querySelector("[data-directory-clear]")!);
    await waitFor(() => expect(card("acme") ?? null).not.toBeNull(), SLOW);
    expect((screen.getByLabelText("Field") as HTMLSelectElement).value).toBe("");
  });

  it("a search with no company match offers the whole board", async () => {
    mount();
    await waitFor(() => expect(card("acme") ?? null).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "nurse" } });
    await waitFor(() => expect(document.querySelector("[data-directory-search-all]")).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-search-all]")!.getAttribute("href")).toBe("/jobs?q=nurse");
    expect(document.querySelector("[data-directory-search-all]")!.textContent).toBe("Search all jobs for “nurse”");
  });
});
