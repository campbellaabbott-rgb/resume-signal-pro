/**
 * A SAVED SEARCH KEEPS THE LANGUAGE ITS OWNER READS THE SITE IN (S13-102, the
 * digest's half; found by the review of audit-rest).
 *
 * The digest is written in user_job_searches.locale. The first build filled
 * that column from the browser's first Accept-Language preference, so someone
 * who chose English on a German browser would have got a German digest, and
 * someone who chose Spanish on an English browser an English one. The site's
 * language is what they read, and the page knows it: every write the owner's
 * page makes to a saved search now carries it.
 *
 * The page publishes ahead of the migration. A database with no such column
 * refuses the write, so each writer goes again without the language: nothing
 * about saving a search, or turning its mail on, can fail on the rollout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { languages } from "@/i18n/languages";
import { digestLocaleOf, writeWithDigestLocale } from "@/lib/saved-search-locale";
import { codeOf } from "./helpers/strip-comments";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

type Call = { table: string; op: string; row: Record<string, unknown> };
const h = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; op: string; row: Record<string, unknown> }>,
  rows: [] as Array<Record<string, unknown>>,
  /** What a write answers, by the row it carries. */
  refuse: null as null | ((row: Record<string, unknown>, op: string) => { code?: string; message: string } | null),
  invoke: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    from: (table: string) => stubTable(table),
    rpc: async () => ({ data: [] }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1", email: "seeker@example.com" }, session: { user: { id: "user-1", email: "seeker@example.com" }, access_token: "t" } }),
}));
vi.mock("@/hooks/use-toast", () => ({ toast: (...a: unknown[]) => h.toast(...a), useToast: () => ({ toast: h.toast, toasts: [] }) }));
vi.mock("@/lib/invoke-job-board", async (original) => ({
  ...(await original<typeof import("@/lib/invoke-job-board")>()),
  invokeJobBoard: (o: unknown) => h.invoke("job-board", o),
}));

