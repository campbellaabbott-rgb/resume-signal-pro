/**
 * THE TITLE AND DESCRIPTION OF THE BOARD'S INDEXED PAGES, ONE BUILDER FOR BOTH
 * RENDERERS (SEO-007, R3).
 *
 * The bake and the React page wrote different heads for the same address:
 * /jobs/company/dominos baked "Domino's jobs: 23,789 open roles from their own
 * hiring system" and React replaced it with "Domino's jobs: open roles from
 * their own hiring system"; the field pages and /jobs differed the same way;
 * an agency's page baked "roles listed by a staffing agency" while React said
 * "open roles from their own hiring system" (it had no agency branch).
 *
 * Every head here is built from main-locale keys (jobsPage.*, read by the
 * bake from en.json, and from the company shard for the federal listing
 * site's own words), with English defaults that are the bake's own sentences
 * — scripts/prerender-pages.mjs companyLanderPage for the company pages,
 * which src/test/seo-react-one-head-per-address.test.tsx holds equal to this
 * builder for every kind, with and without a count. React reads it for an
 * address it renders without a baked head (an SPA navigation); on a load of a
 * baked file it keeps the baked words (SEO.tsx preferBakedHead).
 *
 * `n` is always the figure already formatted for the reader's language (or
 * the bake's margined "85,000+" claim); null prints the count-free sentence.
 */

/** i18next's t(key, defaultValue, vars) shape; the bake passes a reader over EN_LOCALE. */
export type HeadT = (key: string, defaultValue: string, vars?: Record<string, unknown>) => string;

export interface BoardHead {
  title: string;
  description: string;
}

/** The SERP budget the bake applies: the name stays whole, the source phrase gives way first, then the count. */
export const BOARD_TITLE_MAX = 68;
const fit = (...options: string[]) => options.find((o) => o.length <= BOARD_TITLE_MAX) ?? options[options.length - 1];

/**
 * DESCRIPTIONS BUILT UP TO THE SNIPPET BUDGET, NEVER CUT (OBS-2), AS THE BAKE
 * BUILDS THEM: the first option that fits 160 characters, else the last. The
 * shorter options are taken from the localized sentence itself, so every
 * language gives way the same way: its first sentence (the call to action
 * goes), then the clause before a mark that follows the name.
 */
export const BOARD_DESCRIPTION_MAX = 160;
const snip = (...options: string[]) => {
  const opts = options.filter((o) => o.length > 0);
  return opts.find((o) => o.length <= BOARD_DESCRIPTION_MAX) ?? opts[opts.length - 1] ?? "";
};
/** Where the name last ends in `s` (0 when it is absent), so a period inside a name never ends a sentence. */
const afterName = (s: string, name: string) => {
  const i = name ? s.lastIndexOf(name) : -1;
  return i < 0 ? 0 : i + name.length;
};
/** The first sentence of `s` (to its first full stop or danda after the name), or "" when it has only one. */
const firstSentence = (s: string, name: string) => {
  const m = /[.\u0964](?=\s|$)/.exec(s.slice(afterName(s, name)));
  if (!m) return "";
  const end = afterName(s, name) + m.index + 1;
  return end < s.length ? s.slice(0, end) : "";
};
/** The text before the first `mark` after the name's first appearance, closed with the sentence's own stop. */
const clauseBefore = (s: string, name: string, mark: string) => {
  const from = name ? Math.max(0, s.indexOf(name)) + name.length : 0;
  const i = s.indexOf(mark, from);
  if (i < 0) return "";
  const stop = /\u0964/.test(s) ? "\u0964" : ".";
  return `${s.slice(0, i).trimEnd()}${stop}`;
};

export type CompanyHeadKind = "employer" | "agency" | "usajobs";

/**
 * A company page. `name` is the board's display name; `possessive` its
 * possessive ("Domino's", never "Domino's's"). For the federal listing site
 * `usajobsH1` and `capLine` are the company shard's own sentences.
 */
