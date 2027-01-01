/**
 * EVERY INTERACTION IS RECORDED ONCE, WITH ITS PAGE, ELEMENT AND TIME, AND
 * A PASSWORD, PAYMENT OR SENSITIVE FIELD IS NEVER RECORDED AT ALL (not its
 * focus, not its name, not its value). Only search and filter boxes record
 * what was typed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __queueForTests, __resetForTests, __setTransportForTests } from "@/lib/analytics/core";
import { installAutocapture, uninstallAutocapture, CAPS } from "@/lib/analytics/autocapture";
import { resetConsentMemory, setConsentRegion } from "@/lib/consent";

const names = () => __queueForTests().map((e) => e.name);
const only = (n: string) => __queueForTests().filter((e) => e.name === n);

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
  vi.useRealTimers();
  __setTransportForTests(null, false);
});

const html = (s: string) => { document.body.innerHTML = s; };

describe("one event per interaction", () => {
  it("a click on a button: one click, named by role and accessible name, with page and time", () => {
    html(`<button type="button">Save job</button>`);
    document.querySelector("button")!.click();
    expect(names()).toEqual(["click"]);
    const [e] = __queueForTests();
    expect(e).toMatchObject({ el: "button:Save job", route: "/" });
    expect(typeof e.at).toBe("number");
  });

  it("data-track names win; a job card gives the target", () => {
    html(`<div data-job-id="j42"><button data-track="apply-cta">Apply</button></div>`);
    (document.querySelector("button") as HTMLButtonElement).click();
    expect(only("click")[0]).toMatchObject({ el: "apply-cta", tk: "job", tid: "j42" });
  });

  it("an outbound link records host and path; a file link is a download", () => {
    html(`<a href="https://jobs.example.com/apply/9?utm=x">Apply</a><a href="/files/cv.pdf">CV</a>`);
    const [out, file] = Array.from(document.querySelectorAll("a"));
    out.addEventListener("click", (e) => e.preventDefault());
    file.addEventListener("click", (e) => e.preventDefault());
    out.click();
    file.click();
    expect(only("outbound_click")[0].props).toMatchObject({ to_host: "jobs.example.com", to_path: "/apply/9" });
    expect(only("download")[0].props).toMatchObject({ file_ext: "pdf" });
  });

  it("a right-click is one context_menu", () => {
    html(`<div data-job-id="j1"><a href="/jobs/1">Nurse</a></div>`);
    document.querySelector("a")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    expect(only("context_menu")).toHaveLength(1);
  });

  it("a long press is one long_press", () => {
    vi.useFakeTimers();
    html(`<button>Hold</button>`);
    const b = document.querySelector("button")!;
    b.dispatchEvent(Object.assign(new Event("touchstart", { bubbles: true }), { touches: [{ clientX: 1, clientY: 1 }] }));
    vi.advanceTimersByTime(600);
    b.dispatchEvent(new Event("touchend", { bubbles: true }));
    expect(only("long_press")).toHaveLength(1);
  });

  it("three quick clicks are one rage_click (and three clicks)", () => {
    html(`<button>Search</button>`);
    const b = document.querySelector("button")!;
    b.click(); b.click(); b.click();
    expect(only("click")).toHaveLength(3);
    expect(only("rage_click")).toHaveLength(1);
  });

  it("a field: focus, change and blur record its name and whether it is filled, never the value", () => {
    html(`<label for="n">Full name</label><input id="n" name="full_name" />`);
    const i = document.querySelector("input")!;
    i.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    i.value = "Ada Lovelace";
    i.dispatchEvent(new Event("change", { bubbles: true }));
    i.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(names()).toEqual(["field_focus", "field_change", "field_blur"]);
    expect(JSON.stringify(__queueForTests())).not.toContain("Ada");
    expect(only("field_change")[0].props).toEqual({ filled: true });
  });

  it("a search box records what was searched", () => {
    html(`<input type="search" name="q" aria-label="Search jobs" />`);
    const i = document.querySelector("input")!;
    i.value = "registered nurse";
    i.dispatchEvent(new Event("change", { bubbles: true }));
    expect(only("search_input")[0].props).toEqual({ value: "registered nurse" });
  });

  it("a select records the option's label; a checkbox its state and label", () => {
    html(`<select name="sort"><option value="a">Newest</option><option value="b">Best match</option></select><label><input type="checkbox" name="remote" /> Remote only</label>`);
    const s = document.querySelector("select")!;
    s.value = "b";
    s.dispatchEvent(new Event("change", { bubbles: true }));
    const c = document.querySelector("input")!;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    expect(only("filter_set")[0].props).toEqual({ option: "Best match" });
    expect(only("toggle")[0].props).toMatchObject({ checked: true, option: "Remote only" });
  });

  it("a submit is one form_submit holding search values only; an invalid field is one validation_error", () => {
    html(`<form aria-label="Find jobs"><input name="q" type="search" value="welder" /><input name="email" type="email" value="a@b.co" required /></form>`);
    const f = document.querySelector("form")!;
    f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(only("form_submit")[0]).toMatchObject({ el: "Find jobs", props: { fields: { q: "welder" }, field_count: 2 } });
    expect(JSON.stringify(only("form_submit"))).not.toContain("a@b.co");
    const email = document.querySelector("input[type=email]") as HTMLInputElement;
    email.value = "";
    email.dispatchEvent(new Event("invalid"));
    expect(only("validation_error")).toHaveLength(1);
  });

  it("a shortcut, and Enter or Escape in a dialog, are one event each", () => {
    html(`<div role="dialog" aria-label="Check fit"><button>Close</button></div>`);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    document.querySelector("button")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(only("key_shortcut")).toHaveLength(1);
    expect(only("dialog_key")[0]).toMatchObject({ el: "dialog:Check fit", props: { key: "Escape" } });
  });

  it("a dialog opening and closing, a disclosure and a tab are one event each", async () => {
    const d = document.createElement("div");
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-label", "Save search");
    document.body.appendChild(d);
    await new Promise((r) => setTimeout(r, 0));
    d.remove();
    await new Promise((r) => setTimeout(r, 0));
    html(`<button aria-expanded="false">Filters</button><button role="tab" aria-selected="false">Saved</button>`);
    await new Promise((r) => setTimeout(r, 0));
    const [disc, tab] = Array.from(document.querySelectorAll("button"));
    disc.setAttribute("aria-expanded", "true");
    tab.setAttribute("aria-selected", "true");
    await new Promise((r) => setTimeout(r, 0));
    expect(only("dialog_open")).toHaveLength(1);
    expect(only("dialog_close")).toHaveLength(1);
    expect(only("disclosure")[0].props).toEqual({ open: true });
    expect(only("tab_select")).toHaveLength(1);
  });

  it("hovering a job card for half a second is one hover", () => {
    vi.useFakeTimers();
    html(`<article data-job-id="j7"><h3>Welder</h3></article>`);
    const card = document.querySelector("article")!;
    card.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    vi.advanceTimersByTime(600);
    card.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    vi.advanceTimersByTime(600);
    expect(only("hover")).toEqual([expect.objectContaining({ tk: "job", tid: "j7" })]);
  });

  it("copy in a posting records the length, never the text; paste records the element only", () => {
    html(`<div data-posting><p>We need a welder</p></div><input name="notes" />`);
    const p = document.querySelector("p")!;
    const range = document.createRange();
    range.selectNodeContents(p);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    p.dispatchEvent(new Event("copy", { bubbles: true }));
    document.querySelector("input")!.dispatchEvent(new Event("paste", { bubbles: true }));
    expect(only("copy")[0].props).toMatchObject({ in_posting: true, length: "We need a welder".length });
    expect(JSON.stringify(__queueForTests())).not.toContain("welder");
    expect(only("paste")).toHaveLength(1);
  });

  it("a chosen file records its type and size band only", () => {
    html(`<input type="file" name="resume" />`);
    const i = document.querySelector("input")!;
    const file = new File(["x".repeat(2000)], "Ada-Lovelace-CV.pdf", { type: "application/pdf" });
    Object.defineProperty(i, "files", { value: [file] });
    i.dispatchEvent(new Event("change", { bubbles: true }));
    expect(only("file_chosen")[0].props).toEqual({ files: [{ type: "application/pdf", size: "<100KB" }], count: 1 });
    expect(JSON.stringify(__queueForTests())).not.toContain("Lovelace");
  });

  it("the tab hidden and back, the window, the network and back/forward are one event each", () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(names()).toEqual(["tab_hidden", "tab_visible", "window_blur", "window_focus", "network_offline", "network_online", "history_nav"]);
  });

  it("a minute with no input is one idle_start, and the return is one idle_end", () => {
    uninstallAutocapture();
    vi.useFakeTimers();
    installAutocapture(document);
    vi.advanceTimersByTime(66_000);
    window.dispatchEvent(new Event("pointerdown"));
    expect(only("idle_start")).toHaveLength(1);
    expect(only("idle_end")).toHaveLength(1);
  });

  it("noisy kinds are capped per page", () => {
    html(`<input name="a" />`);
    const i = document.querySelector("input")!;
    for (let n = 0; n < CAPS.field_focus + 20; n++) i.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(only("field_focus")).toHaveLength(CAPS.field_focus);
  });
});

describe("never recorded", () => {
  const SENSITIVE = [
    `<input type="password" name="pw" />`,
    `<input name="card_number" autocomplete="cc-number" />`,
    `<input name="cvc" />`,
    `<input name="otp" autocomplete="one-time-code" />`,
    `<input name="anything" data-sensitive />`,
    `<div data-track-ignore><input name="x" /><button>Pay</button></div>`,
    `<input name="ssn" aria-label="Social security number" />`,
  ];
  for (const s of SENSITIVE) {
    it(`no event at all from ${s}`, () => {
      html(s);
      for (const el of Array.from(document.querySelectorAll("input,button"))) {
        el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        if (el instanceof HTMLInputElement) el.value = "4242424242424242";
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("paste", { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }));
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        (el as HTMLElement).click();
      }
      expect(names()).toEqual([]);
    });
  }
});
