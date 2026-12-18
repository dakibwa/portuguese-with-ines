/**
 * The countries a student can say they live in, for the VAT code on their
 * receipts (28 November 2026, Dan: put it "on the onus of the student"). The
 * Worker accepts exactly these (workers/booking/residence.mjs), and its tests
 * keep the two lists equal: ISO 3166-1 codes, plus XK for Kosovo.
 */
export const COUNTRY_CODES: readonly string[] = [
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

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["en-GB"], { type: "region" });
  } catch {
    return null;
  }
})();

/** "United States" for US; the code itself where the browser can't name it. */
export function countryName(code: string | undefined | null) {
  if (!code) return "";
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

type CountryEntry = { code: string; name: string };
let sortedCountries: CountryEntry[] | null = null;
const countryCodeSet = new Set(COUNTRY_CODES);

function allSortedCountries(): CountryEntry[] {
  if (!sortedCountries) {
    sortedCountries = COUNTRY_CODES
      .map((code) => ({ code, name: countryName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
  }
  return sortedCountries;
}

/**
 * The choices for where you live: Portugal first, then the country your
 * connection is in when that isn't Portugal (only a suggestion, since travel
 * and VPNs move it), then every other country by name.
 */
export function countryChoices(suggested = "") {
  const extra = suggested && suggested !== "PT" && countryCodeSet.has(suggested) ? suggested : "";
  const near = extra
    ? [{ code: "PT", name: countryName("PT") }, { code: extra, name: countryName(extra) }]
    : [{ code: "PT", name: countryName("PT") }];
  const rest = allSortedCountries().filter(({ code }) => code !== "PT" && code !== extra);
  return { near, rest };
}
