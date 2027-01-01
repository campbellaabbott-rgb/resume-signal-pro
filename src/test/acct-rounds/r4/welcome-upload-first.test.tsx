/**
 * ACCT ROUND 4: THE FIRST VISIT (X2, X3, X12, and r3 leftovers #8/#9/#10).
 *
 *  - X2: the welcome card's main button is the file upload; a file read long
 *    enough to match on is used at once (no second confirm step); after any
 *    welcome save the card goes and focus lands on Jobs for you's heading;
 *    one 100-character minimum with a hint saying why the paste button waits.
 *  - X3: every field on the account's screens is 16px on a touch screen.
 *  - X12: saved-search news and closed-job replacements sit below Jobs for you.
 *  - r3 #8/#9: the two copy buttons work without the Clipboard API.
 *  - r3 #10: the sign-in loading paint is the skeleton of the view the link opens.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";
import accountEn from "../../../i18n/shards/account/en.json";

type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  parsed: null as unknown,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, {
    error: (m: string) => { world.toasts.error.push(m); },
    success: (m: string) => { world.toasts.success.push(m); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: Op = "select";
    let written: Row | null = null;
    let limit = Infinity; let from = 0; let to = Infinity; let count = false;
    const refused = () => world.fail.find((f) => f.table === table && f.op === op);
    const rows = () => [...(world.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
    const run = () => {
      const f = refused();
      if (f) return { data: null, error: { code: f.code ?? "42501", message: "refused" }, count: null };
      if (op !== "select") return { data: written ? [written] : [], error: null };
      world.reads.push({ table });
      const all = rows();
      return { data: all.slice(from, Math.min(to + 1, from + limit)), error: null, count: count ? all.length : null };
    };
    const impl: Record<string, (...a: unknown[]) => unknown> = {
      select: (_c?: unknown, o?: unknown) => { if ((o as { count?: string } | undefined)?.count) count = true; return chain; },
      eq: (c, v) => { filters.push((r) => !((c as string) in r) || r[c as string] === v); return chain; },
      neq: (c, v) => { filters.push((r) => r[c as string] !== v); return chain; },
      limit: (n) => { limit = n as number; return chain; },
      range: (a, b) => { from = a as number; to = b as number; return chain; },
      update: () => { op = "update"; written = { id: "x" }; return chain; },
      insert: (r) => { op = "insert"; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: () => { op = "upsert"; written = {}; return chain; },
      delete: () => { op = "delete"; written = { id: "x" }; return chain; },
      maybeSingle: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
      single: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
    };
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_t, p) => {
        if (p === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad);
        if (typeof p === "string" && p in impl) return impl[p];
        return () => chain;
      },
    });
    return chain;
  };
  return {
    supabase: {
      from: (t: string) => query(t),
      rpc: async () => ({ data: null, error: null }),
      functions: {
        invoke: async (fn: string) => (fn === "get-account-data"
          ? { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null }
          : { data: null, error: null }),
      },
      auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});
const auth = vi.hoisted(() => ({
  session: { access_token: "jwt", user: { id: "u1" } } as { access_token: string; user: { id: string } },
  user: { id: "u1", email: "u@example.com", created_at: "2026-01-05T10:00:00Z" },
  loading: false,
  signOut: async () => undefined,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
vi.mock("@/components/account/SavedSearchesCard", () => ({ SavedSearchesCard: () => null }));
vi.mock("@/components/account/ApplyKitPanel", () => ({ ApplyKitPanel: () => null }));
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/ApplyProfilePanel", () => ({ ApplyProfilePanel: () => null }));
vi.mock("@/components/account/PendingQuestionsPanel", () => ({ PendingQuestionsPanel: () => null }));
vi.mock("@/components/account/ApplyQueuePanel", () => ({ ApplyQueuePanel: () => null }));
vi.mock("@/components/account/AccountNav", () => ({ AccountNav: () => null, SettingsJumps: () => null }));
vi.mock("@/components/account/InterviewsHub", () => ({ InterviewsHub: () => null }));
vi.mock("@/components/account/AgentBridgeCard", () => ({ AgentBridgeCard: () => null }));
vi.mock("@/components/account/AgentStatusBand", () => ({ AgentStatusBand: () => null }));
vi.mock("@/components/account/NotificationsPanel", () => ({ NotificationsPanel: () => null }));
vi.mock("@/components/account/CreditsAndPurchases", () => ({ CreditsAndPurchases: () => null }));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));
vi.mock("@/components/account/DataPrivacyCard", () => ({ DataPrivacyCard: () => null }));
vi.mock("@/components/account/ConnectedAIsCard", () => ({ AccountSettingsCards: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => (
    <section id="jobs-for-you" data-testid="jfy"><h2>Jobs for you</h2>{resumeText ? "matches" : "Add my résumé"}</section>
  ),
}));
vi.mock("@/lib/resilient-edge-function", () => ({
  resilientCallers: {
    parsePdf: vi.fn(async () => world.parsed),
    parseDocx: vi.fn(async () => world.parsed),
  },
}));


import Account from "../../../pages/Account";
import { EveryAccountView } from "../../helpers/account-views";
import { ResumeFileImport } from "@/components/account/ResumeFileImport";
import { CopyFallback, copyOrFallback } from "@/components/account/CopyFallback";

vi.setConfig(MOUNT_TEST_BUDGET);

const av = accountEn.accountView as Record<string, string>;
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async () => {
  const view = render(<EveryAccountView end="today"><Account /></EveryAccountView>);
  await settle();
  return view;
};
const root = resolve(__dirname, "../../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const RESUME = "Jordan Lee, Austin TX. Warehouse shift lead at Acme Logistics 2019 to 2025: ran a crew of 12, forklift certified, inventory counts, shipping and receiving, safety audits.";
const pdf = () => new File(["%PDF-1.4"], "cv.pdf", { type: "application/pdf" });
/** The welcome card's own file input when the page is mounted (the Résumé view has its own). */
const pick = (file: File) => {
  const card = screen.queryByTestId("welcome-resume");
  fireEvent.change((card ? within(card) : screen).getByTestId("resume-file-input"), { target: { files: [file] } });
};

