// @vitest-environment node
/**
 * AN AGENT CAN HAND A SITE OWNER OUR JOB BOARD (owner, 2026-12-14: "think of
 * what new tools we can add to the mcp ... people can install job boards ...
 * super easy").
 *
 * Held here:
 *   - make_job_board_widget prints, byte for byte, what the site's builder
 *     prints for the same settings (src/lib/job-widget.ts and the builder's
 *     snippetFor), so a board from the chat is the board from the page;
 *   - its fields are the board's own, read from a slug, a name or a near word;
 *     an unknown one is refused with the list, and more than six with a fix;
 *   - each board's preview is the embed address the script frames;
 *   - through the shipped connector with no key it is listed, answers, and is
 *     never counted against the keyless allowance and calls nothing out.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  WIDGET_FIELD_NAMES, WIDGET_FIELD_SLUGS, boardPreviewUrl, readField, readWidgetArgs, widgetAnswer, widgetCode, type WidgetBoard,
} from "../../supabase/functions/agent-mcp/widget-tool";
import { DEFAULT_WIDGET, widgetCredit, widgetEmbedSrc, widgetSnippet, widgetScriptTag, type WidgetConfig } from "@/lib/job-widget";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

/** What the site's builder prints (JobWidgetPage snippetFor, English link text). */
const siteCode = (boards: WidgetConfig[]) =>
  [...boards.map((c) => widgetSnippet(c, c.field ? `${BOARD_CATEGORY_LABELS[c.field]} jobs on Resume Booster` : "Jobs on Resume Booster", false)), widgetCredit(DEFAULT_WIDGET), widgetScriptTag()].join("\n\n");

const boardsOf = (args: Record<string, unknown>): WidgetBoard[] => {
  const r = readWidgetArgs(args);
  if (r.ok === false) throw new Error(r.message);
  return r.boards;
};

describe("the code is the site builder's code", () => {
  it("for a general board, one field, several fields and a role in a place", () => {
    const cases: Array<[Record<string, unknown>, WidgetConfig[]]> = [
      [{}, [DEFAULT_WIDGET]],
      [{ fields: ["healthcare"] }, [{ ...DEFAULT_WIDGET, field: "healthcare" }]],
      [{ fields: ["engineering", "design", "sales"], limit: 5, theme: "dark" },
        (["engineering", "design", "sales"] as const).map((f) => ({ ...DEFAULT_WIDGET, field: f, limit: 5, theme: "dark" as const }))],
      [{ query: "registered nurse", location: "Austin, TX", remote: true, title: "Nursing jobs \"near\" <us>" },
        [{ ...DEFAULT_WIDGET, q: "registered nurse", location: "Austin, TX", remote: true, title: "Nursing jobs \"near\" <us>" }]],
    ];
    for (const [args, site] of cases) {
      const mine = boardsOf(args);
      expect(widgetCode(mine), JSON.stringify(args)).toBe(siteCode(site));
      mine.forEach((b, i) => expect(boardPreviewUrl(b)).toBe(widgetEmbedSrc(site[i], "")));
    }
  });
  it("the fields and their names are the board's own", () => {
    expect(WIDGET_FIELD_SLUGS).toEqual([...BOARD_CATEGORY_SLUGS]);
    for (const f of BOARD_CATEGORY_SLUGS) expect(WIDGET_FIELD_NAMES[f]).toBe(BOARD_CATEGORY_LABELS[f]);
  });
});

describe("reading what was asked", () => {
  it("takes a slug, a name or a near word, once each", () => {
    expect(readField("healthcare")).toBe("healthcare");
    expect(readField("Healthcare & Clinical")).toBe("healthcare");
    expect(readField("people-hr")).toBe("people_hr");
    expect(readField("HR")).toBe("people_hr");
    expect(readField("tech")).toBe("engineering");
    expect(readField("nursing")).toBeNull();
    expect(boardsOf({ field: "health", fields: "healthcare, medical" }).map((b) => b.field)).toEqual(["healthcare"]);
  });
  it("refuses an unknown field with the list, and more than six boards with a fix", () => {
    const r = readWidgetArgs({ fields: ["astronauts"] });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.fix).toContain("healthcare");
    expect(r.ok === false && r.fix).toMatch(/send query/);
    const many = readWidgetArgs({ fields: BOARD_CATEGORY_SLUGS.slice(0, 7) });
    expect(many.ok === false && many.message).toMatch(/at most 6/);
  });
  it("clamps the size and cleans the text", () => {
    expect(boardsOf({ limit: 500 })[0].limit).toBe(25);
    expect(boardsOf({ limit: "1" })[0].limit).toBe(3);
    expect(boardsOf({ query: "  nurse\n\u0000aide  " })[0].q).toBe("nurse aide");
  });
});

describe("the answer", () => {
  it("gives the code, a preview per board, where to paste it, and the builder", () => {
    const a = widgetAnswer(boardsOf({ fields: ["healthcare", "education"] }));
    expect(String(a.code).match(/class="resumebooster-jobs"/g)).toHaveLength(2);
    expect(String(a.code).match(/embed\.js/g)).toHaveLength(1);
    expect(a.boards).toEqual([
      { name: "Healthcare & Clinical jobs", field: "healthcare", preview: "https://resumebooster.work/embed/jobs?field=healthcare" },
      { name: "Education jobs", field: "education", preview: "https://resumebooster.work/embed/jobs?field=education" },
    ]);
    expect(String(a.howToInstall)).toMatch(/WordPress.*Squarespace.*Wix.*Webflow/);
    expect(String(a.howToInstall)).toMatch(/once per page/);
    expect(a.builder).toBe("https://resumebooster.work/job-board-widget");
  });
});

describe("the shipped connector, keyless", () => {
  let m: KeylessMcp;
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);

  it("lists it with no key", async () => {
    const r = await m.rpc("tools/list", {});
    const t = (r.result as { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> }).tools.find((x) => x.name === "make_job_board_widget");
    expect(t).toBeTruthy();
    expect(t!.annotations?.readOnlyHint).toBe(true);
  });

  it("answers with the code, spends no lookup and calls nothing out", async () => {
    m.rpcs.length = 0;
    m.boardCalls.length = 0;
    const r = await m.call({ fields: ["healthcare"], query: "nurse" }, { name: "make_job_board_widget" });
    expect(r.isError, r.text).toBe(false);
    expect(r.text).toContain('data-field=\\"healthcare\\"');
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toHaveLength(0);
    expect(m.boardCalls).toHaveLength(0);
  });

  it("a field that is not the board's is answered with the list, uncounted", async () => {
    m.rpcs.length = 0;
    const r = await m.call({ fields: ["astronauts"] }, { name: "make_job_board_widget" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not one of the board's fields|healthcare/);
    expect(m.rpcs.filter((x) => x.name === "mcp_anon_check_v2")).toHaveLength(0);
  });
});
