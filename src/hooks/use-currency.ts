import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { money } from "@/lib/format";

interface CurrencyInfo {
  code: string;
  symbol: string;
  rate: number; // Rate relative to USD
}

// Common currencies with approximate exchange rates (updated periodically)
const CURRENCY_MAP: Record<string, CurrencyInfo> = {
  US: { code: "USD", symbol: "$", rate: 1 },
  CA: { code: "CAD", symbol: "C$", rate: 1.40 },
  GB: { code: "GBP", symbol: "£", rate: 0.79 },
  EU: { code: "EUR", symbol: "€", rate: 0.92 },
  DE: { code: "EUR", symbol: "€", rate: 0.92 },
  FR: { code: "EUR", symbol: "€", rate: 0.92 },
  ES: { code: "EUR", symbol: "€", rate: 0.92 },
  IT: { code: "EUR", symbol: "€", rate: 0.92 },
  NL: { code: "EUR", symbol: "€", rate: 0.92 },
  BE: { code: "EUR", symbol: "€", rate: 0.92 },
  AT: { code: "EUR", symbol: "€", rate: 0.92 },
  PT: { code: "EUR", symbol: "€", rate: 0.92 },
  IE: { code: "EUR", symbol: "€", rate: 0.92 },
  IN: { code: "INR", symbol: "₹", rate: 84.50 },
  AU: { code: "AUD", symbol: "A$", rate: 1.58 },
  JP: { code: "JPY", symbol: "¥", rate: 154 },
  CN: { code: "CNY", symbol: "¥", rate: 7.25 },
  KR: { code: "KRW", symbol: "₩", rate: 1420 },
  MX: { code: "MXN", symbol: "MX$", rate: 20.20 },
  BR: { code: "BRL", symbol: "R$", rate: 6.10 },
  PH: { code: "PHP", symbol: "₱", rate: 58.50 },
  SG: { code: "SGD", symbol: "S$", rate: 1.35 },
  NZ: { code: "NZD", symbol: "NZ$", rate: 1.75 },
  CH: { code: "CHF", symbol: "CHF", rate: 0.89 },
  SE: { code: "SEK", symbol: "kr", rate: 10.90 },
  NO: { code: "NOK", symbol: "kr", rate: 11.20 },
  DK: { code: "DKK", symbol: "kr", rate: 6.90 },
  PL: { code: "PLN", symbol: "zł", rate: 4.05 },
  ZA: { code: "ZAR", symbol: "R", rate: 18.20 },
  AE: { code: "AED", symbol: "د.إ", rate: 3.67 },
  HK: { code: "HKD", symbol: "HK$", rate: 7.80 },
  TW: { code: "TWD", symbol: "NT$", rate: 32.50 },
  TH: { code: "THB", symbol: "฿", rate: 35.00 },
  MY: { code: "MYR", symbol: "RM", rate: 4.45 },
  ID: { code: "IDR", symbol: "Rp", rate: 15900 },
  VN: { code: "VND", symbol: "₫", rate: 25400 },
  IL: { code: "ILS", symbol: "₪", rate: 3.65 },
  TR: { code: "TRY", symbol: "₺", rate: 34.80 },
  RU: { code: "RUB", symbol: "₽", rate: 103 },
  SA: { code: "SAR", symbol: "﷼", rate: 3.75 },
  CL: { code: "CLP", symbol: "CL$", rate: 980 },
  CO: { code: "COP", symbol: "COL$", rate: 4380 },
  AR: { code: "ARS", symbol: "AR$", rate: 1020 },
  PK: { code: "PKR", symbol: "₨", rate: 278 },
  BD: { code: "BDT", symbol: "৳", rate: 121 },
  NG: { code: "NGN", symbol: "₦", rate: 1580 },
  EG: { code: "EGP", symbol: "E£", rate: 50.50 },
  UY: { code: "UYU", symbol: "$U", rate: 44.50 },
  RO: { code: "RON", symbol: "lei", rate: 4.70 },
  // Additional Asian currencies
  LK: { code: "LKR", symbol: "Rs", rate: 295 },      // Sri Lanka
  MM: { code: "MMK", symbol: "K", rate: 2100 },      // Myanmar
  KH: { code: "KHR", symbol: "៛", rate: 4050 },     // Cambodia
  NP: { code: "NPR", symbol: "रू", rate: 134 },      // Nepal
  MN: { code: "MNT", symbol: "₮", rate: 3420 },      // Mongolia
  LA: { code: "LAK", symbol: "₭", rate: 21800 },     // Laos
  BN: { code: "BND", symbol: "B$", rate: 1.35 },     // Brunei
  MO: { code: "MOP", symbol: "MOP$", rate: 8.05 },   // Macau
  KW: { code: "KWD", symbol: "د.ك", rate: 0.31 },    // Kuwait
  QA: { code: "QAR", symbol: "ر.ق", rate: 3.64 },    // Qatar
  BH: { code: "BHD", symbol: "د.ب", rate: 0.38 },    // Bahrain
  OM: { code: "OMR", symbol: "ر.ع.", rate: 0.38 },   // Oman
  JO: { code: "JOD", symbol: "د.ا", rate: 0.71 },    // Jordan
  KZ: { code: "KZT", symbol: "₸", rate: 520 },       // Kazakhstan
  UZ: { code: "UZS", symbol: "so'm", rate: 12900 },  // Uzbekistan
  AZ: { code: "AZN", symbol: "₼", rate: 1.70 },      // Azerbaijan
  GE: { code: "GEL", symbol: "₾", rate: 2.75 },      // Georgia
  // African currencies
  KE: { code: "KES", symbol: "KSh", rate: 129 },     // Kenya
  GH: { code: "GHS", symbol: "₵", rate: 15.80 },     // Ghana
  TZ: { code: "TZS", symbol: "TSh", rate: 2650 },    // Tanzania
  UG: { code: "UGX", symbol: "USh", rate: 3680 },    // Uganda
  ET: { code: "ETB", symbol: "Br", rate: 127 },      // Ethiopia
  MA: { code: "MAD", symbol: "د.م.", rate: 10.05 },  // Morocco
  TN: { code: "TND", symbol: "د.ت", rate: 3.15 },    // Tunisia
  DZ: { code: "DZD", symbol: "د.ج", rate: 135 },     // Algeria
  RW: { code: "RWF", symbol: "FRw", rate: 1380 },    // Rwanda
  ZM: { code: "ZMW", symbol: "ZK", rate: 27.50 },    // Zambia
  ZW: { code: "ZWL", symbol: "Z$", rate: 322 },      // Zimbabwe
  BW: { code: "BWP", symbol: "P", rate: 13.60 },     // Botswana
  MU: { code: "MUR", symbol: "₨", rate: 46.50 },     // Mauritius
  SN: { code: "XOF", symbol: "CFA", rate: 605 },     // Senegal (West African CFA)
  CI: { code: "XOF", symbol: "CFA", rate: 605 },     // Ivory Coast
  CM: { code: "XAF", symbol: "FCFA", rate: 605 },    // Cameroon (Central African CFA)
  AO: { code: "AOA", symbol: "Kz", rate: 920 },      // Angola
  MZ: { code: "MZN", symbol: "MT", rate: 64 },       // Mozambique
  NA: { code: "NAD", symbol: "N$", rate: 18.20 },    // Namibia
  LY: { code: "LYD", symbol: "ل.د", rate: 4.90 },    // Libya
  SD: { code: "SDG", symbol: "ج.س.", rate: 600 },    // Sudan
  // Latin American currencies
  PE: { code: "PEN", symbol: "S/", rate: 3.70 },      // Peru
  EC: { code: "USD", symbol: "$", rate: 1 },          // Ecuador (uses USD)
  BO: { code: "BOB", symbol: "Bs", rate: 6.91 },      // Bolivia
  PY: { code: "PYG", symbol: "₲", rate: 7850 },       // Paraguay
  VE: { code: "VES", symbol: "Bs.S", rate: 52.50 },   // Venezuela
  CR: { code: "CRC", symbol: "₡", rate: 510 },        // Costa Rica
  PA: { code: "PAB", symbol: "B/.", rate: 1 },        // Panama (pegged to USD)
  GT: { code: "GTQ", symbol: "Q", rate: 7.75 },       // Guatemala
  HN: { code: "HNL", symbol: "L", rate: 25.20 },      // Honduras
  NI: { code: "NIO", symbol: "C$", rate: 36.80 },     // Nicaragua
  SV: { code: "USD", symbol: "$", rate: 1 },          // El Salvador (uses USD)
  DO: { code: "DOP", symbol: "RD$", rate: 60.50 },    // Dominican Republic
  CU: { code: "CUP", symbol: "₱", rate: 24 },         // Cuba
  PR: { code: "USD", symbol: "$", rate: 1 },          // Puerto Rico (uses USD)
  HT: { code: "HTG", symbol: "G", rate: 131 },        // Haiti
  BZ: { code: "BZD", symbol: "BZ$", rate: 2.02 },     // Belize
  GY: { code: "GYD", symbol: "G$", rate: 209 },       // Guyana
  SR: { code: "SRD", symbol: "SRD", rate: 36.50 },    // Suriname
  // Eastern European currencies
  UA: { code: "UAH", symbol: "₴", rate: 41.50 },      // Ukraine
  CZ: { code: "CZK", symbol: "Kč", rate: 23.50 },     // Czech Republic
  HU: { code: "HUF", symbol: "Ft", rate: 390 },       // Hungary
  BG: { code: "BGN", symbol: "лв", rate: 1.80 },      // Bulgaria
  HR: { code: "EUR", symbol: "€", rate: 0.92 },       // Croatia (joined Eurozone 2023)
  RS: { code: "RSD", symbol: "дин.", rate: 108 },     // Serbia
  BY: { code: "BYN", symbol: "Br", rate: 3.27 },      // Belarus
  MD: { code: "MDL", symbol: "L", rate: 17.80 },      // Moldova
  MK: { code: "MKD", symbol: "ден", rate: 57 },       // North Macedonia
  AL: { code: "ALL", symbol: "L", rate: 93 },         // Albania
  BA: { code: "BAM", symbol: "KM", rate: 1.80 },      // Bosnia and Herzegovina
  ME: { code: "EUR", symbol: "€", rate: 0.92 },       // Montenegro (uses EUR)
  XK: { code: "EUR", symbol: "€", rate: 0.92 },       // Kosovo (uses EUR)
  SI: { code: "EUR", symbol: "€", rate: 0.92 },       // Slovenia
  SK: { code: "EUR", symbol: "€", rate: 0.92 },       // Slovakia
  EE: { code: "EUR", symbol: "€", rate: 0.92 },       // Estonia
  LV: { code: "EUR", symbol: "€", rate: 0.92 },       // Latvia
  LT: { code: "EUR", symbol: "€", rate: 0.92 },       // Lithuania
};

