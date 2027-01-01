/**
 * EVERY INTERACTION, WITHOUT TAGGING EVERY PAGE (owner 2026-12-27: "we need to
 * be collecting every user interaction"). Listeners on the document record,
 * each with the page, the control's name and the time:
 *
 *   click, context_menu, long_press   a click or tap (left, right, a held touch
 *                                     of 500 ms) on any interactive element
 *   outbound_click, download          a link to another site (host and path),
 *                                     a file link
 *   rage_click, dead_click            3+ clicks on one control in 2 s; a click
 *                                     after which nothing changed for 1 s
 *   field_focus, field_blur,          a form field entered, left, changed: its
 *   field_change                      NAME and whether it holds anything, never
 *                                     its value, except search and filter boxes
 *                                     (search_input, with the value)
 *   filter_set, toggle                a select's chosen option label; a
 *                                     checkbox, radio or switch and its state
 *   form_submit, validation_error     a form sent (search-box values only); a
 *                                     field the browser or the page marked invalid
 *   key_shortcut, dialog_key          a shortcut (a modifier + key, or "/" outside
 *                                     a field); Enter or Escape in a dialog
 *   dialog_open, dialog_close,        a dialog, sheet, menu or listbox shown or
 *   disclosure, tab_select            gone; an accordion or menu button opened or
 *                                     closed; a tab chosen
 *   hover                             500 ms on a job card, company or chip
 *   impression                        a job card at least half in view for 1 s,
 *                                     with its list position
 *   copy, cut, paste, text_select     which element; a copy or selection inside a
 *                                     posting records its length, never the text
 *   file_picker_open, file_chosen,    the file's type and size band only
 *   drop, drag_start
 *   history_nav, page_reload          back/forward, a reload
 *   tab_hidden, tab_visible,          the tab or window leaving or coming back
 *   window_blur, window_focus
 *   resize, orientation               the new size band (not when cookieless)
 *   idle_start, idle_end              no input for 60 s, and the return
 *   network_offline, network_online
 *
 * NEVER RECORDED, NOT EVEN A FOCUS: password and payment fields, one-time
 * codes, anything marked data-sensitive or inside [data-track-ignore]
 * (isSensitive). Noisy kinds are capped per page view (CAPS) so a session
 * stays bounded.
 */
import { analyticsBasis } from "@/lib/consent";
import { track } from "./core";
import { fetchesStarted } from "./health";
import { mask } from "./mask";
import { searchContextFor } from "./search-context";

export { mask };

export const INTERACTIVE = [
  "a[href]", "button", "summary", "select", "label", "[data-track]", "[data-chip]",
  "input[type=checkbox]", "input[type=radio]", "input[type=submit]", "input[type=button]", "input[type=file]",
  "[role=button]", "[role=link]", "[role=tab]", "[role=switch]", "[role=checkbox]", "[role=radio]",
  "[role=menuitem]", "[role=menuitemcheckbox]", "[role=menuitemradio]", "[role=option]", "[role=combobox]", "[role=treeitem]",
].join(",");
const FIELD = "input,textarea,select,[contenteditable=true],[role=textbox]";
const JOB = "[data-job-id],[data-posting-id]";
const HOVERABLE = `${JOB},[data-company-token],[data-chip],[data-track-hover]`;
const POSTING = "[data-posting-sheet],[data-posting-records],[data-posting-actions],[data-job-description],[data-posting]";
const OVERLAY_ROLES = ["dialog", "alertdialog", "menu", "listbox"];

/** Per page view, the most of each noisy kind recorded. */
export const CAPS: Readonly<Record<string, number>> = {
  hover: 100, impression: 500, resize: 20, orientation: 10, text_select: 50, field_focus: 400, field_blur: 400,
  field_change: 400, disclosure: 300, dialog_open: 200, dialog_close: 200, tab_select: 200, copy: 50, paste: 50, cut: 50,
  window_blur: 50, window_focus: 50, tab_hidden: 100, tab_visible: 100, dead_click: 100, rage_click: 50, drag_start: 50,
  key_shortcut: 100, idle_start: 30, idle_end: 30,
};
let counts = new Map<string, number>();
const impressed = new Set<string>();
function capped(name: string): boolean {
  const cap = CAPS[name];
  if (cap === undefined) return false;
  const n = (counts.get(name) ?? 0) + 1;
  counts.set(name, n);
  return n > cap;
}
/** A new page view resets the per-page caps (pages.ts calls it). */
export function resetCaps(): void {
  counts = new Map();
  impressed.clear();
}

