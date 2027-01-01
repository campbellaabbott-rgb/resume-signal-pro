// @vitest-environment node
/**
 * THE UPLOAD FITS UNDER THE TRIGGER BEFORE IT MERGES (job-board .103 review, 2026-11-18; re-based on evidence in .135).
 *
 * Lovable uploads job-board with its own folder and the whole of _shared, and refuses an upload over its limit; the
 * old build keeps serving. Until .135 this file held job-board/** plus _shared/** to a RAW trigger of 4,440,000 bytes.
 * That was the wrong measure: .130 was refused "as too large (4.5 MB upload ...)" at 4,313,117 raw bytes
 * (roadmap.md, ef0e22f50) while .119-.125 deployed with up to 4,442,339. Lovable's measure escapes control characters,
 * and .126's raw U+000B separators made each board dearer in it. scripts/job-board-upload-size.mjs measures both ways
 * and holds the lines (each the largest upload that deployed under that measure; its header has the table):
 *   escaped: every file's text as a JSON string (the guard .126 .. .130 are told apart by), and
 *   raw: the old tally, no bigger than the largest raw upload accepted.
 *
 * It measures HEAD (what the push uploads) and the working copy of the same tracked files (so an edit fails before it
 * is committed). CI checks out one commit deep, which still holds HEAD's whole tree.
 */
import { describe, expect, it } from "vitest";
import {
  ESCAPED_GUARD, ESCAPED_TRIGGER, RAW_GUARD, RAW_TRIGGER, overTheLines, sizesOf, tally, uploadBuffers,
} from "../../scripts/job-board-upload-size.mjs";

describe("job-board/** + _shared/** stays under the upload triggers, escaped and raw", () => {
  it("at HEAD, as git holds it", () => {
    const t = tally(uploadBuffers("HEAD"));
    expect(t.raw, "HEAD carries no job-board source").toBeGreaterThan(1_000_000);
    expect(overTheLines(t), `HEAD's tally is ${JSON.stringify(t)}`).toBeNull();
  });

  it("in the working copy of the same tracked files, so an edit over it fails before it is committed", () => {
    const bufs = uploadBuffers();
    expect(bufs.length).toBeGreaterThan(50);
    const t = tally(bufs);
    expect(overTheLines(t), `the working copy's tally is ${JSON.stringify(t)}`).toBeNull();
  });

  it("the lines are the evidence: .126 is the largest escaped upload accepted, .119 the largest raw", () => {
    expect(ESCAPED_GUARD).toBe(4_849_143);
    expect(RAW_GUARD).toBe(4_442_339);
    expect(ESCAPED_TRIGGER).toBe(ESCAPED_GUARD - 150_000);
    expect(RAW_TRIGGER).toBe(RAW_GUARD - 100_000);
    // .130, the refused upload, fits under the raw guard: only the escaped guard tells it from .126.
    expect(overTheLines({ raw: 4_313_117, escaped: 4_893_054 })).toMatch(/escaped 4893054 is over the 4849143 guard/);
    expect(overTheLines({ raw: 4_313_117, escaped: 4_893_054 })).not.toMatch(/raw .* guard/);
  });

  it("has teeth: each trigger, each guard and an empty tally fail", () => {
    expect(overTheLines({ raw: RAW_TRIGGER, escaped: ESCAPED_TRIGGER })).toBeNull();
    expect(overTheLines({ raw: RAW_TRIGGER, escaped: ESCAPED_TRIGGER + 1 })).toMatch(/escaped .* over the 4699143 trigger \(149999 under the guard\)/);
    expect(overTheLines({ raw: RAW_TRIGGER + 1, escaped: ESCAPED_TRIGGER })).toMatch(/raw .* over the 4342339 trigger \(99999 under the guard\)/);
    expect(overTheLines({ raw: RAW_GUARD + 1, escaped: 1 })).toMatch(/raw 4442340 is over the 4442339 guard/);
    expect(overTheLines({ raw: 0, escaped: 0 })).toMatch(/no tally/);
  });

  it("has teeth: a raw U+000B costs six escaped bytes, the escape \\v three, and a line break two", () => {
    expect(sizesOf(Buffer.from("a\u000bb"))).toEqual({ raw: 3, escaped: 2 + 8 });
    expect(sizesOf(Buffer.from("a\\vb"))).toEqual({ raw: 4, escaped: 2 + 5 });
    expect(sizesOf(Buffer.from("a\nb"))).toEqual({ raw: 3, escaped: 2 + 4 });
    expect(sizesOf(Buffer.from("é"))).toEqual({ raw: 2, escaped: 2 + 2 });
  });
});
