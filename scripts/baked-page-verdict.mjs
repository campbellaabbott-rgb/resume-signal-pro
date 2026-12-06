/**
 * WAS THIS PAGE BAKED? (SEO audit 2026-11-28, upgrade 13.)
 *
 * A failed bake never takes the site out of search (SEO-F10, the owner's
 * choice): the host then answers every address with the app template, which
 * has no x-prerendered marker and names no page of its own, so every page is
 * an indexable copy of the homepage. An address the bake did not write answers
 * the baked homepage instead: marker present, canonical "/". So a page is
 * baked only when it carries the marker AND a canonical naming its own
 * address. A Cloudflare challenge is named as one, never taken for a page.
 * Used by scripts/post-publish-smoke.mjs and verify section 03.
 */
export function bakedPageVerdict(site, path, status, html, headers = "") {
  const base = String(site).replace(/\/$/, "");
  if (/^cf-mitigated:\s*challenge/im.test(headers) || /<title>\s*just a moment/i.test(html)) {
    return { ok: false, detail: `${path}: CDN challenged (HTTP ${status}); not retried` };
  }
  if (Number(status) !== 200) return { ok: false, detail: `${path}: HTTP ${status || "no answer"}` };
  if (!/<meta[^>]+name="x-prerendered"/i.test(html)) {
    return { ok: false, detail: `${path}: no x-prerendered marker: the bake failed or was not published, and every address is serving the app template, an indexable copy of the homepage` };
  }
  const canon = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]*)"/i) || [])[1] || null;
  if (canon !== `${base}${path}`) {
    return { ok: false, detail: `${path}: canonical names ${canon || "nothing"}, not this page: the bake did not write it and another page answered` };
  }
  return { ok: true, detail: `${path}: baked, canonical is its own address` };
}

/** Pages outside /jobs that every bake writes. */
export const ALWAYS_BAKED = ["/pricing", "/about", "/guides", "/ats/workday", "/industries/healthcare"];
