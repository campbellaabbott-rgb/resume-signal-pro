// @vitest-environment jsdom
/**
 * A PAGE SAYS WHICH WORDS ARE IN WHICH LANGUAGE (full debug D2, 2026-12-31,
 * WCAG 3.1.2 Language of Parts).
 *
 * Live: the baked Red Bull posting (a Spanish description) is lang="es", and
 * the board's own English lines inside it ("Posted …, as stated by the
 * employer", "Apply on Red Bull's own site", "The employer's own description")
 * carried no language of their own, so a screen reader read them with Spanish
 * sounds. The React page had the mirror defect: an English page with the
 * Spanish description unmarked.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/i18n";
import enListing from "@/i18n/shards/listing/en.json";
import { PostingDescription } from "@/components/jobs/listing/PostingDescription";

beforeAll(() => { i18n.addResourceBundle("en", "translation", enListing, true, true); });
afterEach(cleanup);

const SPANISH = "Community Management: Colaborar en la moderación de comentarios y mensajes en las redes sociales de la marca, generando interacciones creativas, auténticas y relevantes que fortalezcan el vínculo con nuestras comunidades. Social Listening y tendencias: Monitorear tendencias, memes, conversaciones y comportamientos digitales para identificar oportunidades de interacción y proponer nuevas ideas que conecten con nuestras audiencias. Creatividad y contenido: Participar en la generación de ideas y colaborar en la redacción de copys para el equipo, con experiencia en el trabajo con las plataformas y una actitud por la mejora.";
const ENGLISH = "You will work with the team to plan and ship the features our customers use every day. We are looking for someone who has shipped software that people use, and who is happy to own a problem from the first sketch to the release. You will have the support of a team that cares about quality, and the room to learn the parts of the stack that are new to you. This role is based in our office with flexible hours and a budget for your own learning.";

const mount = (text: string) => render(
  <MemoryRouter>
    <PostingDescription description={{ text, state: "loaded" }} employer="Acme" applyUrl="https://jobs.example/1" />
  </MemoryRouter>,
);

describe("the employer's description on the React page", () => {
  it("names its own language when it is not the page's", () => {
    const { container } = mount(SPANISH);
    expect(container.querySelector(".prose-posting")?.getAttribute("lang")).toBe("es");
  });
  it("names none when it is in the page's language", () => {
    const { container } = mount(ENGLISH);
    expect(container.querySelector(".prose-posting")?.hasAttribute("lang")).toBe(false);
  });
});

describe("the baked posting page in another language", () => {
  const bake = readFileSync(resolve(__dirname, "../../../scripts/prerender-seo.mjs"), "utf8");
  const start = bake.indexOf("const enAttr = lang && lang !== \"en\" ? ' lang=\"en\"' : \"\";");
  const page = bake.slice(start, bake.indexOf("jsonLd: [...(ld ? [ld] : []), breadcrumbLd(trail)],", start));
  it("marks each of the board's own English lines as English", () => {
    expect(start).toBeGreaterThan(-1);
    for (const line of [
      "<p${enAttr}>${postedSentence",
      "<p${enAttr}><a href=\"${esc(String(job.applyUrl))}\"",
      "<h2${enAttr}>The employer's own description</h2>",
      "<p${enAttr}>${companyLinkHtml(",
      "<h2${enAttr}>Other openings with a page of their own</h2>",
      "<p${enAttr}>${esc(ownSentence)}</p>",
      "<div${enAttr}>${breadcrumbNav(trail)}</div>",
    ]) expect(page, line).toContain(line);
  });
  it("leaves the employer's own words in the page's language", () => {
    expect(page).toContain("<h1>${esc(title)}</h1>");
    expect(page).toContain("${paras.map((p) => `<p>${esc(p)}</p>`)");
  });
});
