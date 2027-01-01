/**
 * THE VENDOR WALL MAY NOT PUBLISH A NUMBER IT DID NOT MEASURE.
 *
 * The front page now prints a live open-role count beside each ATS platform.
 * That is a stronger credibility claim than a bare list, and it fails in a
 * strictly worse way, so it gets the same treatment as every other published
 * figure in this project.
 *
 * THE BUG THIS EXISTS TO PREVENT HAS ALREADY SHIPPED ONCE. An exact per-category
 * total was published straight from `get_job_board_facets` and reverted the same
 * day: that function counts the WHOLE TABLE with no serving-rule predicate, so
 * the figure included postings the board itself refuses to show. The note left
 * in src/pages/Jobs.tsx says a correct version needs a serving-rule-filtered
 * count and that it is "a DB change, not a frontend one".
 *
 * This is that DB change, and the first draft of it got the rule HALF right —
 * it filtered `missing_since IS NULL` and forgot the 30-day window, which would
 * have over-reported every vendor and put the reverted bug back on the front
 * page with a larger audience. Hence the migration assertions below: the facet
 * must carry BOTH predicates, because that is what buildQuery serves.
 *
 * The render tests cover the other half — that absence never becomes a zero.
 * A vendor missing from the facet has either no live postings or was never
 * measured, and neither of those is "0".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
}));

import { AtsCoverage } from "../components/AtsCoverage";
import { ATS_VENDORS, ATS_VENDOR_LIST, SERVING_SOURCES, DORMANT_SOURCES, UNMEASURED_ATS_SOURCES } from "../config/ats-vendors";

/**
 * Source with its comments removed, for the assertions below that pin a
 * SPELLING rather than a behaviour.
 *
 * Comments are part of a file, and a docblock explaining which identifier a
 * line uses necessarily contains that identifier. A guard counting or matching
 * the literal then passes on the explanation while the code says something
 * else — the failure mode this repo has shipped several times. JSX comment
 * braces go first, or the closing brace survives as code.
 */
const codeOf = (s: string) =>
  s
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/[^\n]*/gm, " ");

/** Shape the warm cache returns, trimmed to what this component reads. */
const facets = (sourcesFacet: Record<string, unknown>, openTotal: unknown = 12_345) => ({
  data: {
    total: 595_042,
    sourcesFacet,
    openTotal,
    as_of: "2026-08-08T15:07:00.124808+00:00",
    cached: true,
    stale: false,
  },
  error: null,
});

/** Route by RPC name: the component also asks whether the sender is online.
 *
 * The hook now asks the SLIM read (get_board_vendor_counts) first and falls
 * back to the wide facets RPC only on PGRST202 — both are routed to the same
 * payload here because the slim read is by construction the same cached row
 * minus companiesFacet, and these tests assert on keys both shapes carry. */
const route = (facetResult: unknown, senderOnline = false) => {
  rpc.mockImplementation((fn: string) =>
    fn === "get_board_vendor_counts" || fn === "get_job_board_facets"
      ? Promise.resolve(facetResult)
      : Promise.resolve({ data: senderOnline, error: null }),
  );
};

/** The deploy window: slim RPC not yet applied (PGRST202) → wide fallback. */
const routeSlimMissing = (facetResult: unknown) => {
  rpc.mockImplementation((fn: string) => {
    if (fn === "get_board_vendor_counts") return Promise.resolve({ data: null, error: { code: "PGRST202" } });
    if (fn === "get_job_board_facets") return Promise.resolve(facetResult);
    return Promise.resolve({ data: false, error: null });
  });
};

beforeEach(() => rpc.mockReset());