/**
 * THE APPROXIMATIONS THIS PAGE NO LONGER PRINTS (SH-09).
 *
 * The rates above were set in December 2025 and do not move. Checkout charges
 * every currency below in US dollars (none is in create-checkout's table), so
 * the local figure beside the dollar price is only a conversion, and for
 * these it goes wrong within months: their cumulative inflation over the
 * three years to December 2024 approached or passed 100%, the IAS 29 mark of
 * a hyperinflationary economy, and the 2026-11-18 sweep measured TRY, ARS,
 * NGN, EGP and VES misstating what the reader is charged. ZWL no longer
 * circulates (the Zimbabwe gold replaced it in 2024), and the rates for CUP
 * and MMK are official ones far from what the money trades at.
 *
 * For these the page shows the dollar price alone, which is what checkout
 * charges. The currency itself is unchanged: it is still what the page sends
 * to checkout.
 */
export const STALE_RATE_CURRENCIES: ReadonlySet<string> = new Set([
  "ARS", "CUP", "EGP", "ETB", "GHS", "HTG", "LAK", "MMK", "NGN", "SDG", "SRD", "TRY", "VES", "ZWL",
]);

// Map timezone to country code (approximate)
function getCountryFromTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tzToCountry: Record<string, string> = {
      "America/New_York": "US",
      "America/Chicago": "US",
      "America/Denver": "US",
      "America/Los_Angeles": "US",
      "America/Toronto": "CA",
      "America/Vancouver": "CA",
      "Europe/London": "GB",
      "Europe/Paris": "FR",
      "Europe/Berlin": "DE",
      "Europe/Madrid": "ES",
      "Europe/Rome": "IT",
      "Europe/Amsterdam": "NL",
      "Europe/Brussels": "BE",
      "Europe/Vienna": "AT",
      "Europe/Lisbon": "PT",
      "Europe/Dublin": "IE",
      "Europe/Stockholm": "SE",
      "Europe/Oslo": "NO",
      "Europe/Copenhagen": "DK",
      "Europe/Warsaw": "PL",
      "Europe/Zurich": "CH",
      "Asia/Kolkata": "IN",
      "Asia/Tokyo": "JP",
      "Asia/Shanghai": "CN",
      "Asia/Hong_Kong": "HK",
      "Asia/Seoul": "KR",
      "Asia/Singapore": "SG",
      "Asia/Manila": "PH",
      "Asia/Taipei": "TW",
      "Asia/Bangkok": "TH",
      "Asia/Kuala_Lumpur": "MY",
      "Asia/Jakarta": "ID",
      "Asia/Ho_Chi_Minh": "VN",
      "Asia/Dubai": "AE",
      "Asia/Jerusalem": "IL",
      "Asia/Istanbul": "TR",
      "Asia/Riyadh": "SA",
      "Asia/Karachi": "PK",
      "Asia/Dhaka": "BD",
      "Asia/Colombo": "LK",
      "Asia/Yangon": "MM",
      "Asia/Phnom_Penh": "KH",
      "Asia/Kathmandu": "NP",
      "Asia/Ulaanbaatar": "MN",
      "Asia/Vientiane": "LA",
      "Asia/Brunei": "BN",
      "Asia/Macau": "MO",
      "Asia/Kuwait": "KW",
      "Asia/Qatar": "QA",
      "Asia/Bahrain": "BH",
      "Asia/Muscat": "OM",
      "Asia/Amman": "JO",
      "Asia/Almaty": "KZ",
      "Asia/Tashkent": "UZ",
      "Asia/Baku": "AZ",
      "Asia/Tbilisi": "GE",
      "Australia/Sydney": "AU",
      "Australia/Melbourne": "AU",
      "Pacific/Auckland": "NZ",
      "America/Mexico_City": "MX",
      "America/Sao_Paulo": "BR",
      "America/Argentina/Buenos_Aires": "AR",
      "America/Santiago": "CL",
      "America/Bogota": "CO",
      "America/Lima": "PE",
      "America/Guayaquil": "EC",
      "America/La_Paz": "BO",
      "America/Asuncion": "PY",
      "America/Caracas": "VE",
      "America/Costa_Rica": "CR",
      "America/Panama": "PA",
      "America/Guatemala": "GT",
      "America/Tegucigalpa": "HN",
      "America/Managua": "NI",
      "America/El_Salvador": "SV",
      "America/Santo_Domingo": "DO",
      "America/Havana": "CU",
      "America/Puerto_Rico": "PR",
      "America/Port-au-Prince": "HT",
      "America/Belize": "BZ",
      "America/Guyana": "GY",
      "America/Paramaribo": "SR",
      "Africa/Johannesburg": "ZA",
      "Africa/Lagos": "NG",
      "Africa/Cairo": "EG",
      "Africa/Nairobi": "KE",
      "Africa/Accra": "GH",
      "Africa/Dar_es_Salaam": "TZ",
      "Africa/Kampala": "UG",
      "Africa/Addis_Ababa": "ET",
      "Africa/Casablanca": "MA",
      "Africa/Tunis": "TN",
      "Africa/Algiers": "DZ",
      "Africa/Kigali": "RW",
      "Africa/Lusaka": "ZM",
      "Africa/Harare": "ZW",
      "Africa/Gaborone": "BW",
      "Indian/Mauritius": "MU",
      "Africa/Dakar": "SN",
      "Africa/Abidjan": "CI",
      "Africa/Douala": "CM",
      "Africa/Luanda": "AO",
      "Africa/Maputo": "MZ",
      "Africa/Windhoek": "NA",
      "Africa/Tripoli": "LY",
      "Africa/Khartoum": "SD",
      "Europe/Moscow": "RU",
      "America/Montevideo": "UY",
      "Europe/Bucharest": "RO",
      "Europe/Kiev": "UA",
      "Europe/Kyiv": "UA",
      "Europe/Prague": "CZ",
      "Europe/Budapest": "HU",
      "Europe/Sofia": "BG",
      "Europe/Zagreb": "HR",
      "Europe/Belgrade": "RS",
      "Europe/Minsk": "BY",
      "Europe/Chisinau": "MD",
      "Europe/Skopje": "MK",
      "Europe/Tirane": "AL",
      "Europe/Sarajevo": "BA",
      "Europe/Podgorica": "ME",
      "Europe/Ljubljana": "SI",
      "Europe/Bratislava": "SK",
      "Europe/Tallinn": "EE",
      "Europe/Riga": "LV",
      "Europe/Vilnius": "LT",
    };
    return tzToCountry[timezone] || "US";
  } catch {
    return "US";
  }
}

