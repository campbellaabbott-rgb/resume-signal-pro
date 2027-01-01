/**
 * THE CAPTURE CENSUS (analytics round 2, owner 2026-12-29: "make sure we're
 * capturing all data").
 *
 * The site records interactions with listeners on the document
 * (src/lib/analytics/autocapture.ts), not with a call on every control. So an
 * element is recorded only when those listeners can see it, and named only
 * when they can name it. This walks every .tsx file under src/ with the
 * TypeScript parser and finds, for every element that reacts to a person:
 *
 *   unrecorded    a pointer handler (onClick, onMouseDown, onPointerDown,
 *                 onTouchStart, onDoubleClick…) on an element autocapture's
 *                 INTERACTIVE selector does not match: a <div>, <span>, <li>,
 *                 <tr>, <img>, a Card or a TableRow with no role, no
 *                 data-track and no data-chip. A click on it records nothing.
 *   nameless      a button or link whose whole content is icons, with no
 *                 aria-label, aria-labelledby, title or data-track: its click
 *                 records as "button:" and cannot be told from any other.
 *   search_value  a box whose typed text feeds a search or filter (its change
 *                 sets a query/search/filter/keyword/term/location state) that
 *                 isSearchField cannot recognise from its attributes: the
 *                 search is recorded without what was searched.
 *   private_value a box marked as a search box (so its value is recorded)
 *                 whose value is a person's own record (a résumé, a contact,
 *                 a profile): the legal line says never.
 *   unknown       a pointer handler on a third-party component the census does
 *                 not know the element of.
 *
 * What it can not see is written down, not guessed: a spread ({...props}) may
 * carry a role (counted under `spread`, not judged), and a handler that only
 * stops propagation is not an interaction.
 *
 * ALLOWLIST: a short, written list of deliberate exceptions, each with its
 * reason. A finding is allowed by file (and, where given, by its tag or
 * handler text).
 */
import ts from "typescript";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const ROOT = resolve(__dirname, "../../..");

export type Kind = "unrecorded" | "nameless" | "search_value" | "private_value" | "unknown";
export interface Finding { file: string; line: number; tag: string; kind: Kind; detail: string }
export interface Census {
  files: number;
  elements: number;
  by_kind: Record<Kind, number>;
  spread: number;
  /** Every box whose typed value is recorded, and the mark that makes it so: the legal line's inventory. */
  valued: Array<{ file: string; line: number; how: string }>;
  findings: Finding[];
  allowed: Array<Finding & { reason: string }>;
}

/** autocapture.ts INTERACTIVE, by role (kept equal by a test). */
export const INTERACTIVE_ROLES = new Set([
  "button", "link", "tab", "switch", "checkbox", "radio", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox", "treeitem",
]);
const POINTER = new Set(["onClick", "onDoubleClick", "onMouseDown", "onMouseUp", "onPointerDown", "onPointerUp", "onTouchStart", "onTouchEnd", "onAuxClick", "onContextMenu"]);
const OTHER = new Set(["onChange", "onInput", "onSubmit", "onKeyDown", "onKeyUp", "onValueChange", "onCheckedChange", "onSelect", "onOpenChange", "onPressedChange"]);
/** Tags autocapture matches on their own (a needs href). */
const NATIVE = new Set(["button", "summary", "select", "label", "input", "textarea", "form", "option"]);
/** src/components/ui primitives and router links, by the element they render. */
export const PRIMITIVES: Record<string, string> = {
  Button: "button", IconButton: "button", FilterChip: "button", RemovableChip: "button", ThemeSwitch: "button",
  Link: "a", NavLink: "a", Input: "input", Textarea: "textarea", Label: "label",
  Card: "div", CardHeader: "div", CardContent: "div", CardFooter: "div", CardTitle: "div", CardDescription: "div",
  Badge: "div", Chip: "span", TableRow: "tr", TableCell: "td", TableHead: "th", Table: "table", TableBody: "tbody",
  SelectTrigger: "button", SelectItem: "option", TabsTrigger: "button", AccordionTrigger: "button", DropdownMenuItem: "button",
  DropdownMenuCheckboxItem: "button", DropdownMenuRadioItem: "button", DropdownMenuTrigger: "button", DialogTrigger: "button",
  PopoverTrigger: "button", SheetTrigger: "button", CollapsibleTrigger: "button", TooltipTrigger: "button", AlertDialogAction: "button",
  AlertDialogCancel: "button", Disclosure: "button", OverflowMenu: "button", DialogClose: "button", SheetClose: "button",
};
/** Components that render text (a Select's chosen value). */
const TEXTUAL = new Set(["SelectValue", "Trans"]);
/** Components whose pointer handlers are handed on to a native control inside (scanned in their own file). */
const PASS_THROUGH = /^[A-Z]/;
const THIRD_PARTY_ELEMENTS: Record<string, string> = { "motion.div": "div", "motion.button": "button", "motion.a": "a", "motion.li": "li", "motion.span": "span", "motion.section": "section", "motion.article": "article" };

