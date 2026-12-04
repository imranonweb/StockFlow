/**
 * RFC-4180 Compliant CSV Utilities (Pure Parser/Serializer + Browser Download Helper).
 *
 * Security & Reliability:
 *  - Handles quoted fields containing commas, newlines, and escaped double quotes ("").
 *  - Guards string cells against spreadsheet formula injection (=, +, @, leading -).
 *  - Prepends UTF-8 BOM on browser download for clean Microsoft Excel compatibility.
 */

const FORMULA_TRIGGER_PATTERN = /^[=+\t\r@]/;

/**
 * Escape a single CSV cell per RFC 4180 while mitigating spreadsheet formula injection.
 * Numeric values (including negative integers like -3) are preserved cleanly.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';

  let str = String(value);
  const isPureNumber = typeof value === 'number' || /^-?\d+(\.\d+)?$/.test(str.trim());

  if (!isPureNumber && (FORMULA_TRIGGER_PATTERN.test(str) || str.startsWith('-'))) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Serialize headers and row arrays into RFC-4180 CSV text.
 * @param {string[]} headers
 * @param {Array<Array<unknown>>} rows
 * @returns {string}
 */
export function toCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Parse RFC-4180 CSV text into a 2D array of trimmed rows (skipping empty trailing lines).
 * Correctly handles quoted values containing commas, escaped quotes (""), and CRLF/LF.
 * @param {string} rawText
 * @returns {string[][]}
 */
export function parseCsv(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  // Push final field/row if non-empty
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell !== ''));
}

/**
 * Trigger a browser download of a UTF-8 CSV file (with Excel BOM).
 * @param {string} filename
 * @param {string} csvContent
 */
export function downloadCsvFile(filename, csvContent) {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
