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

## Round 9 (2026-12-30, feat/1230-companies-r9): the 30-day open-roles trend on every tile

Why this slice. Round 4's one remaining item was the 30-day hiring trend. The rule for this round was no new
client-callable function and no change to src/test/helpers/**, so the series comes from the reader the tiles
already call. Before the edit, the deploy ledger was checked: 20261227150000 is still unapplied (the
production GET answered 404 in round 8). The one applied-later file that names it, 20261230110000, depends
only on its census, and this round leaves the census unchanged.

What shipped.
- Reader: `get_company_directory_facts` (20261227150000, extended in place as rounds 3 and 8 did) gains
  `trend_day date` and `trend_n int[]`. The values are the board's `open_roles_served` (the 02:30 UTC daily
  count under the serving predicate, never `open_roles`) on seven days five apart, `trend_day - 30` up to
  `trend_day`, oldest first. `trend_day` is the board's newest served snapshot and must be yesterday or
  today. Both are NULL unless every one of these holds:
  - the seven days and 25 of the 31 days are counted;
  - over [trend_day - 31, trend_day], the seven reads that produced the counts are 'ok', 25 of the 32 days
    are 'ok', and no day is anything but 'ok' or 'error';
  - the flow ledger has rows, with no untracked, dormant or backdated departures (all three are our own
    actions);
  - removed departures are fewer than the first count (otherwise the pool was replaced);
  - a fall is no larger than the employer's removed departures.

  The ledgers are used as gates only, and no ledger row is returned. Seven points, not 31, keeps
  get_company_growth's rule that no per-day series is handed out. Mode 1 only. Same signature, so the
  census is unchanged.
- Model (`directory-model.ts`):
  - `BoardFacts.trend` is read strictly: exactly 7 whole non-negative counts plus a day, else null.
  - `sumTrends` sums a group day by day only when every board answered with the same end day.
  - `trendDays` and `trendChange` give the dates and the up/down/flat change.
- Tile and card (`TileInsights`):
  - The tile shows "Our daily count: A → B in the 30 days to <day>, up N / down N / no change". The line
    wraps and is never truncated. Its basis gives the days and says "not the employer's own total and not
    a measure of hiring".
  - The sparkline uses currentColor and `role="img"`. Its accessible name lists every day and count, and
    colour carries no meaning.
  - Nothing is shown without a series, while loading, when the reader failed, for a collided board, or in
    field mode. A board with no dated role read shows the trend alone.
- 6 strings in 9 locales, in the company shard. That shard ships as its own chunk (vite.config.ts), so the
  entry bundle does not grow. Not measured with a build: builds are off-limits on this machine.
- Payload: 32 bytes of JSON per tile without a series and 65 with three-digit counts (at most 80 with
  five-digit counts). 185 tiles add at most about 12 KB before gzip.

Tests.
- `src/test/companies-insights-1227/the-30-day-trend-is-our-served-count-and-a-short-series-says-nothing.test.tsx`
  is new. It covers strict reading, the days and direction, group sums, the sentence and its basis, the
  sparkline's label and drawing, the no-series, loading, failed, collided and field-mode states, and
  wrapping.
- The pglite reader test gains the snapshot, ledger and flow stand-ins and 30 trend cases: each gate
  refusing, the cases that stand, the payload measured on real rows, and field mode.
- Final runs: the whole `companies-insights-1227` directory plus 7 related guards (19 files / 713 tests),
  and 11 more guards that scan migrations (153 tests). All pass. One unrelated timing test
  (a-role-that-came-back) failed once under load and passed when rerun alone.

Owner step. Nothing new. As in round 8, migration 20261227150000 goes to Lovable with the rounds 1-9
deploy message, sent as the file stands on main after merge. After it applies, check how many well-known
tiles draw a trend. The gates refuse in the safe direction, but a board read on a 46-hour lap, or a board
with high monthly turnover (removed ≥ the first count), draws none. If most tiles stay dark, the next
step is to measure which gate refuses them, not to loosen a gate by guesswork.

Review (one independent reviewer, on c5115100d). Fixed in 004351ff7:
- HIGH: our dormant prune, our backdating fence and a fall caused by the 30-day fence (aged out) could
  print as "down N". All are now refused, and a fall must be covered by the employer's removals.
- HIGH: one 'ok' read in 32 days was enough. The producing reads must now be ok, 25 of 32 days ok, and no
  empty, dark or truncated day.
- HIGH: on narrow tiles the sentence truncated mid-number. It now wraps.
- MEDIUM: the end figure could be confused with the tile's live count. The sentence now names its day
  and says "Our daily count".
- MEDIUM: German and Dutch "in 30 Tagen/dagen" read as future time. Reworded.
- MEDIUM: the model comment overclaimed. Reworded.
- LOW (fixed): field mode no longer computes the trend. The payload test measures real rows.
- LOW (left):
  - Planner risk on production data. EXPLAIN before applying, or after with a timed call: each probe is a
    PK range on (company_token, date).
  - Refusal share on high-turnover boards (see Owner step).
  - The Growing chip (7-day) can sit beside a 30-day "down N". Both are true.
  - Screen readers read "→" as "right arrow". The sparkline's name carries the data.
  - No KnownEmployers-level test for a collided known tile's trend. The prop is guarded in code
    (`row.collided ? null`).

Not started: the round 6-10 category rails. This round used the time.

## Round 10 (2026-12-30, feat/1230-companies-r10): category rails, startups and big employers first

Why this slice. Plan item 6-10 (category rails). The owner had just asked for "more startup and corporate
jobs", so "Startups hiring" and "Big employers hiring" are the two featured rails, placed above the
well-known tiles. No migration and no new reader: every rail is built from data the page already reads
(the hand-set sector, tier and startup mark in well-known.ts, the list's dated counts, and
get_company_directory_facts).

The rules. All of them are in `src/components/companies/category-rails.ts` (RAILS); `CategoryRails.tsx`
states each one in a popover, using the same constants.
- Startups hiring (featured, editorial). Entries marked `startup: true` by hand: privately held,
  venture-backed, founded in 2010 or later, not part of another company, checked 2026-12-30. 19 are
  marked. Left out on the day: SpaceX and Epic Games (founded before 2010); Waymo and Zoox (subsidiaries);
  Scale AI (Meta holds about 49%); Brex (agreed to be acquired); Figma, Chime and Wise (listed); Discord
  (a listing was reported but could not be confirmed). Shown in the list's order.
- Big employers hiring (featured). At least 1,000 open roles at the last count, largest first. Employers
  only: no collided name, no USAJOBS, and no board whose read roles carry the staffing flag. A list row
  must be vouched for, by a well-known entry's board or by facts that answered `agency === false`; an
  unread row is left out and the rule says so. While a facts read is in flight and could still fill the
  rail, it shows placeholders.
- AI companies, Health, Finance, Retail and consumer goods, Defense and government (editorial): the
  hand-set sector. Big names in tech: sector tech, tier 1.
- Mostly remote roles (fact): more than half of at least 20 roles read are remote, largest share first;
  links to `&mode=remote` (the same `work_mode = 'remote'` the reader counts).
- Hiring early-career (fact): at least 5 early-career roles over at least 10 read, most first; links to
  `&experience=entry`.
- Every rail: fewer than 3 members is not shown, and at most 8 tiles. Each tile is one link to its
  /jobs search, tagged `data-company-click-section="rail"` plus `data-company-rail=<id>`. A fact rail's
  tile prints its own figure, not the employer's whole count.
- Rails are hidden during a search, in field mode and while any directory filter is on.

Read cost. Each editorial rail asks about its first 10 entries. The featured rails ask at once; the
other rails ask only when their place comes within 600 px of the screen (IntersectionObserver). Rail
tokens are sent after the tiles' and the list's.

Accessibility. Each rail is a section named by its heading (h2 for featured rails, h3 under "Browse by
kind of employer" for the rest). The list has `role="list"`, is named by the heading and is described
by the rule, held in a `hidden` span. The rule opens from a real button. The scroll buttons are real
buttons with `aria-controls`; they are `aria-disabled` at the ends, so focus is never lost. The page
does not handle the wheel or keys, and reduced motion makes scrolling instant. Each link's accessible
name begins with its visible words. On phones the list scrolls sideways with snap points and the
scroll buttons are hidden below sm. The rule popover is capped at the viewport width. Names wrap to
two lines. All colours are theme tokens, for dark and light.

23 new strings in 9 locales, in the company shard (its own chunk). Everything new is in the lazy
/companies chunk, so the entry bundle does not grow. That was not measured with a build (builds are
off-limits on this machine).

Tests. `src/test/companies-insights-1227/category-rails-follow-one-stated-rule-and-a-short-rail-is-not-shown.test.tsx`
is new. It covers:
- every rule: membership, order, links, the 3-member floor, loading, failed and missing facts, and
  vouching;
- the component: naming, the rule button, the scroll buttons and focus, loading, and fact tiles;
- the real list against the startup rule;
- the 9 locales with their placeholders;
- the page: featured rails before the tiles, behaviour when facts are missing, deferred reads, and
  search hiding the rails.

Owner steps.
- None to deploy beyond the pending Lovable message for rounds 1-10. This round has no migration.
- Re-check the startup marks now and then; a listing or acquisition removes a mark. Discord in
  particular: mark it if it is still private.
- The startup rail is limited to well-known names (19). To show more startup jobs, a later round
  should add carried startup boards to the editorial list. The 2026-10-24 coverage list in
  ~/.config/resumebooster/ai-startup-coverage-2026-10-24/ has 248, with their tokens.

Review (one independent reviewer, given the diff of 994893cb2 only). No HIGH. Fixed in 4294d141b:
- MEDIUM: the read cost was about 90 extra boards on every load. Now each rail draws 8 tiles and asks
  about 10 entries, and only the featured rails ask on load.
- MEDIUM: on the remote and early-career rails, the big "N open roles" did not match the narrowed link.
  These tiles now print the rule's own figure instead.
- MEDIUM: the Big employers sentence did not say that unread rows are left out. It now does, in 9
  locales, and names USAJOBS.
- MEDIUM: a `disabled` scroll button at the end of a rail dropped keyboard focus. It is now
  `aria-disabled`, which keeps focus.
- MEDIUM: the Big employers rail popped in late above the tiles. It now shows a loading state while
  facts that could fill it are still in flight.
- MEDIUM: doubtful startup marks. Scale AI was removed. The reason for leaving out Discord was
  restated. OpenAI's inclusion is explained in a comment.
- LOW (fixed): the early-career rule now states its 10-read floor. Also fixed: the French note's
  gender, the German article and the US naming of USAJOBS. The rule is no longer read twice
  (`hidden`). The list has `role="list"`, the popover width is capped, names wrap, the scroll buttons
  use a ResizeObserver, and rails are hidden while a filter is on. Tests now check placeholder parity
  and that reads wait until the rails are near. The test title was corrected.
- LOW (left): an editorial rail can still go from loading to hidden after first paint, if fewer than
  3 of its entries count above 0. With the real list (19 startups) this needs most boards dark. The
  remote and early-career links use `rolesHref(row.scope)`, not `row.href`. For a list row whose
  figure prints, the two scopes are the same: `companyRowScope` is complete. The page test does not
  cover a collided well-known tile in the fact rails; the pure rule test covers collided rows.
- Final runs: the whole companies-insights-1227 directory (13 files / 439 tests) and 12 related
  guards (198 tests). All pass.

## Round 11 (2026-12-31, feat/1231-companies-r11): tech companies, compare, follow

Owner 2026-12-31: "the startups are actually big companies so lets say tech companies instead of
startups", "do 20 more rounds", "including upgrading the UI/UX in each round", and on the board's
ticker "say postings were taken down to maintain freshness".

What changed.
- The startup rail is titled "Tech companies hiring" in nine languages. Its rule now opens "Newer
  tech companies from our well-known list" and keeps the real selection: privately held,
  venture-backed, founded 2010 or later, not part of another company, marked by hand.
- jobsPage.takedownsLast24h, in nine languages: the postings were taken down by their employers in
  the last 24 hours, and the board cleared them to stay fresh. The Jobs.tsx English fallback is held
  by PR #207 and waits as a patch.
- Compare (compare-model.ts, CompareTray.tsx). A toggle on each tile and card. A bar at the foot of
  the screen names up to three companies. A table has one column per company and one row per fact
  the page already read. Every cell prints its own basis and its own reader's time under it. A cell
  without a time prints nothing. The tiles' gates hold. A row no company fills is dropped. A blank
  cell is empty. A fourth company is refused and the page says why.
- Follow (FollowCompany.tsx, src/lib/follow-company.ts). Signed in, it saves the company page's own
  watch: a saved search {company, companies?} with the daily digest. It is never a second watch over
  boards a mailing watch already covers. A silent legacy watch is switched on instead. A name clash
  widens the held watch. Signed out, it opens the no-account email alert, set to the employer's
  boards (surface "companies"). There is no Follow for a collided board.
- UI/UX. Tile lines that carry a figure wrap instead of being cut mid-figure. The places line keeps
  two lines with an ellipsis. Stat labels take two lines. The counted time sits under the figure it
  dates. The tile foot holds the roles link and two icon actions. Rail tiles keep their figures
  level. On a phone the tray sits above the help button, and between sm and lg it keeps room for it.

Review (one independent reviewer, given the diff only). No HIGH. MEDIUM M1, M4, M5, M6 and M7 were
fixed. M2 and M3 need Jobs.tsx, which PR #207 holds, and wait as
companies-1231/r11/jobs-follow-dedup.patch:
- M2: the company page's Watch should check for a /companies watch saved under another name.
- M3: its no-account alert should send the employer's whole scope.

Until then, a reader who follows an employer here and then watches or alerts it on its company page
can be mailed twice. This happens only for an employer whose names differ between the two pages, or
one with several boards.

LOW fixed: L3 ("Hires most for" became "Most often posts for") and L4 (a status region and a
refusal message).

LOW left:
- L1: a tile count with no time of its own borrows the list's time, as the tiles already do.
- L2: a company whose facts are still loading shows blank cells.
- L5: "tech" is the owner's framing, not one of the hand-marked criteria. Monzo, Stripe, Plaid,
  Ramp and Gusto are fintech; Anduril is defence tech.
- L6: the takedown line says "taken down by their employers". For lap-detected rows, that is when
  we saw the posting gone.
- L7: there is one closed dialog per tile when signed out.

## Round 12 (2026-12-31, feat/1231-companies-r12, on r11)

Profile pages toward the directory's standard, without Jobs.tsx (PR #207 holds it):
- The company page header carries Compare beside Watch: /companies?compare=<token>&name=<name>. It is
  not shown on a zero page or a generic board label; collision, USAJOBS and uncarried pages draw no
  CompanyHeader. On a phone it is an icon named for a screen reader.
- The desktop rail's settling time shows a skeleton instead of an empty column (RailSkeleton, shown
  only under data-company-rail="settling", absolutely placed: no shift).
- /companies seeds the comparison from ?compare= and from this tab's sessionStorage. A board is
  matched to its list row by token, cut scope or whole group (review M1); a board the list does not
  carry is counted by the facts reader's open_n with its own time. A board is never named by its
  address (review L2). The parameter is dropped on arrival.
- The table view has its own Compare column (outside the row header: review L3).
- Compare cells in flight show a bar and "Still reading"; the table is aria-busy (r11 L2 closed).

Review (one independent reviewer): 0 HIGH, 1 MEDIUM (M1, fixed), 8 LOW. Fixed L2, L3, L8 (comment),
L9 (es wording). Left: L4 (a refused arrival is not kept for later; an already-compared arrival is
not announced), L5 (the status region mounts with the list, so the arrival line may be missed by
some screen readers), L6 (a retried read shows blank, not "Still reading"), L7 (no page-level test
of a failed facts read reaching the tray).

## Round 13 (2026-12-31, feat/1231-companies-r13, on r12)

Jobs.tsx untouched: PR #207 still open, so the three-state hiring header, the header basis flip and
r11's two patches still wait.

- Directory: a "Filtered by" row of removable chips under the toolbar (the field included; "Clear
  all" beside two or more). An empty list is a card that says, for each filter on, how many of the
  companies read so far match without it, over the rows and rules the list would then use (a removal
  leaving a name search reads every row by name; one leaving no filter excludes the tiles' rows).
  The name search itself is not offered there. Focus moves to the first chip still on, else the
  list heading, when the card unmounts (review M1).
- Compare (r12 L4-L7): planArrival in compare-model.ts. A full comparison keeps the arrival and the
  tray offers "Add <name>" / "Don't add" once a place frees; Clear drops it too. An arrival already
  compared is said. The status region is on the page from the first render; each saying is a new
  node. The facts reader exposes `asking`, so a retried board shows "Still reading"
  (compareSubjectPending). A page-level test covers a failed read reaching the tray as blanks.

Review (one independent reviewer): 0 HIGH, 1 MEDIUM (M1, fixed), 9 LOW. Fixed L1, L2, L4, L5, L7,
L8, L9. Left: L3 (the kept company lives in page state, lost on a visit to a company page), L6
(removing the field chip also clears the country, as the field select always has).
Owner question: Follow vs Watch wording (both options in companies-1231/r13.md).

## Round 14 (2026-12-31, feat/1231-companies-r14, on r13 + origin/main after #207 and #256)

Jobs.tsx items r12/r13 deferred (PR #207 merged):
- Company header, three hiring states: the chip is the yes; a board read below the bar ("negative")
  and a board with a half we could not read ("unknown") each take the chip's place as a muted line
  with the bar (from the growth constants) or the reason (growthWhy, or the header's own takedown
  sentence). Never "not hiring". Held until the fill curve and the growth read both answered
  (headerHiringState in lander-model.ts; HeaderHiringStateLine/hiringStateText in CompanyHeader.tsx).
- Answer line basis: the list's figure waits for this board's read stamp (boardReadSettled, capped
  at RAIL_SETTLE_MAX_MS), and a first load no longer shows the fill curve's figure it then swapped
  out. Seen on dev before the fix: Stripe "counted just now" at 1.0 s, "read 2 hr, 15 min ago" at
  1.9 s; after: one line, "read ...", once. The results line holds its reserve meanwhile.
- r11 patches applied: jobs-follow-dedup (M2 watch dedupe + M3 alert scope) and the takedown
  ticker fallback string.
- /companies: the kept-for-later company is stored per tab (rb.companies.compareKept.v1) and
  offered again after a visit to a company page (r13 L3). r13 L6 left (field chip clears country,
  as the field select always has).
- UI: the answer line's date is a muted, unbreakable basis, its own line on a phone.

Review (one independent reviewer): 0 HIGH, 2 MEDIUM (M1 results line popped in, M2 a curve that
never answers blanked the figure; both fixed with tests that failed first), 6 LOW. Fixed L3/L4
(translations: "N+ more roles"; pt registro), L5 (store erased on mount), L7 (watch read error).
Left: L6 (a board instance reused on Back to its own entry with another company could show the
previous company's state for one frame), L8 partly (no Companies.tsx page test of the kept store).
No new route: no ROUTE_EVENTS / analytics_landing_path / worker change, no worker redeploy.

## Round 15 (2026-12-31, feat/1231-companies-r15, on r14)

- Company page Watch over a watch that sends no email (digest_opt_in false): switched on to the
  daily mail with no second row, under any name, and the toast says "Watching ..." (as /companies'
  Follow does). A same-name clash widens a silent plain watch and switches it on in one write; a
  mailing one is only widened ("already watching"). /companies' Follow's same-name path does the same
  ("saved"). A throw while switching on toasts the failure and never falls through to an insert.
- r14 L6 closed: the curve/growth settled flags and the rail's timed-out wait are named for their
  company (useSettledFor; useRailSettled keyed) and forgotten when the company changes.
- Pay on the company page, from get_company_directory_facts over the boards the page counts (after
  the landers manifest settles): a share figure + meter, "Pay stated on k of its n newest dated open
  roles, read <ago>" (a group: "... of the n newest dated open roles across its B boards"), and the
  posted pay range (median stated yearly min / max over its own count, single board only). The
  intel "typical bottom" line prints only when no range does. Share >= 10 roles read, range >= 5
  roles, no reading without a read time, never 0%/100% beside a count that says otherwise.
- r14 L8 closed: page-level tests of /companies' kept-company store.

Review (one independent reviewer): 0 HIGH, 1 MEDIUM (M1 group wording, fixed), 6 LOW (L2-L7 fixed).
No new route: no ROUTE_EVENTS / analytics_landing_path / worker change, no worker redeploy.

## Round 16 (2027-01-01, feat/1231-companies-r16, on r15)

- Company page header: the employer's own logo (public/logos/, as on the directory) at every width,
  40 px on a phone, 48 px from sm up; tinted initials (CompanyMark) for a board with no logo and while
  the logo's chunk loads (HeaderLogo.tsx lazy-loads CompanyLogo, so the well-known list stays out of
  the company page's bundle). It looks across the boards the page counts, its own first.
- The header's "Pay stated on" fact prints (it was dark: Jobs hands the header no reading): the
  profile's facts reading, "k of its n newest roles · read <date>", a group "k of the n newest roles
  across its B boards". Its place is held, unseen, while the reader reads (no wrap shift).
- The headcount band is "small company", never "startup-size" (new shard key
  companyProfile.facts.bandSmall; the main locales' jobsPage.intel.bandSmall is unused, drop patch in
  companies-1231/r16/).
- A screen reader hears the 30-day trend's arrow as the reader's word ("120 to 140"), on the tile
  (the button's name) and in the comparison (sr-only), never "right arrow" (round 9 LOW).
- Signed out, Follow mounts its alert dialog on first open (r11 L7), and closing it hands focus back
  to the button.
- Two English shard keys nothing rendered (facts.payValue, pay.stated) removed from all nine.

Review (one independent reviewer): 0 HIGH, 1 MEDIUM (M1 the pay fact landed late and could wrap the
row, fixed), 6 LOW: L2 (spoken word de/nl/tl), L4 (group logo), L7 (focus return) fixed; L3 as a
patch; L5 (initials then logo on first view: the box does not move) and L6 (group "newest" wording,
same as the Pay section's) left.
No new route: no ROUTE_EVENTS / analytics_landing_path / worker change, no worker redeploy.

## Round 17 (2027-01-01, feat/0101-companies-r17, on origin/main after r16 merged)

Plan 11-20: SEO (company pages linking each other) + the company page's similar employers.
- The company page drew the same six "Also hiring in <field> (any country)" employers twice: in the
  desktop rail (or after page one on a phone) and again full width at the foot. The foot now draws
  them only where the lander shows none (similarFootPlacement): a desktop with a posting open (the
  posting takes the rail's place), or a phone with no results list (a filter matching nothing, an
  error). Never on an uncarried token, a zero board (its empty state lists them) or while loading.
- Each row shows the employer's own logo or its tinted initials in one 32 px box (the directory's
  lazy chunk; a failed chunk leaves the initials). The list ends with "See all <field> jobs"
  (/jobs/field/<slug>, new key companyProfile.similar.fieldLink, nine shards). Two names side by side
  on a phone from 420 px.
- scripts/prerender-company-peers.mjs: the baked company page's list under the same heading and link:
  the page's neighbours (three above, three below by the field's roles) among the INDEXABLE employer
  pages naming that field among their largest, at least three. Offline bake: 484 of 486 indexable
  pages carry it, 484 distinct lists, 0 links to a page outside the sitemap, no noindex page carries
  it, most inbound links to one page 18. Not fingerprinted (page.tail), so a neighbour's move does
  not re-date the page. Wiring = companies-1231/r17/company-pages-bake-similar-employers.patch, after
  feat/0101-indexes-r04 (claim on scripts/prerender-seo.mjs).

Review (one independent reviewer): 0 HIGH, 2 MEDIUM (M1 phone zero-results lost the list, M2 one
identical bake block per field: both fixed), 8 LOW: L1 L2 L3 L4 L6 fixed/checked; L5 (no committed
test of the wiring: checked by a one-off offline bake), L7 (Jobs.tsx mount held by a source check),
L8 (nit) left.
No new route: no ROUTE_EVENTS / analytics_landing_path / worker change, no worker redeploy.

## Round 18 (2027-01-01, feat/0101-companies-r18, on origin/main after r17 merged)

Plan 11-20: similar employers that a seeker would call similar.
- Live read (2027-01-01, anon GET): Anthropic's "Also hiring in Engineering & IT" list was Accenture,
  AECOM, Leidos, Bosch Group, Northrop Grumman, BJAK: the boards with the most roles in its largest
  field (get_similar_companies).
- A board on the directory's well-known list now lists the other well-known employers the directory
  files under the same sector (well-known.ts `category`; no peer list typed), each by its largest
  board, with at least one dated open role read, ranked by how closely its field mix matches the
  page's (sum over shared fields of the smaller share, get_company_directory_facts, one read of at
  most 60 boards), ties and unranked in the list's order; a mix from fewer than 10 roles is listed
  last with no field; fewer than 3 keeps the field list, as do other boards and a failed or late
  (6 s) read. src/components/companies/sector-peers.ts, loaded with import(). Anthropic now: ElevenLabs,
  Databricks, Cohere, OpenAI, Scale AI, Glean.
- One line says what "similar" means, for both lists (companyProfile.similar.sectorBasis(On) /
  fieldBasis). Each sector row names its largest field: "Mostly" only over half of the roles read,
  else "Most often" (the tiles' rule). The list links /companies?sector=<sector>, which opens that
  sector's rail, scrolls to it once it mounts and drops the parameter.
- Bake: sectorPeers / sectorPeersHtml in scripts/prerender-company-peers.mjs (indexable employer pages
  only, the page's field counts); wiring = companies-1231/r18/company-pages-bake-sector-peers.patch,
  after r17's patch, after feat/0101-indexes-r04.
- jobsPage.similar.blurb is unused now: companies-1231/r18/main-locales-drop-similar-blurb.patch (main
  locales held by indexes r04/r05).

Review (one independent reviewer): 1 HIGH (H1 "Mostly" under half), 2 MEDIUM (M1 sector link did not
scroll, M2 copy said "most fields" for a weighted overlap): all fixed. LOW L1 L2 L3 L4 L6 L7 L8 fixed;
L5 (the field read still runs on well-known pages, as the fallback) and L9 (no test of the 6 s timeout
or a failed import()) left.
No new route (a query parameter on /companies): no ROUTE_EVENTS / analytics_landing_path / worker change.
