import { describe, expect, it } from "vitest";
import * as XLSX from "@e965/xlsx";
import { readRotaFile } from "./duty-rota-file";

function fileOf(bookType: XLSX.BookType, name: string, rows: unknown[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Rota");
  const bytes = XLSX.write(book, { type: "array", bookType }) as ArrayBuffer;
  return new File([bytes], name);
}

describe("readRotaFile", () => {
  const rows = [["", "DATE--->", 1, 2, 3], ["1", "JANE WANJIRU", "M", "N", "DO"], ["", "", "", "", ""]];
  it("reads an old .xls rota", async () => {
    const grid = await readRotaFile(fileOf("biff8", "ward.xls", rows));
    expect(grid[0]).toEqual(["", "DATE--->", "1", "2", "3"]);
    expect(grid[1][1]).toBe("JANE WANJIRU");
  });
  it("reads an OpenDocument sheet", async () => {
    const grid = await readRotaFile(fileOf("ods", "ward.ods", rows));
    expect(grid[1].slice(2)).toEqual(["M", "N", "DO"]);
  });
  it("clamps very long note cells", async () => {
    const grid = await readRotaFile(fileOf("biff8", "ward.xls", [["x".repeat(500)]]));
    expect(grid[0][0].length).toBe(200);
  });
  it("gives a friendly message for a file it cannot read", async () => {
    await expect(readRotaFile(new File([new Uint8Array([1, 2, 3, 4])], "broken.xls"))).rejects.toThrow(/Save As/);
  });
});