export function companyBoardHead(o: {
  kind: CompanyHeadKind;
  name: string;
  possessive: string;
  n: string | null;
  t: HeadT;
  usajobsH1?: string;
  capLine?: string;
  /**
   * An employer's own board only (get-found round 11): the fields and
   * countries one get_company_intel read ranks first (display labels, in
   * order), whether it holds roles in fields it does not name, the day `n`
   * was counted and the day the read was made (YYYY-MM-DD; the description is
   * dated only when they are one day). Pass it only when the bake's sameScope
   * test passes (a board that is its own hiring system, the read's fields
   * holding no more roles than `n`); `fieldsMore` false only when those fields
   * hold every role (fieldsTotal === n). The bake passes the read
   * it printed; React's SPA call passes nothing and gets the count-only head
   * (on a baked file it keeps the baked head).
   */
  facts?: { fields: readonly string[]; fieldsMore: boolean; exact?: boolean; countries?: readonly string[]; countedOn: string | null; readOn?: string | null } | null;
}): BoardHead {
  const { kind, name: company, possessive: companyPossessive, n, t } = o;
  const v = { company, companyPossessive, n };
  if (kind === "usajobs") {
    const h1 = o.usajobsH1 ?? "";
    const full = n
      ? t("jobsPage.usajobsSeoDescriptionCount", "{{n}} federal openings listed on USAJOBS, each naming its agency. {{cap}} Check your resume's fit free.", { n, cap: o.capLine ?? "" })
      : t("jobsPage.usajobsSeoDescription", "Federal openings listed on USAJOBS, each naming its agency. {{cap}} Check your resume's fit free.", { cap: o.capLine ?? "" });
    return {
      title: n ? fit(t("jobsPage.usajobsSeoTitleCount", "{{h1}}: {{n}} roles", { h1, n }), h1) : h1,
      description: snip(full, firstSentence(full, "")),
    };
  }
  if (kind === "agency") {
    return {
      title: n
        ? fit(
            t("jobsPage.agencySeoTitleCount", "{{company}} jobs: {{n}} roles listed by a staffing agency", v),
            t("jobsPage.agencySeoTitleCountShort", "{{company}} jobs: {{n}} roles", v),
            t("jobsPage.companySeoTitleShort", "{{company}} jobs", v),
          )
        : fit(t("jobsPage.agencySeoTitle", "{{company}} jobs: roles listed by a staffing agency", v), t("jobsPage.companySeoTitleShort", "{{company}} jobs", v)),
      description: (() => {
        const bare = t("jobsPage.agencySeoDescription", "Roles listed by {{company}}, a staffing agency: roles are usually for its clients. Check your resume's fit free before you apply.", v);
        const full = n ? t("jobsPage.agencySeoDescriptionCount", "{{n}} roles listed by {{company}}, a staffing agency: roles are usually for its clients. Check your resume's fit free before you apply.", v) : bare;
        return snip(full, firstSentence(full, company), clauseBefore(bare, company, ":"));
      })(),
    };
  }
  const f = kind === "employer" && n && o.facts?.fields?.length ? o.facts : null;
  const field = f ? f.fields[0] : null;
  const fieldTitle = f
    ? [f.fieldsMore || f.fields.length > 1 || f.exact !== true
        ? t("jobsPage.companySeoTitleCountFieldMore", "{{company}} jobs: {{n}} open roles in {{field}} and more", { ...v, field })
        : t("jobsPage.companySeoTitleCountField", "{{company}} jobs: {{n}} open roles in {{field}}", { ...v, field })]
    : [];
  const day = f && typeof f.countedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f.countedOn) && f.countedOn === f.readOn ? f.countedOn : null;
  const countries = f?.countries ?? [];
  const factDescriptions = f && day
    ? [
        ...(countries.length
          ? [t("jobsPage.companySeoDescriptionFactsCountries", "{{n}} open roles at {{company}}, counted {{day}}. Top fields: {{fields}}. Top countries: {{countries}}. Read from {{companyPossessive}} own hiring system.", { ...v, day, fields: f.fields.join(", "), countries: countries.join(", ") })]
          : []),
        t("jobsPage.companySeoDescriptionFacts", "{{n}} open roles at {{company}}, counted {{day}}. Top fields: {{fields}}. Read from {{companyPossessive}} own hiring system.", { ...v, day, fields: f.fields.join(", ") }),
      ]
    : [];
  return {
    title: n
      ? fit(
          ...fieldTitle,
          t("jobsPage.companySeoTitleCount", "{{company}} jobs: {{n}} open roles from their own hiring system", v),
          t("jobsPage.companySeoTitleCountShort", "{{company}} jobs: {{n}} open roles", v),
          t("jobsPage.companySeoTitleShort", "{{company}} jobs", v),
        )
      : fit(t("jobsPage.companySeoTitle", "{{company}} jobs: open roles from their own hiring system", v), t("jobsPage.companySeoTitleShort", "{{company}} jobs", v)),
    description: (() => {
      const full = n
        ? t("jobsPage.companySeoDescriptionCount", "{{n}} open roles at {{company}}, read from {{companyPossessive}} own hiring system. Check your resume's fit free before you apply.", v)
        : t("jobsPage.companySeoDescription", "Open roles at {{company}}, read from {{companyPossessive}} own hiring system. Check your resume's fit free before you apply.", v);
      // A long name: "read from its own hiring system", then the count and the name alone.
      const vIts = { ...v, companyPossessive: t("jobsPage.companySeoPossessiveIts", "its", v) };
      const its = n
        ? t("jobsPage.companySeoDescriptionCount", "{{n}} open roles at {{company}}, read from {{companyPossessive}} own hiring system. Check your resume's fit free before you apply.", vIts)
        : t("jobsPage.companySeoDescription", "Open roles at {{company}}, read from {{companyPossessive}} own hiring system. Check your resume's fit free before you apply.", vIts);
      return snip(...factDescriptions, full, firstSentence(full, company), firstSentence(its, company), clauseBefore(full, company, ", "));
    })(),
  };
}