function emit(name: string, opts: Parameters<typeof track>[1] = {}): void {
  if (capped(name)) return;
  track(name, opts);
}

const SENSITIVE_WORDS = /pass(word)?|pwd|card|cc-?num|cvc|cvv|csc|iban|routing|account.?(no|num)|sort.?code|ssn|social.?sec|passport|national.?id|tax.?id|\bpin\b|otp|one.?time|verification.?code|security.?code|expir/i;

/** Fields we never touch: not their focus, not their name, not their value. */
export function isSensitive(el: Element): boolean {
  if (el.closest("[data-track-ignore],[data-sensitive]")) return true;
  if (el instanceof HTMLInputElement && (el.type === "password" || el.type === "hidden")) return true;
  const auto = (el.getAttribute("autocomplete") ?? "").toLowerCase();
  if (/cc-|password|one-time-code/.test(auto)) return true;
  const words = [el.getAttribute("name"), el.id, el.getAttribute("aria-label"), el.getAttribute("placeholder")].filter(Boolean).join(" ");
  return SENSITIVE_WORDS.test(words);
}

function roleOf(el: Element): string {
  const r = el.getAttribute("role");
  if (r) return r;
  const tag = el.tagName.toLowerCase();
  if (tag === "a") return "link";
  if (tag === "input") return `input-${(el as HTMLInputElement).type || "text"}`;
  return tag;
}

function textOf(el: Element): string {
  const aria = el.getAttribute("aria-label");
  if (aria) return aria;
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const t = by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" ").trim();
    if (t) return t;
  }
  const title = el.getAttribute("title");
  if (title) return title;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const label = el.labels?.[0]?.textContent?.trim();
    return label || el.name || el.id || el.getAttribute("placeholder") || (el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase());
  }
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (text) return text;
  const img = el.querySelector("img[alt],svg[aria-label]");
  return img?.getAttribute("alt") || img?.getAttribute("aria-label") || "";
}

/**
 * A control's stable name: its own data-track, else role:accessible-name.
 * Only the control's own data-track: a card or a dialog with data-track (so a
 * click on its empty area records) must not rename the buttons inside it.
 */
export function elementName(el: Element): string {
  const tagged = el.getAttribute("data-track");
  if (tagged) return tagged.slice(0, 120);
  return `${roleOf(el)}:${mask(textOf(el)).replace(/\s+/g, " ").trim().slice(0, 60)}`.slice(0, 120);
}

/**
 * Where on the page, for an element that is not a control (a paragraph that
 * was copied, a region dropped on): its data-track name, the control it sits
 * in, or just its tag. Never its text: text outside a control can be anything.
 */
export function placeName(el: Element): string {
  const tagged = el.closest("[data-track]")?.getAttribute("data-track");
  if (tagged) return tagged.slice(0, 120);
  const control = el.closest(`${INTERACTIVE},${FIELD}`);
  if (control) return elementName(control);
  const region = el.closest("[data-posting],[data-posting-sheet],[data-job-description],[data-job-id],[data-posting-id],main,nav,header,footer,aside,form,section");
  const where = region ? (region.hasAttribute("data-job-id") || region.hasAttribute("data-posting-id") || region.matches(POSTING) ? "posting" : region.tagName.toLowerCase()) : "page";
  return `${el.tagName.toLowerCase()}@${where}`;
}

/** A dialog, sheet or menu by its label or heading, never its body text. */
function overlayName(el: Element): string {
  const by = el.getAttribute("aria-labelledby");
  const labelled = by ? el.ownerDocument.getElementById(by.split(/\s+/)[0])?.textContent?.trim() : "";
  return el.getAttribute("aria-label") || labelled || el.querySelector("h1,h2,h3,[role=heading]")?.textContent?.trim()?.slice(0, 60) || el.getAttribute("role") || "overlay";
}

