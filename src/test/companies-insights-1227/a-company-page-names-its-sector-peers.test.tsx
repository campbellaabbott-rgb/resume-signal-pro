// @vitest-environment jsdom
/**
 * COMPANIES ROUND 18 (2027-01-01): SECTOR PEERS FOR WELL-KNOWN EMPLOYERS.
 *
 * WHAT WAS WRONG. Every company page's similar employers were the boards with
 * the most open roles in the page's largest field (get_similar_companies).
 * Live 2027-01-01 (anon GET, companies-1231/r18/probe/similar-anthropic.json):
 * Anthropic's list was Accenture, AECOM, Leidos, Bosch Group, Northrop
 * Grumman, BJAK, where a seeker expects OpenAI and the other AI companies.
 * And nothing on the page said what "similar" meant.
 *
 * NOW. A board on the directory's well-known list lists the other well-known
 * employers in its sector (the directory's own sector, no hand-typed peer
 * list), hiring now, those whose newest roles share the most fields with its
 * own first (get_company_directory_facts); each row says what that employer
 * hires for most; one line says what "similar" means; the list links the
 * sector on /companies. Any other page keeps the field list, with its own line.
 *
 * Fixtures: small, shaped like the live facts read of 2027-01-01
 * (companies-1231/r18/probe/facts-ai-sector.json).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@/i18n";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: vi.fn(), functions: { invoke: vi.fn() } } }));

import { SimilarCompaniesView, resetSectorPeers, useSimilarCompanies, type SimilarRow } from "@/components/jobs/SimilarCompanies";
import {
  SECTOR_ASK, SECTOR_PEERS_MAX, nameKey, rankSectorPeers, readSectorPeers, sectorCandidates, wellKnownOf,
} from "@/components/companies/sector-peers";
import { WELL_KNOWN, KNOWN_CATEGORIES, type WellKnownEntry } from "@/components/companies/well-known";
import { MOSTLY_SHARE, type DirectoryField } from "@/components/companies/directory-model";

const ROOT = resolve(__dirname, "../../..");
afterEach(() => cleanup());
beforeEach(() => { rpc.mockReset(); resetSectorPeers(); });

const entry = (name: string, token: string, category: WellKnownEntry["category"] = "ai"): WellKnownEntry => ({ name, category, tier: 1, tokens: [token] });
const LIST: WellKnownEntry[] = [
  entry("OpenAI", "openai"), entry("Anthropic", "anthropic"), entry("Databricks", "databricks"),
  entry("Harvey", "harvey"), entry("Replit", "replit"), entry("Zoox", "zoox"),
  entry("NVIDIA", "nvidia", "tech"), entry("Gone AI", "gone"),
];
type F = { fields: Array<{ field: DirectoryField; n: number }>; read: number; readAt: string | null };
const f = (read: number, fields: Array<[DirectoryField, number]>): F => ({ read, readAt: "2027-01-01T10:19:28Z", fields: fields.map(([field, n]) => ({ field, n })) });
const FACTS: Record<string, F> = {
  anthropic: f(213, [["engineering", 40], ["sales", 38], ["finance", 23]]),
  openai: f(207, [["engineering", 42], ["sales", 29], ["operations", 27]]),
  databricks: f(93, [["sales", 48], ["engineering", 22], ["marketing", 7]]),
  harvey: f(103, [["legal", 25], ["sales", 20], ["customer", 18]]),
  replit: f(6, [["sales", 3], ["marketing", 1]]),
  zoox: f(71, [["operations", 35], ["design", 2]]),
  gone: f(0, []),
  nvidia: f(300, [["engineering", 200]]),
};
const raw = (token: string) => {
  const x = FACTS[token];
  return { company_token: token, company: token, read_n: x.read, fields: x.fields.map((y) => ({ category: y.field, n: y.n })), read_at: x.readAt, top_category: x.fields[0]?.field ?? null, top_category_n: x.fields[0]?.n ?? null };
};

describe("who a well-known employer's page calls similar", () => {
  it("the other well-known employers in its sector, in the list's order; never itself, never another sector", () => {
    const own = wellKnownOf("anthropic", LIST)!;
    expect(own.name).toBe("Anthropic");
    expect(sectorCandidates(own, LIST).map((e) => e.name)).toEqual(["OpenAI", "Databricks", "Harvey", "Replit", "Zoox", "Gone AI"]);
  });

  it("a board matches only by its exact token; a board not on the list has no sector", () => {
    expect(wellKnownOf("Anthropic", LIST)).toBeNull();
    expect(wellKnownOf("initech", LIST)).toBeNull();
    expect(wellKnownOf("", LIST)).toBeNull();
  });

  it("another entry under the same printed name is the same employer, not a peer", () => {
    const list = [...LIST, entry("anthropic ", "anthropic-2")];
    expect(sectorCandidates(wellKnownOf("anthropic", list)!, list).map((e) => nameKey(e.name))).not.toContain("anthropic");
  });

  it("ranked by how much their newest roles' fields overlap the page's; no overlap keeps the list's order; nobody with no role read", () => {
    const own = wellKnownOf("anthropic", LIST)!;
    const peers = rankSectorPeers(FACTS.anthropic, sectorCandidates(own, LIST), (t) => FACTS[t]);
    // OpenAI shares engineering+sales (0.188+0.140), Databricks sales+engineering (0.178+0.188),
    // Harvey sales only (0.178), Zoox nothing; Replit's 6 roles are too few to rank; Gone AI reads none.
    expect(peers.map((p) => p.name)).toEqual(["Databricks", "OpenAI", "Harvey", "Zoox", "Replit"]);
    expect(peers.find((p) => p.name === "OpenAI")!.shared).toEqual(["engineering", "sales"]);
    expect(peers.find((p) => p.name === "Zoox")!.tops).toEqual(["operations"]);
    expect(peers.find((p) => p.name === "Zoox")!.topN).toBe(35);
  });

  it("a mix from fewer than ten roles is not trusted: listed after the ranked ones, with no field printed", () => {
    const own = wellKnownOf("anthropic", LIST)!;
    const replit = rankSectorPeers(FACTS.anthropic, sectorCandidates(own, LIST), (t) => FACTS[t]).find((p) => p.name === "Replit")!;
    expect(replit.tops).toEqual([]);
    expect(replit.top).toBeNull();
    expect(replit.overlap).toBe(0);
  });

  it("no sector list when the page's own board has too few roles read, or fewer than three peers are hiring", () => {
    const own = wellKnownOf("anthropic", LIST)!;
    expect(rankSectorPeers(f(5, [["engineering", 5]]), sectorCandidates(own, LIST), (t) => FACTS[t])).toEqual([]);
    expect(rankSectorPeers(null, sectorCandidates(own, LIST), (t) => FACTS[t])).toEqual([]);
    expect(rankSectorPeers(FACTS.anthropic, sectorCandidates(own, LIST), (t) => (t === "openai" || t === "harvey" ? FACTS[t] : null))).toEqual([]);
  });

  it("at most six", () => {
    const many = [entry("Own", "own"), ...Array.from({ length: 10 }, (_, i) => entry(`Peer ${i}`, `p${i}`))];
    const peers = rankSectorPeers(FACTS.anthropic, sectorCandidates(many[0], many), () => FACTS.openai);
    expect(peers).toHaveLength(SECTOR_PEERS_MAX);
  });

  it("the largest sector on the real list fits one facts read (the reader reads p_tokens[1:60])", () => {
    for (const c of KNOWN_CATEGORIES) {
      const inSector = WELL_KNOWN.filter((e) => e.category === c);
      expect(inSector.length - 1).toBeLessThanOrEqual(SECTOR_ASK);
    }
    expect(1 + SECTOR_ASK).toBeLessThanOrEqual(60);
  });

  it("the real list files OpenAI, Harvey and Glean with Anthropic (the directory's own sector, no peer list typed)", () => {
    const own = wellKnownOf("anthropic")!;
    const names = sectorCandidates(own).map((e) => e.name);
    for (const n of ["OpenAI", "Harvey", "Glean"]) expect(names).toContain(n);
    expect(names).not.toContain("Accenture");
  });
});

describe("the one read a page sends", () => {
  it("one facts read, the page's own board first, each peer by its largest board; null for a board not on the list (no read)", async () => {
    const call = vi.fn(async (_f: string, a?: Record<string, unknown>) => ({ data: (a!.p_tokens as string[]).map(raw), error: null }));
    const peers = await readSectorPeers("anthropic", call, LIST);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0][0]).toBe("get_company_directory_facts");
    expect((call.mock.calls[0][1] as { p_tokens: string[] }).p_tokens).toEqual(["anthropic", "openai", "databricks", "harvey", "replit", "zoox", "gone"]);
    expect(peers!.map((p) => p.name).slice(0, 2)).toEqual(["Databricks", "OpenAI"]);
    expect(await readSectorPeers("initech", call, LIST)).toBeNull();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("a board the list may not show is dropped before the read, so the next one takes its place (review L2)", async () => {
    const call = vi.fn(async (_f: string, a?: Record<string, unknown>) => ({ data: (a!.p_tokens as string[]).map(raw), error: null }));
    const peers = await readSectorPeers("anthropic", call, LIST, (t) => t !== "databricks");
    expect((call.mock.calls[0][1] as { p_tokens: string[] }).p_tokens).not.toContain("databricks");
    expect(peers!.map((p) => p.name)).toEqual(["OpenAI", "Harvey", "Zoox", "Replit"]);
  });

  it("a failed read is null (the page keeps its field list), never an empty sector", async () => {
    expect(await readSectorPeers("anthropic", async () => ({ data: null, error: { message: "timeout" } }), LIST)).toBeNull();
    expect(await readSectorPeers("anthropic", async () => undefined, LIST)).toBeNull();
  });
});

const sectorRow = (company: string, token: string, tops: string[], topN: number | null = null, read: number | null = null): SimilarRow => ({
  company, company_token: token, open_roles: 0, employees: null, employee_basis: null, category: tops[0] ?? "",
  basis: "sector", sector: "ai", shared: tops, top: tops[0] ?? null, tops, top_n: topN, read_n: read, read_at: "2027-01-01T10:19:28Z",
});
const fieldRow = (company: string, token: string): SimilarRow => ({ company, company_token: token, open_roles: 40, employees: null, employee_basis: null, category: "engineering" });

describe("what the list says", () => {
  it("sector rows: the sector's heading, one line on what similar means with its read day, each row's largest field, a link to the sector on /companies", () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[sectorRow("OpenAI", "openai", ["engineering"], 42, 207), sectorRow("Harvey", "harvey", ["legal"], 60, 103), sectorRow("Replit", "replit", [])]} variant="rail" /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Similar employers in AI" })).toBeTruthy();
    const basis = document.querySelector('[data-similar-basis="sector"]')!;
    expect(basis.textContent).toMatch(/^Similar here means: well-known employers we file under AI, as we do this one, ranked by how closely the fields of their newest open roles match this employer's own \(read .*2027\)\.$/);
    const why = [...document.querySelectorAll("[data-similar-why]")].map((e) => e.textContent);
    expect(why).toHaveLength(2);
    // Review H1: 42 of 207 is not "mostly"; 60 of 103 is.
    expect(why[0]).toBe("Most often Engineering & IT");
    expect(why[1]).toMatch(/^Mostly Legal/);
    const link = document.querySelector("[data-similar-sector-link]")!;
    expect(link.getAttribute("href")).toBe("/companies?sector=ai#known-employers");
    expect(link.textContent).toBe("See every well-known employer in AI");
    expect(document.querySelector("[data-similar-field-link]")).toBeNull();
    // The field line is part of the row's link, so its name carries the field too (review L7).
    expect(screen.getByRole("link", { name: /^OpenAI\s*Most often Engineering & IT$/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Replit$/ })).toBeTruthy();
  });

  it("the row's cut is the directory tiles' own (over half is mostly; exactly half is not)", () => {
    expect(MOSTLY_SHARE).toBe(0.5);
    expect(readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8")).toMatch(/const MOSTLY_SHARE = 0\.5;/);
    render(<MemoryRouter><SimilarCompaniesView rows={[sectorRow("A Co", "a", ["sales"], 50, 100), sectorRow("B Co", "b", ["sales"], 51, 100)]} variant="rail" /></MemoryRouter>);
    const why = [...document.querySelectorAll("[data-similar-why]")].map((e) => e.textContent);
    expect(why[0]).toMatch(/^Most often /);
    expect(why[1]).toMatch(/^Mostly /);
  });

  it("field rows: the field heading as before, and one line on what similar means there", () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[fieldRow("Accenture", "acc"), fieldRow("AECOM", "AECOM2")]} variant="rail" /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Also hiring in Engineering & IT (any country)" })).toBeTruthy();
    expect(document.querySelector('[data-similar-basis="field"]')!.textContent).toBe("Similar here means: the employers with the most open roles in Engineering & IT, this employer's largest field, each read from its own hiring system.");
    expect(document.querySelector("[data-similar-why]")).toBeNull();
    expect(document.querySelector("[data-similar-field-link]")!.getAttribute("href")).toBe("/jobs/field/engineering");
  });
});

describe("which list a page gets", () => {
  const answer = (fieldRows: unknown[], facts: "ok" | "fail") => (fn: string, a: Record<string, unknown>) => {
    if (fn === "get_similar_companies") return Promise.resolve({ data: fieldRows, error: null });
    if (fn === "get_company_directory_facts") {
      if (facts === "fail") return Promise.resolve({ data: null, error: { message: "boom" } });
      const tokens = a.p_tokens as string[];
      return Promise.resolve({ data: tokens.map((t) => ({ company_token: t, company: t, read_n: 50, fields: [{ category: t === "anthropic" ? "engineering" : "sales", n: 20 }], read_at: "2027-01-01T10:00:00Z" })), error: null });
    }
    return Promise.resolve({ data: null, error: null });
  };
  const FIELD = [{ company: "Accenture", company_token: "accenture~wd103~AccentureCareers", open_roles: 2232, employees: null, employee_basis: null, category: "engineering" }];

  it("a well-known board gets its sector peers, not the field list", async () => {
    rpc.mockImplementation(answer(FIELD, "ok"));
    const { result } = renderHook(() => useSimilarCompanies("anthropic"));
    await waitFor(() => expect(result.current.length).toBeGreaterThanOrEqual(3));
    expect(result.current.every((r) => r.basis === "sector" && r.sector === "ai")).toBe(true);
    expect(result.current.map((r) => r.company)).toContain("OpenAI");
    expect(result.current.map((r) => r.company)).not.toContain("Accenture");
  });

  it("any other board keeps the field list", async () => {
    rpc.mockImplementation(answer(FIELD, "ok"));
    const { result } = renderHook(() => useSimilarCompanies("initech"));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].company).toBe("Accenture");
    expect(result.current[0].basis).toBeUndefined();
  });

  it("a later placement (the foot, when a posting opens) shows the same list without asking again (review L1)", async () => {
    rpc.mockImplementation(answer(FIELD, "ok"));
    const first = renderHook(() => useSimilarCompanies("anthropic"));
    await waitFor(() => expect(first.result.current.length).toBeGreaterThanOrEqual(3));
    const asked = rpc.mock.calls.filter((c) => c[0] === "get_company_directory_facts").length;
    rpc.mockImplementation(answer(FIELD, "fail"));
    const later = renderHook(() => useSimilarCompanies("anthropic"));
    await waitFor(() => expect(later.result.current.length).toBeGreaterThanOrEqual(3));
    expect(later.result.current.map((r) => r.company)).toEqual(first.result.current.map((r) => r.company));
    expect(rpc.mock.calls.filter((c) => c[0] === "get_company_directory_facts").length).toBe(asked);
  });

  it("a failed sector read keeps the field list", async () => {
    rpc.mockImplementation(answer(FIELD, "fail"));
    const { result } = renderHook(() => useSimilarCompanies("anthropic"));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].company).toBe("Accenture");
  });
});

describe("the words and the wiring", () => {
  const KEYS = ["sectorTitle", "sectorBasis", "sectorBasisOn", "fieldBasis", "sectorLink"];
  it("the line says how the list is ranked, not a count of shared fields (review M2)", () => {
    const en = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/shards/company/en.json"), "utf8")).companyProfile.similar;
    expect(en.sectorBasis).not.toMatch(/most fields/);
    expect(en.sectorBasis).toMatch(/how closely the fields of their newest open roles match/);
  });
  it("every new line is in all nine company shards, with its placeholders, and none says startup", () => {
    const en = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/shards/company/en.json"), "utf8")).companyProfile.similar;
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const sim = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/company/${lng}.json`), "utf8")).companyProfile.similar;
      for (const k of KEYS) {
        expect(typeof sim[k], `${lng} ${k}`).toBe("string");
        for (const ph of en[k].match(/\{\{\w+\}\}/g) ?? []) expect(sim[k], `${lng} ${k} ${ph}`).toContain(ph);
        expect(sim[k]).not.toMatch(/startup|start-up|USAJOBS/i);
      }
    }
  });

  it("the company page loads the well-known list only lazily, through sector-peers", () => {
    const code = readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8");
    expect(code).toMatch(/await import\("@\/components\/companies\/sector-peers"\)/);
    expect(code).not.toMatch(/^import(?! type)[^;]*from "@\/components\/companies\/(sector-peers|well-known)"/m);
  });

  it("/companies opens the sector rail a link names, and only a real sector", () => {
    const code = readFileSync(resolve(ROOT, "src/pages/Companies.tsx"), "utf8");
    expect(code).toMatch(/const SECTOR_PARAM = "sector";/);
    expect(code).toMatch(/if \(\(KNOWN_CATEGORIES as readonly string\[\]\)\.includes\(sectorAsked\)\) \{\s*setKnownCategory\(sectorAsked as KnownCategory\);/);
    // Review L8: the parameter is dropped once applied; review M1: the scroll waits for the section to mount.
    expect(code).toMatch(/next\.delete\(SECTOR_PARAM\);\s*setSearchParams\(next, \{ replace: true \}\);/);
    expect(code).toMatch(/if \(!sectorScrollPending\.current \|\| !knownMounted\) return;/);
    const kn = readFileSync(resolve(ROOT, "src/components/companies/KnownEmployers.tsx"), "utf8");
    expect(kn).toContain('id="known-employers"');
  });
});
