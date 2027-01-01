/**
 * SIMILAR EMPLOYERS ON THE COMPANY PAGE A CRAWLER READS (companies round 17).
 *
 * The React company page lists up to six employers hiring in the same field
 * ("Also hiring in <field> (any country)", SimilarCompanies.tsx, read from
 * get_similar_companies after the page loads). The baked page, which is what
 * a crawler that runs no scripts and every AI answer engine read, linked no
 * other company page at all: each of the ~500 indexed company pages was a
 * leaf, reachable only from /companies, its letter page and the field pages.
 *
 * This module chooses and prints a list under the same heading for the bake, from what the bake
 * already holds: the field pages' employer lists (prerender-seo.mjs
 * `fieldEmployers`: every employer with an INDEXABLE page, under each of its
 * largest fields that its own page links, with its roles in that field
 * from get_company_intel, most first). So a company page links only pages
 * that are themselves indexed, never a noindex, canonicalised or stub page,
 * never a staffing agency or the federal listing site (the field lists leave
 * them out), and each link is returned by the other page's field list.
 *
 * THE RULES:
 *   - the field is the page's own largest field among those it links
 *     (`peersField`), the same field React's list is ranked by;
 *   - the page's own board is left out, and so is any employer under the same
 *     printed name (one employer's several boards are one employer);
 *   - the page's NEIGHBOURS in the field list (review M2): up to half of
 *     COMPANY_PEERS_MAX just above it (more of the field's roles) and the rest
 *     just below (fewer), the window sliding inward at either end of the list,
 *     printed in the list's order. Every page printing the field's top six
 *     would have put one identical block on most pages of a field and hundreds
 *     of links on six pages; neighbours give each page its own list and
 *     spread the links over the field. A page the list does not hold gets the
 *     list's first employers;
 *   - fewer than COMPANY_PEERS_MIN is no list: two links are not a list, and
 *     a block printed on some pages and not others is fine, a thin one is not.
 *
 * NOT THE SAME LIST AS REACT'S: React reads get_similar_companies (any board
 * hiring in the field, by open roles, written page or not); the bake names
 * only indexed employer pages, by the roles its intel read counts. Same
 * heading, same field, same link under it.
 *
 * THE WORDS: the heading and the link under the list are the company shard's
 * English (companyProfile.similar.title / fieldLink), the words React prints,
 * passed in by the caller; the basis sentence says what the figures are and
 * the day they were read.
 */

export const COMPANY_PEERS_MAX = 6;
export const COMPANY_PEERS_MIN = 3;

