/**
 * THE CATALOGUE AS .124 LEFT IT: board .125's change (free jobs search R3,
 * src/test/board-1230/uk-register-boards-join-on-cleared-vendors.test.ts) undone. Older catalogue tests judge the
 * catalogue through this before as123 and their own chain, so each stays a statement about the build it describes.
 * .125 only appends: this cuts the 48 boards appended after .124's last (EAB), and throws when they are not the last
 * boards. No board moves, is renamed or repointed, and RETIRED_TWIN_KEYS is unchanged, so there is no twins124.
 * (Kept beside the round's test, not in src/test/helpers/, which this round does not edit.)
 */
export const APPENDED_125 = [
  "greenhouse:eu~virginactivelimited", "greenhouse:jfrog", "ashby:kaluza", "greenhouse:globalrelay", "ashby:sitecore",
  "ashby:tekion", "ashby:sievo", "greenhouse:logicmonitor", "greenhouse:eu~nesta", "ashby:planhat", "ashby:microagi",
  "greenhouse:simpplr", "lever:haywardtyler", "greenhouse:equilend", "ashby:morse-micro", "lever:freebalance.com",
  "ashby:thredd", "lever:lucidworks", "ashby:plotly", "lever:quiq", "greenhouse:lookout", "ashby:tasman",
  "jazzhr:tait", "jazzhr:crossboundary", "jazzhr:starlims", "bamboohr:simplehuman", "jazzhr:monexusa",
  "bamboohr:columbusglobal", "jazzhr:forensicriskalliance", "bamboohr:prinovaeurope", "jazzhr:onefootball",
  "jazzhr:wolferesearch", "jazzhr:lumivero", "jazzhr:piercewashington", "bamboohr:guarantytrustbank",
  "bamboohr:omnibridgeway", "jazzhr:datatheorem", "bamboohr:panterra", "bamboohr:peermusic", "ashby:hyperscience",
  "bamboohr:torrentpharma", "bamboohr:essensys", "bamboohr:jeranex", "bamboohr:retailinsight", "bamboohr:sonovision",
  "ashby:fnatic", "greenhouse:liontree", "bamboohr:metricsearch",
] as const;

const keyOf = (s: { source: string; token: string }) => `${s.source}:${s.token}`;

export function as124<T extends { source: string; token: string; name: string }>(boards: readonly T[]): T[] {
  const n = boards.length - APPENDED_125.length;
  const tail = boards.slice(n).map(keyOf);
  if (JSON.stringify(tail) !== JSON.stringify(APPENDED_125)) {
    throw new Error(`the catalogue does not end with .125's appends: it ends ${JSON.stringify(tail.slice(-3))}`);
  }
  return boards.slice(0, n).map((s) => ({ ...s }));
}