/**
 * THE FACTS A BAKED COMPANY HEAD NAMED (get-found round 12). The bake writes
 * them into the page's head (scripts/prerender-pages.mjs companyLanderPage,
 * COMPANY_HEAD_FACTS_ID) only when its gate passed, because only the bake
 * knows which read it held; `parseCompanyHeadFacts` hands them to
 * companyBoardHead's `facts`, which then builds the baked head. Null for
 * another page's script, a count that is not this page's, or anything
 * malformed. React's company page does not call it yet (Jobs.tsx is held by
 * another lane); round 12 ships the bake half and this reader.
 */
export const COMPANY_HEAD_FACTS_ID = "rb-company-head-facts";

export type CompanyHeadFacts = { fields: string[]; fieldsMore: boolean; exact: boolean; countries: string[]; countedOn: string | null; readOn: string | null };

export function parseCompanyHeadFacts(text: string | null | undefined, path: string, n: number | null): CompanyHeadFacts | null {
  if (!text) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  const strings = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string" && x) ? (v as string[]) : null);
  const fields = strings(o.fields);
  const countries = strings(o.countries ?? []);
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  if (o.path !== path || typeof o.n !== "number" || o.n !== n || !fields?.length || fields.length > 3 || !countries || countries.length > 3 || typeof o.exact !== "boolean") return null;
  return { fields, fieldsMore: !o.exact, exact: o.exact, countries, countedOn: day(o.countedOn), readOn: day(o.readOn) };
}

/**
 * THE SERP TITLE BUDGET OF THE FIELD PAGES AND THE BOARD (get-found round 4,
 * 2026-12-30). A results page shows about 60 characters of a title; the 68
 * above is the company pages' older budget (their whole name stays). The field
 * and board titles are built up to 60, never cut.
 */
export const SERP_TITLE_MAX = 60;
const fitTo = (max: number, ...options: string[]) => {
  const opts = options.filter((o) => o.length > 0);
  // None fits: the shortest, never the last (review, round 4).
  return opts.find((o) => o.length <= max) ?? opts.reduce((a, b) => (b.length < a.length ? b : a), opts[0] ?? "");
};

/** A role name as a title prints it: "Registered Nurse", "UX Designer", "HR Business Partner". */
const MINOR_WORDS = new Set(["and", "of", "the", "for", "in", "to"]);
const UPPER_WORDS = new Set(["ai", "hr", "it", "qa", "ui", "ux", "rn", "lpn", "cna", "sdr", "bdr", "devops"]);
export function roleTitleCase(role: string): string {
  return String(role ?? "")
    .trim()
    .split(/\s+/)
    .map((w, i) => (w === "devops" ? "DevOps" : UPPER_WORDS.has(w.toLowerCase()) ? w.toUpperCase() : i > 0 && MINOR_WORDS.has(w) ? w : w ? `${w[0].toUpperCase()}${w.slice(1)}` : w))
    .join(" ");
}

/** A role name inside a sentence: lower case, its acronyms kept ("ai engineer" -> "AI engineer"). */
export function roleProse(role: string): string {
  return String(role ?? "")
    .trim()
    .split(/\s+/)
    .map((w) => (w.toLowerCase() === "devops" ? "DevOps" : UPPER_WORDS.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase()))
    .join(" ");
}

