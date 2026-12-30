// @vitest-environment node
/**
 * AN AGENT'S NEAR-MISS VALUES ARE READ AS THE NEAREST REAL ONE, AND SAID; WHAT
 * HAS NO HONEST NEAREST VALUE IS REFUSED LISTING WHAT IS TAKEN (lane
 * feat/1229-mcp-lenient-args; demand-led-1229 findings section 4: 69 of 505
 * connector calls in a week were refused for their arguments).
 *
 * The causes named there: category words outside the board's slugs (the
 * schema names none), experience sent as a title (lead, principal, director), a
 * fraction of maxAgeDays, and a U.S. state or a region sent as country.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { FILTER_SETS, NEAREST_VALUE_SYNONYMS, REGION_COUNTRIES, readFilterValues, readLenientSearchValues } from "../../supabase/functions/agent-mcp/tool-args.ts";
import { countryArg } from "../../supabase/functions/agent-mcp/country-names.ts";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });
/** A refusal's words (the frontend tsconfig does not narrow on ok). */
const err = (x: unknown) => x as { message: string; fix: string };

describe("the table maps only to the board's own values", () => {
  it.each(Object.entries(NEAREST_VALUE_SYNONYMS))("every %s target is in the board's set", (name, table) => {
    const set = FILTER_SETS[name as keyof typeof FILTER_SETS];
    for (const [word, target] of Object.entries(table)) expect(set, `${word} -> ${target}`).toContain(target);
  });
  it("no word in the table is already one of the board's values", () => {
    for (const [name, table] of Object.entries(NEAREST_VALUE_SYNONYMS)) {
      const set = FILTER_SETS[name as keyof typeof FILTER_SETS];
      for (const word of Object.keys(table)) expect(set, word).not.toContain(word);
    }
  });
  it("every region read as countries stays within the five-country cap and reads clean", () => {
    for (const [region, codes] of Object.entries(REGION_COUNTRIES)) {
      expect(codes.length, region).toBeLessThanOrEqual(5);
      expect(countryArg(codes.join(",")).errors, region).toEqual([]);
    }
  });
});

describe("experience: the board's own title rule", () => {
  it.each([
    ["lead", "senior"], ["Staff", "senior"], ["principal", "senior"], ["Sr.", "senior"],
    ["director", "expert"], ["VP", "expert"], ["Vice President", "expert"], ["head of", "expert"], ["executive", "expert"], ["C-level", "expert"],
    ["new grad", "entry"], ["intermediate", "mid"],
  ])("%s is read as %s and said", (sent, band) => {
    const v = readFilterValues({ experience: sent });
    expect(v.ok && v.values.experience).toBe(band);
    expect(v.ok && v.valuesRead[sent]).toBe(band);
    const l = readLenientSearchValues({ experience: sent });
    expect(l.ok && l.lines).toEqual([`experience ${JSON.stringify(sent)} was read as ${JSON.stringify(band)}, the nearest value the board files postings under.`]);
  });
  it("a list mixes a band and a title: lead,mid is senior,mid", () => {
    const v = readFilterValues({ experience: "lead,mid" });
    expect(v.ok && v.values.experience).toBe("senior,mid");
  });
  it.each(["manager", "boss", "any", "staff"])("%s stays refused, listing the four bands", (sent) => {
    const v = readFilterValues({ experience: sent });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(err(v).message).toBe(`experience ${JSON.stringify(sent)} is not one this board files postings under. It takes: entry, mid, senior, expert.`);
  });
});

describe("category: plain words read as the board's slug", () => {
  it.each([
    ["nursing", "healthcare"], ["Medical", "healthcare"], ["warehouse", "operations"], ["logistics", "operations"], ["supply chain", "operations"],
    ["hr", "people_hr"], ["Human Resources", "people_hr"], ["tech", "engineering"], ["software engineering", "engineering"],
    ["data science", "data_ai"], ["accounting", "finance"], ["customer service", "customer"], ["customer-support", "customer"],
    ["retail", "hospitality_retail"], ["hospitality", "hospitality_retail"], ["teaching", "education"], ["cybersecurity", "security"],
    ["administrative", "admin"], ["ux", "design"], ["law", "legal"], ["research", "science"],
  ])("%s is read as %s", (sent, slug) => {
    const v = readFilterValues({ category: sent });
    expect(v.ok && v.values.category).toBe(slug);
    expect(v.ok && v.valuesRead[sent]).toBe(slug);
  });
  it("two words that land on one slug are one category, and still within the cap", () => {
    const v = readFilterValues({ category: "nursing,medical,hr,warehouse" });
    expect(v.ok && v.values.category).toBe("healthcare,people_hr,operations");
  });
  it.each(["gardening", "crypto", "misc stuff", "data", "development"])("%s stays refused, listing every slug", (sent) => {
    const v = readFilterValues({ category: sent });
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(err(v).message).toContain(JSON.stringify(sent));
      for (const slug of FILTER_SETS.category) expect(err(v).message).toContain(slug);
    }
  });
});

