// The dated Pay Transparency study section (get found, round 21). It prints
// the SAME builder the bake prints (src/lib/studies/pay-transparency-study.ts)
// with the reader's strings, so the person and the crawler get one section:
// figures from the stored edition, never from a live read.
import { useTranslation } from "react-i18next";
import { PAY_STUDY_LATEST, payStudyHtml, type StudyStrings } from "@/lib/studies/pay-transparency-study";
// The laws table (round 22), and the place split once a reading is stored.
// (each laws table draws the place reading judged against it, if one is stored: round 25)
import { PAY_LAWS_LATEST, payLawsHtml } from "@/lib/studies/pay-laws-study";

export function PayTransparencyStudy() {
  const { t, i18n } = useTranslation();
  // The shard's raw strings (the builder fills {{…}} itself and escapes every
  // value), in the reader's language, English until that language's shard has
  // loaded. `t` is read so the component re-renders when it does.
  void t;
  const lng = i18n.resolvedLanguage || i18n.language || "en";
  const own = i18n.getResource?.(lng, "translation", "dataStudy") as unknown;
  const ok = (v: unknown): v is StudyStrings => !!v && typeof v === "object";
  // English strings get English month names and number marks, never a mix.
  const [S, lang] = ok(own) ? [own, lng] : [i18n.getResource?.("en", "translation", "dataStudy") as unknown, "en-US"];
  const html = ok(S)
    ? payStudyHtml(PAY_STUDY_LATEST, S, { lang }) + payLawsHtml(PAY_LAWS_LATEST, S, { lang })
    : "";
  if (!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
