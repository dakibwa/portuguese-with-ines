/**
 * Where a student lives, and the VAT code their receipts follow (28 November
 * 2026, Dan: "if they're not in Porto ... they have to put in their country";
 * Inês "doesn't want the responsibility", so the student says it themselves).
 *
 * The rule is the place where the student usually lives, not where they are
 * on the day: a lesson from a holiday changes nothing. In Porto a lesson is
 * taxed in Portugal, whoever it is for. Online, a private student who lives
 * outside Portugal is not taxed in Portugal (CIVA art. 6.º n.º 9 i), since
 * DL 33/2025), so the receipt carries M44 and those lessons do not count
 * towards the €15,000 limit of her exemption (PIV 29777). A student living
 * elsewhere in the EU may owe VAT in that country, which is the one case her
 * accountant has to look at. No country given is treated as Portugal: the
 * exception only applies once a student says they live abroad.
 *
 * The site's own list is src/lib/countries.ts; test.mjs keeps the two equal.
 */

/** ISO 3166-1 alpha-2, plus XK (Kosovo), which Cloudflare also reports. */
export const COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW", "AX", "AZ",
  "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS", "BT", "BV", "BW", "BY", "BZ",
  "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN", "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ",
  "DE", "DJ", "DK", "DM", "DO", "DZ",
  "EC", "EE", "EG", "EH", "ER", "ES", "ET",
  "FI", "FJ", "FK", "FM", "FO", "FR",
  "GA", "GB", "GD", "GE", "GF", "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY",
  "HK", "HM", "HN", "HR", "HT", "HU",
  "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT",
  "JE", "JM", "JO", "JP",
  "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ",
  "LA", "LB", "LC", "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY",
  "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK", "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ",
  "NA", "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ",
  "OM",
  "PA", "PE", "PF", "PG", "PH", "PK", "PL", "PM", "PN", "PR", "PS", "PT", "PW", "PY",
  "QA",
  "RE", "RO", "RS", "RU", "RW",
  "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SX", "SY", "SZ",
  "TC", "TD", "TF", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO", "TR", "TT", "TV", "TW", "TZ",
  "UA", "UG", "UM", "US", "UY", "UZ",
  "VA", "VC", "VE", "VG", "VI", "VN", "VU",
  "WF", "WS",
  "XK",
  "YE", "YT",
  "ZA", "ZM", "ZW"
];

const KNOWN = new Set(COUNTRY_CODES);

/**
 * The EU's VAT area: the 27 member states, and Monaco, which is taxed as
 * France. Places with their own code (Åland, the French overseas regions)
 * are outside it, as their codes already say.
 */
const EU_VAT = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MC",
  "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"
]);

/** "PT" from " pt ", "" for nothing given, or null for anything else. */
export function normaliseCountry(value) {
  const code = String(value ?? "").trim().toUpperCase();
  if (!code) return "";
  return KNOWN.has(code) ? code : null;
}

/** The country a request's connection comes from, as Cloudflare sees it, or "". */
export function connectionCountry(request) {
  return normaliseCountry(request?.cf?.country) || "";
}

function regionName(code, locale) {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}

/** "United States", for Inês's emails and Receipts. */
export const countryName = (code) => (code ? regionName(code, "en-GB") : "");

/**
 * Her domestic treatment. On 2 December 2026 her accountant confirmed that
 * Portuguese lessons are exempt under art. 9.º (M07), while art. 53.º (M10)
 * applies only to her cleaning activity. Whether no-show and late change fees
 * follow art. 9.º, and whether lesson income counts towards the €15,000
 * art. 53.º limit, are still being confirmed with her accountant, so fees keep
 * taking their lesson's code and `limitCents` stays in place for now.
 */
export const DOMESTIC_VAT = { code: "M07", reason: "Isento artigo 9.º do CIVA", limitCents: 1_500_000 };
const ABROAD_VAT = { code: "M44", reason: "IVA – Regras específicas – artigo 6.º" };

/**
 * The VAT a receipt line carries, from where its lesson happened and where
 * the student says they live: the code and its wording as Portal das
 * Finanças prints them, the note for a receipt to someone abroad, and, for
 * someone living elsewhere in the EU, what to check before issuing it.
 */
export function receiptVat(location, residence) {
  const country = normaliseCountry(residence) || "";
  if (location !== "online" || !country || country === "PT") {
    return { code: DOMESTIC_VAT.code, reason: DOMESTIC_VAT.reason, note: "", check: "", abroad: false };
  }
  return {
    code: ABROAD_VAT.code,
    reason: ABROAD_VAT.reason,
    note: `Prestação de ensino online a particular residente fora de Portugal (${regionName(country, "pt-PT")}). ` +
      "IVA não devido em Portugal nos termos do artigo 6.º, n.º 9, alínea i), do CIVA.",
    check: EU_VAT.has(country)
      ? `Lives in ${countryName(country)}, in the EU, where VAT may be due. Ask your accountant before issuing this one.`
      : "",
    abroad: true
  };
}