describe("employmentType", () => {
  it.each([["seasonal", "temporary"], ["freelance", "contract"], ["FT", "full_time"], ["pt", "part_time"]])("%s is read as %s", (sent, t) => {
    const v = readFilterValues({ employmentType: sent });
    expect(v.ok && v.values.employmentType).toBe(t);
  });
  it.each(["per diem", "PRN", "permanent", "sometimes"])("%s stays refused, listing the five types", (sent) => {
    const v = readFilterValues({ employmentType: sent });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(err(v).message).toContain("It takes: full_time, part_time, contract, temporary, internship.");
  });
});

describe("whole numbers", () => {
  it.each([[1.5, 2], [0.5, 1], ["2.5", 3], [30.5, 31]])("maxAgeDays %j is read as %j, rounded up", (sent, n) => {
    const l = readLenientSearchValues({ maxAgeDays: sent });
    expect(l.ok && l.args.maxAgeDays).toBe(n);
    expect(l.ok && l.lines[0]).toBe(`maxAgeDays ${JSON.stringify(sent)} was read as ${n}: it takes whole days, so the fraction was rounded up.`);
  });
  it("maxYears and offset round down (at most 2.5 years is at most 2; never a skipped row)", () => {
    const l = readLenientSearchValues({ maxYears: 2.5, offset: 10.7 });
    expect(l.ok && l.args).toMatchObject({ maxYears: 2, offset: 10 });
  });
  it.each([0, -1, 7, "7", "soon"])("maxAgeDays %j is left as sent (a whole number, or searchBody's refusal)", (sent) => {
    const l = readLenientSearchValues({ maxAgeDays: sent });
    expect(l.ok && l.args.maxAgeDays).toBe(sent);
    expect(l.ok && l.lines).toEqual([]);
  });
});

describe("country: a state, remote, worldwide, a region", () => {
  it.each([["California", "California"], ["texas", "Texas"], ["TX", "Texas"], ["NY", "New York"], ["New Jersey", "New Jersey"], ["Washington DC", "Washington, DC"]])(
    "%s is country US with location %s",
    (sent, state) => {
      const l = readLenientSearchValues({ query: "nurse", country: sent });
      expect(l.ok && l.args).toMatchObject({ country: "US", location: state });
      expect(l.ok && l.lines).toEqual([`country ${JSON.stringify(sent)} is a U.S. state: searched as country US with location ${JSON.stringify(state)}.`]);
    },
  );
  it("a location already sent is kept, and the line says so", () => {
    const l = readLenientSearchValues({ country: "California", location: "San Diego" });
    expect(l.ok && l.args).toMatchObject({ country: "US", location: "San Diego" });
    expect(l.ok && l.lines[0]).toBe(`country "California" is a U.S. state: searched as country US, with location "San Diego" as sent.`);
  });
  it("CA, IN and GA stay Canada, India and Gabon; Georgia stays refused naming both readings", () => {
    for (const c of ["CA", "IN", "GA", "Ireland", "US"]) {
      const l = readLenientSearchValues({ country: c });
      expect(l.ok && l.args.country, c).toBe(c);
      expect(l.ok && l.lines, c).toEqual([]);
    }
    const g = readLenientSearchValues({ country: "Georgia", location: "Atlanta" });
    expect(g.ok && g.args.country).toBe("Georgia");
  });
  it("two states and no location are refused, one place per search", () => {
    const l = readLenientSearchValues({ country: "Texas, Florida" });
    expect(l.ok).toBe(false);
    if (!l.ok) expect(err(l).fix).toContain(`{"country": "US", "location": "Texas"}`);
  });
  it("Texas, USA is one country, US, with location Texas", () => {
    const l = readLenientSearchValues({ country: "Texas, USA" });
    expect(l.ok && l.args).toMatchObject({ country: "US", location: "Texas" });
  });
  it("remote is remote true; Remote, US keeps US", () => {
    const a = readLenientSearchValues({ country: "Remote" });
    expect(a.ok && a.args.remote).toBe(true);
    expect(a.ok && "country" in a.args).toBe(false);
    const b = readLenientSearchValues({ country: "Remote, US" });
    expect(b.ok && b.args).toMatchObject({ remote: true, country: "US" });
  });
  it("worldwide is no country filter, said", () => {
    const l = readLenientSearchValues({ country: "worldwide" });
    expect(l.ok && "country" in l.args).toBe(false);
    expect(l.ok && l.lines[0]).toContain("no country filter");
  });
  it("North America and DACH are their countries", () => {
    expect(readLenientSearchValues({ country: "North America" })).toMatchObject({ ok: true, args: { country: "US,CA,MX" } });
    expect(readLenientSearchValues({ country: "DACH" })).toMatchObject({ ok: true, args: { country: "DE,AT,CH" } });
  });
  it.each(["Europe", "EU", "EMEA", "APAC", "LATAM"])("%s is refused naming five countries to send", (sent) => {
    const l = readLenientSearchValues({ country: sent });
    expect(l.ok).toBe(false);
    if (!l.ok) {
      expect(err(l).message).toContain(`country ${JSON.stringify(sent)} is a region`);
      expect(err(l).fix).toMatch(/\{"country": "[A-Z]{2}(,[A-Z]{2}){3,4}"\}/);
    }
  });
  it("an entry nobody can read (Atlantis) leaves the whole value as sent, for the country reader's own refusal", () => {
    for (const c of ["Atlantis", "Texas, Atlantis"]) {
      const l = readLenientSearchValues({ country: c });
      expect(l.ok && l.args.country).toBe(c);
      expect(l.ok && l.lines).toEqual([]);
    }
  });
});

