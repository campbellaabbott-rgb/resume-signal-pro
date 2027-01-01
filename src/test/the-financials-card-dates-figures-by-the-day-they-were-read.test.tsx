// @vitest-environment jsdom
/**
 * THE FINANCIALS CARD DATES FIGURES BY THE DAY THEY WERE READ (FACTS-05, the
 * bug sweep of 2026-11-18; migration a_companys_figures_name_the_day_they_were_read).
 *
 * The SEC card on an employer page ends "Figures loaded <date>.". Its reader,
 * get_company_financials, returned no load day, so the card fell back to one
 * fixed day, the day the whole table was first loaded in July, and printed it
 * under U-Haul's figures, which 20261112190000 re-read from SEC in November.
 *
 * On pglite, in the live order (the financials table and its first reader,
 * the readers' later rewrites, the employer key, 20261012101000, then this
 * file), with the table closed to the client roles as production has it
 * since 20261012130000:
 *   - the reader answers each row's own load day, so a row re-read in
 *     November says November and a row loaded in July keeps July;
 *   - anon still reads it through the reader, whose grants are restated;
 *   - the card prints that day, and a row that carries none prints no date
 *     line at all;
 *   - the file refuses to write over a reader that drifted from
 *     20261012101000, refuses to finish when no company answers a day, and
 *     changes nothing when it runs again.
 * On origin/main's code the reader answers no loaded_at and the card prints
 * the July day for every company, so the first four claims fail there; the
 * file itself does not exist there, so the last ones fail too.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import i18n from "i18next";
import { PublicCompanyCardView, financialsLoadedOn, readFinancials } from "@/components/jobs/PublicCompanyCard";
import { date as fmtDate } from "@/lib/format";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { loadCompanyShard } from "./helpers/company-shard";

vi.setConfig({ hookTimeout: 180_000, testTimeout: 60_000 });

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const mig = (prefix: string) => readFileSync(resolve(MIGRATIONS, files.find((f) => f.startsWith(prefix))!), "utf8");
// Selected by its title: the integrator assigns the final stamp.
const THIS_FILE = files.find((f) => f.endsWith("_a_companys_figures_name_the_day_they_were_read.sql"));
const FIX = THIS_FILE ? readFileSync(resolve(MIGRATIONS, THIS_FILE), "utf8") : "";

const strip = (sql: string) => sql.replace(/NOTIFY pgrst[^;]*;/g, "");

const STAND_INS = `
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text NOT NULL, company_token text NOT NULL, company text NOT NULL DEFAULT '',
    category text, country text, salary_currency text, salary_min_annual numeric, missing_since timestamptz,
    effective_posted timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.company_profiles (company_token text PRIMARY KEY, employee_count int, employee_basis text, yc_batch text);
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE TABLE public.job_board_company_snapshots (company_token text, snapshot_date date, company text NOT NULL DEFAULT '', open_roles int NOT NULL DEFAULT 0, PRIMARY KEY (company_token, snapshot_date));
`;

const UHAUL = "uhaul~wd1~UhaulJobs";
const BX_SITE = "blackstone~wd1~blackstone_careers";

// U-Haul's row was re-read from SEC on 2026-11-16 and stamped when
// 20261112190000 applied; Blackstone's has carried its July load since the seed.
const LOADS = `
  UPDATE public.company_financials SET updated_at = '2026-11-17 02:10:00+00' WHERE slug = 'uhaul';
  UPDATE public.company_financials SET updated_at = '2026-07-23 01:00:00+00' WHERE slug = 'blackstone';
`;
const POSTINGS = `
  INSERT INTO public.job_board_postings (id, source, company_token, company, category, country) VALUES
    ('workday:uhaul:1', 'workday', '${UHAUL}', 'U-Haul', 'operations', 'US'),
    ('workday:uhaul:2', 'workday', '${UHAUL}', 'U-Haul', 'retail', 'US'),
    ('workday:bx:1', 'workday', '${BX_SITE}', 'Blackstone', 'finance', 'US');
`;
// Closed to the client roles, as 20261012130000 left it on production: anon
// reaches the figures only through the reader.
const LOCK = `REVOKE ALL ON TABLE public.company_financials FROM PUBLIC, anon, authenticated;`;

async function chain(opts: { postings?: boolean; drift?: string } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STAND_INS);
  await db.exec(strip(mig("20260723021844_")));
  await db.exec(mig("20260827140000_"));
  await db.exec(mig("20261009160200_"));
  await db.exec(mig("20261012100000_"));
  await db.exec(strip(mig("20261012101000_")));
  await db.exec(LOADS);
  await db.exec(LOCK);
  if (opts.postings !== false) await db.exec(POSTINGS);
  if (opts.drift) await db.exec(opts.drift);
  return db;
}

type Answer = Record<string, unknown> | null;
const fin = async (db: PGlite, token: string): Promise<Answer> =>
  (await db.query<{ j: Answer }>("SELECT public.get_company_financials($1) AS j", [token])).rows[0].j;
const asAnon = async (db: PGlite, token: string): Promise<Answer> => {
  await db.exec("SET ROLE anon");
  try { return await fin(db, token); } finally { await db.exec("RESET ROLE"); }
};
const D = (day: string) => fmtDate(day, { lng: "en" });

let before: PGlite;
let after: PGlite;
beforeAll(async () => {
  [before, after] = await Promise.all([chain(), chain()]);
  await after.exec(strip(FIX));
});
afterAll(async () => { await i18n.changeLanguage("en"); });

describe("the reader names the day each row's figures were loaded", () => {
  it("positive control: before this file, the reader answers U-Haul's figures with no load day", async () => {
    const a = await fin(before, UHAUL);
    expect(a?.ticker).toBe("UHAL");
    expect(a).not.toHaveProperty("loaded_at");
  });

  it("answers November for U-Haul's row, re-read in November, and July for Blackstone's, loaded in July", async () => {
    expect(THIS_FILE, "the migration file is on this branch").toBeTruthy();
    expect((await fin(after, UHAUL))?.loaded_at).toBe("2026-11-17");
    expect((await fin(after, BX_SITE))?.loaded_at).toBe("2026-07-23");
    // Every other key is what the reader answered before.
    const { loaded_at: _day, ...rest } = (await fin(after, UHAUL)) ?? {};
    expect(rest).toEqual(await fin(before, UHAUL));
    // A board no row was matched to still gets no figures, and so no day.
    expect(await fin(after, "blackstone")).toBeNull();
    expect(await fin(after, "no-such-board")).toBeNull();
  });

  it("anon reads the day through the reader, which keeps its grants, while the table stays closed to anon", async () => {
    expect((await asAnon(after, UHAUL))?.loaded_at).toBe("2026-11-17");
    await after.exec("SET ROLE anon");
    try {
      await expect(after.query("SELECT slug FROM public.company_financials LIMIT 1")).rejects.toThrow(/permission denied/);
    } finally { await after.exec("RESET ROLE"); }
    const acl = (await after.query<{ anon: boolean; authed: boolean; svc: boolean; pub: boolean; def: boolean }>(`
      SELECT has_function_privilege('anon', 'public.get_company_financials(text)', 'EXECUTE') AS anon,
             has_function_privilege('authenticated', 'public.get_company_financials(text)', 'EXECUTE') AS authed,
             has_function_privilege('service_role', 'public.get_company_financials(text)', 'EXECUTE') AS svc,
             EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                      WHERE p.oid = 'public.get_company_financials(text)'::regprocedure
                        AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS pub,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.get_company_financials(text)'::regprocedure) AS def`)).rows[0];
    expect(acl).toEqual({ anon: true, authed: true, svc: true, pub: false, def: true });
  });

});

describe("the card prints that day, and no other", () => {
  it("prints November under figures loaded in November, never the July day", async () => {
    const card = readFinancials(await asAnon(after, UHAUL));
    expect(card).not.toBeNull();
    const { container } = render(<PublicCompanyCardView fin={card} />);
    expect(container.textContent).toContain(`Figures loaded ${D("2026-11-17")}.`);
    expect(container.textContent).not.toContain(D("2026-07-23"));
    expect(container.querySelector("[data-sec-loaded]")?.getAttribute("data-sec-loaded")).toBe("2026-11-17");
  });

  it("prints July under figures loaded in July, because the row says July", async () => {
    const card = readFinancials(await fin(after, BX_SITE));
    expect(card?.loaded_at).toBe("2026-07-23");
    const { container } = render(<PublicCompanyCardView fin={card} />);
    expect(container.textContent).toContain(`Figures loaded ${D("2026-07-23")}.`);
  });

  it("prints no date line for a row the reader gives no day, and keeps the source line", async () => {
    const card = readFinancials(await fin(before, UHAUL));
    expect(card).not.toBeNull();
    expect(financialsLoadedOn(card!)).toBeNull();
    const { container } = render(<PublicCompanyCardView fin={card} />);
    expect(container.querySelector("[data-sec-loaded]")).toBeNull();
    expect(container.textContent).not.toMatch(/Figures loaded/);
    expect(container.textContent).not.toContain(D("2026-07-23"));
    expect(container.textContent).toContain("U-Haul Holding Co /NV/'s own SEC filings");
  });

  it("prints the day in the reader's language", async () => {
    loadCompanyShard(["de"]);
    await i18n.changeLanguage("de");
    try {
      const { container } = render(<PublicCompanyCardView fin={readFinancials(await fin(after, UHAUL))} />);
      expect(container.textContent).toContain(`Zahlen geladen am ${fmtDate("2026-11-17", { lng: "de" })}.`);
      expect(container.textContent).toMatch(/Zahlen geladen am 17\. Nov\.? 2026\./);
    } finally { await i18n.changeLanguage("en"); }
  });
});

describe("the migration", () => {
  it("changes nothing when it runs a second time", async () => {
    expect(THIS_FILE).toBeTruthy();
    const once = await fin(after, UHAUL);
    expect(once).toHaveProperty("loaded_at", "2026-11-17");
    await after.exec(strip(FIX));
    expect(await fin(after, UHAUL)).toEqual(once);
  });

  it("refuses to write over a reader that drifted from 20261012101000, and leaves it as it was", async () => {
    const drifted = `CREATE OR REPLACE FUNCTION public.get_company_financials(p_token text) RETURNS jsonb
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT COALESCE((SELECT jsonb_build_object('ticker', f.ticker, 'series', f.series)
          FROM public.company_financials f WHERE f.slug = split_part(p_token, '~', 1) LIMIT 1), 'null'::jsonb);
      $$;`;
    const db = await chain({ drift: drifted });
    try {
      expect(THIS_FILE).toBeTruthy();
      await expect(db.exec(strip(FIX))).rejects.toThrow(/has drifted from 20261012101000/);
      expect(await fin(db, UHAUL)).not.toHaveProperty("loaded_at");
    } finally { await db.close(); }
  });

  it("refuses to finish when no company with figures and a board answers a day", async () => {
    const db = await chain({ postings: false });
    try {
      expect(THIS_FILE).toBeTruthy();
      await expect(db.exec(strip(FIX))).rejects.toThrow(/no company with SEC figures and a board answered/);
    } finally { await db.close(); }
  });
});
