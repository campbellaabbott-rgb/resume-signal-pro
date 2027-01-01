// The visible "link to this figure" on an index page (SEO + GEO round 55):
// the same markup src/lib/citable-figures.ts figureLinkHtml prints into the
// baked page and the studies' sections, in the reader's language. A plain
// anchor: the address bar then holds the figure's permalink, and
// ScrollToTop lands a fresh load of it on the figure (scroll-to-fragment.ts).
import { useTranslation } from "react-i18next";
import { FIGURE_LINK_CLASS, figureId, figureLinkLabel } from "@/lib/citable-figures";

export function FigureLink({ id }: { id: string }) {
  const { i18n } = useTranslation();
  const i = figureId(id);
  // The reader's chosen language, not the loaded one: the words live in citable-figures.ts, not a lazy shard.
  const label = figureLinkLabel(i18n.language || i18n.resolvedLanguage);
  return (
    <a href={`#${i}`} data-figure-link={i} className={FIGURE_LINK_CLASS} aria-label={`${label}: #${i}`} title={label}>
      {`#${i}`}
    </a>
  );
}
