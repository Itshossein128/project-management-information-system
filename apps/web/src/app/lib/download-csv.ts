/** UTF-8 BOM keeps Persian text readable in desktop spreadsheet applications. */
export function downloadCsv(filename: string, rows: string[][]) {
  function cell(text: string) {
    // Treat spreadsheet formulas in names and codes as literal values.
    const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const csv = rows.map(row => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