// Get country from browser language as fallback
function getCountryFromLanguage(): string {
  try {
    const lang = navigator.language || "en-US";
    const parts = lang.split("-");
    if (parts.length > 1) {
      return parts[1].toUpperCase();
    }
    // Map language codes to likely countries
    const langToCountry: Record<string, string> = {
      en: "US",
      es: "ES",
      fr: "FR",
      de: "DE",
      it: "IT",
      pt: "BR",
      ja: "JP",
      ko: "KR",
      zh: "CN",
      hi: "IN",
      ar: "SA",
      ru: "RU",
      nl: "NL",
      pl: "PL",
      tr: "TR",
      th: "TH",
      vi: "VN",
      id: "ID",
      ms: "MY",
      tl: "PH",
    };
    return langToCountry[parts[0]] || "US";
  } catch {
    return "US";
  }
}

export interface UseCurrencyResult {
  currency: CurrencyInfo;
  countryCode: string;
  convertFromUSD: (usdAmount: number) => number;
  formatPrice: (usdAmount: number, showUSD?: boolean) => string;
  /** True when the page should print a local figure beside the dollar price:
   *  a currency other than the dollar whose rate has not gone stale. */
  isLocalCurrency: boolean;
}

export function useCurrency(): UseCurrencyResult {
  const { i18n } = useTranslation();
  const [countryCode, setCountryCode] = useState<string>("US");

  useEffect(() => {
    // Try timezone first, then language
    const tzCountry = getCountryFromTimezone();
    const langCountry = getCountryFromLanguage();
    
    // Prefer timezone-based detection
    const detected = CURRENCY_MAP[tzCountry] ? tzCountry : 
                     CURRENCY_MAP[langCountry] ? langCountry : "US";
    
    setCountryCode(detected);
  }, []);

  const currency = CURRENCY_MAP[countryCode] || CURRENCY_MAP["US"];
  const isLocalCurrency = currency.code !== "USD" && !STALE_RATE_CURRENCIES.has(currency.code);

  const convertFromUSD = (usdAmount: number): number => {
    return Math.round(usdAmount * currency.rate);
  };

  // SH-09: the figure is written the reader's language's way (German puts
  // the euro after the number, Dutch before it with a space), in whole
  // units, through the one money formatter every pricing surface uses. It
  // used to glue the map's symbol in front of the number in every language.
  // A currency whose rate is stale prints the dollar price, which is what
  // checkout charges.
  const formatPrice = (usdAmount: number, showUSD = false): string => {
    const lng = i18n.language;
    if (!isLocalCurrency) return money(usdAmount, "USD", { digits: 0, lng });
    const formatted = money(usdAmount * currency.rate, currency.code, { digits: 0, lng });
    if (showUSD) return `${formatted} (~${money(usdAmount, "USD", { digits: 0, lng })})`;
    return formatted;
  };

  return {
    currency,
    countryCode,
    convertFromUSD,
    formatPrice,
    isLocalCurrency,
  };
}
