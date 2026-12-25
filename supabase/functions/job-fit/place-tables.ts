/**
 * THE PLACE NAMES resume-place.ts READS OUTSIDE "City, ST" (match1224).
 *
 * Measured 2026-12-24 (fit-accuracy report, held-out-2): 19 of 60 résumés got
 * no place, so their search ran worldwide and P@10 was 2.2% against 15.9% for
 * those whose place was read. Their headers were ordinary: "Leeds LS11",
 * "Bristol |", "Ballincollig, Co. Cork", "Joondalup WA 6027",
 * "Getafe (Madrid)", "Sector 50, Noida, Uttar Pradesh", "detroit mi 48205".
 *
 * Three tables, each read only where its shape is unambiguous:
 *   - REGIONS: the second half of "Town, Region" (UK counties, Irish
 *     counties, Australian states, German Länder, Indian states, Mexican
 *     states, ...). A region name is not a person's name or an employer.
 *   - CITIES: major cities, for "Area, City", "Town (City)", a postcode
 *     written before the city ("10115 Berlin") and, on the contact line only,
 *     a bare city between separators ("Bristol | ..."). `sure: false` marks a
 *     name shared with another country's real city (London, Ontario; Perth,
 *     Scotland; Dublin, Ohio; Melbourne, Florida): those are read only when
 *     the header's own phone code or email domain says the same country.
 *   - Signals: what a phone number or an email domain says about the country.
 *
 * Corpus: src/test/match-1224/resume-place-corpus.json (hand-labelled).
 */

/** [display, ISO country, sure] */
type City = [string, string, boolean];

const c = (country: string, sure: boolean, names: string[]): Array<[string, City]> =>
  names.map((n) => [n.toLowerCase(), [n, country, sure]]);

export const CITIES: Map<string, City> = new Map([
  ...c("GB", true, ["Leeds", "Bristol", "Cardiff", "Edinburgh", "Glasgow", "Liverpool", "Sheffield", "Nottingham", "Leicester", "Coventry", "Bradford", "Belfast", "Aberdeen", "Dundee", "Swansea", "Brighton", "Southampton", "Portsmouth", "Plymouth", "Norwich", "Milton Keynes", "Wolverhampton", "Stoke-on-Trent", "Huddersfield", "Middlesbrough", "Sunderland", "Salford", "Stockport", "Bolton", "Inverness", "Newcastle upon Tyne", "Croydon"]),
  ...c("GB", false, ["London", "Manchester", "Birmingham", "York", "Oxford", "Cambridge", "Newcastle", "Derby", "Exeter", "Reading"]),
  ...c("IE", true, ["Cork", "Galway", "Limerick", "Waterford", "Drogheda", "Dundalk"]),
  ...c("IE", false, ["Dublin"]),
  ...c("AU", true, ["Brisbane", "Adelaide", "Canberra", "Gold Coast", "Joondalup", "Fremantle", "Geelong", "Wollongong", "Parramatta", "Mandurah", "Bunbury", "Townsville", "Cairns", "Hobart", "Darwin", "Alice Springs"]),
  ...c("AU", false, ["Sydney", "Melbourne", "Perth"]),
  ...c("NZ", true, ["Auckland", "Christchurch"]),
  ...c("NZ", false, ["Wellington"]),
  ...c("ES", true, ["Madrid", "Barcelona", "Sevilla", "Seville", "Bilbao", "Málaga", "Malaga", "Zaragoza", "Getafe", "Alicante", "Murcia", "Palma"]),
  ...c("ES", false, ["Valencia", "Granada"]),
  ...c("FR", true, ["Lyon", "Marseille", "Toulouse", "Bordeaux", "Lille", "Nantes", "Strasbourg", "Montpellier", "Rennes", "Grenoble"]),
  ...c("FR", false, ["Paris"]),
  ...c("DE", true, ["Berlin", "München", "Munich", "Hamburg", "Köln", "Cologne", "Frankfurt", "Frankfurt am Main", "Stuttgart", "Düsseldorf", "Leipzig", "Dresden", "Nürnberg", "Nuremberg", "Essen", "Dortmund", "Bremen", "Bonn"]),
  ...c("DE", false, ["Hannover", "Hanover"]),
  ...c("NL", true, ["Amsterdam", "Rotterdam", "Den Haag", "The Hague", "Utrecht", "Eindhoven", "Groningen"]),
  ...c("IT", true, ["Roma", "Milano", "Torino", "Turin", "Napoli", "Bologna", "Firenze"]),
  ...c("IT", false, ["Rome", "Milan", "Naples", "Florence"]),
  ...c("PT", true, ["Lisboa", "Lisbon", "Porto"]),
  ...c("PL", true, ["Warszawa", "Warsaw", "Kraków", "Krakow", "Wrocław", "Gdańsk", "Poznań"]),
  ...c("IN", true, ["Mumbai", "Bengaluru", "Bangalore", "Delhi", "New Delhi", "Noida", "Gurgaon", "Gurugram", "Hyderabad", "Chennai", "Pune", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "Lucknow"]),
  ...c("PH", true, ["Manila", "Cebu City", "Davao City", "Quezon City", "Makati", "Taguig", "Pasig City"]),
  ...c("MX", true, ["Ciudad de México", "CDMX", "Monterrey", "Puebla", "Tijuana", "Apodaca", "Zapopan", "Querétaro"]),
  ...c("MX", false, ["Guadalajara"]),
  ...c("BR", true, ["São Paulo", "Rio de Janeiro", "Belo Horizonte", "Curitiba", "Recife", "Porto Alegre", "Fortaleza", "Brasília", "Campinas", "Manaus", "Florianópolis", "Belém", "Goiânia"]),
  ...c("ZA", true, ["Johannesburg", "Cape Town", "Durban", "Pretoria"]),
  ...c("SG", true, ["Singapore"]),
  ...c("AE", true, ["Dubai", "Abu Dhabi"]),
  ...c("CA", true, ["Toronto", "Montréal", "Montreal", "Calgary", "Edmonton", "Winnipeg", "Mississauga"]),
  ...c("CA", false, ["Vancouver", "Ottawa"]),
]);

