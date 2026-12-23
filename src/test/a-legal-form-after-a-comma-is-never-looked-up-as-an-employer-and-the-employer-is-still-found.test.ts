// @vitest-environment node
/**
 * A LEGAL FORM AFTER A COMMA IS NEVER LOOKED UP AS AN EMPLOYER, AND THE
 * EMPLOYER IS STILL FOUND (lane fix/1122-connector-r2, N3).
 *
 * companies: "Stripe, Inc." was split on the comma and "Inc." was looked up
 * as an employer of its own; ["Stripe, Inc."] was looked up whole, matched no
 * employer, and answered zero jobs with unknownCompanies. A comma string now
 * drops a piece that is exactly a legal form (said in companiesNote), an
 * array entry is looked up whole as before, and when what was looked up
 * missed, the other form is read once more inside the same call.
 *
 * The board here is the real name resolver (job-board/company-names.ts and
 * job-board/uncarried.ts, read only), answering list bodies as
 * job-board/index.ts's list path does: no live call.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { resolveCompanyNames, askedByName, type CompanyScope, type FacetEmployer } from "../../supabase/functions/job-board/company-names";
import { uncarriedCompanies, uncarriedListReply } from "../../supabase/functions/job-board/uncarried";
import { foldTypeahead } from "../../supabase/functions/job-board/search-routing";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { companyNamesOf, foldName, isLegalForm } from "../../supabase/functions/agent-mcp/tool-args";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

/** What main sent for a companies string: the comma split, nothing dropped. */
const mainSplit = (v: string) => v.split(",").map((c) => c.trim()).filter(Boolean);

