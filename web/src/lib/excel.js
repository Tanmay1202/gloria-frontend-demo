import * as XLSX from 'xlsx';

/**
 * Generates and downloads a formatted multi-sheet Excel (.xlsx) workbook in-browser at zero cost.
 * @param {string} filename
 * @param {Array<{ name: string, headers: string[], rows: Array<Array<string|number|boolean|null>>, currencyCols?: number[] }>} sheets
 */
export function downloadWorkbookXlsx(filename, sheets) {
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeName = String(sheet.name || 'Sheet1')
      .replace(/[\\/*?:[\]]/g, '')
      .slice(0, 31) || 'Data';

    const aoa = [sheet.headers, ...(sheet.rows || [])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Format numeric currency columns cleanly (e.g. CAD amounts passed as numbers)
    const currencyCols = new Set(sheet.currencyCols || []);
    if (currencyCols.size > 0 && sheet.rows?.length) {
      for (let r = 1; r <= sheet.rows.length; r++) {
        for (const c of currencyCols) {
          const ref = XLSX.utils.encode_cell({ r, c });
          const cell = ws[ref];
          if (cell && typeof cell.v === 'number') {
            cell.t = 'n';
            cell.z = '$#,##0.00';
          }
        }
      }
    }

    // Auto-fit column widths based on header & cell lengths
    ws['!cols'] = sheet.headers.map((h, colIdx) => {
      let maxLen = String(h ?? '').length;
      for (const row of sheet.rows || []) {
        const val = row[colIdx];
        const len = val == null ? 0 : String(val).length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(48, Math.max(11, maxLen + 3)) };
    });

    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  const finalName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
}
