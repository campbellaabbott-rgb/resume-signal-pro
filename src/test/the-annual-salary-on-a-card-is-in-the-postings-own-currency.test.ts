// @vitest-environment node
/**
 * THE ANNUAL SALARY ON A CARD IS IN THE POSTING'S OWN CURRENCY (lane
 * fix/1122-connector-r2, d7).
 *
 * The card schema called salaryMinAnnual a USD-equivalent floor; the board
 * stores it in the posting's own currency, named by salaryCurrency, so an
 * agent converted a figure that was already in euros. The search filter
 * salaryMin is the USD-equivalent one, and keeps saying so. tools/list
 * carries output schemas as shapes only, so the card's words are read where
 * TOOLS declares them; the input words are read from the listing.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const SRC = readFileSync(resolve(__dirname, "../../supabase/functions/agent-mcp/index.ts"), "utf8");
const CARD = SRC.slice(SRC.indexOf("const JOB_CARD_SCHEMA = {"), SRC.indexOf("additionalProperties: true,", SRC.indexOf("const JOB_CARD_SCHEMA = {")));
const fieldLine = (field: string) => CARD.split("\n").find((l) => l.trim().startsWith(`${field}:`)) ?? "";

type Schema = { description?: string; properties?: Record<string, Schema>; items?: Schema };
let m: KeylessMcp;
let search: { inputSchema: Schema; outputSchema: Schema };
beforeAll(async () => {
  m = await bootKeylessMcp();
  const r = await m.rpc("tools/list", {});
  search = (r.result as { tools: Array<{ name: string; inputSchema: Schema; outputSchema: Schema }> }).tools.find((t) => t.name === "search_jobs")!;
}, 120_000);

describe("the card's annual salary", () => {
  it("the card schema is found where TOOLS declares it", () => {
    expect(CARD.length).toBeGreaterThan(200);
  });
  it.each(["salaryMinAnnual", "salaryMaxAnnual"])("%s names salaryCurrency and never says USD", (field) => {
    const d = fieldLine(field);
    expect(d).toMatch(/salaryCurrency/);
    expect(d).toMatch(/posting's own currency/);
    expect(d).not.toMatch(/USD/);
  });
  it("the card declares salaryCurrency, and the listing carries it", () => {
    expect(fieldLine("salaryCurrency")).not.toBe("");
    expect(search.outputSchema.properties?.jobs.items?.properties).toHaveProperty("salaryCurrency");
  });
  it("the search filter salaryMin still says it is USD-equivalent", () => {
    expect(String(search.inputSchema.properties?.salaryMin?.description)).toMatch(/USD-equivalent/);
  });
});
