/**
 * NAMED EMPLOYER LISTS A WIDGET CAN BE LIMITED TO (owner, 2026-12-28: "Can we
 * put together a second chance jobs widget to share with him", for a partner
 * who runs a second-chance jobs site).
 *
 * A list is held here, in our code, and nowhere else. A host page picks one by
 * its id (data-list="scbc") and can never add an employer, a token or a label:
 * an unknown id is ignored and the board is the ordinary one.
 *
 * The only honest basis for such a list is a public, employer-level
 * commitment, cited with its link and the date we read it. It is said about
 * the company, never about one job, and never as "felon-friendly": a
 * background check may still apply, and some roles carry legal bars.
 *
 * SCBC: the Second Chance Business Coalition's member page, read 2026-12-28,
 * 55 members. The 25 below are the members we carry as exact matches, by
 * their board tokens (the board's company-suggest typeahead, same day; the
 * sweep is ~/.config/resumebooster/second-chance-2026-12-28/sweep.md). Left
 * out as uncertain: Walmart (our board is a sub-unit), Deloitte (country
 * boards), Virgin (we carry Virgin Hotels only). Carried but empty that day,
 * so not listed: Aon, KeHE, McDonald's, Visa.
 *
 * Pure: no React, no I/O.
 */

export interface ListedEmployer {
  /** The employer as the list names it. */
  name: string;
  /** Its board tokens, as the job board's `companies` filter takes them. */
  tokens: readonly string[];
}

export interface EmployerList {
  id: string;
  /** The list's own name, as its publisher writes it. */
  name: string;
  /** Where the list is published: the citation every notice links. */
  sourceUrl: string;
  /** The day we read the list (YYYY-MM-DD). */
  checked: string;
  /** The opaque utm_source a widget on this list tags its links with, never the host's name. */
  utmSource: string;
  employers: readonly ListedEmployer[];
}

export const SCBC_LIST: EmployerList = {
  id: "scbc",
  name: "Second Chance Business Coalition",
  sourceUrl: "https://secondchancebusinesscoalition.org/about",
  checked: "2026-12-28",
  utmSource: "partner-sc",
  employers: [
    { name: "Accenture", tokens: ["accenture~wd103~AccentureCareers", "accenture~wd103~AvanadeCareers"] },
    { name: "Allstate", tokens: ["allstate~wd5~allstate_careers", "allstate~wd5~Agent"] },
    { name: "AT&T", tokens: ["att~wd1~ATTGeneral"] },
    {
      name: "Bank of America",
      tokens: ["ghr~wd1~Lateral-US", "ghr~wd1~lateral-canada", "ghr~wd1~lateral-emea", "ghr~wd1~lateral-apac", "ghr~wd1~lateral-latam", "ghr~wd1~lateral-ba_continuum"],
    },
    { name: "BorgWarner", tokens: ["borgwarner~wd5~BorgWarner_Careers"] },
    { name: "ConEdison", tokens: ["ejcu~us6~CX_1035"] },
    { name: "CVS Health", tokens: ["cvshealth~wd1~CVS_Health_Careers"] },
    { name: "DICK'S Sporting Goods", tokens: ["dickssportinggoods~wd1~DSG"] },
    { name: "Gap", tokens: ["gapinc~wd1~GAPINC"] },
    { name: "General Motors", tokens: ["generalmotors~wd5~Careers_GM"] },
    { name: "The Home Depot", tokens: ["homedepot~wd5~careerdepot"] },
    { name: "JPMorgan Chase", tokens: ["jpmc~~CX_1001"] },
    { name: "Kroger", tokens: ["eluq~us2~CX_1"] },
    { name: "Lennar", tokens: ["lennar~wd1~lennar_jobs"] },
    { name: "LKQ", tokens: ["lkqcorp~wd5~ExternalCareerSite-LKQ"] },
    { name: "Macy's", tokens: ["ebwh~us2~CX_1001"] },
    { name: "Mastercard", tokens: ["mastercard~wd1~CorporateCareers", "mastercard~wd1~Campus"] },
    { name: "Micron", tokens: ["micron~wd1~external"] },
    { name: "NBCUniversal", tokens: ["NBCUniversal3"] },
    { name: "P&G", tokens: ["pg~wd5~1000"] },
    { name: "Prudential", tokens: ["prudential~wd3~prudential", "prudential~wd3~prudential_eastspring"] },
    { name: "Radius Recycling", tokens: ["recruiting2~SCH1011SSTL~02ac23c5-914c-4ab4-9851-dc1bc7bd9c94"] },
    { name: "Target", tokens: ["target~wd5~targetcareers"] },
    { name: "Texas Instruments", tokens: ["edbz~us2~CX_1"] },
    { name: "Xylem", tokens: ["xylem~wd5~xylem-careers"] },
  ],
};

/** Every list a widget may name, by id. */
export const EMPLOYER_LISTS: Readonly<Record<string, EmployerList>> = { [SCBC_LIST.id]: SCBC_LIST };
export const EMPLOYER_LIST_IDS = Object.keys(EMPLOYER_LISTS);
export type EmployerListId = string;

/** The list an id names, or null for anything else. */
export function employerList(id: unknown): EmployerList | null {
  if (typeof id !== "string") return null;
  return Object.prototype.hasOwnProperty.call(EMPLOYER_LISTS, id) ? EMPLOYER_LISTS[id] : null;
}

/** Every board token a list holds, in order, each once. */
export function listTokens(list: EmployerList): string[] {
  return [...new Set(list.employers.flatMap((e) => e.tokens))];
}

/** Whether a board row's token belongs to the list (a row the board returned for another reason gets no tag). */
export function listHasToken(list: EmployerList, token: unknown): boolean {
  return typeof token === "string" && list.employers.some((e) => e.tokens.includes(token));
}