describe("through the connector", () => {
  let m: KeylessMcp;
  beforeEach(async () => {
    m = await bootKeylessMcp();
    m.board = () => new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Registered Nurse", country: "US" }], total: 1, hasMore: false }), { status: 200 });
  }, 120_000);
  const full = async (args: Record<string, unknown>) => {
    const r = await m.rpc("tools/call", { name: "search_jobs", arguments: args }) as { result: { isError?: boolean; content: Array<{ text: string }>; structuredContent?: Record<string, unknown> } };
    return r.result;
  };

  it("experience lead, category nursing, maxAgeDays 1.5 and country Texas reach the board as their nearest values, said first", async () => {
    const r = await full({ query: "nurse", experience: "lead", category: "nursing", maxAgeDays: 1.5, country: "Texas" });
    expect(r.isError).not.toBe(true);
    expect(m.boardCalls[0]).toMatchObject({ experience: "senior", category: "healthcare", maxAgeDays: 2, country: "US", location: "Texas" });
    const first = r.content[0].text;
    expect(first).toContain(`experience "lead" was read as "senior"`);
    expect(first).toContain(`category "nursing" was read as "healthcare"`);
    expect(first).toContain("maxAgeDays 1.5 was read as 2");
    expect(first).toContain(`country "Texas" is a U.S. state`);
    expect(r.structuredContent?.valuesNote).toHaveLength(4);
    expect(r.structuredContent?.valuesRead).toMatchObject({ lead: "senior", nursing: "healthcare" });
    expect(Array.isArray(r.structuredContent?.jobs)).toBe(true);
  });
  it("a call with nothing to read has no valuesNote and its first block is still the JSON", async () => {
    const r = await full({ query: "nurse", experience: "senior", country: "US" });
    expect(r.structuredContent?.valuesNote).toBeUndefined();
    expect(() => JSON.parse(r.content[0].text)).not.toThrow();
  });
  it.each([
    [{ query: "nurse", country: "Europe" }, /Europe/],
    [{ query: "nurse", experience: "manager" }, /entry, mid, senior, expert/],
    [{ query: "nurse", category: "gardening" }, /hospitality_retail/],
    [{ query: "nurse", country: "Atlantis" }, /Atlantis/],
    [{ query: "nurse", location: "Atlanta", country: "Georgia" }, /GE/],
    [{ query: "nurse", maxAgeDays: 0 }, /maxAgeDays must be 1 or more/],
    [{ query: "nurse", employmentType: "sometimes" }, /full_time, part_time/],
  ])("%j is refused before anything is counted or searched", async (args, why) => {
    const r = await m.call(args);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(why);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toHaveLength(0);
    expect(m.boardCalls).toHaveLength(0);
  });
});