beforeEach(() => {
  world.db = { user_scans: [], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] };
  world.parsed = { data: { success: true, text: RESUME }, error: null };
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.loading = false;
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

describe("X2: the welcome card leads with the upload", () => {
  it("the upload is the filled main button, and the paste button is the second way", async () => {
    await mount();
    const up = within(screen.getByTestId("welcome-resume")).getByTestId("resume-file-button");
    expect(up).toHaveTextContent(av.welcomeUpload);
    expect(up.className).toMatch(/(^|\s)bg-primary(\s|$)/);
    expect(screen.getByTestId("welcome-show-jobs").className).not.toMatch(/(^|\s)bg-primary(\s|$)/);
    expect(up.compareDocumentPosition(screen.getByTestId("welcome-show-jobs")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a chosen file is used at once: no confirm step, the card goes, and focus lands on Jobs for you", async () => {
    await mount();
    pick(pdf());
    await settle();
    expect(screen.queryByTestId("resume-file-confirm"), "a second confirm step stood between the file and the jobs").toBeNull();
    expect(world.toasts.success).toHaveLength(1);
    expect(screen.queryByTestId("welcome-resume")).toBeNull();
    expect(screen.getByTestId("jfy")).toHaveTextContent("matches");
    expect(document.activeElement).toBe(screen.getByTestId("jfy").querySelector("h2"));
  });

  it("the paste path lands on Jobs for you too", async () => {
    await mount();
    fireEvent.change(screen.getByLabelText(av.welcomeResumeLabel), { target: { value: RESUME } });
    fireEvent.click(screen.getByTestId("welcome-show-jobs"));
    await settle();
    expect(screen.queryByTestId("welcome-resume")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("jfy").querySelector("h2"));
  });

  it("one 100-character minimum, and a hint says why the button waits", async () => {
    await mount();
    const box = screen.getByLabelText(av.welcomeResumeLabel);
    expect(screen.queryByTestId("welcome-short-hint")).toBeNull();
    fireEvent.change(box, { target: { value: "x".repeat(90) } });
    expect(screen.getByTestId("welcome-show-jobs"), "90 characters saved but Jobs for you reads nothing under 100").toBeDisabled();
    const hint = screen.getByTestId("welcome-short-hint");
    expect(hint).toHaveTextContent("90 of 100 characters");
    expect(box.getAttribute("aria-describedby")).toContain("welcome-resume-short");
    fireEvent.change(box, { target: { value: "x".repeat(100) } });
    expect(screen.getByTestId("welcome-show-jobs")).toBeEnabled();
    expect(screen.queryByTestId("welcome-short-hint")).toBeNull();
  });

  it("a file too short to match on opens the check box instead of saving", async () => {
    world.parsed = { data: { success: true, text: "Jordan Lee" }, error: null };
    await mount();
    pick(pdf());
    await settle();
    expect(world.toasts.error.some((m) => /too short/.test(m))).toBe(true);
    expect(within(screen.getByTestId("welcome-resume")).getByTestId("resume-file-confirm")).toBeInTheDocument();
  });

  it("a refused save keeps what was read on screen to try again", async () => {
    world.fail = [{ table: "user_profiles", op: "upsert" }];
    await mount();
    pick(pdf());
    await settle();
    const card = within(screen.getByTestId("welcome-resume"));
    expect(card.getByTestId("resume-file-confirm")).toBeInTheDocument();
    expect((card.getByLabelText(av.fileCheckLabel) as HTMLTextAreaElement).value).toBe(RESUME);
  });

  it("the Résumé view's uploader still shows the text for a check before use", async () => {
    const onUse = vi.fn();
    render(<ResumeFileImport onUse={onUse} />);
    pick(pdf());
    await screen.findByTestId("resume-file-confirm");
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe("X3: every field is 16px on a touch screen", () => {
  const files = [
    "src/pages/Account.tsx",
    ...readdirSync(resolve(root, "src/components/account")).filter((f) => f.endsWith(".tsx")).map((f) => `src/components/account/${f}`),
    ...readdirSync(resolve(root, "src/components/account-tools")).filter((f) => f.endsWith(".tsx")).map((f) => `src/components/account-tools/${f}`),
  ];
  it.each(files)("%s", (file) => {
    const s = read(file);
    const small: string[] = [];
    for (const m of s.matchAll(/<(input|textarea|select)\b/g)) {
      const at = m.index!;
      const line = s.slice(s.lastIndexOf("\n", at) + 1, at).trim();
      if (line.startsWith("*") || line.startsWith("//")) continue; // a comment naming a field
      const rest = s.slice(at + 1);
      const next = rest.search(/<(input|textarea|select|button|label|span|div|p|option|a)\b/);
      const tag = s.slice(at, next < 0 ? undefined : at + 1 + next);
      if (/type="(checkbox|file|radio|hidden)"/.test(tag)) continue;
      const cls = tag.match(/className=(\{`[^`]*`\}|"[^"]*"|\{(\w+)\})/);
      if (!cls) { small.push(`${file}:${s.slice(0, at).split("\n").length} has no className`); continue; }
      let text = cls[1];
      // A class held in a const (className={input} or `${field} …`): read the const.
      for (const name of [cls[2], ...[...text.matchAll(/\$\{(\w+)\}/g)].map((x) => x[1])].filter(Boolean)) {
        const def = s.match(new RegExp(`const ${name} = "([^"]*)"`));
        if (def) text += ` ${def[1]}`;
      }
      if (!/(^|[\s"`])(coarse:text-base|text-base)\b/.test(text)) small.push(`${file}:${s.slice(0, at).split("\n").length}`);
    }
    expect(small, "an iPhone zooms the page into a field under 16px").toEqual([]);
  });
});

describe("X12: the cards that land late sit under Jobs for you", () => {
  it("SavedSearchNews and ClosedReplacementsPanel come after JobsForYouCard in Today", () => {
    const page = read("src/pages/Account.tsx");
    const today = page.slice(page.indexOf('<AccountView name="today"'), page.indexOf('<AccountView name="applications"'));
    const jfy = today.indexOf("<JobsForYouCard");
    expect(jfy).toBeGreaterThan(-1);
    expect(today.indexOf("<SavedSearchNews")).toBeGreaterThan(jfy);
    expect(today.indexOf("<ClosedReplacementsPanel")).toBeGreaterThan(jfy);
  });
});

describe("r3 #8/#9: copy works without the Clipboard API", () => {
  it("no copy button on the page calls navigator.clipboard directly", () => {
    expect(read("src/pages/Account.tsx")).not.toMatch(/navigator\.clipboard/);
  });

  it("with no Clipboard API the copy answers false and says so, without throwing", async () => {
    const before = (navigator as { clipboard?: unknown }).clipboard;
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    try {
      await expect(copyOrFallback("draft", "ok", "Couldn't copy")).resolves.toBe(false);
      expect(world.toasts.error).toEqual(["Couldn't copy"]);
    } finally {
      Object.defineProperty(navigator, "clipboard", { value: before, configurable: true });
    }
  });

  it("the fallback shows the text, selected, ready for the device's copy", () => {
    render(<CopyFallback text="Dear Ana, following up…" onClose={() => undefined} />);
    const box = screen.getByLabelText(av.copyFallbackLabel) as HTMLTextAreaElement;
    expect(box.value).toBe("Dear Ana, following up…");
    expect(document.activeElement).toBe(box);
    expect(box.selectionStart).toBe(0);
    expect(box.selectionEnd).toBe(box.value.length);
  });
});

describe("r3 #10: the sign-in paint matches the view the link opens", () => {
  it.each([
    ["/account?view=settings", "settings"],
    ["/account#pipeline", "applications"],
    ["/account?view=resume", "resume"],
  ])("%s paints the %s skeleton, not Today's", async (at, view) => {
    auth.loading = true;
    render(<MemoryRouter initialEntries={[at]}><Account /></MemoryRouter>);
    await settle();
    const opening = document.querySelector("[data-account-opening]")!.parentElement!;
    expect(opening.querySelector(`[data-view-skeleton="${view}"]`)).not.toBeNull();
    expect(opening.querySelector("[data-today-skeleton]")).toBeNull();
  });

  it("/account still paints Today's", async () => {
    auth.loading = true;
    render(<MemoryRouter initialEntries={["/account"]}><Account /></MemoryRouter>);
    await settle();
    expect(document.querySelector("[data-today-skeleton]")).not.toBeNull();
  });
});