/** "a", "a and b": the roles in a description. English on purpose: only the English bake passes roles; React passes none. */
const andRoles = (roles: readonly string[]) => (roles.length <= 1 ? roles.join("") : `${roles.slice(0, -1).join(", ")} and ${roles[roles.length - 1]}`);

/**
 * A field page (/jobs/field/<slug>). `n` is the bake's margined claim
 * ("85,000+"), `exact` the formatted count for the description, `boards`
 * the formatted board count and `countsDay` the bake's dated clause; React
 * passes none of them and prints the count-free sentences.
 *
 * `roles` (get-found round 4): the role names a searcher types ("registered
 * nurse") that THIS page links to an opening of its own (the bake's
 * landerRoleLinks), most-searched first. A role the page does not link is
 * never in its head, so the title cannot promise a role the page does not
 * show. React passes none, and its head names none.
 */
export function fieldBoardHead(o: { label: string; t: HeadT; n?: string | null; exact?: string | null; boards?: string | null; countsDay?: string | null; roles?: readonly string[] | null }): BoardHead {
  const { label: category, t } = o;
  const v = { category, n: o.n, exact: o.exact, boards: o.boards, countsDay: o.countsDay };
  const roles = (o.roles ?? []).filter((r) => typeof r === "string" && r.trim()).slice(0, 2);
  const lead = o.exact && o.countsDay
    ? t("jobsPage.landerSeoDescriptionLeadCount", "{{exact}} live {{category}} openings, {{countsDay}}", v)
    : t("jobsPage.landerSeoDescriptionLead", "Live {{category}} openings", v);
  const boards = o.boards ? t("jobsPage.landerSeoDescriptionBoards", ", from {{boards}} company job boards", v) : "";
  const tail = t("jobsPage.landerSeoDescriptionTail", ", each read from the hiring system that published it.", v);
  // Null when the page names fewer than k roles: that option is not offered.
  const rolesClause = (k: number) => (roles.length >= k && k > 0
    ? t("jobsPage.landerSeoDescriptionRoles", ", including {{roles}} roles", { ...v, roles: andRoles(roles.slice(0, k).map(roleProse)) })
    : null);
  const withRoles = (k: number, rest: string) => {
    const c = rolesClause(k);
    return c === null ? "" : `${lead}${c}${rest}${tail}`;
  };
  const titled = (k: number) => roles.slice(0, k).map(roleTitleCase).join(", ");
  const titleRoles = (k: number) => (roles.length >= k
    ? [
        o.n ? t("jobsPage.landerSeoTitleCountRoles", "{{n}} {{category}} Jobs: {{roles}} & More", { ...v, roles: titled(k) }) : "",
        t("jobsPage.landerSeoTitleRoles", "{{category}} Jobs: {{roles}} & More", { ...v, roles: titled(k) }),
      ]
    : []);
  const countTitle = o.n
    ? t("jobsPage.landerSeoTitleCount", "{{category}} Jobs — {{n}} Live Openings", v)
    : t("jobsPage.landerSeoTitle", "{{category}} Jobs — Live Openings from Company Boards", v);
  // A long label's count-free title is 61-67 characters: the short form then.
  const shortTitle = t("jobsPage.landerSeoTitleShort", "{{category}} Jobs — Live Openings", v);
  return {
    // Count and role first, then the role alone, then the count alone: what a
    // searcher typed is worth more in the title than the size of the field.
    title: roles.length
      ? fitTo(SERP_TITLE_MAX, ...titleRoles(2), ...titleRoles(1), countTitle, shortTitle)
      : fitTo(SERP_TITLE_MAX, countTitle, shortTitle),
    // The roles before the board count: the count of boards is on the page,
    // the role is what the searcher typed.
    description: snip(
      withRoles(2, boards),
      withRoles(1, boards),
      withRoles(2, ""),
      withRoles(1, ""),
      `${lead}${boards}${tail}`,
      `${lead}${tail}`,
    ),
  };
}

/**
 * The board (/jobs). `n` and `boards` are the bake's margined claims for the
 * title; `exact`, `exactBoards` and `asOf` (get-found round 4) the exact
 * figures and their day for the description, which the baked body prints in
 * the same words. React passes none and prints the count-free sentences.
 */