const SEARCH_STATE = /\bset(Q|Query|Search|Filter|Keywords?|Terms?|Location|Where|Place|Needle|[A-Z]\w*(Query|Search|Filter|Keywords?|Term|Location|Where|Place|Needle|Q))\b|\bon(Query|Search|Filter|Location|Q)\w*\b|\b(q|query|location|where|place)\s*:\s*e\.target\.value/;
const SEARCH_VALUE = /^\{\s*(?:[\w.]+\.)?(q|query|search|filter|keywords?|terms?|location|where|place|needle|\w*(Query|Search|Filter|Keyword|Term|Location|Where|Place|Needle|Q))\b/;
/** autocapture.ts SEARCH_NAMES (kept equal by a test). */
export const SEARCH_NAMES = new Set(["q", "query", "search", "keyword", "keywords", "location", "where", "place"]);
/** A value that is a person's own record, never a search. */
const PRIVATE_VALUE = /\b(resume|contact|profile|entry|experience|education|applicant|account|personal)\b/i;

export interface AllowEntry { file: string; kind?: Kind; tag?: string; match?: RegExp; reason: string }

/**
 * Deliberate exceptions, each with its reason. Keep this short: a new entry
 * needs a reason a reviewer would accept.
 */
export const ALLOWLIST: AllowEntry[] = [
  { file: "src/pages/admin/", reason: "The owner's own dashboards: track() records nothing on /admin (isOwnerPath), by design." },
  { file: "src/pages/AnalyticsDashboard.tsx", reason: "The owner's classic /analytics: never recorded (isOwnerPath)." },
  { file: "src/pages/ErrorDashboard.tsx", reason: "The owner's /errors: never recorded (isOwnerPath)." },
  { file: "src/pages/HealthCheck.tsx", reason: "The owner's /health-check: never recorded (isOwnerPath)." },
  { file: "src/pages/ScanMetrics.tsx", reason: "The owner's /scan-metrics: never recorded (isOwnerPath)." },
  { file: "src/pages/AdminClaims.tsx", reason: "The owner's /admin/claims: never recorded (isOwnerPath)." },
  { file: "src/components/dashboard/", reason: "Parts of the owner's dashboards (AdminAuthGate and the classic charts): never recorded (isOwnerPath)." },
  { file: "src/components/ui/", kind: "unrecorded", reason: "The primitives themselves: their handlers are the props a page hands them, and each page's use is judged where it is written." },
  { file: "src/test/", reason: "Tests render fixtures, not the site a visitor uses." },
  { file: "src/pages/Account.tsx", kind: "unrecorded", tag: "main", reason: "A delegate: <main onClick> watches the links inside it (onLinkClick), and each of those links records its own click." },
  { file: "src/pages/ResumeBuilder.tsx", kind: "search_value", reason: "Résumé content (the person's own location): never recorded, by the legal line. Its id is builder-contact-location, which C-05 stopped counting as a search box." },
  { file: "src/components/builder/ExperienceEditor.tsx", kind: "search_value", reason: "Résumé content (where a person worked): never recorded, by the legal line (C-05)." },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== "node_modules" && name !== "test") walk(p, out); }
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

function attrsOf(node: ts.JsxOpeningLikeElement): { names: Map<string, ts.JsxAttribute>; spread: boolean } {
  const names = new Map<string, ts.JsxAttribute>();
  let spread = false;
  for (const p of node.attributes.properties) {
    if (ts.isJsxSpreadAttribute(p)) spread = true;
    else names.set(p.name.getText(), p);
  }
  return { names, spread };
}

