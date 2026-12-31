/**
 * THE CATALOGUE AS .123 LEFT IT: board .124's change (startup + corporate R3,
 * src/test/board-1230/startup-and-corporate-boards-from-open-registers-join-on-cleared-vendors.test.ts) undone. Older
 * catalogue tests judge the catalogue through this before as122 and their own chain, so each stays a statement about the
 * build it describes. .124 does two things, and this undoes each exactly:
 *  - cuts the 141 boards appended after .123's last (throws when they are not the last boards);
 *  - puts the one repointed board (Squire Technologies) back on its old vendor and name, in place.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
export const APPENDED_124 = [
  "greenhouse:btgpactual", "greenhouse:solarwinds", "ashby:ddn", "ashby:Relling", "greenhouse:triafederal",
  "ashby:openart", "greenhouse:viridiantherapeuticsinc", "greenhouse:quinstreet", "greenhouse:etechgroup",
  "greenhouse:atlasair", "greenhouse:fnsinc", "greenhouse:microsoftcorporation", "ashby:vegatech",
  "greenhouse:empowerpharmacy", "ashby:abaka.ai", "greenhouse:standishmanagement", "greenhouse:agilysys",
  "ashby:newtonx", "lever:rosaiclabs", "ashby:artificial-societies", "greenhouse:farmcreditbankoftexas",
  "greenhouse:si", "greenhouse:veritiongroupllc", "ashby:nowadays", "ashby:billgo", "ashby:hoyoverse",
  "lever:nuvacore", "greenhouse:archlynkllc", "ashby:quo", "greenhouse:ocmiinc", "ashby:tamarindbio",
  "ashby:kivo-health", "greenhouse:overwatch", "ashby:craniometrix", "ashby:lato", "greenhouse:cellink",
  "ashby:chariot", "ashby:hedge", "greenhouse:keystone", "ashby:pocket", "ashby:bolna", "ashby:Agave",
  "ashby:complif", "ashby:crowdvolt", "ashby:gather", "greenhouse:artisanpartners", "ashby:firstwork",
  "ashby:greatquestion", "ashby:avallon", "ashby:InscribeAI", "ashby:jiga", "greenhouse:activeops",
  "ashby:halluminate", "ashby:pasito", "ashby:onerobot", "lever:fintual", "ashby:fernstone", "greenhouse:tau",
  "ashby:boostly", "ashby:shasta", "ashby:forge", "greenhouse:tenant", "ashby:biorender-inc", "ashby:tolmo",
  "ashby:verahealth", "ashby:fours", "ashby:luminal", "ashby:commodityai", "greenhouse:courtyardinc",
  "ashby:mundo-ai", "ashby:korza", "greenhouse:ltse", "ashby:hypercubic", "ashby:amboras", "ashby:dili",
  "lever:culdesac", "ashby:Lucid-Bots", "ashby:upflow", "jazzhr:procdna", "ashby:artificialanalysis",
  "jazzhr:imperativecare", "greenhouse:spaceium", "ashby:brighterway", "ashby:variance", "ashby:Verne",
  "ashby:DiligenceSquared", "lever:hsag", "ashby:interfere", "ashby:zensors", "ashby:andromedasurgical",
  "ashby:dodo", "greenhouse:aon3d", "ashby:laminar-jobs", "ashby:Diode", "jazzhr:tripaccareers",
  "ashby:GovEagle", "ashby:answerthis", "ashby:praxisrobotics", "ashby:spherecast", "greenhouse:picnicai",
  "lever:jitxinc", "ashby:arini", "ashby:spur", "ashby:veritus", "ashby:proofofhuman",
  "ashby:generalastronautics", "bamboohr:instabug", "ashby:axiommath", "greenhouse:piramidalinc",
  "ashby:avent-industrial-inc", "lever:revenueanalytics", "jazzhr:coreshelltech", "ashby:pharos",
  "ashby:pax-historia", "ashby:reviserobotics", "ashby:jeevyfabrication", "ashby:mangodesk", "ashby:atrato",
  "ashby:depot", "ashby:archil", "greenhouse:newcibovitallc", "ashby:Axel", "lever:Farcast", "ashby:revion",
  "ashby:tuesday-labs", "ashby:tfc", "ashby:tekton-dynamics", "ashby:bootloop", "ashby:mux", "bamboohr:readyedu",
  "lever:Termius", "ashby:onechronos", "ashby:casco", "ashby:event-horizon-labs", "ashby:thundercompute",
  "ashby:misolabs", "ashby:tank-payments", "greenhouse:luminate", "ashby:snackpass", "ashby:phasebiolabs",
  "greenhouse:eab",
] as const;

/** [key in .124, the record it had in .123]. */
export const REPOINTED_124: ReadonlyArray<readonly [string, { name: string; source: string; token: string }]> = [
  ["ashby:getsquire", { name: "Getsquire", source: "lever", token: "getsquire" }],
];

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as123<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  const n = boards.length - APPENDED_124.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_124)) {
    throw new Error(`the catalogue does not end with .124's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  const out: T[] = boards.slice(0, n).map((s) => ({ ...s }));
  for (const [k, old] of REPOINTED_124) {
    const i = out.findIndex((s) => keyOf(s) === k);
    if (i < 0) throw new Error(`.124's repoint ${k} is not in the catalogue`);
    out[i] = { ...out[i], ...old };
  }
  return out;
}

/** The key .124 adds to RETIRED_TWIN_KEYS (the repoint keeps its token), last. */
export const TWINS_124 = ["lever:getsquire"] as const;

/** RETIRED_TWIN_KEYS as .123 left it: .124's key cut from the end (throws when it is not the last key). */
export function twins123(twins: readonly string[]): string[] {
  const n = twins.length - TWINS_124.length;
  if (JSON.stringify(twins.slice(n)) !== JSON.stringify(TWINS_124)) throw new Error(`RETIRED_TWIN_KEYS does not end with .124's: ${JSON.stringify(twins.slice(-3))}`);
  return twins.slice(0, n);
}
