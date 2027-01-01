import { useEffect } from "react";
import { hreflangLinks, type HreflangCluster } from "@/lib/seo/hreflang";
import { supersedeBakedAlternates } from "./baked-head";

/**
 * A page's language alternates, from the one helper the bake's cluster rule
 * follows (src/lib/seo/hreflang.ts): nothing for a single language, else every
 * language and x-default. React 19 places each <link> in the head; the baked
 * copies of the same links are removed once these are written, so the head
 * holds one set (get-found round 35).
 */
export function HreflangLinks({ cluster }: { cluster: HreflangCluster | null | undefined }) {
  const links = hreflangLinks(cluster);
  const key = links.map((l) => `${l.hreflang}=${l.href}`).join("|");
  useEffect(() => {
    supersedeBakedAlternates();
  }, [key]);
  return (
    <>
      {links.map((l) => (
        <link key={l.hreflang} rel="alternate" hrefLang={l.hreflang} href={l.href} />
      ))}
    </>
  );
}