function literal(a: ts.JsxAttribute | undefined): string | null {
  if (!a) return null;
  if (!a.initializer) return "true";
  if (ts.isStringLiteral(a.initializer)) return a.initializer.text;
  if (ts.isJsxExpression(a.initializer) && a.initializer.expression && ts.isStringLiteralLike(a.initializer.expression)) return a.initializer.expression.text;
  return null; // an expression: some value, not known here
}

/** A handler that only stops the event or does nothing is not an interaction. */
function inert(a: ts.JsxAttribute): boolean {
  const t = a.initializer?.getText() ?? "";
  const body = t.replace(/^\{|\}$/g, "").replace(/\s+/g, "");
  return /^\(?\w*\)?=>\{?(\w+\.(stopPropagation|preventDefault)\(\);?)+\}?$/.test(body) || /^\(\)=>\{\}$/.test(body) || body === "undefined";
}

/** The children of an element: true when they are only icons (no text, no expression that may be text). */
function iconOnly(el: ts.JsxElement | ts.JsxSelfClosingElement): boolean {
  if (ts.isJsxSelfClosingElement(el)) return true;
  const kids = el.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
  if (!kids.length) return true;
  return kids.every((c) => {
    if (ts.isJsxText(c)) return false;
    if (ts.isJsxExpression(c)) return !c.expression; // {/* comment */}
    const open = ts.isJsxElement(c) ? c.openingElement : ts.isJsxSelfClosingElement(c) ? c : null;
    if (!open) return false;
    const tag = open.tagName.getText();
    const { names } = attrsOf(open);
    if (names.has("aria-label") || names.has("alt") || names.has("title") || names.has("data-track")) return false;
    if (tag === "svg" || tag === "img" || tag === "path") return true;
    if (tag === "span" && (literal(names.get("className")) ?? "").includes("sr-only")) return false;
    if (TEXTUAL.has(tag)) return false;
    // A lucide (or other) icon component: capitalised, self-closing, no children.
    return /^[A-Z]\w*(Icon)?$/.test(tag) && ts.isJsxSelfClosingElement(c);
  });
}

function insideIgnore(node: ts.Node): boolean {
  for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
    const open = ts.isJsxElement(p) ? p.openingElement : null;
    if (open && open.attributes.properties.some((a) => ts.isJsxAttribute(a) && ["data-track-ignore", "data-sensitive"].includes(a.name.getText()))) return true;
  }
  return false;
}

