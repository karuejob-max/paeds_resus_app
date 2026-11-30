import { parseCsvGrid } from "@shared/duty-rota";

function cellText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  // A very long note under the table (a key, a signature line) must not stop the whole upload.
  return String(value).trim().slice(0, 200);
}

/** Read an uploaded rota (.csv, .xlsx) into rows of text cells. Excel is loaded only when needed. */
export async function readRotaFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const result: unknown = await readSheet(file);
    const rows: unknown[][] = Array.isArray(result) && result.length && !Array.isArray(result[0]) && typeof result[0] === "object" && result[0] !== null && "data" in (result[0] as object)
      ? ((result[0] as { data: unknown[][] }).data)
      : (result as unknown[][]);
    return rows.map(row => row.map(cellText));
  }
  // Older Excel (.xls), macro-enabled (.xlsm), binary (.xlsb) and OpenDocument (.ods) files: read the first sheet that has anything in it.
  if (/\.(xls|xlsm|xlsb|ods)$/.test(name)) {
    try {
      const buffer = await file.arrayBuffer();
      const head = new Uint8Array(buffer.slice(0, 4));
      const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0; // classic .xls
      const isZip = head[0] === 0x50 && head[1] === 0x4b; // .xlsm, .xlsb, .ods
      const isMarkup = head[0] === 0x3c; // "<": some systems save an HTML or XML table as .xls
      if (!isOle && !isZip && !isMarkup) throw new Error("not a spreadsheet");
      const XLSX = await import("@e965/xlsx");
      const book = XLSX.read(buffer, { type: "array", cellDates: true });
      for (const sheetName of book.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sheetName], { header: 1, raw: true, defval: "", blankrows: true });
        const text = rows.map(row => row.map(cellText));
        if (text.some(row => row.some(cell => cell !== ""))) return text;
      }
    } catch { /* falls through to the friendly message below */ }
    throw new Error("We could not read that file. In Excel choose File > Save As > Excel Workbook (.xlsx) and try again.");
  }
  if (!/\.(csv|txt)$/.test(name) && file.type && !file.type.startsWith("text/")) throw new Error("Use an Excel file (.xlsx, .xls) or a CSV file.");
  return parseCsvGrid(await file.text());
}

export const ROTA_TEMPLATE_CSV = [
  "S/N,NAME,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31",
  "1,Jane Wanjiku,M,M,O,N,N,O,O,E,E,O,M,M,O,N,N,O,O,E,E,O,M,M,O,N,N,O,O,AL,AL",
  "2,Peter Otieno,N,N,O,O,M,M,O,E,E,E,O,O,N,N,O,M,M,O,E,E,O,O,N,N,O,M,M,O,O",
].join("\n");

export function downloadText(filename: string, text: string, mime = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
