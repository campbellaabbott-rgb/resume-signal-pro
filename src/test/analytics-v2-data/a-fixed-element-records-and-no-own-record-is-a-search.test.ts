/**
 * WHAT THE CENSUS FIXES DO IN A BROWSER (analytics round 2), through the real
 * listeners (autocapture.ts) and the real queue (core.ts):
 *
 *  - a card or a backdrop with data-track records a click on its empty area
 *    under its own name, and the buttons inside it keep theirs (elementName
 *    reads only the control's own data-track);
 *  - an icon-only control given data-track is named by it;
 *  - C-05: a field whose id merely CONTAINS a search word (the résumé
 *    builder's builder-contact-location, an experience row's …-company) is
 *    not a search box: its value is never recorded, only that it changed;
 *  - a search box marked data-track-value records its words in any language
 *    (its translated label no longer decides), and so does a combobox.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { __queueForTests, __resetForTests, __setTransportForTests } from "@/lib/analytics/core";
import { installAutocapture, isSearchField, uninstallAutocapture } from "@/lib/analytics/autocapture";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

const only = (n: string) => __queueForTests().filter((e) => e.name === n);
const html = (s: string) => { document.body.innerHTML = s; };
const type = (el: HTMLInputElement, v: string) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };

beforeEach(() => {
  localStorage.clear();
  resetConsentMemory();
  setConsentRegion("automatic");
  __resetForTests();
  __setTransportForTests(() => new Promise<number>(() => undefined), true);
  document.body.innerHTML = "";
  installAutocapture(document);
});
afterEach(() => {
  uninstallAutocapture();
  __setTransportForTests(null, false);
});

describe("containers and icons", () => {
  it("a click on a tracked card's text is recorded under the card's name; its button keeps its own", () => {
    html(`<div data-track="job-selector-card"><p>Nurse at Mercy</p><button type="button">Remove</button></div>`);
    document.querySelector("p")!.click();
    document.querySelector("button")!.click();
    expect(only("click").map((e) => e.el)).toEqual(["job-selector-card", "button:Remove"]);
  });
  it("a backdrop dialog's own click is named; a control inside it is its own", () => {
    html(`<div role="dialog" aria-label="Quick actions" data-track="jobs-palette-backdrop"><div><a href="/jobs">Jobs</a></div></div>`);
    (document.querySelector("[role=dialog]") as HTMLElement).click();
    const a = document.querySelector("a")!;
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    expect(only("click").map((e) => e.el)).toEqual(["jobs-palette-backdrop", "link:Jobs"]);
  });
  it("an icon-only button with data-track is named by it, not as 'button:'", () => {
    html(`<button type="button" data-track="scan-pack-more"><svg></svg></button>`);
    document.querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(only("click")[0].el).toBe("scan-pack-more");
  });
  it("a tooltip's help icon is clickable and hoverable under its name", () => {
    html(`<svg data-track="help:Keyword match" data-track-hover></svg>`);
    document.querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(only("click")[0].el).toBe("help:Keyword match");
  });
});

describe("C-05: only a marked box is a search box", () => {
  it("the résumé builder's location and an experience row's company: changed, never their value", () => {
    html(`<label for="builder-contact-location">Location</label><input id="builder-contact-location" />
          <input id="r1-0-company" placeholder="Company" /><input id="r1-0-location" aria-label="Location" />`);
    const inputs = Array.from(document.querySelectorAll("input"));
    for (const i of inputs) expect(isSearchField(i), i.id).toBe(false);
    type(inputs[0], "Leeds");
    type(inputs[1], "Acme Hospital");
    type(inputs[2], "Leeds");
    expect(only("search_input")).toEqual([]);
    expect(only("field_change")).toHaveLength(3);
    expect(JSON.stringify(__queueForTests())).not.toMatch(/Leeds|Acme/);
  });
  it("a marked box records its words in any language; a combobox, type=search and an exact name too", () => {
    html(`<input data-track-value aria-label="Ubicación" /><input role="combobox" aria-label="Empresa" /><input type="search" /><input name="location" /><input id="q" />`);
    const inputs = Array.from(document.querySelectorAll("input"));
    inputs.forEach((i, n) => type(i, `term${n}`));
    expect(only("search_input").map((e) => e.props.value)).toEqual(["term0", "term1", "term2", "term3", "term4"]);
  });
  it("a mark never overrides the legal line: an email, a password or a sensitive box is not a search box", () => {
    html(`<input data-track-value type="email" /><input data-track-value type="password" /><input data-track-value data-sensitive /><input data-track-value autocomplete="street-address" />`);
    for (const i of Array.from(document.querySelectorAll("input"))) expect(isSearchField(i)).toBe(false);
  });
  it("a form submit keeps only marked boxes' words", () => {
    html(`<form aria-label="Builder"><input id="builder-contact-location" value="Leeds" /><input data-track-value name="where" value="Austin" /></form>`);
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(only("form_submit")[0].props).toMatchObject({ fields: { where: "Austin" }, field_count: 2 });
  });
});