/** What the control is about: the nearest element naming a job, a company or a tracked item. */
export function targetOf(el: Element): { tk: string | null; tid: string | null } {
  const t = el.closest("[data-track-id]");
  if (t) return { tk: t.getAttribute("data-track-kind") || "item", tid: t.getAttribute("data-track-id") };
  const job = el.closest(JOB);
  if (job) return { tk: "job", tid: job.getAttribute("data-job-id") || job.getAttribute("data-posting-id") };
  const co = el.closest("[data-company-token]");
  if (co) return { tk: "company", tid: co.getAttribute("data-company-token") };
  return { tk: null, tid: null };
}

const NOT_SEARCH_TYPES = new Set(["password", "email", "tel", "hidden", "file", "number", "date", "color", "range", "checkbox", "radio"]);
/** A field whose name or id is exactly one of these is a search or filter box. */
export const SEARCH_NAMES: ReadonlySet<string> = new Set(["q", "query", "search", "keyword", "keywords", "location", "where", "place"]);

/**
 * Only a search or filter box's value is ever read, and a box is one only by
 * an explicit mark: data-track-value, type=search, role=searchbox or
 * combobox, or a name or id that is exactly q, query, search, keyword(s),
 * location, where or place.
 *
 * C-05 (analytics round 2): this used to also match any field whose name, id,
 * label or placeholder CONTAINED a search word. The résumé builder's
 * "builder-contact-location" and its experience rows' "…-company" and
 * "…-location" ids contained one, so a person's own home town and employers
 * were recorded as they typed them; and the board's boxes, named by a
 * translated label, stopped being recognised in every language but English.
 * The census (src/test/analytics-v2-data/census.ts) fails on a box that
 * feeds a search without a mark.
 */
export function isSearchField(el: Element): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement) || isSensitive(el)) return false;
  const type = (el.type || "text").toLowerCase();
  if (NOT_SEARCH_TYPES.has(type)) return false;
  const auto = (el.getAttribute("autocomplete") ?? "").toLowerCase();
  if (/email|tel|name|address|postal|bday|organization-title/.test(auto)) return false;
  if (el.hasAttribute("data-track-value")) return true;
  const role = el.getAttribute("role");
  if (type === "search" || role === "searchbox" || role === "combobox") return true;
  return SEARCH_NAMES.has((el.name || "").toLowerCase()) || SEARCH_NAMES.has((el.id || "").toLowerCase());
}

const filled = (el: Element): boolean => {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value.trim().length > 0;
  if (el instanceof HTMLSelectElement) return el.value !== "";
  return (el.textContent ?? "").trim().length > 0;
};

const DOWNLOAD_EXT = /\.(pdf|docx?|xlsx?|csv|zip|txt|rtf|odt|pages|json|ics)$/i;
const sizeBucket = (bytes: number): string =>
  bytes < 100_000 ? "<100KB" : bytes < 1_000_000 ? "100KB-1MB" : bytes < 5_000_000 ? "1-5MB" : bytes < 10_000_000 ? "5-10MB" : ">10MB";
const dims = (w: number, h: number) => `${Math.round(w / 50) * 50}x${Math.round(h / 50) * 50}`;

let installed: Array<() => void> = [];
let generation = 0;
let mutations = 0;
let observing = false;

