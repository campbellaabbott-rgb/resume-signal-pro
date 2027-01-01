/**
 * DOES THE DOMAIN RECEIVE MAIL? (self-post R2; design §2.2, review L4: an MX
 * record is required, no A/AAAA fallback.)
 *
 * The runtime's own resolver (Deno.resolveDns) first; where the runtime will
 * not resolve (no permission, not implemented), Cloudflare's DNS-over-HTTPS at
 * a fixed host -- the same fallback fetch-job-posting's runtimeResolver uses.
 * A name that does not exist, or has no MX, is "none". A lookup that could not
 * be made at all is "unknown", and the caller answers "try again", never "no
 * mail": a resolver outage must not tell a real employer its domain is dead.
 */

export type MxAnswer = "some" | "none" | "unknown";
export type MxLookup = (domain: string) => Promise<MxAnswer>;

type DnsApi = { resolveDns?: (name: string, type: "MX", options?: { signal?: AbortSignal }) => Promise<Array<{ exchange: string; preference: number }>> };

export function runtimeMx(fetchImpl: (url: string, init: RequestInit) => Promise<Response>): MxLookup {
  const viaDoh = async (domain: string): Promise<MxAnswer> => {
    try {
      const res = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(4_000),
      });
      if (!res.ok) return "unknown";
      const j = await res.json() as { Status?: number; Answer?: Array<{ type?: number; data?: string }> };
      if (j.Status === 3) return "none"; // NXDOMAIN
      if (j.Status !== 0) return "unknown";
      // A null MX ("0 .", RFC 7505) says the domain accepts no mail.
      const mx = (j.Answer ?? []).filter((a) => a.type === 15 && typeof a.data === "string" && !/^\d+\s+\.?$/.test(a.data.trim()));
      return mx.length ? "some" : "none";
    } catch {
      return "unknown";
    }
  };
  return async (domain: string): Promise<MxAnswer> => {
    const deno = (globalThis as { Deno?: DnsApi }).Deno;
    if (typeof deno?.resolveDns !== "function") return await viaDoh(domain);
    try {
      const got = await deno.resolveDns(domain, "MX", { signal: AbortSignal.timeout(4_000) });
      const real = got.filter((r) => r && typeof r.exchange === "string" && r.exchange.replace(/\.$/, "") !== "");
      return real.length ? "some" : "none";
    } catch (e) {
      const s = e instanceof Error ? `${e.name} ${e.message}` : String(e);
      if (/NotFound|no data|not found|NXDOMAIN|no record/i.test(s)) return "none";
      return await viaDoh(domain);
    }
  };
}