/** One employer under its printed name: case, accents, punctuation and spacing folded. */
export function peerNameKey(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The field a page's similar employers are chosen by: its largest field
 * (`counts`, landerFieldCounts' rows) among the fields its own text links
 * (`linked`, a Set of slugs), or null when it links none of them.
 */
export function peersField(counts, linked) {
  const rows = (Array.isArray(counts) ? counts : [])
    .filter((r) => r && typeof r.category === "string" && typeof r.n === "number" && Number.isFinite(r.n) && r.n > 0)
    .filter((r) => !linked || linked.has(r.category));
  if (!rows.length) return null;
  return rows.reduce((best, r) => (r.n > best.n ? r : best)).category;
}

/**
 * Up to `max` employers from `employers` (the field's list, in its order)
 * around this page's place in it, other than this page's board and any
 * employer under the same printed name, or [] when fewer than
 * COMPANY_PEERS_MIN remain.
 */
export function companyPeers({ token, name, employers, max = COMPANY_PEERS_MAX }) {
  const own = peerNameKey(name);
  const seen = new Set();
  const pool = [];
  let at = -1;
  for (const e of Array.isArray(employers) ? employers : []) {
    if (!e || typeof e.token !== "string" || typeof e.name !== "string" || typeof e.href !== "string") continue;
    if (e.token === token) { if (at < 0) at = pool.length; continue; }
    if (typeof e.n !== "number" || !Number.isFinite(e.n) || e.n <= 0) continue;
    const key = peerNameKey(e.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (key === own) { if (at < 0) at = pool.length; continue; }
    pool.push({ token: e.token, name: e.name, n: e.n, href: e.href });
  }
  // `at` is where the page would sit in the pool: everything before it has more of the field's roles.
  if (at < 0) at = 0;
  const above = Math.floor(max / 2);
  let start = Math.max(0, at - above);
  start = Math.max(0, Math.min(start, pool.length - max));
  const out = pool.slice(start, start + max);
  return out.length >= COMPANY_PEERS_MIN ? out : [];
}

/**
 * The block, or "" with no peers. `heading` and `linkText` arrive already
 * filled in (the shard's words with the field's label); `readOn` is the day
 * the field counts were read (the bake's day), printed as given.
 */
export function companyPeersHtml({ peers, field, fieldLabel, heading, linkText, readOn, esc, fmt }) {
  if (!Array.isArray(peers) || peers.length === 0 || !field) return "";
  const label = esc(fieldLabel);
  const rows = peers
    .map((p) => `<li><a href="${esc(p.href)}">${esc(p.name)}</a> — ${fmt(p.n)} ${label} ${p.n === 1 ? "role" : "roles"}</li>`)
    .join("");
  return `
          <section data-company-peers="">
          <h2>${esc(heading)}</h2>
          <p>Other employers with a page of their own on this site that name ${label} among their largest fields, the ones nearest this employer by ${label} roles, most first. Each figure is that employer's ${label} roles in our read of its own hiring system${readOn ? `, read ${esc(readOn)}` : ""}; fields are our own sorting of each posting's title, never a label the employer applied. Staffing agencies and the federal listing site are left out.</p>
          <ul>${rows}</ul>
          <p><a href="/jobs/field/${encodeURIComponent(field)}">${esc(linkText)}</a></p>
          </section>`;
}

/*
 * SECTOR PEERS ON A WELL-KNOWN EMPLOYER'S BAKED PAGE (companies round 18).
 *
 * React's list for a board on the directory's well-known list is its sector
 * peers (src/components/companies/sector-peers.ts): the other well-known
 * employers the directory files under the same sector (well-known.ts
 * `category`, set per employer for the /companies sector rails; no peer list
 * is typed anywhere), ranked by how closely their field mix matches the page's
 * The bake prints the same kind of list from what it holds: each
 * candidate by its first board that has an INDEXABLE employer page (so the
 * page links only indexed pages), its field mix from that page's field counts
 * (landerFieldCounts: the fields its board holds roles in, with counts).
 *
 *   - overlap = sum over the fields both name of the smaller share (n / the
 *     page's counted roles); ties and no overlap keep the well-known list's
 *     order (best known first);
 *   - a mix over fewer than SECTOR_MIN_COUNTED roles is not trusted: that
 *     employer is listed after the ranked ones, with no field printed; a page
 *     whose own mix is not trusted gets no sector list;
 *   - fewer than COMPANY_PEERS_MIN peers is no sector list, and the page keeps
 *     round 17's field list.
 *
 * NOT THE SAME FIGURES AS REACT'S: React reads each board's newest dated open
 * roles (get_company_directory_facts, its three largest fields); the bake
 * reads the page's own field counts. Same sector, same rule, same heading.
 */

/** The directory tiles' floor (directory-model.ts TILE_MIN_READ): a field mix from fewer roles is not ranked. */
export const SECTOR_MIN_COUNTED = 10;

function mixOfCounts(counts) {
  const rows = (Array.isArray(counts) ? counts : []).filter((r) => r && typeof r.category === "string" && r.category !== "other" && typeof r.n === "number" && Number.isFinite(r.n) && r.n > 0);
  const total = rows.reduce((t, r) => t + r.n, 0);
  const mix = new Map();
  if (total < SECTOR_MIN_COUNTED) return { mix, top: null, topShare: null };
  for (const r of rows) mix.set(r.category, (mix.get(r.category) ?? 0) + r.n / total);
  const top = rows.reduce((best, r) => (!best || r.n > best.n ? r : best), null);
  return { mix, top: top ? top.category : null, topShare: top ? top.n / total : null };
}

/**
 * The sector peers for one page, or [] (not a well-known board, too few
 * peers with an indexable page, or its own mix not trusted).
 *   wellKnown: WELL_KNOWN's entries ({ name, category, tokens }), in order;
 *   pageFor(token): { href, counts } for an indexable employer page, else null.
 */
export function sectorPeers({ token, wellKnown, pageFor, max = COMPANY_PEERS_MAX }) {
  const list = Array.isArray(wellKnown) ? wellKnown : [];
  const own = list.find((e) => e && Array.isArray(e.tokens) && e.tokens.includes(token));
  if (!own) return [];
  const ownPage = pageFor(token);
  const mine = mixOfCounts(ownPage && ownPage.counts).mix;
  if (mine.size === 0) return [];
  const seen = new Set([peerNameKey(own.name)]);
  const rows = [];
  list.forEach((e, at) => {
    if (!e || e.category !== own.category || !Array.isArray(e.tokens)) return;
    const key = peerNameKey(e.name);
    if (!key || seen.has(key)) return;
    const tok = e.tokens.find((t) => t !== token && pageFor(t));
    if (!tok) return;
    seen.add(key);
    const page = pageFor(tok);
    const theirs = mixOfCounts(page.counts);
    let overlap = 0;
    for (const [f, s] of theirs.mix) if (mine.has(f)) overlap += Math.min(s, mine.get(f));
    const trusted = theirs.mix.size > 0;
    rows.push({ token: tok, name: e.name, href: page.href, sector: e.category, top: theirs.top, topShare: theirs.topShare, overlap, at: trusted ? at : list.length + at });
  });
  rows.sort((a, b) => b.overlap - a.overlap || a.at - b.at);
  const out = rows.slice(0, max).map(({ at: _at, overlap: _o, ...r }) => r);
  return out.length >= COMPANY_PEERS_MIN ? out : [];
}

/** The directory tiles' "Mostly" cut (directory-model.ts MOSTLY_SHARE): over half, else "Most often" (review H1). */
export const SECTOR_MOSTLY_SHARE = 0.5;

/**
 * The sector block, or "" with no peers. Every sentence arrives already in
 * the company shard's English, React's words: `heading`, `basis` (what
 * "similar" means, with the day), `linkText`; `mostly(label)` and
 * `mostOften(label)` word a row's largest field, "Mostly" only over
 * SECTOR_MOSTLY_SHARE of its counted roles; `labelOf` names a field.
 */
export function sectorPeersHtml({ peers, sector, heading, basis, linkText, mostly, mostOften, labelOf, esc }) {
  if (!Array.isArray(peers) || peers.length === 0 || !sector) return "";
  const rows = peers
    .map((p) => {
      const field = p.top ? (typeof p.topShare === "number" && p.topShare > SECTOR_MOSTLY_SHARE ? mostly : mostOften)(labelOf(p.top)) : "";
      return `<li><a href="${esc(p.href)}">${esc(p.name)}</a>${field ? ` — ${esc(field)}` : ""}</li>`;
    })
    .join("");
  return `
          <section data-company-peers="sector">
          <h2>${esc(heading)}</h2>
          <p>${esc(basis)} Each employer links its own page on this site; fields are our own sorting of each posting's title, never a label the employer applied.</p>
          <ul>${rows}</ul>
          <p><a href="/companies?sector=${encodeURIComponent(sector)}">${esc(linkText)}</a></p>
          </section>`;
}
