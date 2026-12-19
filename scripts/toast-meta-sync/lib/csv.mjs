// Minimal RFC 4180 CSV reader for Toast's nightly export files.
// No dependencies, so the GitHub Action can run it without `npm install`.

/**
 * Parses CSV text into an array of objects keyed by the header row.
 * Handles quoted fields, escaped quotes (""), CRLF line endings and a UTF-8 BOM.
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function parseCsv(text) {
  if (!text) return [];
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  const endRow = () => {
    row.push(field);
    field = "";
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) endRow();
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, j) => [h, (r[j] ?? "").trim()])));
}

const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9#]/g, "");

/**
 * Returns a getter that reads a column by any of several names, ignoring case,
 * spaces and punctuation. Toast has renamed export columns over the years
 * ("Dining Option" vs "Dining Options"), so every lookup lists the known variants.
 * @param {Record<string, string>[]} rows
 */
export function columnReader(rows) {
  const keys = rows.length ? Object.keys(rows[0]) : [];
  const byName = new Map(keys.map((k) => [squash(k), k]));
  const cache = new Map();
  const resolve = (names) => {
    const id = names.join("|");
    if (!cache.has(id)) {
      const hit = names.map((n) => byName.get(squash(n))).find((k) => k !== undefined);
      cache.set(id, hit);
    }
    return cache.get(id);
  };
  /** @param {Record<string, string>} row @param {...string} names */
  return (row, ...names) => {
    const key = resolve(names);
    return key === undefined ? "" : row[key] ?? "";
  };
}