export function jobsBoardHead(o: { t: HeadT; n?: string | null; boards?: string | null; exact?: string | null; exactBoards?: string | null; asOf?: string | null }): BoardHead {
  const { t } = o;
  const v = { n: o.n, boards: o.boards };
  const phrase = jobsBoardPhrase(o);
  const title = o.n
    ? fitTo(
        SERP_TITLE_MAX,
        o.boards ? t("jobsPage.seoTitleCountBoards", "{{n}} Live Jobs From {{boards}} Company Job Boards", v) : "",
        t("jobsPage.seoTitleCount", "Live Job Board — {{n}} Openings Direct From Company Career Pages", v),
        t("jobsPage.seoTitle", "Live Job Board — Openings Direct From Company Career Pages", v),
      )
    : t("jobsPage.seoTitle", "Live Job Board — Openings Direct From Company Career Pages", v);
  return {
    title,
    description: snip(
      t("jobsPage.seoDescription", "Browse {{phrase}}, each read from the hiring system that published it, never copied from another job board. No dated posting older than 30 days.", { phrase }),
      t("jobsPage.seoDescriptionShort", "Browse {{phrase}}, each read from the hiring system that published it.", { phrase }),
      // An undated reading ("as of the last build that could read the board") is long: the phrase without it.
      t("jobsPage.seoDescriptionShort", "Browse {{phrase}}, each read from the hiring system that published it.", { phrase: jobsBoardPhrase({ ...o, asOf: null }) }),
    ),
  };
}

/**
 * The phrase the board's description and its baked body share: the exact
 * figures with their day when the bake has them, else the margined claims,
 * else none.
 */
export function jobsBoardPhrase(o: { t: HeadT; n?: string | null; boards?: string | null; exact?: string | null; exactBoards?: string | null; asOf?: string | null }): string {
  const { t } = o;
  const n = o.exact ?? o.n ?? null;
  const boards = o.exact ? (o.exactBoards ?? null) : (o.boards ?? null);
  const base = n && boards
    ? t("jobsPage.seoPhraseCountBoards", "{{n}} live openings across {{boards}} company job boards", { n, boards })
    : n
      ? t("jobsPage.seoPhraseCount", "{{n}} live openings", { n })
      : t("jobsPage.seoPhrase", "live openings from companies' own job boards", {});
  return n && o.asOf ? t("jobsPage.seoPhraseAsOf", "{{phrase}} ({{asOf}})", { phrase: base, asOf: o.asOf }) : base;
}

/**
 * A "<field> jobs in <city>" page (/jobs/field/<slug>/<city-st>, get-found
 * round 5). `place` is "Chicago, IL". `n` is the margined claim for the title
 * ("1,100+"), `exact` the formatted count and `countsDay` the dated clause
 * ("counted 2026-12-30") for the description, the same figures the body
 * prints. `roles` are FIELD_ROLES names a row ON THIS PAGE names, most
 * searched first (fieldHeadRoles), so the title never promises a role the
 * page does not list. Built up to SERP_TITLE_MAX and BOARD_DESCRIPTION_MAX,
 * never cut. React passes the live read's own figures, or none.
 */
export function fieldCityBoardHead(o: { label: string; place: string; t: HeadT; n?: string | null; exact?: string | null; countsDay?: string | null; roles?: readonly string[] | null }): BoardHead {
  const { label: category, place, t } = o;
  const v = { category, place, n: o.n, exact: o.exact, countsDay: o.countsDay };
  const roles = (o.roles ?? []).filter((r) => typeof r === "string" && r.trim()).slice(0, 2);
  const titleRoles = (k: number) => (roles.length >= k && k > 0
    ? [t("jobsPage.cityLanderSeoTitleRoles", "{{category}} Jobs in {{place}}: {{roles}} & More", { ...v, roles: roles.slice(0, k).map(roleTitleCase).join(", ") })]
    : []);
  const countTitle = o.n ? t("jobsPage.cityLanderSeoTitleCount", "{{n}} {{category}} Jobs in {{place}}", v) : "";
  const bareTitle = t("jobsPage.cityLanderSeoTitle", "{{category}} Jobs in {{place}}", v);
  const counted = o.exact && o.countsDay
    ? t("jobsPage.cityLanderSeoDescriptionCount", "{{exact}} live {{category}} openings in {{place}}, {{countsDay}}, each read from the hiring system that published it.", v)
    : "";
  const bare = t("jobsPage.cityLanderSeoDescription", "Live {{category}} openings in {{place}}, each read from the hiring system that published it. Check your resume's fit free before you apply.", v);
  return {
    // The role a searcher typed first, then the count, then the field and place alone.
    title: fitTo(SERP_TITLE_MAX, ...titleRoles(2), ...titleRoles(1), countTitle, bareTitle),
    description: snip(counted, bare, firstSentence(bare, place)),
  };
}