function stubTable(table: string) {
  let current: Call | null = null;
  const th: Record<string, unknown> = {};
  const result = () => {
    if (current) {
      const error = table === "user_job_searches" && h.refuse ? h.refuse(current.row, current.op) : null;
      return { data: error ? null : [], error };
    }
    return { data: table === "user_job_searches" ? h.rows : [], error: null };
  };
  for (const op of ["insert", "update", "upsert", "delete"]) {
    th[op] = (row: Record<string, unknown>) => { current = { table, op, row: row ?? {} }; h.calls.push(current); return th; };
  }
  for (const k of ["select", "order", "not", "in", "is", "gte", "lte", "eq"]) th[k] = () => th;
  th.limit = async () => ({ data: table === "user_job_searches" ? h.rows : [], error: null });
  th.maybeSingle = async () => ({ data: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve(result()).then(ok, bad);
  return th;
}

import { SavedSearchesCard } from "@/components/account/SavedSearchesCard";
import { NotificationsPanel } from "@/components/account/NotificationsPanel";
import { SavedSearchPills } from "@/components/jobs/SavedSearchPills";
import Jobs from "../pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

const writes = () => h.calls.filter((c) => c.table === "user_job_searches");
/** PostgREST's answer for a body naming a column its schema does not have. */
const NO_COLUMN = { code: "PGRST204", message: "Could not find the 'locale' column of 'user_job_searches' in the schema cache" };
const refuseTheLanguage = (row: Record<string, unknown>) => ("locale" in row ? NO_COLUMN : null);
/** The older rollout gap the board's alert and watch already go around. */
const NO_CADENCE = { code: "PGRST204", message: "Could not find the 'digest_cadence' column" };
const row = (extra: Record<string, unknown> = {}) => ({
  id: "s1", name: "Nurse", params: { q: "nurse" }, last_seen_at: "2026-10-30T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly", ...extra,
});

beforeEach(() => {
  h.calls.length = 0;
  h.rows = [row()];
  h.refuse = null;
  h.toast.mockReset();
  h.invoke.mockReset().mockResolvedValue({ data: { total: 0 } });
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

describe("the language a write carries", () => {
  const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
  const SQL = readFileSync(resolve(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.startsWith("20261103240000_"))!), "utf8");
  const ALLOWED = [...(/CHECK \(locale IS NULL OR locale IN \(([^)]+)\)\)/.exec(SQL)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);

  it("is one the column accepts, for every language the picker offers", () => {
    expect(ALLOWED.length).toBe(9);
    for (const { code } of languages) expect(ALLOWED, code).toContain(digestLocaleOf(code));
    expect(digestLocaleOf("fr-CA")).toBe("fr");
    expect(digestLocaleOf("en-GB")).toBe("en-GB");
    expect(digestLocaleOf("en-US")).toBe("en");
    expect(digestLocaleOf("pt-BR")).toBe("pt");
  });

  it("is nothing for a language the site does not carry, so the write cannot break the column's check", () => {
    for (const v of ["ja", "cimode", "", null, undefined]) expect(digestLocaleOf(v)).toBeNull();
  });

  it("goes again without the language when the database refuses it, and only then", async () => {
    const seen: Array<Record<string, string>> = [];
    const noColumn = await writeWithDigestLocale("fr", async (l) => { seen.push(l); return { error: "locale" in l ? NO_COLUMN : null }; });
    expect(seen).toEqual([{ locale: "fr" }, {}]);
    expect(noColumn.error).toBeNull();

    seen.length = 0;
    await writeWithDigestLocale("fr", async (l) => { seen.push(l); return { error: "locale" in l ? { code: "23514", message: 'new row for relation "user_job_searches" violates check constraint "user_job_searches_locale_known"' } : null }; });
    expect(seen, "a refused language is never the reason a save fails").toEqual([{ locale: "fr" }, {}]);

    seen.length = 0;
    const dup = await writeWithDigestLocale("fr", async (l) => { seen.push(l); return { error: { code: "23505", message: 'duplicate key value violates unique constraint "user_job_searches_user_id_name_key"' } }; });
    expect(seen, "any other refusal is the caller's to read").toEqual([{ locale: "fr" }]);
    expect(dup.error?.code).toBe("23505");
  });

  it("sends nothing when the language is not one we carry", async () => {
    const seen: Array<Record<string, string>> = [];
    await writeWithDigestLocale("ja", async (l) => { seen.push(l); return { error: null }; });
    expect(seen).toEqual([{}]);
  });
});

describe("the account's saved-searches card", () => {
  it("turning a digest on names the language the page is read in", async () => {
    await i18n.changeLanguage("es");
    render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    const bell = await waitFor(() => { const b = document.querySelector<HTMLButtonElement>("button[aria-pressed]"); expect(b).toBeTruthy(); return b!; }, SLOW);
    fireEvent.click(bell);
    await waitFor(() => expect(writes().some((c) => c.row.digest_opt_in === true)).toBe(true), SLOW);
    expect(writes().find((c) => c.row.digest_opt_in === true)!.row.locale).toBe("es");
  });

  it("with no such column yet it goes again without it, and the bell stays on", async () => {
    h.refuse = refuseTheLanguage;
    render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    const bell = await screen.findByRole("button", { name: "Weekly email for Nurse", pressed: false }, SLOW);
    fireEvent.click(bell);
    await waitFor(() => expect(writes().filter((c) => c.row.digest_opt_in === true).length).toBe(2), SLOW);
    const [first, second] = writes().filter((c) => c.row.digest_opt_in === true);
    expect(first.row.locale).toBe("en");
    expect("locale" in second.row).toBe(false);
    expect(await screen.findByRole("button", { name: "Weekly email for Nurse", pressed: true }, SLOW)).toBeTruthy();
  });

  const fitWrites = () => writes().filter((c) => "fit_threshold" in c.row);
  const openWrites = () => writes().filter((c) => "last_seen_at" in c.row);
  /** The fit bar shows only on a row whose mail is on. */
  const moveTheFitBar = async () => {
    h.rows = [row({ digest_opt_in: true })];
    render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    // The fit bar is the select with the fit values; the rhythm select sits beside it (RC-S13-083).
    const fitBar = (await screen.findAllByRole("combobox", {}, SLOW)).find((el) => el.querySelector('option[value="20"]'));
    fireEvent.change(fitBar!, { target: { value: "20" } });
  };
  const openTheSearch = async () => {
    render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    // The page may already read Dutch here (the language is changed first), so
    // the open button is found by its row and the search's name, not its English label.
    const open = await waitFor(() => {
      const b = document.querySelector<HTMLElement>('[data-notif-search="s1"] button');
      expect(b?.textContent).toContain("Nurse");
      return b!;
    }, SLOW);
    fireEvent.click(open);
  };

  it("moving the fit bar names the language the page is read in", async () => {
    await i18n.changeLanguage("fr");
    await moveTheFitBar();
    await waitFor(() => expect(fitWrites().length).toBe(1), SLOW);
    expect(fitWrites()[0].row).toEqual({ fit_threshold: 20, locale: "fr" });
  });

  it("with no such column yet the fit bar goes again without it", async () => {
    h.refuse = refuseTheLanguage;
    await moveTheFitBar();
    await waitFor(() => expect(fitWrites().length).toBe(2), SLOW);
    expect(fitWrites().map((c) => c.row)).toEqual([{ fit_threshold: 20, locale: "en" }, { fit_threshold: 20 }]);
  });

  it("opening a search takes the language its owner reads the site in", async () => {
    await i18n.changeLanguage("nl");
    await openTheSearch();
    await waitFor(() => expect(openWrites().length).toBe(1), SLOW);
    expect(openWrites()[0].row.locale).toBe("nl");
  });

  it("with no such column yet opening a search goes again without it", async () => {
    h.refuse = refuseTheLanguage;
    await openTheSearch();
    await waitFor(() => expect(openWrites().length).toBe(2), SLOW);
    const [first, second] = openWrites();
    expect(first.row.locale).toBe("en");
    expect("locale" in second.row).toBe(false);
  });
});

describe("the notifications panel", () => {
  it("its switch names the language the page is read in", async () => {
    await i18n.changeLanguage("de");
    render(<MemoryRouter><NotificationsPanel /></MemoryRouter>);
    const toggle = await waitFor(() => { const b = document.querySelector<HTMLElement>("#emails [aria-pressed]"); expect(b).toBeTruthy(); return b!; }, SLOW);
    fireEvent.click(toggle);
    await waitFor(() => expect(writes().some((c) => c.row.digest_opt_in === true)).toBe(true), SLOW);
    expect(writes().find((c) => c.row.digest_opt_in === true)!.row.locale).toBe("de");
  });
});

describe("opening a saved search", () => {
  it("an existing row takes the language its owner reads the site in at the next open", async () => {
    await i18n.changeLanguage("nl");
    h.rows = [row({ digest_opt_in: true })];
    render(<MemoryRouter><SavedSearchPills /></MemoryRouter>);
    const pill = await screen.findByRole("button", { name: /Nurse/ }, SLOW);
    fireEvent.click(pill);
    await waitFor(() => expect(writes().some((c) => "last_seen_at" in c.row)).toBe(true), SLOW);
    expect(writes().find((c) => "last_seen_at" in c.row)!.row.locale).toBe("nl");
  });
});

describe("the board's own saves", () => {
  const EMPTY = { jobs: [], total: 0, totalAllCompanies: 500000, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false };
  const mount = (path: string) => {
    window.history.replaceState({}, "", path);
    h.invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
      const b = o?.body ?? {};
      if (fn === "job-board" && (b.action === "list" || b.action === undefined)) return b.countOnly ? { data: { total: 0 } } : { data: EMPTY };
      return { data: {} };
    });
    return render(<MemoryRouter><Jobs /></MemoryRouter>);
  };
  const titles = () => h.toast.mock.calls.map((c) => String((c[0] as { title?: unknown }).title ?? ""));

  it("an alert saved on a French page is mailed in French, whatever the browser prefers", async () => {
    await i18n.changeLanguage("fr");
    mount("/jobs?q=underwater%20basket%20weaving");
    const cta = await waitFor(() => { const b = [...document.querySelectorAll("button")].find((x) => /alert/i.test(x.textContent ?? "") || /alerte/i.test(x.textContent ?? "")); expect(b).toBeTruthy(); return b!; }, SLOW);
    fireEvent.click(cta);
    await waitFor(() => expect(writes().some((c) => c.op === "insert")).toBe(true), SLOW);
    expect(writes().find((c) => c.op === "insert")!.row).toMatchObject({ digest_opt_in: true, locale: "fr" });
  });

  it("with no such column yet the save goes again without it and says it saved", async () => {
    h.refuse = refuseTheLanguage;
    mount("/jobs?q=underwater%20basket%20weaving");
    fireEvent.click(await screen.findByRole("button", { name: /Save this search/ }, SLOW));
    await waitFor(() => expect(writes().filter((c) => c.op === "insert").length).toBe(2), SLOW);
    const [first, second] = writes().filter((c) => c.op === "insert");
    expect(first.row.locale).toBe("en");
    expect("locale" in second.row).toBe(false);
    await waitFor(() => expect(h.toast).toHaveBeenCalled(), SLOW);
    expect(titles()).not.toContain("Couldn't save — try again.");
  });

  it("an alert with neither new column yet still saves, the digest on", async () => {
    h.refuse = (r) => ("locale" in r ? NO_COLUMN : "digest_cadence" in r ? NO_CADENCE : null);
    mount("/jobs?q=underwater%20basket%20weaving");
    fireEvent.click(await screen.findByRole("button", { name: /Alert me when this exists/ }, SLOW));
    await waitFor(() => expect(writes().some((c) => c.op === "insert" && !("locale" in c.row) && !("digest_cadence" in c.row))).toBe(true), SLOW);
    expect(writes().at(-1)!.row).toMatchObject({ digest_opt_in: true });
    await waitFor(() => expect(h.toast).toHaveBeenCalled(), SLOW);
    expect(titles()).not.toContain("Couldn't save — try again.");
  });

  it("an alert on a search already saved turns it on in the page's language", async () => {
    await i18n.changeLanguage("de");
    h.refuse = (_r, op) => (op === "insert" ? { code: "23505", message: 'duplicate key value violates unique constraint "user_job_searches_user_id_name_key"' } : null);
    mount("/jobs?q=underwater%20basket%20weaving");
    const cta = await waitFor(() => { const b = [...document.querySelectorAll("button")].find((x) => /alert|benachrichtig/i.test(x.textContent ?? "")); expect(b).toBeTruthy(); return b!; }, SLOW);
    fireEvent.click(cta);
    await waitFor(() => expect(writes().some((c) => c.op === "update")).toBe(true), SLOW);
    expect(writes().find((c) => c.op === "update")!.row).toMatchObject({ digest_opt_in: true, locale: "de" });
  });

  const inserts = () => writes().filter((c) => c.op === "insert");
  const updates = () => writes().filter((c) => c.op === "update");
  const pressTheGermanAlert = async () => {
    await i18n.changeLanguage("de");
    mount("/jobs?q=underwater%20basket%20weaving");
    const cta = await waitFor(() => { const b = [...document.querySelectorAll("button")].find((x) => /alert|benachrichtig/i.test(x.textContent ?? "")); expect(b).toBeTruthy(); return b!; }, SLOW);
    fireEvent.click(cta);
  };

  it("an alert with no cadence column yet goes again and keeps the language", async () => {
    h.refuse = (r) => ("digest_cadence" in r ? NO_CADENCE : null);
    await pressTheGermanAlert();
    await waitFor(() => expect(inserts().length).toBe(2), SLOW);
    const [first, second] = inserts();
    expect(first.row).toMatchObject({ digest_cadence: "daily", locale: "de" });
    expect(second.row).toMatchObject({ digest_opt_in: true, locale: "de" });
    expect("digest_cadence" in second.row).toBe(false);
  });

  it("an alert on a search already saved, with no cadence column yet, goes again and keeps the language", async () => {
    h.refuse = (r, op) => (op === "insert" ? { code: "23505", message: 'duplicate key value violates unique constraint "user_job_searches_user_id_name_key"' } : "digest_cadence" in r ? NO_CADENCE : null);
    await pressTheGermanAlert();
    await waitFor(() => expect(updates().length).toBe(2), SLOW);
    expect(updates().map((c) => c.row)).toEqual([
      { digest_opt_in: true, digest_cadence: "daily", locale: "de" },
      { digest_opt_in: true, locale: "de" },
    ]);
  });

  // WATCHING AN EMPLOYER: the Watch button on the employer's own page saves a
  // search on that board with its mail already on, so the language has to ride
  // on the insert; no later write is sure to bring it.
  const ROLE = {
    id: "workday:acme:1", source: "workday", token: "acme", company: "Acme", title: "Store Manager", location: "Austin, TX, USA", country: "US",
    salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
    workMode: "onsite", employmentType: "full_time", experienceBand: "mid", minYears: 3, category: "operations", department: null, agency: false,
    postedAt: "2026-10-30T00:00:00Z", lastSeen: "2026-10-30T00:00:00Z", recheckedAt: "2026-10-30T00:00:00Z", applyUrl: "https://x/1", remote: false,
  };
  const mountEmployer = () => {
    const path = "/jobs/company/acme";
    window.history.replaceState({}, "", path);
    h.invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
      const b = o?.body ?? {};
      if (fn === "job-board" && (b.action === "list" || b.action === undefined)) {
        return b.countOnly
          ? { data: { total: 1 } }
          : { data: { ...EMPTY, jobs: [ROLE], total: 1, totalAllCompanies: 1, companies: [{ token: "acme", name: "Acme", open: 1 }], companiesCount: 1, unknownCompanies: [] } };
      }
      return { data: {} };
    });
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/jobs/company/:companyToken" element={<Jobs />} /></Routes>
      </MemoryRouter>,
    );
  };
  const pressWatch = async (name: RegExp) => { fireEvent.click(await screen.findByRole("button", { name }, SLOW)); };

  it("a watch pressed on a German page is mailed in German", async () => {
    await i18n.changeLanguage("de");
    mountEmployer();
    await pressWatch(/Acme beobachten/);
    await waitFor(() => expect(inserts().length).toBe(1), SLOW);
    expect(inserts()[0].row).toMatchObject({ params: { company: "acme" }, digest_opt_in: true, digest_cadence: "daily", locale: "de" });
  });

  it("a watch with no cadence column yet goes again and keeps the language", async () => {
    await i18n.changeLanguage("de");
    h.refuse = (r) => ("digest_cadence" in r ? NO_CADENCE : null);
    mountEmployer();
    await pressWatch(/Acme beobachten/);
    await waitFor(() => expect(inserts().length).toBe(2), SLOW);
    const [first, second] = inserts();
    expect(first.row).toMatchObject({ digest_cadence: "daily", locale: "de" });
    expect(second.row).toMatchObject({ params: { company: "acme" }, digest_opt_in: true, locale: "de" });
    expect("digest_cadence" in second.row).toBe(false);
  });

  it("a watch with neither new column yet still saves, the digest on", async () => {
    h.refuse = (r) => ("locale" in r ? NO_COLUMN : "digest_cadence" in r ? NO_CADENCE : null);
    mountEmployer();
    await pressWatch(/Watch Acme/);
    await waitFor(() => expect(inserts().some((c) => !("locale" in c.row) && !("digest_cadence" in c.row))).toBe(true), SLOW);
    expect(inserts()[0].row.locale).toBe("en");
    expect(inserts().at(-1)!.row).toMatchObject({ params: { company: "acme" }, digest_opt_in: true });
    await waitFor(() => expect(h.toast).toHaveBeenCalled(), SLOW);
    expect(titles()).toContain("Watching Acme");
    expect(titles()).not.toContain("Couldn't save — try again.");
  });
});

describe("the board's other save", () => {
  it("Explore's slice goes through the same write", () => {
    const code = codeOf(readFileSync(resolve(__dirname, "../pages/Explore.tsx"), "utf8"));
    expect(code).toMatch(/writeWithDigestLocale\(i18n\.language, \(lang\) => searchesTable\(\)\.insert\(\{ user_id: user\.id, name, params, \.\.\.lang \}\)\)/);
    expect(code.match(/searchesTable\(\)\.insert/g)).toHaveLength(1);
  });
});
