// @vitest-environment node
/**
 * A CUT POSTING TITLE ENDS AT A WHOLE PART, AND LEAVES NO BRACKET OPEN
 * (SEO audit 2026-12-22, S22-01; carried from 2026-12-08, S08-10).
 *
 * Read live with a Googlebot user agent on 2026-12-22: 11 of 60 sampled
 * posting pages served a <title> cut mid-phrase, often to keep a town beside
 * the employer ("Physical Therapy Assistant… — UMass Memorial Health,
 * Worcester"), and one left a bracket open ("Certified HHA (Home… — BAYADA
 * Home Health Care, Mount Kisco, NY"). The title builder now takes a tail
 * beside which the job title ends at the break between two of its parts
 * (a comma, a spaced dash, bar or slash, a bracketed part's edge) before it
 * cuts a word, and a word cut never leaves "(" or "[" open.
 *
 * The corpus is the two committed sets of served posting rows (463 of
 * 2026-11-08 and 500 of 2026-11-18, 963 rows). Measured on it with the
 * builder as it was: 164 titles ended in an ellipsis and 12 left a bracket
 * open; now 94 and 0, with every title still unique, inside the budget, and
 * at least as many naming their town.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import live from "../fixtures/posting-titles-2026-11-08.json";
import { postingEmployer, postingIdFromPath, postingPageTitle, postingPageTitleAvoiding, postingPathParts, type PostingRow } from "@/components/jobs/posting-page";

type Raw = { id?: string; path?: string; title: string; company: string | null; location: string | null; country: string | null; postedAt: string | null };
const served = JSON.parse(gunzipSync(readFileSync(join(__dirname, "../fixtures/served-postings-2026-11-18.json.gz"))).toString()) as Raw[];
const rows: PostingRow[] = [...(live.rows as Raw[]), ...served].map((r) => {
  const id = r.id ?? postingIdFromPath(r.path!)!;
  return { id, token: postingPathParts(id)?.token ?? null, title: r.title, company: r.company, location: r.location, country: r.country, postedAt: r.postedAt } as unknown as PostingRow;
});

const head = (t: string) => t.split(" — ")[0];
const leavesBracketOpen = (t: string) => {
  const h = head(t);
  return (h.match(/[([]/g) ?? []).length > (h.match(/[)\]]/g) ?? []).length;
};

const row = (over: Partial<PostingRow>): PostingRow => ({ country: "US", postedAt: "2026-12-10", ...over }) as PostingRow;

describe("the live titles of 2026-12-22", () => {
  it("end at a whole part instead of mid-phrase", () => {
    expect(postingPageTitle(row({ id: "workday:ummh~wd1~Careers:R26104208", title: "Physical Therapy Assistant, Medical Center, 40 Hour Days", company: "UMass Memorial Health", location: "Worcester" })))
      .toBe("Physical Therapy Assistant — UMass Memorial Health, Worcester");
    expect(postingPageTitle(row({ id: "workday:iqvia~wd1~IQVIA:R1526366", title: "Senior Software Engineer (React and AWS), Remote IQVIA Digital", company: "IQVIA", location: "Red Bank, NJ" })))
      .toBe("Senior Software Engineer (React and AWS) — IQVIA, Red Bank, NJ");
    expect(postingPageTitle(row({ id: "workday:santander~wd3~SantanderCareers:Req1633252-1", title: "Kundenberater I Filiale Sulzbach (MTZ) befristet (w/ m/ d)", company: "Santander", location: "Sulzbach", country: "DE" })))
      .toBe("Kundenberater I Filiale Sulzbach (MTZ) — Santander, Sulzbach");
  });

  it("leaves no bracket open where the old cut did, keeping the employer and the town", () => {
    const t = postingPageTitle(row({ id: "greenhouse:bayada:8985322002", title: "Certified HHA (Home Health Aide) 4-12hr Day Shift", company: "BAYADA Home Health Care", location: "Mount Kisco, NY" }));
    expect(t).toBe("Certified HHA — BAYADA Home Health Care, Mount Kisco, NY");
    expect(leavesBracketOpen(t)).toBe(false);
  });

  it("a title that fits whole is untouched (positive control)", () => {
    expect(postingPageTitle(row({ id: "greenhouse:acme:1", title: "Registered Nurse", company: "Acme Health", location: "Boston, MA" })))
      .toBe("Registered Nurse — Acme Health, Boston, MA");
  });
});

describe("the 963 served rows", () => {
  const taken = new Set<string>();
  const titles = rows.map((r) => { const t = postingPageTitleAvoiding(r, taken); taken.add(t); return t; });

  it("are read", () => {
    expect(rows.length).toBe(963);
  });

  it("no title leaves a bracket open (12 did)", () => {
    expect(titles.filter(leavesBracketOpen)).toEqual([]);
  });

  it("far fewer titles are cut mid-phrase (164 were)", () => {
    expect(titles.filter((t) => t.includes("…")).length).toBeLessThanOrEqual(100);
  });

  it("every title stays unique, inside the budget, and names its employer as often as before", () => {
    expect(new Set(titles).size).toBe(rows.length);
    expect(titles.filter((t) => t.length > 68)).toEqual([]);
    const named = rows.filter((r, i) => !postingEmployer(r) || titles[i].includes(postingEmployer(r))).length;
    expect(named).toBeGreaterThanOrEqual(959);
  });
});