describe("(a) over every name the catalogue carries", () => {
  const catalogue = new Set(JOB_SOURCES.map((s) => s.token));
  const facet: FacetEmployer[] = JOB_SOURCES.map((s) => ({ token: s.token, name: s.name, open: 50 }));
  const names = [...new Set(JOB_SOURCES.map((s) => s.name).filter((n): n is string => typeof n === "string" && !!n.trim()))];

  it("the catalogue is read", () => {
    expect(names.length).toBeGreaterThan(500);
  });
  it("for each name that resolves, `<name>, Inc.` is first looked up as exactly the name and resolves to its tokens", () => {
    let checked = 0;
    for (const n of names) {
      if (n.includes(",") || mainSplit(n).some((p, i) => i > 0 && isLegalForm(p))) continue;
      const alone = resolveCompanyNames([n], catalogue, facet);
      if (alone.resolved.length !== 1) continue;
      // A name is sent trimmed, as main sent it (one catalogue name ends in a space).
      const first = companyNamesOf(`${n}, Inc.`);
      expect(first.names, n).toEqual([n.trim()]);
      expect(first.dropped, n).toEqual([{ piece: "Inc.", base: n.trim() }]);
      expect(resolveCompanyNames(first.names, catalogue, facet).resolved[0].tokens, n).toEqual(alone.resolved[0].tokens);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });
  it("for every name, the string's first lookup is main's split minus the dropped piece: it never sends a piece main does not send", () => {
    for (const n of names) {
      for (const s of [n, `${n}, Inc.`, `${n}, GmbH`, `${n},Ltd`]) {
        const { names: sent, dropped } = companyNamesOf(s);
        const before = mainSplit(s);
        expect(sent, s).toEqual(before.filter((p, i) => !(i > 0 && isLegalForm(p))));
        for (const p of sent) expect(before, s).toContain(p);
        expect(dropped.length, s).toBe(before.length - sent.length);
      }
    }
  });
  it("the re-stated fold equals foldTypeahead on every name", () => {
    for (const n of names) expect(foldName(n), n).toBe(foldTypeahead(n));
    for (const s of ["Ulta Beauty, Inc.", "Société Générale", "ΣΟΦΟΣ", "Müller & Söhne GmbH", "  ", "AT&T"]) expect(foldName(s), s).toBe(foldTypeahead(s));
  });
  it("a lone legal form, and two employers, are sent as main sent them", () => {
    expect(companyNamesOf("Inc.").names).toEqual(["Inc."]);
    expect(companyNamesOf("Acme,Stripe").names).toEqual(["Acme", "Stripe"]);
    expect(companyNamesOf(["Stripe, Inc."]).names).toEqual(["Stripe, Inc."]);
  });
});

describe("(b) through the shipped handler, against the real name resolver", () => {
  let m: KeylessMcp;
  let facet: FacetEmployer[];
  const CATALOGUE = new Set(["stripe", "ultabeauty", "foo", "fooinc", "acme"]);
  const ROWS: Record<string, Array<Record<string, unknown>>> = {
    stripe: [{ id: "greenhouse:stripe:1", source: "greenhouse", token: "stripe", company: "Stripe", title: "Engineer" }],
    ultabeauty: [{ id: "greenhouse:ultabeauty:1", source: "greenhouse", token: "ultabeauty", company: "Ulta Beauty, Inc.", title: "Stylist" }],
    foo: [{ id: "greenhouse:foo:1", source: "greenhouse", token: "foo", company: "Foo", title: "Analyst" }],
    fooinc: [{ id: "greenhouse:fooinc:1", source: "greenhouse", token: "fooinc", company: "Foo, Inc.", title: "Analyst" }],
    acme: [{ id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Analyst" }],
  };
  const notes = (n: CompanyScope) => ({
    ...(n.resolved.length ? { companiesResolved: n.resolved } : {}),
    ...(n.unresolved.length ? { companiesUnresolved: n.unresolved } : {}),
    ...(n.skipped.length ? { companiesNotLookedUp: n.skipped } : {}),
  });
  /** job-board/index.ts's list path for a companies scope: resolve by name, then answer the scope. */
  const listAnswer = (body: Record<string, unknown>): Record<string, unknown> => {
    let companies = Array.isArray(body.companies) ? body.companies : [];
    let named: CompanyScope | null = null;
    const asked = askedByName(body, CATALOGUE);
    if (asked) {
      named = resolveCompanyNames(asked, CATALOGUE, facet);
      if (named.resolved.length || named.unresolved.length || named.skipped.length) companies = named.companies;
      if ((named.unresolved.length || named.skipped.length) && !companies.length) {
        return { ...uncarriedListReply(named.unresolved.filter((u) => !u.ambiguous && !u.held).map((u) => u.asked)), ...notes(named), ignoredFilters: ["companies"] };
      }
    }
    const tokens = companies.map(String);
    const uncarried = uncarriedCompanies(tokens, CATALOGUE);
    if (uncarried) return { ...uncarriedListReply(uncarried), ...(named ? notes(named) : {}) };
    const jobs = tokens.flatMap((t) => ROWS[t] ?? []);
    return {
      jobs, total: jobs.length, hasMore: false,
      ...(named ? notes(named) : {}),
      ...(named && (named.unresolved.length || named.skipped.length) ? { ignoredFilters: ["companies"] } : {}),
    };
  };
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
  beforeEach(() => {
    m.boardCalls.length = 0;
    facet = [
      { token: "stripe", name: "Stripe", open: 50 },
      { token: "ultabeauty", name: "Ulta Beauty, Inc.", open: 50 },
      { token: "acme", name: "Acme", open: 50 },
    ];
    m.board = (b) => new Response(JSON.stringify(b.countOnly ? { total: 0 } : listAnswer(b)), { status: 200 });
  });
  const search = async (companies: unknown) => {
    const r = await m.rpc("tools/call", { name: "search_jobs", arguments: { query: "role", companies } });
    const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
    return JSON.parse(res.content[0].text) as Record<string, unknown>;
  };
  const pageReads = () => m.boardCalls.filter((b) => !b.countOnly && !b.explain);
  const sentNames = () => pageReads().map((b) => b.companies);
  const ids = (out: Record<string, unknown>) => ((out.jobs ?? []) as Array<{ id: string }>).map((j) => j.id);

  it("{companies: 'Stripe, Inc.'} answers Stripe in one page read, never looks up 'Inc.', and says so", async () => {
    const out = await search("Stripe, Inc.");
    expect(ids(out)).toEqual(["greenhouse:stripe:1"]);
    expect(pageReads().length).toBe(1);
    expect(JSON.stringify(sentNames())).not.toContain("Inc.");
    expect(String(out.companiesNote)).toMatch(/"Stripe, Inc\." was looked up as "Stripe": a legal form after a comma is not part of the name the board matches\./);
  });
  it("{companies: ['Stripe, Inc.']} misses the whole name, reads the base, and answers Stripe in two reads", async () => {
    const out = await search(["Stripe, Inc."]);
    expect(ids(out)).toEqual(["greenhouse:stripe:1"]);
    expect(sentNames()).toEqual([["Stripe, Inc."], ["Stripe"]]);
    expect(String(out.companiesNote)).toMatch(/matched no employer under the whole name, so it was looked up as "Stripe"/);
    expect(out).not.toHaveProperty("unknownCompanies");
  });
  it("an employer whose own name carries the form: the array is one read, unchanged; the string is found after the whole-name re-read", async () => {
    const one = await search(["Ulta Beauty, Inc."]);
    expect(ids(one)).toEqual(["greenhouse:ultabeauty:1"]);
    expect(pageReads().length).toBe(1);
    m.boardCalls.length = 0;
    const two = await search("Ulta Beauty, Inc.");
    expect(ids(two)).toEqual(["greenhouse:ultabeauty:1"]);
    expect(sentNames()).toEqual([["Ulta Beauty"], ["Ulta Beauty, Inc."]]);
    expect(String(two.companiesNote)).toMatch(/then as the whole name, which the board carries/);
  });
  it("with both 'Foo' and 'Foo, Inc.' carried, the string answers Foo and the array answers Foo, Inc., as today", async () => {
    facet.push({ token: "foo", name: "Foo", open: 50 }, { token: "fooinc", name: "Foo, Inc.", open: 50 });
    expect(ids(await search("Foo, Inc."))).toEqual(["greenhouse:foo:1"]);
    expect(pageReads().length).toBe(1);
    m.boardCalls.length = 0;
    expect(ids(await search(["Foo, Inc."]))).toEqual(["greenhouse:fooinc:1"]);
    expect(pageReads().length).toBe(1);
  });
  it("'Acme,Stripe' and a lone 'Inc.' are sent as main sent them", async () => {
    const out = await search("Acme,Stripe");
    expect(sentNames()[0]).toEqual(["Acme", "Stripe"]);
    expect(ids(out).sort()).toEqual(["greenhouse:acme:1", "greenhouse:stripe:1"]);
    expect(out).not.toHaveProperty("companiesNote");
    m.boardCalls.length = 0;
    await search("Inc.");
    expect(sentNames()[0]).toEqual(["Inc."]);
  });
  it("no call makes more than two page reads", async () => {
    for (const c of ["Stripe, Inc.", ["Stripe, Inc."], "Ulta Beauty, Inc.", ["Nobody, Inc."], "Nobody, Ltd", "Inc."]) {
      m.boardCalls.length = 0;
      await search(c);
      expect(pageReads().length, JSON.stringify(c)).toBeLessThanOrEqual(2);
    }
  });
});