/** Île-de-France départements: "Boulogne-Billancourt (92)" is the Paris market. */
export const PARIS_DEPARTEMENTS = new Set(["75", "77", "78", "91", "92", "93", "94", "95"]);

const r = (country: string, names: string[]): Array<[string, string]> => names.map((n) => [n.toLowerCase(), country]);

/** The region half of "Town, Region". */
export const REGIONS: Map<string, string> = new Map([
  ...r("GB", ["Surrey", "Kent", "Essex", "East Sussex", "West Sussex", "Sussex", "Hampshire", "Berkshire", "Hertfordshire", "Yorkshire", "North Yorkshire", "South Yorkshire", "East Yorkshire", "Lancashire", "Cheshire", "Devon", "Cornwall", "Somerset", "Dorset", "Norfolk", "Suffolk", "Oxfordshire", "Buckinghamshire", "Cambridgeshire", "Northamptonshire", "Leicestershire", "Nottinghamshire", "Derbyshire", "Staffordshire", "Warwickshire", "Worcestershire", "Shropshire", "Herefordshire", "Gloucestershire", "Wiltshire", "Lincolnshire", "Cumbria", "Northumberland", "County Durham", "Tyne and Wear", "Bedfordshire", "Middlesex", "Isle of Wight", "Fife", "Midlothian", "Lanarkshire", "South Lanarkshire", "North Lanarkshire", "Gwynedd", "Powys", "South Glamorgan", "Co. Antrim", "Co. Down", "Co. Armagh", "Co. Tyrone", "County Antrim", "County Down"]),
  ...r("AU", ["New South Wales", "Victoria", "Queensland", "Western Australia", "South Australia", "Tasmania", "Northern Territory", "Australian Capital Territory", "NSW", "VIC", "QLD", "TAS", "ACT"]),
  ...r("DE", ["Bayern", "Bavaria", "Baden-Württemberg", "Brandenburg", "Hessen", "Hesse", "Niedersachsen", "Lower Saxony", "Mecklenburg-Vorpommern", "Nordrhein-Westfalen", "NRW", "North Rhine-Westphalia", "Rheinland-Pfalz", "Saarland", "Sachsen", "Saxony", "Sachsen-Anhalt", "Schleswig-Holstein", "Thüringen", "Thuringia"]),
  ...r("FR", ["Île-de-France", "Ile-de-France", "Auvergne-Rhône-Alpes", "Provence-Alpes-Côte d'Azur", "Occitanie", "Nouvelle-Aquitaine", "Hauts-de-France", "Grand Est", "Bretagne", "Normandie", "Pays de la Loire", "Bourgogne-Franche-Comté", "Centre-Val de Loire"]),
  ...r("NL", ["Noord-Holland", "Zuid-Holland", "Noord-Brabant", "Gelderland", "Overijssel", "Friesland", "Flevoland", "Drenthe", "Zeeland"]),
  ...r("ES", ["Comunidad de Madrid", "Cataluña", "Catalunya", "Andalucía", "Andalucia", "Comunidad Valenciana", "País Vasco", "Pais Vasco", "Galicia", "Castilla y León", "Aragón", "Asturias", "Islas Baleares", "Canarias", "Navarra"]),
  ...r("IT", ["Lombardia", "Lombardy", "Lazio", "Piemonte", "Veneto", "Toscana", "Tuscany", "Emilia-Romagna", "Campania", "Sicilia", "Puglia", "Liguria", "Sardegna"]),
  ...r("IN", ["Maharashtra", "Karnataka", "Tamil Nadu", "Telangana", "Kerala", "Uttar Pradesh", "Delhi", "Delhi NCR", "Haryana", "Gujarat", "Rajasthan", "West Bengal", "Andhra Pradesh", "Madhya Pradesh", "Odisha", "Bihar", "Goa", "Assam"]),
  ...r("MX", ["Nuevo León", "Nuevo Leon", "Jalisco", "Estado de México", "Puebla", "Querétaro", "Queretaro", "Guanajuato", "Baja California", "Baja California Sur", "Chihuahua", "Sonora", "Coahuila", "Yucatán", "Yucatan", "Veracruz", "Quintana Roo", "Tamaulipas", "Sinaloa", "Michoacán", "Oaxaca", "Chiapas", "Aguascalientes", "San Luis Potosí"]),
  ...r("PH", ["Metro Manila", "Cebu", "Davao del Sur", "Davao del Norte", "Cavite", "Rizal", "Bulacan", "Pampanga", "Batangas", "Iloilo", "Negros Occidental", "Pangasinan", "Benguet"]),
  ...r("ZA", ["Gauteng", "Western Cape", "KwaZulu-Natal", "Eastern Cape"]),
]);

