/**
 * THE OWNER'S PAGES ARE NEVER INDEXED (owner 2026-12-27: "make sure those
 * pages aren't indexed"). Every owner dashboard route (/analytics, /errors,
 * /health-check, /scan-metrics, /admin/claims, /admin/analytics) renders
 * inside this: a robots noindex,nofollow meta and a referrer policy that
 * never names the page to the sites it links. robots.txt already disallows
 * each of them and none is in the sitemap; this covers a reader that arrives
 * by a link anyway.
 */
import { Helmet } from "react-helmet-async";

export const OWNER_ROUTES = ["/analytics", "/errors", "/health-check", "/scan-metrics", "/admin/claims", "/admin/self-posts", "/admin/analytics"] as const;

export function OwnerOnly({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Helmet>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="referrer" content="no-referrer" />
      </Helmet>
      <div data-owner-only>{children}</div>
    </>
  );
}
