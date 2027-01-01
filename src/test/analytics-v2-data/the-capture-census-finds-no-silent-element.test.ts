/**
 * THE CAPTURE CENSUS (analytics round 2): no interactive element on the site
 * is silent. census.ts walks every .tsx under src/ and this fails on any
 * element whose interaction autocapture cannot see or cannot name, any
 * search box whose words are not recorded, and any box that would record a
 * person's own record. Deliberate exceptions are census.ts ALLOWLIST, each
 * with its reason.
 *
 * The census also proves itself: each rule is shown catching the shape it
 * names and passing the fixed one, and the lists it shares with
 * autocapture.ts are held equal to autocapture's own.
 *
 * census.json (what the dashboard's Capture health panel shows) is
 * refreshed with UPDATE_CENSUS=1.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALLOWLIST, allowOf, CENSUS_JSON, INTERACTIVE_ROLES, ROOT, runCensus, scanSource, SEARCH_NAMES, summaryOf, type Finding } from "./census";
import { INTERACTIVE, SEARCH_NAMES as AUTOCAPTURE_SEARCH_NAMES } from "@/lib/analytics/autocapture";

const census = runCensus();
const scan = (src: string) => scanSource("src/x.tsx", src).findings.map((f) => `${f.kind}:${f.tag}`);
const show = (fs: Finding[]) => fs.map((f) => `${f.kind} ${f.file}:${f.line} <${f.tag}> ${f.detail}`).join("\n");

describe("the site", () => {
  it("has no silent element", () => {
    expect(census.files).toBeGreaterThan(300);
    expect(census.elements).toBeGreaterThan(1000);
    expect(census.findings, `silent elements (fix each, or add it to ALLOWLIST with its reason):\n${show(census.findings)}`).toEqual([]);
  });

  it("every allowlist entry names a path that exists, says why, and is used", () => {
    for (const a of ALLOWLIST) {
      expect(existsSync(join(ROOT, a.file)), a.file).toBe(true);
      expect(a.reason.length, a.file).toBeGreaterThan(20);
    }
    // An entry nothing needs any more is stale: every narrow (kind-scoped) entry allows a finding.
    for (const a of ALLOWLIST.filter((x) => x.kind && !x.file.endsWith("/"))) {
      expect(census.allowed.some((f) => allowOf(f, [a])), `${a.file} ${a.kind}: allows nothing now; remove it`).toBe(true);
    }
    expect(ALLOWLIST.length).toBeLessThanOrEqual(15);
  });

  it("census.json is this census (UPDATE_CENSUS=1 rewrites it)", () => {
    const fresh = summaryOf(census, new Date().toISOString().slice(0, 10));
    if (process.env.UPDATE_CENSUS === "1") writeFileSync(join(ROOT, CENSUS_JSON), JSON.stringify(fresh, null, 2) + "\n");
    const committed = JSON.parse(readFileSync(join(ROOT, CENSUS_JSON), "utf8"));
    // The judged parts must match; files, elements and the date move with every edit to the site and are shown with their date.
    expect({ silent: committed.silent, by_kind: committed.by_kind, allowlist: committed.allowlist, valued_files: committed.valued_files })
      .toEqual({ silent: fresh.silent, by_kind: fresh.by_kind, allowlist: fresh.allowlist, valued_files: fresh.valued_files });
    expect(committed.silent).toBe(0);
    expect(committed.generated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("the census agrees with autocapture", () => {
  it("its interactive roles are exactly autocapture's INTERACTIVE roles", () => {
    const roles = [...INTERACTIVE.matchAll(/\[role=([a-z]+)\]/g)].map((m) => m[1]).sort();
    expect([...INTERACTIVE_ROLES].sort()).toEqual(roles);
    expect(INTERACTIVE).toContain("[data-track]");
    expect(INTERACTIVE).toContain("[data-chip]");
  });
  it("its search names are exactly isSearchField's", () => {
    expect([...SEARCH_NAMES].sort()).toEqual([...AUTOCAPTURE_SEARCH_NAMES].sort());
  });
});

describe("each rule catches its shape and passes the fixed one", () => {
  it("unrecorded: a click handler on a div, a span, a Card or a TableRow", () => {
    expect(scan(`<div onClick={go}>x</div>`)).toEqual(["unrecorded:div"]);
    expect(scan(`<li onMouseDown={go}>x</li>`)).toEqual(["unrecorded:li"]);
    expect(scan(`<Card onClick={go}>x</Card>`)).toEqual(["unrecorded:Card"]);
    expect(scan(`<TableRow onClick={go}><TableCell>a</TableCell></TableRow>`)).toEqual(["unrecorded:TableRow"]);
    expect(scan(`<motion.div onClick={go}>x</motion.div>`)).toEqual(["unrecorded:motion.div"]);
    expect(scan(`<div onClick={go} data-track="card">x</div>`)).toEqual([]);
    expect(scan(`<div onClick={go} role="button" tabIndex={0}>x</div>`)).toEqual([]);
    expect(scan(`<div onClick={go} role="presentation">x</div>`)).toEqual(["unrecorded:div"]);
    expect(scan(`<button onClick={go}>Save</button>`)).toEqual([]);
    expect(scan(`<a href="/x" onClick={go}>Jobs</a>`)).toEqual([]);
    expect(scan(`<a onClick={go}>Jobs</a>`)).toEqual(["unrecorded:a"]);
  });
  it("a handler that only stops the event is not an interaction; a spread may carry a role and is counted, not judged", () => {
    expect(scan(`<div onClick={(e) => e.stopPropagation()}>x</div>`)).toEqual([]);
    expect(scan(`<div onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>x</div>`)).toEqual([]);
    const r = scanSource("src/x.tsx", `<div {...props} onClick={go}>x</div>`);
    expect(r.findings).toEqual([]);
    expect(r.spread).toBe(1);
  });
  it("nameless: an icon-only button or link with no label", () => {
    expect(scan(`<button onClick={go}><X className="w-4" /></button>`)).toEqual(["nameless:button"]);
    expect(scan(`<Button size="icon" onClick={go}><Plus /></Button>`)).toEqual(["nameless:Button"]);
    expect(scan(`<a href="/x"><svg /></a>`)).toEqual(["nameless:a"]);
    expect(scan(`<button onClick={go} aria-label="Close"><X /></button>`)).toEqual([]);
    expect(scan(`<button onClick={go} data-track="close"><X /></button>`)).toEqual([]);
    expect(scan(`<button onClick={go}><X /> Close</button>`)).toEqual([]);
    expect(scan(`<button onClick={go}><X /><span className="sr-only">Close</span></button>`)).toEqual([]);
    expect(scan(`<button onClick={go}>{t("close")}</button>`)).toEqual([]);
    expect(scan(`<SelectTrigger><SelectValue placeholder="Pick" /></SelectTrigger>`)).toEqual([]);
    expect(scan(`<IconButton aria-label="Close" onClick={go}><X /></IconButton>`)).toEqual([]);
  });
  it("search_value: a box that feeds a search with no mark that records its words", () => {
    expect(scan(`<input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} />`)).toEqual(["search_value:input"]);
    expect(scan(`<input value={location} onChange={(e) => setLocation(e.target.value)} />`)).toEqual(["search_value:input"]);
    expect(scan(`<Input value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />`)).toEqual(["search_value:Input"]);
    expect(scan(`<input data-track-value value={q} onChange={(e) => setQ(e.target.value)} />`)).toEqual([]);
    expect(scan(`<input type="search" value={q} onChange={(e) => setQ(e.target.value)} />`)).toEqual([]);
    expect(scan(`<input role="combobox" value={q} onChange={(e) => setQ(e.target.value)} />`)).toEqual([]);
    expect(scan(`<input name="q" value={q} onChange={(e) => setQ(e.target.value)} />`)).toEqual([]);
    expect(scan(`<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />`)).toEqual([]);
  });
  it("private_value: a person's own record marked as a search box", () => {
    expect(scan(`<input name="location" value={resume.contact.location} onChange={(e) => set(e.target.value)} />`)).toEqual(["private_value:input"]);
    expect(scan(`<Input data-track-value value={profile.city} onChange={(e) => set(e.target.value)} />`)).toEqual(["private_value:Input"]);
  });
  it("inside data-track-ignore nothing is judged (the owner's own tools)", () => {
    expect(scan(`<form data-track-ignore><div onClick={go}>x</div></form>`)).toEqual([]);
  });
  it("the allowlist matches by path, kind and tag", () => {
    const f: Finding = { file: "src/pages/Account.tsx", line: 1, tag: "main", kind: "unrecorded", detail: "onClick" };
    expect(allowOf(f)?.reason).toMatch(/delegate/);
    expect(allowOf({ ...f, tag: "div" })).toBeNull();
    expect(allowOf({ ...f, file: "src/pages/admin/X.tsx", tag: "div" })?.reason).toMatch(/owner/);
  });
});
