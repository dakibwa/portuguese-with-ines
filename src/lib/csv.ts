/**
 * Quote CSV data and keep user-entered text from becoming a spreadsheet formula.
 * Spreadsheets interpret full-width forms (such as ＝, ＋, －, ＠) as formula
 * prefixes and may ignore leading control or spacing characters, so classify
 * the NFKC-normalized text after leading controls/spaces.
 */
function startsLikeFormula(value: string) {
  const folded = value.normalize("NFKC");
  return /^[\p{Cc}\p{Cf}]/u.test(folded) || /^[=+\-@]/.test(folded.replace(/^[\p{Cc}\p{Cf}\p{Z}]+/u, ""));
}

export function csvCell(value: string | number) {
  const raw = String(value);
  const text = typeof value === "string" && startsLikeFormula(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
