/**
 * A FILE PATH IS NEVER PRINTED AS AN EMPLOYER (S14X-060, the bug reconcile of
 * 2026-11-19; owner decision 7 of 2026-11-21: print no employer on those
 * cards now, and the jobs build renames the boards in the catalogue).
 *
 * An ADP board takes its company name from the logo its administrator
 * uploaded, and an old browser sent the file's whole path. On the live board
 * of 2026-11-18, 16 boards with 270 roles were named so
 * ("C:UsersjozwikjDesktopLogosDentalDreams", 114 of them), and the board's
 * cards printed each path as the employer: the gate behind listingEmployer
 * refused one of their 15 names, as logo text, and passed the other 14.
 *
 * THE CORPUS (the corpus-first rule): 45,125 boards and names, the live board
 * of 2026-11-18, the catalogue and live list of 2026-11-15 and today's
 * catalogue (fixtures/path-named-boards-2026-11-18.json says where each was
 * read). Under this gate the 16 live boards and 10 catalogue boards named by
 * a path are refused as "file name", and no other verdict moved. The pass
 * list is every name in that corpus nearest the new shapes that main prints:
 * each must still print.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { unpublishableNameReason } from "../../scripts/prerender-names.mjs";
import { postingNameVerdict } from "@/components/jobs/posting-page";
import { listingEmployer } from "@/lib/listing/employer";

type Board = { board: string; name: string; roles?: number; open?: number | null; main: string | null };
const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/path-named-boards-2026-11-18.json"), "utf8")) as {
  boards: Board[];
  catalogue: Board[];
  pass: Array<{ name: string; board: string; read: string }>;
  ownSpelling: Array<{ name: string; why: string }>;
};

/** One posting of a board ("source:token"), as the board's rows carry it. */
const row = (board: string, name: string) => {
  const token = board.slice(board.indexOf(":") + 1);
  return { id: `${board}:9201000000000_1`, token, company: name };
};

describe("the fixture is the read it says it is", () => {
  it("holds the 16 live boards, their 270 roles and the 15 names they share", () => {
    expect(FIXTURE.boards).toHaveLength(16);
    expect(FIXTURE.boards.reduce((n, b) => n + (b.roles ?? 0), 0)).toBe(270);
    expect(new Set(FIXTURE.boards.map((b) => b.name)).size).toBe(15);
    // Main's gate printed 14 of the 15 names (one was refused as logo text).
    expect(new Set(FIXTURE.boards.filter((b) => b.main === null).map((b) => b.name)).size).toBe(14);
    expect(FIXTURE.catalogue).toHaveLength(10);
    expect(FIXTURE.pass.length).toBeGreaterThanOrEqual(300);
  });
});

describe("a board named by a path prints no employer", () => {
  it.each(FIXTURE.boards.map((b) => [b.board, b.name] as const))("%s named %s is refused as a file name", (board, name) => {
    expect(unpublishableNameReason(name)).toBe("file name");
    expect(postingNameVerdict(row(board, name)).reason).toBe("file name");
    expect(listingEmployer(row(board, name))).toBe("");
  });

  it.each(FIXTURE.catalogue.map((b) => [b.board, b.name] as const))("the catalogue's %s named %s is refused as a file name", (board, name) => {
    expect(unpublishableNameReason(name)).toBe("file name");
    expect(listingEmployer(row(board, name))).toBe("");
  });

  it("a path that keeps its separators is refused too, a drive, a share or a home folder", () => {
    for (const path of [
      "C:\\Users\\hr\\Desktop\\Logos\\DentalDreams",
      "c:/logos/DentalDreams",
      "\\\\fileserver\\Marketing\\Logos\\First Oklahoma Bank",
      "/Users/hr/Desktop/Logos/DentalDreams",
      "Share/Documents/Logos/HSI",
    ]) expect(unpublishableNameReason(path), path).toBe("file name");
  });
});

describe("a real name with a colon, a slash or a letter in front still prints", () => {
  it.each(FIXTURE.pass.map((p) => [p.name, p.board] as const))("%s (%s) is printed", (name) => {
    expect(unpublishableNameReason(name)).toBeNull();
  });

  it.each(FIXTURE.ownSpelling.map((p) => [p.name, p.why] as const))("%s is printed: %s", (name) => {
    expect(unpublishableNameReason(name)).toBeNull();
    expect(listingEmployer(row("ashby:own-spelling", name))).not.toBe("");
  });
});
