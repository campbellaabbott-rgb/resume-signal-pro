// @vitest-environment node
/**
 * THE OPENAPI DOCUMENT TAKES A COUNTRY BY NAME, NAMES ITS TERMS, AND DECLARES
 * FIT'S DISCLOSURES (lane fix/1122-connector-r2, d8, the terms line and L2's
 * schema).
 *
 * The router reads ?country=Ireland since round 1, but the document still
 * declared a two-letter pattern, so a client that validates against it
 * refused the call before sending it. Checked here by hand, with no schema
 * validator.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RecordingDb, callApi, loadPublicApi, useDb } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

type Json = Record<string, unknown>;
let doc: Json;
beforeAll(async () => {
  const { handler } = await loadPublicApi(() => new Response("{}", { status: 404 })) as { handler: EdgeHandler };
  useDb(new RecordingDb());
  const r = await callApi(handler, "/v1/openapi.json", { auth: false });
  expect(r.status).toBe(200);
  doc = r.body;
}, 120_000);

/** Every parameter object named country, wherever the document declares one. */
function countryParams(): Json[] {
  const out: Json[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Json;
    if (o.name === "country" && o.in === "query") out.push(o);
    Object.values(o).forEach(walk);
  };
  walk(doc);
  return out;
}
/** What a validator would check of a string against these keywords. */
function stringAccepts(s: Json, value: string): boolean {
  if (s.type !== "string") return false;
  if (typeof s.minLength === "number" && value.length < s.minLength) return false;
  if (typeof s.pattern === "string" && !new RegExp(s.pattern).test(value)) return false;
  return true;
}

describe("country", () => {
  it("every parameter named country takes items with no pattern and a minLength of 1", () => {
    const params = countryParams();
    expect(params.length).toBeGreaterThan(0);
    for (const p of params) {
      const items = ((p.schema as Json).items ?? p.schema) as Json;
      expect(items).not.toHaveProperty("pattern");
      expect(items.minLength).toBe(1);
    }
  });
  it("'Ireland', 'IE' and 'Korea, Republic of' are values the document accepts; an empty entry is not", () => {
    for (const p of countryParams()) {
      const items = ((p.schema as Json).items ?? p.schema) as Json;
      for (const v of ["Ireland", "IE", "Korea, Republic of"]) expect(stringAccepts(items, v), v).toBe(true);
      expect(stringAccepts(items, "")).toBe(false);
    }
  });
});

describe("terms and fit", () => {
  it("info.termsOfService is the site's terms page", () => {
    expect((doc.info as Json).termsOfService).toBe("https://resumebooster.work/terms");
  });
  it("FitResult declares disclosures with countryRead, ignoredFilters, droppedTerms and excludedSources", () => {
    const fit = ((doc.components as Json).schemas as Json).FitResult as Json;
    const d = (fit.properties as Json).disclosures as Json;
    expect(d.type).toBe("object");
    expect(Object.keys(d.properties as Json).sort()).toEqual(["countryRead", "droppedTerms", "excludedSources", "ignoredFilters"]);
  });
});
