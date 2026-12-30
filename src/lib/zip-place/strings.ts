/**
 * The ZIP notice's words, in the board's nine languages (free jobs R2, 2026-12-29).
 *
 * Kept beside the reader rather than in a locale or shard file, so the notice ships with the code that needs it
 * and no other lane's string file moves. {zip} and {place} are filled in by zipNotice.
 */
import type { ZipRead } from "./index";

type Words = Record<ZipRead["kind"], string>;

export const ZIP_NOTICE: Record<string, Words> = {
  en: {
    place: "Showing jobs near {zip} · {place}",
    prefix: "Showing jobs near {zip} · {place} (the nearest city we can name for this ZIP code)",
    state: "Showing jobs in {place}: {zip} is a ZIP code we can place only by its state. Try a city and state, e.g. Austin, TX.",
    withTown: "Searched {place}: this board reads places by name, so the ZIP code {zip} was left out.",
    unknown: "{zip} isn't a U.S. ZIP code we can place. Try a city and state, e.g. Austin, TX.",
  },
  "en-GB": {
    place: "Showing jobs near {zip} · {place}",
    prefix: "Showing jobs near {zip} · {place} (the nearest city we can name for this ZIP code)",
    state: "Showing jobs in {place}: {zip} is a ZIP code we can place only by its state. Try a city and state, e.g. Austin, TX.",
    withTown: "Searched {place}: this board reads places by name, so the ZIP code {zip} was left out.",
    unknown: "{zip} isn't a US ZIP code we can place. Try a city and state, e.g. Austin, TX.",
  },
  es: {
    place: "Empleos cerca de {zip} · {place}",
    prefix: "Empleos cerca de {zip} · {place} (la ciudad más cercana que podemos asignar a este código postal)",
    state: "Empleos en {place}: solo podemos ubicar el código postal {zip} por su estado. Prueba con una ciudad y un estado, p. ej. Austin, TX.",
    withTown: "Se buscó {place}: este portal lee los lugares por su nombre, así que se omitió el código postal {zip}.",
    unknown: "{zip} no es un código postal de EE. UU. que podamos ubicar. Prueba con una ciudad y un estado, p. ej. Austin, TX.",
  },
  hi: {
    place: "{zip} के पास की नौकरियाँ · {place}",
    prefix: "{zip} के पास की नौकरियाँ · {place} (इस ZIP कोड के लिए सबसे पास का शहर जिसे हम बता सकते हैं)",
    state: "{place} की नौकरियाँ: ZIP कोड {zip} को हम केवल उसके राज्य से पहचान सकते हैं। शहर और राज्य लिखें, जैसे Austin, TX।",
    withTown: "{place} खोजा गया: यह बोर्ड जगहों को नाम से पढ़ता है, इसलिए ZIP कोड {zip} छोड़ दिया गया।",
    unknown: "{zip} ऐसा अमेरिकी ZIP कोड नहीं है जिसे हम पहचान सकें। शहर और राज्य लिखें, जैसे Austin, TX।",
  },
  tl: {
    place: "Mga trabaho malapit sa {zip} · {place}",
    prefix: "Mga trabaho malapit sa {zip} · {place} (ang pinakamalapit na lungsod na kaya naming ibigay para sa ZIP code na ito)",
    state: "Mga trabaho sa {place}: ang ZIP code na {zip} ay kaya lang naming ilagay sa estado nito. Subukan ang lungsod at estado, hal. Austin, TX.",
    withTown: "Hinanap ang {place}: binabasa ng board na ito ang mga lugar ayon sa pangalan, kaya hindi isinama ang ZIP code na {zip}.",
    unknown: "Ang {zip} ay hindi ZIP code ng U.S. na kaya naming ilagay. Subukan ang lungsod at estado, hal. Austin, TX.",
  },
  de: {
    place: "Jobs in der Nähe von {zip} · {place}",
    prefix: "Jobs in der Nähe von {zip} · {place} (die nächste Stadt, die wir dieser ZIP-Postleitzahl zuordnen können)",
    state: "Jobs in {place}: Die ZIP-Postleitzahl {zip} können wir nur ihrem Bundesstaat zuordnen. Versuchen Sie Stadt und Bundesstaat, z. B. Austin, TX.",
    withTown: "Gesucht wurde {place}: Diese Jobbörse liest Orte nach Namen, daher wurde die ZIP-Postleitzahl {zip} weggelassen.",
    unknown: "{zip} ist keine US-Postleitzahl, die wir zuordnen können. Versuchen Sie Stadt und Bundesstaat, z. B. Austin, TX.",
  },
  fr: {
    place: "Offres près de {zip} · {place}",
    prefix: "Offres près de {zip} · {place} (la ville la plus proche que nous pouvons associer à ce code ZIP)",
    state: "Offres pour {place} : nous ne pouvons situer le code ZIP {zip} que par son État. Essayez une ville et un État, p. ex. Austin, TX.",
    withTown: "Recherche sur {place} : ce site lit les lieux par leur nom, le code ZIP {zip} a donc été ignoré.",
    unknown: "{zip} n'est pas un code ZIP américain que nous pouvons situer. Essayez une ville et un État, p. ex. Austin, TX.",
  },
  nl: {
    place: "Vacatures bij {zip} · {place}",
    prefix: "Vacatures bij {zip} · {place} (de dichtstbijzijnde stad die we aan deze ZIP-code kunnen koppelen)",
    state: "Vacatures in {place}: de ZIP-code {zip} kunnen we alleen aan de staat koppelen. Probeer een stad en staat, bijv. Austin, TX.",
    withTown: "Gezocht op {place}: dit vacaturebord leest plaatsen op naam, dus de ZIP-code {zip} is weggelaten.",
    unknown: "{zip} is geen Amerikaanse ZIP-code die we kunnen plaatsen. Probeer een stad en staat, bijv. Austin, TX.",
  },
  pt: {
    place: "Vagas perto de {zip} · {place}",
    prefix: "Vagas perto de {zip} · {place} (a cidade mais próxima que conseguimos associar a este código ZIP)",
    state: "Vagas em {place}: só conseguimos situar o código ZIP {zip} pelo estado. Tente uma cidade e um estado, ex.: Austin, TX.",
    withTown: "Pesquisado {place}: este quadro lê os lugares pelo nome, por isso o código ZIP {zip} foi deixado de fora.",
    unknown: "{zip} não é um código ZIP dos EUA que conseguimos situar. Tente uma cidade e um estado, ex.: Austin, TX.",
  },
};

/** The notice for a ZIP read, in the reader's language (base language, then English). */
export function zipNotice(read: ZipRead, lang?: string | null): string {
  const code = lang && ZIP_NOTICE[lang] ? lang : (lang ?? "").split("-")[0];
  const words = ZIP_NOTICE[code] ?? ZIP_NOTICE.en;
  const place = "place" in read ? read.place : "";
  return words[read.kind].replace("{zip}", read.zip).replace("{place}", place);
}
