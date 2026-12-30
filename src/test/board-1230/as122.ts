/**
 * THE CATALOGUE AS .122 LEFT IT: board .123's change (startup + corporate R2,
 * src/test/board-1230/startup-and-corporate-boards-join-and-the-dead-ones-leave.test.ts) undone. Older catalogue tests
 * judge the catalogue through this before as121 and their own chain, so each stays a statement about the build it
 * describes. .123 does four things, and this undoes each exactly:
 *  - cuts the 19 boards appended after Parkland Health (throws when they are not the last boards);
 *  - puts the five repointed boards back on their old vendor, token and name, in place;
 *  - gives the three renamed namesakes their old names back;
 *  - puts the eleven pruned boards back at the index each held in .122 (throws when the board before it is not the
 *    one that preceded it in .122, so a later edit that moves them fails here, not silently).
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
export const APPENDED_123 = [
  "greenhouse:ninjaone", "greenhouse:amwins", "ashby:letterai", "ashby:within.ai", "ashby:vitable", "ashby:freshpaint",
  "lever:kavak", "ashby:nousresearch", "lever:vergesense", "greenhouse:emplifi", "ashby:ineffable", "ashby:verge-labs",
  "greenhouse:meruhealth", "ashby:wabi", "pinpoint:jobs-aligntech", "jazzhr:healthpeak", "jazzhr:instinctscience",
  "smartrecruiters:RentokilInitial1", "smartrecruiters:WynnResorts",
] as const;

/** [key in .123, the record it had in .122]. */
export const REPOINTED_123: ReadonlyArray<readonly [string, { name: string; source: string; token: string }]> = [
  ["ashby:doctolib", { name: "Doctolib", source: "greenhouse", token: "doctolib" }],
  ["ashby:captivateiq", { name: "CaptivateIQ", source: "lever", token: "captivateiq" }],
  ["ashby:gigs", { name: "Gigs", source: "greenhouse", token: "gigs" }],
  ["ashby:noom-inc", { name: "Noom US", source: "greenhouse", token: "noomgrowth" }],
  ["ashby:snyk", { name: "Snyk", source: "workday", token: "snyk~wd103~External" }],
];

/** [key, name in .122, name in .123]. */
export const RENAMED_123: ReadonlyArray<readonly [string, string, string]> = [
  ["oracle:fa-ewlx-saasfaprod1~ocs~CX_2", "Vodafone", "Vodafone Australia"],
  ["ashby:pylon", "Pylon", "Pylon Lending"],
  ["workday:idex~wd3~toutes-nos-offres-demploi", "Idex", "Idex (France)"],
];

/** [index in .122, name, source, token, the key before it in .122], ascending by index. */
export const PRUNED_123: ReadonlyArray<readonly [number, string, string, string, string]> = [
  [882, "Cursor", "ashby", "cursor", "greenhouse:current"],
  [1130, "Abnormal", "greenhouse", "abnormalsecurity", "ashby:1password"],
  [1216, "Apollo.io", "greenhouse", "apolloio", "greenhouse:allinc"],
  [1234, "Aiven", "greenhouse", "aiven36", "greenhouse:hillhousehome"],
  [1412, "Automattic Careers", "greenhouse", "automatticcareers", "greenhouse:arcinstitute"],
  [5976, "MetLife", "lever", "metlife", "lever:bumbleinc"],
  [6613, "Bolt", "lever", "boltjobs", "lever:ansatzcapital"],
  [8205, "Seismic", "ashby", "seismic-change.com", "ashby:screenverse"],
  [27786, "Aon Corporation", "icims", "jobs.aon.com", "icims:careers.americanintegrityinsurance.com"],
  [38371, "Constellation Energy Generation, LLC.", "icims", "jobs.constellationenergy.com", "icims:careers.siteone.com"],
  [38383, "PPL Corporation", "icims", "careers.pplweb.com", "icims:careers.normanregional.com"],
];

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as122<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  const n = boards.length - APPENDED_123.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_123)) {
    throw new Error(`the catalogue does not end with .123's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  const out: T[] = boards.slice(0, n).map((s) => ({ ...s }));
  for (const [k, old] of REPOINTED_123) {
    const i = out.findIndex((s) => keyOf(s) === k);
    if (i < 0) throw new Error(`.123's repoint ${k} is not in the catalogue`);
    out[i] = { ...out[i], ...old };
  }
  for (const [k, before, after] of RENAMED_123) {
    const i = out.findIndex((s) => keyOf(s) === k);
    if (i < 0 || out[i].name !== after) throw new Error(`.123's rename of ${k} to ${after} is not in the catalogue`);
    out[i] = { ...out[i], name: before };
  }
  for (const [idx, name, source, token, prev] of PRUNED_123) {
    if (out.some((s) => s.source === source && s.token === token)) throw new Error(`.123's pruned ${source}:${token} is still in the catalogue`);
    if (keyOf(out[idx - 1]) !== prev) throw new Error(`.123's pruned ${source}:${token} followed ${prev} in .122, not ${keyOf(out[idx - 1])}`);
    out.splice(idx, 0, { name, source, token } as T);
  }
  return out;
}

/** The keys .123 adds to RETIRED_TWIN_KEYS (the three repoints that keep their token), last. */
export const TWINS_123 = ["greenhouse:doctolib", "lever:captivateiq", "greenhouse:gigs"] as const;

/** RETIRED_TWIN_KEYS as .122 left it: .123's keys cut from the end (throws when they are not its last keys). */
export function twins122(twins: readonly string[]): string[] {
  const n = twins.length - TWINS_123.length;
  if (JSON.stringify(twins.slice(n)) !== JSON.stringify(TWINS_123)) throw new Error(`RETIRED_TWIN_KEYS does not end with .123's: ${JSON.stringify(twins.slice(-3))}`);
  return twins.slice(0, n);
}
