function escapeCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

/** Builds spreadsheet-safe CSV from explicit columns, preserving numeric cells as numbers. */
export function buildCsv(rows = [], columns = []) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const safeColumns = Array.isArray(columns) ? columns : [];
  const lines = [safeColumns.map((column) => escapeCell(column.label)).join(",")];
  for (const row of safeRows) lines.push(safeColumns.map((column) => escapeCell(row?.[column.key])).join(","));
  return lines.join("\\r\\n");
}
