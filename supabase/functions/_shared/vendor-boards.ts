// The boards catalogued under a source-scoped key (job-board .128), for functions without the catalogue. docs/shared-notes.md#s1124

/** `${source}:${token}` → the vendor's board name, for every JobSource that has `board`. */
export const SCOPED_BOARDS: Readonly<Record<string, string>> = {
  "ashby:REGENT-ashby": "REGENT",
  "bamboohr:modus-bamboohr": "modus",
  "jazzhr:system1-jazzhr": "system1",
  "bamboohr:pivotal-bamboohr": "pivotal",
  "jazzhr:rpm-jazzhr": "rpm",
  "ashby:apollo-ashby": "apollo",
  "greenhouse:forvismazars-greenhouse": "forvismazars",
  "ashby:momentic-ashby": "momentic",
  "ashby:weave-ashby": "weave",
  "greenhouse:greenpeace-greenhouse": "greenpeace",
  "bamboohr:applied-bamboohr": "applied",
  "bamboohr:verto-bamboohr": "verto",
  // job-board .138 (free jobs search R13): round 12's two collisions of different employers.
  "jazzhr:aristotle-jazzhr": "aristotle",
  "bamboohr:polar-bamboohr": "polar",
};

/** `${source}:${board, case folded}` → token. */
const BY_BOARD: ReadonlyMap<string, string> = new Map(
  Object.entries(SCOPED_BOARDS).map(([key, board]) => {
    const source = key.slice(0, key.indexOf(":"));
    return [`${source}:${board.toLowerCase()}`, key.slice(source.length + 1)] as const;
  }),
);

/** The name the vendor knows this board by: its `board` when the catalogue scoped it, else the token itself. */
export function vendorBoardOf(source: string, token: string): string {
  return SCOPED_BOARDS[`${source}:${token}`] ?? token;
}

/** The catalogue token for a board name a vendor link shows, when that board is scoped; null when it is not. */
export function scopedTokenFor(source: string, board: string): string | null {
  return BY_BOARD.get(`${source}:${board.toLowerCase()}`) ?? null;
}