export function scanSource(file: string, text: string): { elements: number; spread: number; findings: Finding[]; valued: Census["valued"] } {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings: Finding[] = [];
  const valued: Census["valued"] = [];
  let elements = 0, spread = 0;
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const visit = (n: ts.Node) => {
    const open = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
    if (open) {
      const raw = open.tagName.getText();
      const { names, spread: hasSpread } = attrsOf(open);
      const pointer = [...names.keys()].filter((k) => POINTER.has(k) && !inert(names.get(k)!));
      const other = [...names.keys()].filter((k) => OTHER.has(k));
      const intrinsic = /^[a-z]/.test(raw);
      const tag = intrinsic ? raw : PRIMITIVES[raw] ?? THIRD_PARTY_ELEMENTS[raw] ?? null;
      const role = literal(names.get("role"));
      const tracked = names.has("data-track") || names.has("data-chip");
      const ignored = names.has("data-track-ignore") || names.has("data-sensitive") || insideIgnore(n);
      const isLink = tag === "a" && (names.has("href") || raw === "Link" || raw === "NavLink");
      const native = tag !== null && (NATIVE.has(tag) || isLink);
      const interactive = pointer.length > 0 || native || (role !== null && INTERACTIVE_ROLES.has(role)) || (other.length > 0 && tag !== null);
      if (interactive && !ignored) {
        elements++;
        const at = { file, line: lineOf(open), tag: raw };
        if (pointer.length && !native && !(role && INTERACTIVE_ROLES.has(role)) && !tracked) {
          if (tag === null) {
            if (!PASS_THROUGH.test(raw)) findings.push({ ...at, kind: "unknown", detail: pointer.join(",") });
          } else if (hasSpread && role === null) spread++;
          else findings.push({ ...at, kind: "unrecorded", detail: `${pointer.join(",")}${role ? ` role=${role}` : ""}` });
        }
        const clickable = tag === "button" || isLink || role === "button" || role === "link";
        const named = names.has("aria-label") || names.has("aria-labelledby") || names.has("title") || tracked || hasSpread || raw === "IconButton";
        if (clickable && !named && (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && iconOnly(n)) {
          // A self-closing Button/Link with no children gets its content from a prop: not judged.
          if (!(ts.isJsxSelfClosingElement(n) && !intrinsic)) findings.push({ ...at, kind: "nameless", detail: "icon-only, no label" });
        }
        if ((tag === "input" || raw === "Input") && names.has("onChange")) {
          const change = names.get("onChange")!.initializer?.getText() ?? "";
          const value = names.get("value")?.initializer?.getText() ?? "";
          const type = literal(names.get("type")) ?? "text";
          const exact = ["name", "id"].map((k) => (literal(names.get(k)) ?? "").toLowerCase()).find((w) => SEARCH_NAMES.has(w));
          const how = names.has("data-track-value") ? "data-track-value" : type === "search" ? "type=search" : role === "searchbox" || role === "combobox" ? `role=${role}` : exact ? `name=${exact}` : null;
          const feedsSearch = SEARCH_STATE.test(change) || SEARCH_VALUE.test(value);
          const textual = !["password", "email", "tel", "number", "date", "checkbox", "radio", "file", "range", "hidden"].includes(type);
          if (how && textual) valued.push({ file, line: lineOf(open), how });
          if (how && PRIVATE_VALUE.test(value)) findings.push({ ...at, kind: "private_value", detail: `${how} on ${value.slice(0, 60)}` });
          else if (feedsSearch && !how && textual) findings.push({ ...at, kind: "search_value", detail: `value ${value.slice(0, 60)}` });
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { elements, spread, findings, valued };
}

export function allowOf(f: Finding, list: AllowEntry[] = ALLOWLIST): AllowEntry | null {
  return list.find((a) => (a.file.endsWith("/") ? f.file.startsWith(a.file) : f.file === a.file) && (!a.kind || a.kind === f.kind) && (!a.tag || a.tag === f.tag) && (!a.match || a.match.test(f.detail))) ?? null;
}

export function runCensus(root = ROOT): Census {
  const files = walk(join(root, "src"));
  const out: Census = { files: 0, elements: 0, by_kind: { unrecorded: 0, nameless: 0, search_value: 0, private_value: 0, unknown: 0 }, spread: 0, valued: [], findings: [], allowed: [] };
  for (const abs of files.sort()) {
    const file = relative(root, abs).split("\\").join("/");
    const r = scanSource(file, readFileSync(abs, "utf8"));
    out.files++;
    out.spread += r.spread;
    if (!ALLOWLIST.some((a) => !a.kind && (a.file.endsWith("/") ? file.startsWith(a.file) : file === a.file))) out.valued.push(...r.valued);
    for (const f of r.findings) {
      const a = allowOf(f);
      if (a) out.allowed.push({ ...f, reason: a.reason });
      else { out.findings.push(f); out.by_kind[f.kind]++; }
    }
    // Elements on owner pages are not the census's subject.
    if (!ALLOWLIST.some((a) => !a.kind && (a.file.endsWith("/") ? file.startsWith(a.file) : file === a.file))) out.elements += r.elements;
  }
  return out;
}

/** What the dashboard's Capture health panel shows (src/pages/admin/analytics/census.json). */
export interface CensusSummary {
  generated: string;
  files: number;
  elements: number;
  silent: number;
  by_kind: Record<Kind, number>;
  allowed: number;
  allowlist: Array<{ file: string; kind?: Kind; tag?: string; reason: string }>;
  valued: number;
  valued_files: string[];
  spread: number;
}

export const CENSUS_JSON = "src/pages/admin/analytics/census.json";

export function summaryOf(c: Census, generated: string): CensusSummary {
  return {
    generated,
    files: c.files,
    elements: c.elements,
    silent: c.findings.length,
    by_kind: c.by_kind,
    allowed: c.allowed.length,
    allowlist: ALLOWLIST.map(({ file, kind, tag, reason }) => ({ file, ...(kind ? { kind } : {}), ...(tag ? { tag } : {}), reason })),
    valued: c.valued.length,
    valued_files: [...new Set(c.valued.map((v) => v.file))].sort(),
    spread: c.spread,
  };
}
