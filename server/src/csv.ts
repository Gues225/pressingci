function csvField(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  // CSV injection (CWE-1236): Excel/LibreOffice treat a cell starting with
  // =, +, -, @ or a control char as a formula. Client names, expense labels
  // and notes are user-controlled, so prefix those with an apostrophe to
  // force a literal cell instead of letting a formula run on the manager's
  // machine when the export is opened.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/["\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const UTF8_BOM = String.fromCharCode(0xfeff);

// A UTF-8 BOM prefix so Excel on Windows detects the encoding correctly
// and renders accented characters instead of mojibake — plain UTF-8 CSVs
// without it are a classic source of garbled é/à/ç in French exports.
export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers.map(csvField).join(","), ...rows.map((row) => row.map(csvField).join(","))];
  return UTF8_BOM + lines.join("\r\n");
}
