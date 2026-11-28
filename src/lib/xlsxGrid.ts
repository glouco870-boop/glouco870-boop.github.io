import type { Grid, GridCell } from '@/domain/sheetImport';

/** Lê um arquivo .xlsx e devolve a grade de valores de cada aba (fórmulas viram o resultado calculado). */
export async function readXlsxGrids(file: File): Promise<{ name: string; grid: Grid }[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheets: { name: string; grid: Grid }[] = [];
  wb.eachSheet((ws) => {
    const grid: Grid = [];
    ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      const cells: GridCell[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        // Células mescladas repetem o valor da principal; só a principal conta.
        if (cell.isMerged && cell.master.address !== cell.address) return;
        cells[col - 1] = toGridCell(cell.value);
      });
      grid[rowNumber - 1] = cells;
    });
    sheets.push({ name: ws.name, grid });
  });
  return sheets;
}

function toGridCell(v: unknown): GridCell {
  if (v == null) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('result' in o) return toGridCell(o.result);
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if (typeof o.text === 'string') return o.text;
  }
  return null;
}