export function installAutocapture(doc: Document = document): void {
  if (installed.length) return;
  const win = doc.defaultView ?? window;
  const recent = new Map<string, number[]>();
  const add = (target: EventTarget, type: string, fn: (e: Event) => void, opts: AddEventListenerOptions = { capture: true, passive: true }) => {
    const safe = (e: Event) => { try { fn(e); } catch { /* never in the page's way */ } };
    target.addEventListener(type, safe, opts);
    installed.push(() => target.removeEventListener(type, safe, opts));
  };
  const controlOf = (e: Event): Element | null => {
    const raw = e.target instanceof Element ? e.target : null;
    const el = raw?.closest(INTERACTIVE) ?? null;
    return el && !isSensitive(el) ? el : null;
  };

  // ── clicks ────────────────────────────────────────────────────────────────
  add(doc, "click", (e) => {
    const el = controlOf(e);
    if (!el) return;
    const name = elementName(el);
    const { tk, tid } = targetOf(el);
    const props: Record<string, unknown> = { role: roleOf(el) };
    let kind = "click";
    if (el instanceof HTMLAnchorElement && el.href) {
      try {
        const u = new URL(el.href, doc.baseURI);
        if (u.origin === win.location.origin) props.to = u.pathname;
        else { kind = "outbound_click"; props.to_host = u.host; props.to_path = u.pathname.slice(0, 200); }
        if (el.hasAttribute("download") || DOWNLOAD_EXT.test(u.pathname)) { kind = "download"; props.file_ext = (u.pathname.match(DOWNLOAD_EXT)?.[1] ?? "").toLowerCase(); }
      } catch { /* not a URL */ }
    }
    if (el instanceof HTMLInputElement && el.type === "file") kind = "file_picker_open";
    if (el.getAttribute("aria-pressed")) props.pressed = el.getAttribute("aria-pressed");
    if (el.getAttribute("aria-expanded")) props.was_expanded = el.getAttribute("aria-expanded");
    if (tk === "job" && tid) { const c = searchContextFor(tid); if (c) props.list_position = c.pos; }
    emit(kind, { el: name, tk, tid, props });
    if (el.getAttribute("role") === "switch" || el.getAttribute("role") === "checkbox") {
      setTimeout(() => emit("toggle", { el: name, tk, tid, props: { checked: el.getAttribute("aria-checked") } }), 0);
    }

    const now = Date.now();
    const key = `${win.location.pathname}|${name}`;
    const times = (recent.get(key) ?? []).filter((t) => now - t < 2000);
    times.push(now);
    recent.set(key, times);
    if (recent.size > 200) recent.clear();
    if (times.length === 3) emit("rage_click", { el: name, tk, tid, props: { clicks: 3 } });

    const tag = el.tagName.toLowerCase();
    const deadCandidate = kind === "click" && (tag === "button" || tag === "a" || el.getAttribute("role") === "button" || el.getAttribute("role") === "link");
    if (observing && deadCandidate && !(el as HTMLButtonElement).disabled) {
      const m0 = mutations, f0 = fetchesStarted(), href0 = win.location.href, gen = generation;
      setTimeout(() => {
        if (gen === generation && mutations === m0 && fetchesStarted() === f0 && win.location.href === href0 && el.isConnected) emit("dead_click", { el: name, tk, tid });
      }, 1000);
    }
  });
  add(doc, "contextmenu", (e) => {
    const raw = e.target instanceof Element ? e.target : null;
    if (!raw || isSensitive(raw)) return;
    const control = raw.closest(INTERACTIVE);
    emit("context_menu", { el: control ? elementName(control) : placeName(raw), ...targetOf(raw) });
  });
  let press: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
  const endPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
  add(doc, "touchstart", (e) => {
    const t = (e as TouchEvent).touches?.[0];
    const raw = e.target instanceof Element ? e.target : null;
    if (!t || !raw || isSensitive(raw)) return;
    const el = raw.closest(INTERACTIVE) ?? raw.closest(HOVERABLE);
    if (!el) return;
    endPress();
    press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => { press = null; emit("long_press", { el: elementName(el), ...targetOf(el) }); }, 500) };
  });
  add(doc, "touchend", endPress);
  add(doc, "touchcancel", endPress);
  add(doc, "touchmove", (e) => {
    const t = (e as TouchEvent).touches?.[0];
    if (press && t && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) endPress();
  });

  // ── fields and forms ──────────────────────────────────────────────────────
  add(doc, "focusin", (e) => {
    const el = e.target instanceof Element ? e.target.closest(FIELD) : null;
    if (!el || isSensitive(el)) return;
    emit("field_focus", { el: elementName(el), props: { filled: filled(el), search: isSearchField(el) } });
  });
  add(doc, "focusout", (e) => {
    const el = e.target instanceof Element ? e.target.closest(FIELD) : null;
    if (!el || isSensitive(el)) return;
    emit("field_blur", { el: elementName(el), props: { filled: filled(el) } });
  });
  add(doc, "change", (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || isSensitive(el)) return;
    const { tk, tid } = targetOf(el);
    if (el instanceof HTMLSelectElement) {
      const opt = el.selectedOptions?.[0];
      emit("filter_set", { el: elementName(el), tk, tid, props: { option: mask((opt?.textContent || opt?.value || "").trim()).slice(0, 80) } });
    } else if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      const label = el.labels?.[0]?.textContent?.trim() ?? "";
      emit("toggle", { el: elementName(el), tk, tid, props: { checked: el.checked, option: mask(label).slice(0, 80) || undefined } });
    } else if (el instanceof HTMLInputElement && el.type === "file") {
      const files = Array.from(el.files ?? []).slice(0, 5);
      emit("file_chosen", { el: elementName(el), props: { files: files.map((f) => ({ type: f.type || "unknown", size: sizeBucket(f.size) })), count: el.files?.length ?? 0 } });
    } else if (isSearchField(el)) {
      emit("search_input", { el: elementName(el), props: { value: mask(el.value.trim()).slice(0, 200) } });
    } else if (el.matches(FIELD)) {
      emit("field_change", { el: elementName(el), props: { filled: filled(el) } });
    }
  });
  add(doc, "submit", (e) => {
    const form = e.target instanceof HTMLFormElement ? e.target : null;
    if (!form || form.closest("[data-track-ignore]")) return;
    const fields: Record<string, string> = {};
    let named = 0;
    for (const input of Array.from(form.querySelectorAll("input,textarea,select"))) {
      if (isSensitive(input)) continue;
      named++;
      if (isSearchField(input) && input.value.trim()) fields[(input.name || input.id || "field").slice(0, 40)] = mask(input.value.trim()).slice(0, 200);
    }
    const name = form.getAttribute("data-track") || form.getAttribute("aria-label") || form.id || form.getAttribute("name") || "form";
    emit("form_submit", { el: name.slice(0, 120), props: { fields, field_count: named } });
  });
  add(doc, "invalid", (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || isSensitive(el)) return;
    const v = (el as HTMLInputElement).validity;
    const flags = ["valueMissing", "typeMismatch", "patternMismatch", "tooLong", "tooShort", "rangeUnderflow", "rangeOverflow", "stepMismatch", "badInput", "customError"];
    const reason = v ? flags.find((k) => (v as unknown as Record<string, boolean>)[k]) ?? "invalid" : "invalid";
    emit("validation_error", { el: elementName(el), props: { reason, by: "browser" } });
  });

  // ── keys ──────────────────────────────────────────────────────────────────
  add(doc, "keydown", (e) => {
    const k = e as KeyboardEvent;
    const t = k.target instanceof Element ? k.target : null;
    if (t && isSensitive(t)) return;
    const inField = !!t?.closest(FIELD);
    const dialog = t?.closest("[role=dialog],[role=alertdialog]");
    if ((k.key === "Enter" || k.key === "Escape") && dialog) {
      emit("dialog_key", { el: `${dialog.getAttribute("role")}:${mask(overlayName(dialog))}`.slice(0, 120), props: { key: k.key } });
      return;
    }
    const mod = k.ctrlKey || k.metaKey || k.altKey;
    if ((mod && typeof k.key === "string" && k.key.length <= 12 && !["Control", "Meta", "Alt", "Shift"].includes(k.key)) || (!inField && k.key === "/")) {
      const combo = [k.ctrlKey && "ctrl", k.metaKey && "meta", k.altKey && "alt", k.shiftKey && "shift", k.key.toLowerCase()].filter(Boolean).join("+");
      emit("key_shortcut", { props: { combo: combo.slice(0, 30), in_field: inField } });
    }
  });

  // ── copy, paste, selection, drag and drop ─────────────────────────────────
  for (const kind of ["copy", "cut", "paste"] as const) {
    add(doc, kind, (e) => {
      const el = e.target instanceof Element ? e.target : doc.activeElement;
      if (!el || isSensitive(el)) return;
      const inPosting = !!el.closest(POSTING);
      const props: Record<string, unknown> = { in_posting: inPosting };
      if (kind === "copy" && inPosting) props.length = (win.getSelection?.()?.toString() ?? "").length;
      emit(kind, { el: placeName(el), ...targetOf(el), props });
    });
  }
  let selTimer: ReturnType<typeof setTimeout> | null = null;
  add(doc, "selectionchange", () => {
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      try {
        const sel = win.getSelection?.();
        const node = sel?.anchorNode;
        const el = node ? (node instanceof Element ? node : node.parentElement) : null;
        const len = sel?.toString().length ?? 0;
        if (el && len > 0 && el.closest(POSTING) && !isSensitive(el)) emit("text_select", { ...targetOf(el), props: { length: len } });
      } catch { /* ignore */ }
    }, 800);
  });
  installed.push(() => { if (selTimer) clearTimeout(selTimer); });
  add(doc, "dragstart", (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (el && !isSensitive(el)) emit("drag_start", { el: placeName(el), ...targetOf(el) });
  });
  add(doc, "drop", (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || isSensitive(el)) return;
    const files = Array.from((e as DragEvent).dataTransfer?.files ?? []).slice(0, 5);
    emit("drop", { el: placeName(el), props: { files: files.map((f) => ({ type: f.type || "unknown", size: sizeBucket(f.size) })) } });
  });

  // ── hover intent on cards and chips ───────────────────────────────────────
  let hover: { el: Element; timer: ReturnType<typeof setTimeout> } | null = null;
  const lastHover = new Map<string, number>();
  add(doc, "pointerover", (e) => {
    if ((e as PointerEvent).pointerType === "touch") return;
    const el = e.target instanceof Element ? e.target.closest(HOVERABLE) : null;
    if (!el || hover?.el === el) return;
    if (hover) clearTimeout(hover.timer);
    hover = {
      el,
      timer: setTimeout(() => {
        const name = el.matches(INTERACTIVE) || el.hasAttribute("data-track") || el.hasAttribute("data-chip") ? elementName(el) : placeName(el);
        const { tk, tid } = targetOf(el);
        const key = `${tk}:${tid}:${name}`;
        if (Date.now() - (lastHover.get(key) ?? 0) > 10_000) {
          lastHover.set(key, Date.now());
          emit("hover", { el: name, tk, tid });
        }
      }, 500),
    };
  });
  add(doc, "pointerout", (e) => {
    if (!hover) return;
    const to = (e as PointerEvent).relatedTarget;
    if (to instanceof Node && hover.el.contains(to)) return;
    clearTimeout(hover.timer);
    hover = null;
  });

  // ── window, tab, network, size, history ───────────────────────────────────
  add(doc, "visibilitychange", () => emit(doc.visibilityState === "hidden" ? "tab_hidden" : "tab_visible"), { passive: true });
  add(win, "blur", () => emit("window_blur"), { passive: true });
  add(win, "focus", () => emit("window_focus"), { passive: true });
  add(win, "online", () => emit("network_online"), { passive: true });
  add(win, "offline", () => emit("network_offline"), { passive: true });
  add(win, "popstate", () => emit("history_nav", { props: { direction: "back_or_forward" } }), { passive: true });
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  add(win, "resize", () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => emit("resize", { props: analyticsBasis() === "cookieless" ? {} : { viewport: dims(win.innerWidth, win.innerHeight) } }), 1000);
  }, { passive: true });
  installed.push(() => { if (resizeTimer) clearTimeout(resizeTimer); });
  add(win, "orientationchange", () => emit("orientation", { props: { type: (win.screen as Screen & { orientation?: { type?: string } }).orientation?.type ?? null } }), { passive: true });
  try {
    const nav = win.performance?.getEntriesByType?.("navigation")?.[0] as (PerformanceEntry & { type?: string }) | undefined;
    if (nav?.type === "reload") emit("page_reload");
    else if (nav?.type === "back_forward") emit("history_nav", { props: { direction: "back_forward_load" } });
  } catch { /* no navigation timing */ }

  // ── idle ──────────────────────────────────────────────────────────────────
  let lastInput = Date.now();
  let idleSince: number | null = null;
  const onAny = () => {
    if (idleSince !== null) { emit("idle_end", { props: { idle_ms: Date.now() - idleSince } }); idleSince = null; }
    lastInput = Date.now();
  };
  for (const t of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) add(win, t, onAny);
  const idleTimer = setInterval(() => {
    if (idleSince === null && Date.now() - lastInput >= 60_000 && doc.visibilityState === "visible") { idleSince = lastInput; emit("idle_start"); }
  }, 5_000);
  installed.push(() => clearInterval(idleTimer));

  // ── overlays, disclosures, tabs and impressions (one observer) ────────────
  const seenTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  const io = typeof win.IntersectionObserver === "function"
    ? new win.IntersectionObserver((entries) => {
        for (const en of entries) {
          const el = en.target;
          if (en.isIntersecting && en.intersectionRatio >= 0.5) {
            if (!seenTimers.has(el)) seenTimers.set(el, setTimeout(() => {
              const { tid } = targetOf(el);
              if (tid && !impressed.has(tid)) {
                impressed.add(tid);
                const c = searchContextFor(tid);
                const list = el.parentElement ? Array.from(el.parentElement.children).indexOf(el) + 1 : null;
                emit("impression", { tk: "job", tid, sid: c?.sid ?? null, pos: c?.pos ?? null, props: { list_position: c?.pos ?? list } });
              }
            }, 1000));
          } else {
            const t = seenTimers.get(el);
            if (t) { clearTimeout(t); seenTimers.delete(el); }
          }
        }
      }, { threshold: [0, 0.5] })
    : null;
  const watchCards = (root: ParentNode) => {
    if (!io) return;
    if (root instanceof Element && root.matches(JOB)) io.observe(root);
    for (const el of Array.from(root.querySelectorAll?.(JOB) ?? []).slice(0, 300)) io.observe(el);
  };
  watchCards(doc);
  const overlaySel = OVERLAY_ROLES.map((r) => `[role=${r}]`).join(",");
  const overlaysIn = (n: Node): Element[] => {
    if (!(n instanceof Element)) return [];
    return [...(n.matches(overlaySel) ? [n] : []), ...Array.from(n.querySelectorAll(overlaySel)).slice(0, 5)];
  };
  let observer: MutationObserver | null = null;
  try {
    observer = new MutationObserver((list) => {
      mutations += list.length;
      try {
        for (const m of list) {
          if (m.type === "childList") {
            for (const n of Array.from(m.addedNodes)) {
              for (const o of overlaysIn(n)) emit("dialog_open", { el: `${o.getAttribute("role")}:${mask(overlayName(o))}`.slice(0, 120) });
              if (n instanceof Element) watchCards(n);
            }
            for (const n of Array.from(m.removedNodes)) {
              for (const o of overlaysIn(n)) emit("dialog_close", { el: `${o.getAttribute("role")}:${mask(overlayName(o))}`.slice(0, 120) });
            }
          } else if (m.type === "attributes" && m.target instanceof Element) {
            const el = m.target;
            if (isSensitive(el)) continue;
            if (m.attributeName === "aria-expanded" && m.oldValue !== el.getAttribute("aria-expanded")) {
              emit("disclosure", { el: elementName(el), ...targetOf(el), props: { open: el.getAttribute("aria-expanded") === "true" } });
            } else if (m.attributeName === "aria-selected" && el.getAttribute("role") === "tab" && el.getAttribute("aria-selected") === "true" && m.oldValue !== "true") {
              emit("tab_select", { el: elementName(el) });
            } else if (m.attributeName === "aria-invalid" && el.getAttribute("aria-invalid") === "true" && m.oldValue !== "true") {
              emit("validation_error", { el: elementName(el), props: { by: "page" } });
            }
          }
        }
      } catch { /* the counter still counts */ }
    });
    observer.observe(doc.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true,
    });
    observing = true;
  } catch { observing = false; }
  installed.push(() => { observer?.disconnect(); io?.disconnect(); observing = false; });
}

export function uninstallAutocapture(): void {
  generation++;
  for (const off of installed) off();
  installed = [];
  resetCaps();
}
