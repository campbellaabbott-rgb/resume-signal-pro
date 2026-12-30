# /companies rounds: register

Plan: `~/.config/resumebooster/companies-50-rounds-2026-12-28.md` (owner 2026-12-28, 50 rounds; owner
2026-12-30: "Keep upgrading the companies page do 40 rounds", rounds 8-47).

Rounds 1-7 were merged to main in PR #195 (f8f31653e) and wrote no register: their record is their commit
messages (`git log --oneline origin/main --grep="/companies round"`). This file starts at round 8.

Standing rules every round: every figure real, sourced and dated; a missing value shows nothing; never our own
grade or score; no investment language; 9 locales; the entry bundle does not grow; one independent reviewer per
round, every HIGH and MEDIUM fixed.

## Round 8 (2026-12-30, feat/1230-companies-r8): early-career roles on every tile

Why this slice. The plan's round 4 ("tile insights v2") became logos. Checked against the code on main:
posted pay range with n shipped in round 3 (`linePay`), layoffs filed are on the tile (`LayoffFilingChip`) and
H-1B filed wages are in the card's details (`EmployerLcaFiledWagesLine`). Not built: the entry-level share and
the 30-day hiring trend. Round 8 is the entry-level share, the one a beginner searches by.

What shipped.
- Reader: `get_company_directory_facts` (migration 20261227150000, still unapplied in production: a public
  GET answered 404 on 2026-12-30) gains `entry_n`, extended in place as round 3 did: of the board's newest
  dated open roles read (at most 400), how many the board's experience classifier put in the `entry` band
  (job-board/experience.ts: a stated requirement of at most 2 years, else intern / trainee / apprentice /
  entry-level / junior / graduate / new grad / early career in the title). `unspecified` and NULL count as not
  entry, so it undercounts. Same signature, so the census (newest re-issue 20261230110000) is unchanged; the
  drop loop already drops every signature before the CREATE, so the new return column lands.
- Model (`directory-model.ts`): `BoardFacts.entry` (missing, malformed, negative or larger than the roles read
  is null, never 0); groups sum it only when every board with roles read answered; `hasEntryRoles` (K > 0 over
  at least TILE_MIN_READ = 10 roles read) is the one rule the tile, filter, sort and table share; filter
  `entry`, sort `entry` (by share); `rolesHref(scope, { experience: "entry" })`.
- Tile and card (`TileInsights`): "Early-career: K of its N newest roles", the figure a button whose tooltip and
  accessible description give the basis (stated years first, else title words, else the ATS level; "Our
  classification ... so there may be more"; the link can show more than counted), and a "See them" link
  (visible words lead its accessible name, the company follows in an sr-only span) to `/jobs?company=<scope>
  &experience=entry`, the board's own filter on the same band. Zero prints nothing (the classifier can only
  undercount, so "0 early-career" would claim more than it knows). Nothing for a collided board, while
  loading, or when the reader failed.
- Controls and table: "Have early-career roles" filter, "Largest early-career share" sort and an
  "Early-career" table column, each offered only once some board answered the count (`entryReady`), so a
  reader without the column never offers a control that empties the list.
- 7 strings in 9 locales.

Tests. `src/test/companies-insights-1227/early-career-roles-are-our-reading-and-zero-says-nothing.test.tsx`
(new: reading, missing/malformed fixture, group sums, filter, sort, tile line with and without the link, zero /
missing / thin, card loading / failed / answered / collided, controls before and after the count, table
column). The pglite reader test gains an `experience_band` column and a `levels` board (entry, mid,
unspecified, NULL, closed entry, entry older than 30 days: only the 2 open dated entry roles count) plus a
board with nothing read (entry_n NULL). The whole `companies-insights-1227` directory plus the directory-dates
test: see the Review section for the final count.

Owner step. None new beyond the one already pending: migration 20261227150000 goes to Lovable with the
round 1-7 deploy message; this round only changed its content, so send the file as it is on main after merge.

Review (one independent reviewer, on 5f9ec4152). No HIGH. Fixed:
- MEDIUM: in field mode the filter and sort were offered on `entryReady || !!field`, so a field reader without
  the column offered a filter that empties the list. Now `entryReady` alone (it already reads the field rows),
  for the controls and for the sort fallback; page test added.
- MEDIUM: the basis said "our reading, not the employer's label" and "years, or title words". The classifier
  (job-board/experience.ts detectExperience) takes stated years first, then title words, then the level the
  employer's ATS gives, so some entry rows are the employer's own level. Reworded in 9 locales and in the
  migration comment.
- LOW (fixed): the link's aria-label did not contain its visible words (WCAG 2.5.3); now the visible "See them"
  leads, an sr-only span adds the company. LOW (fixed): the basis says the link can show more roles than
  counted (/jobs is not capped at 400 and does not need a stated date).
- LOW (left): the link reuses click kind "roles", so analytics cannot tell it from the main roles link
  (ClickSection/kind values feed analytics; a new kind is a round for the analytics reader too). The table
  prints a dash for both 0 and no answer, by the same "zero prints nothing" rule, pinned by a test.