/**
 * A demand hub's head (/jobs/remote, /jobs/entry-level, /jobs/part-time,
 * /jobs/second-chance, /jobs/no-degree; get-found round 6). `key` is the
 * hub's locale stem (jobsPage.hubs.<key>.*), `defaults` its English. `n` is
 * the title's claim ("10,000+" for a floor the board capped, "1,100+" for a
 * margined exact count), `exact` the count as the body prints it and
 * `countsDay` the dated clause, the same figures the body prints. React
 * passes the live read's own figures, or none. Built up to SERP_TITLE_MAX and
 * BOARD_DESCRIPTION_MAX, never cut.
 */
export function demandHubBoardHead(o: {
  key: string;
  t: HeadT;
  defaults: { seoTitle: string; seoTitleCount: string; seoDescription: string; seoDescriptionCount: string };
  n?: string | null;
  exact?: string | null;
  countsDay?: string | null;
}): BoardHead {
  const { t, key, defaults } = o;
  const v = { n: o.n, exact: o.exact, countsDay: o.countsDay };
  const k = (leaf: string) => `jobsPage.hubs.${key}.${leaf}`;
  const countTitle = o.n ? t(k("seoTitleCount"), defaults.seoTitleCount, v) : "";
  const bareTitle = t(k("seoTitle"), defaults.seoTitle, v);
  const counted = o.exact && o.countsDay ? t(k("seoDescriptionCount"), defaults.seoDescriptionCount, v) : "";
  const bare = t(k("seoDescription"), defaults.seoDescription, v);
  return {
    title: fitTo(SERP_TITLE_MAX, countTitle, bareTitle),
    description: snip(counted, bare, firstSentence(bare, "")),
  };
}

/**
 * A city page's head (/jobs/in/<city>; get-found round 16). `defaults` is the
 * page's English (src/data/city-pages.ts CITY_PAGE_EN), the keys
 * jobsPage.cityPage.*. `n` is the title's claim ("10,000+" for a floor the
 * board capped, "7,700+" for a margined exact count), `exact` the count as the
 * body prints it, `countsDay` the dated clause and `fields` the labels of the
 * top fields the body lists, largest first. Built up to SERP_TITLE_MAX and
 * BOARD_DESCRIPTION_MAX, never cut.
 */
export function cityBoardHead(o: {
  place: string;
  t: HeadT;
  defaults: { seoTitle: string; seoTitleCount: string; seoTitleFields: string; seoDescription: string; seoDescriptionCount: string };
  n?: string | null;
  exact?: string | null;
  countsDay?: string | null;
  fields?: readonly string[] | null;
  /** The key group the five lines are read from: the city pages' own, a town page's (get-found round 19, "jobsPage.townPage"), or a city x hub page's (round 20, "jobsPage.cityHubPage.<hub key>"). */
  keys?: "jobsPage.cityPage" | "jobsPage.townPage" | `jobsPage.cityHubPage.${string}`;
  /** More values the lines may name (a town page's {{metro}}). */
  vars?: Record<string, string>;
}): BoardHead {
  const { t, place, defaults } = o;
  const v = { ...(o.vars ?? {}), place, n: o.n, exact: o.exact, countsDay: o.countsDay };
  const group = o.keys ?? "jobsPage.cityPage";
  const k = (leaf: string) => `${group}.${leaf}`;
  const fields = (o.fields ?? []).filter((f) => typeof f === "string" && f.trim()).slice(0, 2);
  const fieldTitle = (m: number) => (o.n && fields.length >= m && m > 0
    ? [t(k("seoTitleFields"), defaults.seoTitleFields, { ...v, fields: fields.slice(0, m).join(", ") })]
    : []);
  const countTitle = o.n ? t(k("seoTitleCount"), defaults.seoTitleCount, v) : "";
  const bareTitle = t(k("seoTitle"), defaults.seoTitle, v);
  const counted = o.exact && o.countsDay ? t(k("seoDescriptionCount"), defaults.seoDescriptionCount, v) : "";
  const bare = t(k("seoDescription"), defaults.seoDescription, v);
  return {
    title: fitTo(SERP_TITLE_MAX, ...fieldTitle(2), ...fieldTitle(1), countTitle, bareTitle),
    description: snip(counted, bare, firstSentence(bare, place)),
  };
}