describe("counts render only when they were actually measured", () => {
  it("shows a vendor's live count beside its name", async () => {
    route(facets({ greenhouse: 48_102, workday: 305_380 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    expect(screen.getByText("305,380")).toBeInTheDocument();
  });

  it("prefers the slim read and never fetches the wide facets when it answers", async () => {
    // The wide RPC returns 1.6MB of companiesFacet this component discards;
    // fetching it anyway — twice per landing — was ~3.2MB per visitor.
    route(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    const called = rpc.mock.calls.map((c) => c[0]);
    expect(called).toContain("get_board_vendor_counts");
    expect(called).not.toContain("get_job_board_facets");
  });

  it("falls back to the wide facets during the deploy window (PGRST202)", async () => {
    // Frontend can ship before the migration applies; the cost degrades to
    // yesterday's, the wall never goes blank.
    routeSlimMissing(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
  });

  it("says when the counts were true", async () => {
    // A count of a churning table without a timestamp is a decoration.
    route(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText(/measured/i)).toBeInTheDocument());
  });

  it("renders NO number for a vendor absent from the facet", async () => {
    // The load-bearing case. `lever` is not in the payload, so it has either no
    // live postings or was never measured. Both must render as name-only.
    route(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    expect(screen.getByText("Lever")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("never turns a zero, null or junk value into a printed count", async () => {
    route(facets({ greenhouse: 0, lever: null, ashby: "many", bamboohr: -5, workday: 12 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("12")).toBeInTheDocument());
    for (const bad of ["0", "-5", "many", "NaN", "null"]) {
      expect(screen.queryByText(bad), bad).not.toBeInTheDocument();
    }
  });

  it("falls back to names alone when the RPC errors", async () => {
    route({ data: null, error: { message: "statement timeout" } });
    render(<AtsCoverage />);
    // Every platform still named — the page degrades to the older, weaker claim
    // rather than to an empty section.
    await waitFor(() => expect(screen.getByText("Greenhouse")).toBeInTheDocument());
    expect(screen.getByText("Workday")).toBeInTheDocument();
    expect(screen.queryByText(/measured/i)).not.toBeInTheDocument();
  });

  it("falls back to names alone on a COLD cache", async () => {
    // sourcesFacet {} + openTotal null is "nothing computed yet", not "no jobs".
    route(facets({}, null));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("Greenhouse")).toBeInTheDocument());
    expect(screen.queryByText(/measured/i)).not.toBeInTheDocument();
  });

  it("quotes a total only when it has one", async () => {
    route(facets({ greenhouse: 48_102 }, 561_004));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText(/561,004 open roles/)).toBeInTheDocument());
  });

  it("names every platform the config carries", async () => {
    route(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    for (const v of ATS_VENDORS) {
      expect(screen.getByText(v.label), v.label).toBeInTheDocument();
    }
  });
});

describe("the strip at the top of the page is a narrower layout, not a weaker claim", () => {
  it("names every platform, immediately", async () => {
    // The whole point of the placement: all fifteen, before anything asks the
    // visitor for a file.
    route(facets({ greenhouse: 48_102 }));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    for (const v of ATS_VENDORS) {
      expect(screen.getByText(v.label), v.label).toBeInTheDocument();
    }
  });

  it("carries the counts and the as-of line", async () => {
    route(facets({ greenhouse: 48_102, workday: 305_380 }, 561_004));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("305,380")).toBeInTheDocument());
    expect(screen.getByText(/measured/i)).toBeInTheDocument();
  });

  it("does NOT restate a board-wide total — the hero above it owns that", async () => {
    // Measured in production once the facet went live: the hero showed 595,687
    // and this facet's openTotal was 596,759. Both honest, computed by
    // different paths at different moments, ~1,000 apart — and rendered four
    // lines apart on the same screen, where a reader has no way to know they
    // are two measurements rather than one contradiction.
    route(facets({ greenhouse: 48_102, workday: 305_380 }, 561_004));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("305,380")).toBeInTheDocument());
    expect(screen.queryByText(/561,004/)).not.toBeInTheDocument();
    // A restated FIGURE is the problem, not the phrase: the as-of line says
    // "currently open roles" and states no total, which is exactly right.
    expect(screen.queryByText(/[\d,]+\s+open roles/i)).not.toBeInTheDocument();
    // The claim that sentence actually carries survives.
    expect(screen.getByText(/never scraped from a search engine/i)).toBeInTheDocument();
  });

  it("obeys absence-is-not-zero exactly like the full block", async () => {
    route(facets({ greenhouse: 0, workday: 12 }));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("12")).toBeInTheDocument());
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("falls back to names alone when nothing was measured", async () => {
    route({ data: null, error: { message: "statement timeout" } });
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("Workday")).toBeInTheDocument());
    expect(screen.queryByText(/measured/i)).not.toBeInTheDocument();
  });

  it("states no apply split and marks no platform, even with the sender live", async () => {
    // The apply pivot (owner decision 2026-10-11): the server-side apply
    // agent is switched off, so neither layout may say the agent submits on
    // any platform — and a sender that came back on must not bring the claim
    // back. The strip says where the jobs come from, and nothing else.
    route(facets({ workday: 12 }), true);
    const { container } = render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("12")).toBeInTheDocument());
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/submits? these for you|we apply for you|press send|fills the application/i);
    expect(container.querySelector("svg.lucide-bot"), "a platform marked as one the agent submits on").toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("the board's Sources note is generated, never typed out", () => {
  const LOCALES = resolve(__dirname, "../i18n/locales");

  it("ATS_VENDOR_LIST names every platform", () => {
    for (const v of ATS_VENDORS) expect(ATS_VENDOR_LIST, v.label).toContain(v.label);
  });

  it("every locale interpolates the list instead of spelling it out", () => {
    // Ten copies of one fact — nine locales plus the inline default — is how
    // the default came to omit Workday, the largest source on the board,
    // without anyone noticing.
    for (const f of readdirSync(LOCALES).filter((n) => n.endsWith(".json"))) {
      const note = (JSON.parse(readFileSync(resolve(LOCALES, f), "utf8"))
        .jobsPage ?? {}).sourceNote as string | undefined;
      if (!note) continue;
      expect(note, `${f} does not interpolate {{vendors}}`).toContain("{{vendors}}");
      // No hardcoded platform run left behind next to the placeholder.
      const named = ATS_VENDORS.filter((v) => note.includes(v.label));
      expect(named.map((v) => v.label), `${f} still hardcodes platform names`).toEqual([]);
    }
  });

  it("Jobs.tsx passes the generated list into the string", () => {
    // THE SERVING LIST, NOT THE CARRIED ONE. The note answers "where do the
    // postings on this page come from", and on 2026-09-23 the carried list
    // held a source the board served zero rows from — so interpolating it
    // named an inventory that is not there. The two lists differ only by the
    // config's dormancy marker, and on the day nothing is dormant this still
    // reads correctly.
    //
    // COMMENT-STRIPPED, because this pins spellings: a literal written into a
    // comment has satisfied a dead guard in this repo several times, and the
    // import line above the note is exactly the kind of thing a docblock
    // quotes.
    const jobs = codeOf(readFileSync(resolve(__dirname, "../pages/Jobs.tsx"), "utf8"));
    expect(jobs).toMatch(/jobsPage\.sourceNote[\s\S]{0,600}?\{ vendors: SERVING_SOURCE_LIST \}/);
    expect(jobs).toMatch(/import \{ SERVING_SOURCE_LIST \} from "@\/config\/ats-vendors"/);
    // And the superseded spelling is gone from the code, not merely outvoted
    // by a newer line somewhere below it.
    expect(jobs, "the carried-list interpolation is still in the page").not.toMatch(/\{ vendors: BOARD_SOURCE_LIST \}/);
  });

  it("the inline default no longer spells any platform out", () => {
    // It used to name ten and miss five. The en.json key overrode it, so the
    // drift was invisible until a translation went missing.
    const jobs = readFileSync(resolve(__dirname, "../pages/Jobs.tsx"), "utf8");
    const call = /t\("jobsPage\.sourceNote",\s*"([^"]+)"/.exec(jobs);
    expect(call, "could not find the sourceNote default").toBeTruthy();
    expect(call![1]).toContain("{{vendors}}");
    for (const v of ATS_VENDORS) {
      expect(call![1], `default still hardcodes ${v.label}`).not.toContain(v.label);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────

const DIR = resolve(__dirname, "../../supabase/migrations");
// Match on the DDL that ADDS the key, never on the identifier — selecting "the
// latest file mentioning sourcesFacet" would pick up any later migration that
// merely reads it. This slip cost three green runs in one day.
const mig = readdirSync(DIR).filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(resolve(DIR, f), "utf8"))
  .filter((t) => t.includes("'sourcesFacet', COALESCE((")).pop() ?? "";
// The READER's cold-cache shape lives in the newest file defining get_job_board_facets: since
// WINDOW-90 W2 the builder is re-issued alone, so the builder's newest file no longer carries it.
const readerMig = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort()
  .map((f) => readFileSync(resolve(DIR, f), "utf8"))
  .filter((t) => t.includes("CREATE OR REPLACE FUNCTION public.get_job_board_facets(")).pop() ?? "";
// WINDOW-90 W2 (2026-12-31): the fence may read the window from public.serving_window_days(),
// which answers 30 (pinned by window-90-the-serving-window-is-one-number-everywhere).

/**
 * JUST THE sourcesFacet SUBQUERY — sliced, not regex-windowed.
 *
 * The first version of these assertions used /sourcesFacet[\s\S]{0,400}?…/ and
 * PASSED with the 30-day window deleted from the facet, because the lazy window
 * ran on past the block and matched the copy of the predicate inside
 * `openTotal`. A test that reads a neighbouring block's code and reports it as
 * the block under test is worse than no test: it is a green light wired to the
 * wrong sensor. Caught by mutating the migration, which is the only reason it
 * is not still in here.
 *
 * Slicing to the block's own text makes the assertion structurally unable to
 * see the other one.
 */
const facetBlock = (() => {
  const start = mig.indexOf("'sourcesFacet', COALESCE((");
  if (start < 0) return "";
  const end = mig.indexOf("), '{}'::jsonb)", start);
  return end < 0 ? "" : mig.slice(start, end);
})();

describe("the facet is filtered by the board's real serving rule", () => {
  it("exists at all", () => {
    expect(mig, "no migration builds sourcesFacet").not.toBe("");
    expect(facetBlock, "could not isolate the sourcesFacet subquery").not.toBe("");
  });

  it("the slice really is only the facet block", () => {
    // Guards the guard. If this ever spans into openTotal again, the two
    // assertions below silently stop testing anything.
    expect(facetBlock).not.toMatch(/openTotal/);
    expect(facetBlock).toMatch(/GROUP BY source/);
  });

  it("filters missing_since — postings the board refuses to serve", () => {
    expect(facetBlock).toMatch(/missing_since IS NULL/);
  });

  it("ALSO filters the 30-day window, which the first draft forgot", () => {
    // Half the rule over-reports every vendor. This is the assertion that would
    // have caught the draft, and the reason the file exists.
    expect(facetBlock).toMatch(/effective_posted >= now\(\) - (?:interval '30 days'|public\.serving_window_days\(\) \* interval '1 day')/);
  });

  it("counts the denominator under the SAME two predicates", () => {
    // Parts and whole must be one measurement, or the vendor counts will not
    // sum to the total printed beside them.
    expect(mig).toMatch(
      /'openTotal'[\s\S]{0,300}?missing_since IS NULL AND effective_posted >= now\(\) - (?:interval '30 days'|public\.serving_window_days\(\) \* interval '1 day')/,
    );
  });

  it("omits vendors with no postings rather than recording a zero", () => {
    // ASSERTED ON THE CONSTRUCTION, NOT ON A COMMENT SAYING SO.
    //
    // This first checked for the sentence "absence is never rendered as a
    // measured zero" in the migration text. Lovable re-stamps applied
    // migrations with the comments stripped, so the identical SQL arrived as a
    // new file and the assertion failed — correctly telling me the test was
    // wrong, not the code. A comment enforces nothing; it was never the thing
    // keeping zeros out.
    //
    // What actually does: jsonb_object_agg over a GROUP BY. A source with no
    // matching rows forms no group, so it cannot appear as a key at all. The
    // way to break this is to zero-fill against a vendor list — a LEFT JOIN
    // with COALESCE(n, 0) — which is precisely what the last assertion forbids.
    expect(facetBlock).toMatch(/jsonb_object_agg\(source, n\)/);
    expect(facetBlock).toMatch(/GROUP BY source/);
    expect(facetBlock).not.toMatch(/LEFT JOIN|COALESCE\([^)]*,\s*0\s*\)/i);
  });

  it("stays off the request path", () => {
    // The whole reason this is a cached facet. A per-vendor count still times
    // out live today, even capped at 10k.
    expect(mig).toMatch(/CREATE OR REPLACE FUNCTION public\.refresh_job_board_facets/);
    expect(mig).toMatch(/statement_timeout = '10min'/);
  });

  it("declares the new keys in the COLD-cache shape too", () => {
    // Otherwise a consumer written against the warm shape sees undefined on a
    // cold cache and renders whatever its author assumed.
    expect(readerMig).toMatch(/'sourcesFacet', '\{\}'::jsonb, 'openTotal', NULL/);
  });
});

describe("the page names no platform the catalog does not carry", () => {
  it("every ATS_VENDORS key appears as a vendor in sources.ts", () => {
    // A platform listed on a credibility surface but absent from the catalog is
    // the cheapest possible false claim to make and the hardest to notice.
    const sources = readFileSync(
      resolve(__dirname, "../../supabase/functions/job-board/sources.ts"),
      "utf8",
    );
    for (const v of ATS_VENDORS) {
      expect(sources.includes(`"${v.key}"`), `${v.key} named on the front page but absent from sources.ts`).toBe(true);
    }
  });
});

/**
 * THE STRIP NAMES EVERY SOURCE THE BOARD SERVES, AND ITS SENTENCE COUNTS THEM.
 *
 * Found 2026-09-27 on the homepage panel the owner likes: the strip rendered
 * ATS_VENDORS (fifteen) under "Every job here comes straight from these
 * systems" and "Read directly from all 15", while the board served nineteen
 * sources. Paylocity, UKG, ADP and JazzHR — about 100,000 postings, one in
 * eight — came from systems the panel did not show. Each named item was true;
 * the sentence was false by omission, which the config's own docblock on
 * UNMEASURED_ATS_SOURCES already forbids. The guards below pin the rule:
 *
 *   1. every SERVING source is a tile, and no DORMANT one is (USAJOBS while
 *      its secrets are unset serves nothing, and its absence is the point);
 *   2. the count in the sentence is the number of tiles above it, read from
 *      the same list, so the two cannot drift apart;
 *   3. the legend says how many sources it lists without a measured agent
 *      tier, instead of claiming the agent's reach on them;
 *   4. the component maps the serving list, pinned on comment-stripped code —
 *      a comment explaining the fix necessarily names ATS_VENDORS.
 *
 * TEETH (each applied to the component, run, restored): mapping ATS_VENDORS
 * again → 1 and 4 red (Paylocity missing, literal present); count from
 * ATS_VENDORS.length → 2 red ("all 15" beside nineteen tiles); the old legend
 * → 3 red.
 */
describe("the strip names every source the board serves, and its sentence counts them", () => {
  const live = Object.fromEntries(SERVING_SOURCES.map((v, i) => [v.key, 1_000 + i]));

  it("renders a tile for every serving source and none for a dormant one", async () => {
    route(facets(live));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("1,000")).toBeInTheDocument());
    for (const v of SERVING_SOURCES) expect(screen.getByText(v.label), v.label).toBeInTheDocument();
    expect(DORMANT_SOURCES.length, "not vacuous: something is dormant to keep out").toBeGreaterThan(0);
    for (const v of DORMANT_SOURCES) expect(screen.queryByText(v.label), `${v.label} is dormant`).toBeNull();
    // the four the old strip omitted are named, by name, so this cannot pass on a list that merely grew
    for (const v of UNMEASURED_ATS_SOURCES) expect(screen.getByText(v.label), v.label).toBeInTheDocument();
  });

  it("counts, in its sentence, exactly the tiles above it", async () => {
    route(facets(live));
    render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("1,000")).toBeInTheDocument());
    const n = SERVING_SOURCES.length;
    expect(n, "the board serves more than the fifteen measured platforms").toBeGreaterThan(ATS_VENDORS.length);
    expect(screen.getByText(new RegExp(`Read directly from all ${n} `))).toBeInTheDocument();
    expect(screen.queryByText(/Read directly from all 15 /)).toBeNull();
  });

  it("claims no agent reach on any source, measured or not — the legend that split them is gone", async () => {
    route(facets(live), true);
    const { container } = render(<AtsCoverage variant="strip" />);
    await waitFor(() => expect(screen.getByText("1,000")).toBeInTheDocument());
    expect(container.textContent ?? "").not.toMatch(/the agent/i);
    // Every unmeasured source is still named, for where its jobs come from.
    for (const v of UNMEASURED_ATS_SOURCES) expect(screen.getByText(v.label)).toBeInTheDocument();
  });

  it("maps the serving list, not the measured fifteen (comment-stripped)", () => {
    const src = codeOf(readFileSync(resolve(__dirname, "../components/AtsCoverage.tsx"), "utf8"));
    expect(src).toMatch(/const stripSources = order\(SERVING_SOURCES\)/);
    expect(src).toMatch(/\{stripSources\.map\(/);
    expect(src).toMatch(/count: stripSources\.length/);
    expect(src, "the strip must never fall back to the measured subset").not.toMatch(/order\(ATS_VENDORS\)\.map/);
  });
});

describe("the full layout counts the platforms it actually shows, with the sender live", () => {
  // Since the apply pivot the full layout is ONE card whatever the sender
  // says; these cases still render with the sender live, the state that once
  // drew the two-card split, so a split coming back reads as itself.
  // EVERY TEST ABOVE RENDERS THE OFFLINE BRANCH. `route()` defaults
  // senderOnline to false, and that branch renders ONE card built from
  // SERVING_SOURCES — which is why "names every platform the config carries"
  // passed for months while the online layout was wrong. The online branch
  // builds two cards from AUTO_VENDORS + CLICK_VENDORS (fifteen) and printed
  // them under a sentence reading "read straight from the 19 applicant
  // tracking systems BELOW", with a board-wide openTotal above them: measured
  // on the live page 2026-09-30, 754,763 over tiles summing to ~666,000,
  // Paylocity, UKG, ADP and JazzHR missing. These cases render the branch the
  // visitor with a live sender actually sees.
  it("names every SERVING source, not only the ones with a measured tier", async () => {
    route(facets({ greenhouse: 48_102 }), true);
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    for (const v of SERVING_SOURCES) {
      expect(screen.getByText(v.label), `${v.label} missing from the online layout`).toBeInTheDocument();
    }
    // the four that were absent, named so a regression reads as itself
    for (const v of UNMEASURED_ATS_SOURCES) {
      expect(screen.getByText(v.label), `${v.label} is served and must be shown`).toBeInTheDocument();
    }
  });

  it("does not show a DORMANT source — its absence is the point", async () => {
    route(facets({ greenhouse: 48_102 }), true);
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    for (const v of DORMANT_SOURCES) {
      expect(screen.queryByText(v.label), `${v.label} serves nothing and must not be listed`).not.toBeInTheDocument();
    }
  });

  // THE ASSERTION THAT WOULD HAVE CAUGHT IT. The sentence says "the N systems
  // below"; N came from SERVING_SOURCES while "below" came from two other
  // lists. Binding the printed number to the rendered labels is the only form
  // of this check that cannot drift, because it reads BOTH from the DOM.
  it("the number in the sentence equals the number of platforms rendered under it", async () => {
    route(facets({ greenhouse: 48_102 }, 561_004), true);
    render(<AtsCoverage />);
    await waitFor(() => expect(screen.getByText("48,102")).toBeInTheDocument());
    const shown = SERVING_SOURCES.filter((v) => screen.queryByText(v.label) !== null).length;
    expect(
      screen.getByText(new RegExp(`read straight from the ${shown} applicant tracking systems below`, "i")),
      `the sentence must claim ${shown} — the number of platforms actually on screen`,
    ).toBeInTheDocument();
  });
});
