const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

const sanitizeCsvCell = (raw: unknown): string => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = FORMULA_PREFIXES.some((prefix) => str.startsWith(prefix)) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

/** Serializes rows into RFC 4180 CSV with spreadsheet formula-injection protection. */
export const toCsv = (headers: string[], rows: unknown[][]): string => {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
};