/** Irish counties ("Co. Cork", "County Kildare"); the ones that are also cities give the city. */
export const IE_COUNTIES = new Set(["carlow", "cavan", "clare", "cork", "donegal", "dublin", "galway", "kerry", "kildare", "kilkenny", "laois", "leitrim", "limerick", "longford", "louth", "mayo", "meath", "monaghan", "offaly", "roscommon", "sligo", "tipperary", "waterford", "westmeath", "wexford", "wicklow"]);
export const IE_COUNTY_CITY = new Set(["cork", "dublin", "galway", "limerick", "waterford"]);

/** Australian state codes, and the ones that are also US state codes. */
export const AU_STATES = new Set(["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]);
export const AU_STATES_SHARED = new Set(["WA", "SA", "NT"]);
export const CA_PROVINCES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "ON", "PE", "QC", "SK", "NT", "NU", "YT"]);
export const BR_STATES = new Set(["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"]);

/** UK postcode areas, for an outward code written alone ("Leeds LS11"). */
export const UK_AREAS = new Set("AB AL B BA BB BD BH BL BN BR BS BT CA CB CF CH CM CO CR CT CV CW DA DD DE DG DH DL DN DT DY E EC EH EN EX FK FY G GL GU HA HD HG HP HR HS HU HX IG IP IV KA KT KW KY L LA LD LE LL LN LS LU M ME MK ML N NE NG NN NP NR NW OL OX PA PE PH PL PO PR RG RH RM S SA SE SG SK SL SM SN SO SP SR SS ST SW SY TA TD TF TN TQ TR TS TW UB W WA WC WD WF WN WR WS WV YO ZE".split(" "));

const PHONE_CODES: Record<string, string[]> = {
  "1": ["US", "CA"], "44": ["GB"], "353": ["IE"], "61": ["AU"], "64": ["NZ"], "34": ["ES"], "33": ["FR"], "49": ["DE"],
  "31": ["NL"], "39": ["IT"], "351": ["PT"], "48": ["PL"], "91": ["IN"], "63": ["PH"], "52": ["MX"], "55": ["BR"],
  "27": ["ZA"], "65": ["SG"], "971": ["AE"], "41": ["CH"], "43": ["AT"], "32": ["BE"],
};
const TLDS: Record<string, string> = {
  uk: "GB", ie: "IE", au: "AU", nz: "NZ", es: "ES", fr: "FR", de: "DE", nl: "NL", it: "IT", pt: "PT", pl: "PL",
  in: "IN", ph: "PH", mx: "MX", br: "BR", za: "ZA", ca: "CA", sg: "SG", ae: "AE", ch: "CH", at: "AT", be: "BE",
};

/**
 * The countries a header's phone numbers and email or web domains point at.
 * Empty when they say nothing (a .com address, no phone).
 */
export function countrySignals(header: string): Set<string> {
  const out = new Set<string>();
  for (const m of header.matchAll(/\+\s?(\d{1,3})/g)) {
    const d = m[1];
    const hit = PHONE_CODES[d] ?? PHONE_CODES[d.slice(0, 2)] ?? PHONE_CODES[d.slice(0, 1)];
    if (hit) hit.forEach((x) => out.add(x));
  }
  if (/\(\d{3}\)\s?\d{3}[-.\s]\d{4}|(?<![\d+])\d{3}[-.]\d{3}[-.]\d{4}\b/.test(header)) { out.add("US"); out.add("CA"); }
  if (/(?<![\d+])07\d{3}\s?\d{6}\b/.test(header)) out.add("GB");
  if (/(?<![\d+])08[3-9]\s?\d{3}\s?\d{4}\b/.test(header)) out.add("IE");
  if (/(?<![\d+])04\d{2}\s?\d{3}\s?\d{3}\b/.test(header)) out.add("AU");
  if (/(?<![\d+])0[67](?:\s?\d{2}){4}\b/.test(header)) out.add("FR");
  for (const m of header.toLowerCase().matchAll(/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.([a-z]{2,})\b/g)) {
    const cc = TLDS[m[1]];
    if (cc) out.add(cc);
  }
  return out;
}
