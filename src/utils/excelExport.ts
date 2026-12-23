import XLSX from 'xlsx-js-style';
import type { ExportPDFOptions, PDFSignatureItem } from './pdfExport';
import { extractVillageName } from './pdfExport';

const TEAL_DARK = '0F766E';
const TEAL_BORDER = '0D9488';
const TEAL_SOFT_BG = 'F0FDFA';
const TEAL_SOFT_BORDER = '99F6E4';
const TEAL_FOOT_BG = 'CCFBF1';
const ZEBRA_BG = 'F8FAFC';
const SLATE_BORDER = 'CBD5E1';
const SLATE_TEXT = '0F172A';
const SLATE_MUTED = '475569';
const ROSE_BG = 'FFE4E6';
const ROSE_TEXT = '9F1239';
const ROSE_BORDER = 'FECDD3';
const WHITE = 'FFFFFF';

type ExcelBorder = {
  top?: { style: 'thin' | 'medium'; color: { rgb: string } };
  bottom?: { style: 'thin' | 'medium'; color: { rgb: string } };
  left?: { style: 'thin' | 'medium'; color: { rgb: string } };
  right?: { style: 'thin' | 'medium'; color: { rgb: string } };
};

const makeBorder = (
  color: string,
  style: 'thin' | 'medium' = 'thin'
): ExcelBorder => ({
  top: { style, color: { rgb: color } },
  bottom: { style, color: { rgb: color } },
  left: { style, color: { rgb: color } },
  right: { style, color: { rgb: color } },
});

const resolveSignatories = (
  opsName: string,
  ketuaName?: string,
  adminName?: string,
  kepalaNegeriName?: string,
  signatures?: PDFSignatureItem[]
): PDFSignatureItem[] => {
  if (signatures && signatures.length > 0) return signatures;

  let resolvedKetua = ketuaName?.trim();
  let resolvedAdmin = adminName?.trim();
  let resolvedKepalaNegeri = kepalaNegeriName?.trim();

  if (!resolvedKetua || !resolvedAdmin || !resolvedKepalaNegeri) {
    try {
      let opsProfiles: any[] = [];
      const localDbRaw = localStorage.getItem('si_ops_local_database_v1');
      if (localDbRaw) {
        const parsedDb = JSON.parse(localDbRaw);
        if (parsedDb && Array.isArray(parsedDb.opsList)) {
          opsProfiles = parsedDb.opsList;
        }
      }
      if (opsProfiles.length === 0) {
        const savedOpsRaw = localStorage.getItem('siops_ops_v1');
        if (savedOpsRaw) {
          const parsedOps = JSON.parse(savedOpsRaw);
          if (Array.isArray(parsedOps)) {
            opsProfiles = parsedOps;
          }
        }
      }

      if (opsProfiles.length > 0) {
        const matchedOps = opsProfiles.find(
          (o: any) =>
            o &&
            typeof o.nama === 'string' &&
            o.nama.trim().toLowerCase() === opsName.trim().toLowerCase()
        );
        if (matchedOps) {
          if (!resolvedKetua && matchedOps.ketua && matchedOps.ketua !== '-') {
            resolvedKetua = matchedOps.ketua;
          }
          if (!resolvedAdmin && matchedOps.adminOps && matchedOps.adminOps !== '-') {
            resolvedAdmin = matchedOps.adminOps;
          }
          if (
            !resolvedKepalaNegeri &&
            matchedOps.kepalaPemerintahNegeri &&
            matchedOps.kepalaPemerintahNegeri !== '-'
          ) {
            resolvedKepalaNegeri = matchedOps.kepalaPemerintahNegeri;
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  return [
    { topLabel: 'Disetujui Oleh,', roleTitle: 'Ketua OPS', name: resolvedKetua },
    { topLabel: 'Disiapkan Oleh,', roleTitle: 'Admin OPS', name: resolvedAdmin },
    {
      topLabel: 'Mengetahui,',
      roleTitle: 'Kepala Pemerintah Negeri',
      name: resolvedKepalaNegeri,
    },
  ];
};

const formatSignName = (name?: string) => {
  const clean = name?.trim();
  if (!clean || clean === '-' || clean === '...................') {
    return '( .......................... )';
  }
  return `( ${clean} )`;
};

const inferHorizontalAlign = (
  val: string | number,
  colIdx: number,
  headerText: string,
  explicit?: 'left' | 'center' | 'right'
): 'left' | 'center' | 'right' => {
  if (explicit) return explicit;
  if (colIdx === 0 && headerText.trim().toLowerCase() === 'no') return 'center';
  if (typeof val === 'number') return 'right';
  const s = String(val ?? '').trim();
  if (!s) return 'left';
  if (s === '-' || s === 'Lunas') return 'center';
  if (/^([+-]?\s*Rp\s|[\d.,]+(\s*(kg|ton|m³|%|kk|rit|trx|jiwa))?$)/i.test(s)) {
    return 'right';
  }
  return 'left';
};

const estimateLineCount = (text: string, colWidth: number): number => {
  if (!text) return 1;
  const parts = text.split('\n');
  const usableChars = Math.max(8, colWidth - 2);
  let total = 0;
  for (const part of parts) {
    total += Math.max(1, Math.ceil(part.length / usableChars));
  }
  return total;
};

/**
 * Generates a styled Excel (.xlsx) workbook whose visual structure matches the PDF report:
 * - Teal header banner (OPS name, report title, subtitle)
 * - Soft-teal KPI summary cards
 * - Styled table header, zebra rows, borders, alignment, inactive row highlights, TOTAL footer
 * - Extra tables with matching styling
 * - Teal-tinted footer notes box
 * - Optional signature block respecting includeSignatures
 */
export function downloadStyledExcel(options: ExportPDFOptions): void {
  const {
    filename,
    title,
    subtitle,
    opsName = 'SISTEM INFORMASI - ORGANISASI PENGELOLA SAMPAH (OPS)',
    orientation = 'landscape',
    summaryItems = [],
    headers,
    rows,
    footRows = [],
    extraTables = [],
    footerNotes = [],
    columnStyles,
    inactiveRowHighlight,
    ketuaName,
    adminName,
    kepalaNegeriName,
    villageName,
    signatures,
    includeSignatures = true,
  } = options;

  const maxTableCols = Math.max(
    headers.length,
    ...extraTables.map(t => t.headers.length),
    1
  );

  const ws: Record<string, any> = {};
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
  const rowHeights: { hpt: number }[] = [];
  const colMaxChars: number[] = Array(maxTableCols).fill(10);

  const trackWidth = (col: number, text: string, weight = 1) => {
    if (col < 0 || col >= maxTableCols) return;
    const lines = String(text ?? '').split('\n');
    const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
    const est = Math.ceil(longest * weight) + 3;
    if (est > colMaxChars[col]) {
      colMaxChars[col] = Math.min(52, est);
    }
  };

  const setCell = (r: number, c: number, value: string | number, style: any, numFmt?: string) => {
    const addr = XLSX.utils.encode_cell({ r, c });
    const isNum = typeof value === 'number' && Number.isFinite(value);
    const cell: any = {
      t: isNum ? 'n' : 's',
      v: isNum ? value : String(value ?? ''),
      s: style,
    };
    if (isNum && numFmt) {
      cell.z = numFmt;
    }
    ws[addr] = cell;
  };

  const styleMergedRange = (
    rStart: number,
    cStart: number,
    rEnd: number,
    cEnd: number,
    value: string | number,
    style: any
  ) => {
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        setCell(r, c, r === rStart && c === cStart ? value : '', style);
      }
    }
    if (rStart !== rEnd || cStart !== cEnd) {
      merges.push({ s: { r: rStart, c: cStart }, e: { r: rEnd, c: cEnd } });
    }
  };

  const setRowHeight = (r: number, hpt: number) => {
    const prev = rowHeights[r]?.hpt || 0;
    rowHeights[r] = { hpt: Math.max(prev, hpt) };
  };

  let curRow = 0;

  // --- 1. TEAL HEADER BANNER (matches PDF banner) ---
  const bannerFill = { fgColor: { rgb: TEAL_DARK } };
  styleMergedRange(curRow, 0, curRow, maxTableCols - 1, opsName.toUpperCase(), {
    fill: bannerFill,
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'CCFBF1' } },
    alignment: { horizontal: 'left', vertical: 'center', indent: 1 },
  });
  setRowHeight(curRow, 20);
  curRow++;

  styleMergedRange(curRow, 0, curRow, maxTableCols - 1, title.toUpperCase(), {
    fill: bannerFill,
    font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: WHITE } },
    alignment: { horizontal: 'left', vertical: 'center', indent: 1, wrapText: true },
  });
  setRowHeight(curRow, 28);
  curRow++;

  if (subtitle) {
    styleMergedRange(curRow, 0, curRow, maxTableCols - 1, subtitle, {
      fill: bannerFill,
      font: { name: 'Calibri', sz: 9.5, italic: true, color: { rgb: 'E2E8F0' } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1, wrapText: true },
    });
    setRowHeight(curRow, 19);
    curRow++;
  }

  // Bottom accent strip spacer
  setRowHeight(curRow, 8);
  curRow++;

  // --- 2. SUMMARY KPI CARDS ---
  if (summaryItems.length > 0) {
    const cardsPerRow = Math.min(
      summaryItems.length,
      maxTableCols >= 8 ? 4 : maxTableCols >= 4 ? Math.min(4, maxTableCols) : Math.max(1, maxTableCols)
    );
    for (let i = 0; i < summaryItems.length; i += cardsPerRow) {
      const chunk = summaryItems.slice(i, i + cardsPerRow);
      const baseSpan = Math.floor(maxTableCols / chunk.length);
      let extraCols = maxTableCols % chunk.length;
      let cPtr = 0;

      chunk.forEach(item => {
        const span = baseSpan + (extraCols > 0 ? 1 : 0);
        if (extraCols > 0) extraCols--;
        const cEnd = Math.min(maxTableCols - 1, cPtr + span - 1);

        const labelBorder: ExcelBorder = {
          top: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
          left: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
          right: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
        };
        const valueBorder: ExcelBorder = {
          bottom: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
          left: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
          right: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
        };

        styleMergedRange(curRow, cPtr, curRow, cEnd, item.label.toUpperCase(), {
          fill: { fgColor: { rgb: TEAL_SOFT_BG } },
          font: { name: 'Calibri', sz: 8, bold: true, color: { rgb: TEAL_DARK } },
          alignment: { horizontal: 'left', vertical: 'bottom', indent: 1, wrapText: true },
          border: labelBorder,
        });

        styleMergedRange(curRow + 1, cPtr, curRow + 1, cEnd, item.value, {
          fill: { fgColor: { rgb: TEAL_SOFT_BG } },
          font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: SLATE_TEXT } },
          alignment: { horizontal: 'left', vertical: 'top', indent: 1, wrapText: true },
          border: valueBorder,
        });

        cPtr = cEnd + 1;
      });

      setRowHeight(curRow, 17);
      setRowHeight(curRow + 1, 21);
      curRow += 2;

      setRowHeight(curRow, 6);
      curRow++;
    }
  }

  // --- Helper to render a styled table matching PDF autoTable ---
  const renderTable = (
    tTitle: string | undefined,
    tHeaders: string[],
    tRows: (string | number)[][],
    tFootRows: (string | number)[][],
    tColStyles?: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>,
    inactiveHighlight?: ExportPDFOptions['inactiveRowHighlight']
  ) => {
    const colCount = tHeaders.length;
    if (colCount === 0) return;

    if (tTitle) {
      styleMergedRange(curRow, 0, curRow, colCount - 1, tTitle.toUpperCase(), {
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: TEAL_DARK } },
        alignment: { horizontal: 'left', vertical: 'center' },
      });
      setRowHeight(curRow, 20);
      curRow++;
    }

    // Header row
    tHeaders.forEach((h, cIdx) => {
      const text = String(h ?? '');
      trackWidth(cIdx, text, 1.15);
      const halign = tColStyles?.[cIdx]?.halign || 'center';
      setCell(curRow, cIdx, text, {
        fill: { fgColor: { rgb: TEAL_DARK } },
        font: { name: 'Calibri', sz: 9.5, bold: true, color: { rgb: WHITE } },
        alignment: { horizontal: halign, vertical: 'center', wrapText: true },
        border: makeBorder(TEAL_BORDER, 'thin'),
      });
    });
    const maxHeaderLines = tHeaders.reduce(
      (m, h, cIdx) => Math.max(m, estimateLineCount(String(h ?? ''), colMaxChars[cIdx])),
      1
    );
    setRowHeight(curRow, Math.max(24, maxHeaderLines * 14 + 8));
    curRow++;

    // Body rows
    const inactiveSet = new Set(inactiveHighlight?.rowIndices || []);
    tRows.forEach((row, rIdx) => {
      const isInactive = inactiveSet.has(rIdx);
      const isZebra = rIdx % 2 === 1;
      const rowBg = isInactive ? ROSE_BG : isZebra ? ZEBRA_BG : WHITE;
      const rowBorder = isInactive ? ROSE_BORDER : SLATE_BORDER;
      let maxLines = 1;

      tHeaders.forEach((headerText, cIdx) => {
        const rawVal = row[cIdx] ?? '';
        const text = String(rawVal);
        trackWidth(cIdx, text, isInactive ? 1.1 : 1.04);
        const estLines = estimateLineCount(text, colMaxChars[cIdx]);
        if (estLines > maxLines) maxLines = estLines;

        const isStatusCol =
          inactiveHighlight?.statusColIndex !== undefined &&
          cIdx === inactiveHighlight.statusColIndex;
        const isNameCol =
          inactiveHighlight && cIdx === inactiveHighlight.nameColIndex;

        const halign = inferHorizontalAlign(
          rawVal,
          cIdx,
          headerText,
          tColStyles?.[cIdx]?.halign
        );

        const isNum = typeof rawVal === 'number' && Number.isFinite(rawVal);
        const numFmt = isNum
          ? Number.isInteger(rawVal)
            ? '#,##0'
            : '#,##0.0'
          : undefined;

        setCell(
          curRow,
          cIdx,
          rawVal,
          {
            fill: { fgColor: { rgb: rowBg } },
            font: {
              name: 'Calibri',
              sz: 9.5,
              bold: isInactive && Boolean(isNameCol || isStatusCol),
              strike: isInactive && Boolean(isNameCol),
              color: { rgb: isInactive ? ROSE_TEXT : SLATE_TEXT },
            },
            alignment: { horizontal: halign, vertical: 'center', wrapText: true },
            border: makeBorder(rowBorder, 'thin'),
          },
          numFmt
        );
      });
      setRowHeight(curRow, Math.max(19, Math.min(90, maxLines * 13.5 + 5)));
      curRow++;
    });

    // Footer total rows
    tFootRows.forEach(footRow => {
      tHeaders.forEach((headerText, cIdx) => {
        const rawVal = footRow[cIdx] ?? '';
        const text = String(rawVal);
        trackWidth(cIdx, text, 1.12);
        const halign = inferHorizontalAlign(
          rawVal,
          cIdx,
          headerText,
          tColStyles?.[cIdx]?.halign
        );
        const isNum = typeof rawVal === 'number' && Number.isFinite(rawVal);
        const numFmt = isNum
          ? Number.isInteger(rawVal)
            ? '#,##0'
            : '#,##0.0'
          : undefined;

        setCell(
          curRow,
          cIdx,
          rawVal,
          {
            fill: { fgColor: { rgb: TEAL_FOOT_BG } },
            font: { name: 'Calibri', sz: 9.5, bold: true, color: { rgb: SLATE_TEXT } },
            alignment: { horizontal: halign, vertical: 'center', wrapText: true },
            border: {
              top: { style: 'medium', color: { rgb: TEAL_DARK } },
              bottom: { style: 'thin', color: { rgb: TEAL_BORDER } },
              left: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
              right: { style: 'thin', color: { rgb: TEAL_SOFT_BORDER } },
            },
          },
          numFmt
        );
      });
      setRowHeight(curRow, 22);
      curRow++;
    });

    setRowHeight(curRow, 10);
    curRow++;
  };

  // --- 3. MAIN TABLE ---
  renderTable(undefined, headers, rows, footRows, columnStyles, inactiveRowHighlight);

  // --- 4. EXTRA TABLES ---
  extraTables.forEach(extra => {
    renderTable(
      extra.title,
      extra.headers,
      extra.rows,
      extra.footRows || [],
      extra.columnStyles
    );
  });

  // --- 5. FOOTER NOTES BOX ---
  const cleanNotes = footerNotes.map(n => n.trim()).filter(Boolean);
  if (cleanNotes.length > 0) {
    const joined = cleanNotes.join('\n');
    styleMergedRange(curRow, 0, curRow, maxTableCols - 1, joined, {
      fill: { fgColor: { rgb: TEAL_SOFT_BG } },
      font: { name: 'Calibri', sz: 8.5, bold: true, italic: true, color: { rgb: TEAL_DARK } },
      alignment: { horizontal: 'left', vertical: 'center', indent: 1, wrapText: true },
      border: makeBorder(TEAL_SOFT_BORDER, 'thin'),
    });
    const noteEstLines = cleanNotes.reduce(
      (sum, n) => sum + Math.max(1, Math.ceil(n.length / Math.max(40, maxTableCols * 14))),
      0
    );
    setRowHeight(curRow, Math.max(22, noteEstLines * 14 + 8));
    curRow += 2;
  }

  // --- 6. SIGNATURE BLOCK (respects includeSignatures) ---
  if (includeSignatures) {
    const sigList = resolveSignatories(
      opsName,
      ketuaName,
      adminName,
      kepalaNegeriName,
      signatures
    );
    const sigCount = Math.max(1, sigList.length);
    const baseSpan = Math.floor(maxTableCols / sigCount);
    let extraCols = maxTableCols % sigCount;
    const colRanges: { cStart: number; cEnd: number }[] = [];
    let cPtr = 0;
    for (let i = 0; i < sigCount; i++) {
      const span = baseSpan + (extraCols > 0 ? 1 : 0);
      if (extraCols > 0) extraCols--;
      const cEnd = Math.min(maxTableCols - 1, cPtr + span - 1);
      colRanges.push({ cStart: cPtr, cEnd });
      cPtr = cEnd + 1;
    }

    const lastRange = colRanges[colRanges.length - 1];
    const resolvedVillage = extractVillageName(villageName || opsName);
    const placeDateText = `${resolvedVillage}, .................. 20...`;

    styleMergedRange(curRow, lastRange.cStart, curRow, lastRange.cEnd, placeDateText, {
      font: { name: 'Calibri', sz: 9.5, color: { rgb: SLATE_MUTED } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    setRowHeight(curRow, 18);
    curRow++;

    sigList.forEach((sig, i) => {
      const range = colRanges[i];
      styleMergedRange(curRow, range.cStart, curRow, range.cEnd, sig.topLabel, {
        font: { name: 'Calibri', sz: 9.5, color: { rgb: SLATE_MUTED } },
        alignment: { horizontal: 'center', vertical: 'center' },
      });
    });
    setRowHeight(curRow, 16);
    curRow++;

    sigList.forEach((sig, i) => {
      const range = colRanges[i];
      styleMergedRange(curRow, range.cStart, curRow, range.cEnd, sig.roleTitle, {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: SLATE_TEXT } },
        alignment: { horizontal: 'center', vertical: 'center' },
      });
    });
    setRowHeight(curRow, 17);
    curRow++;

    // Blank signing space
    setRowHeight(curRow, 18);
    setRowHeight(curRow + 1, 18);
    curRow += 2;

    sigList.forEach((sig, i) => {
      const range = colRanges[i];
      styleMergedRange(curRow, range.cStart, curRow, range.cEnd, formatSignName(sig.name), {
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: SLATE_TEXT } },
        alignment: { horizontal: 'center', vertical: 'center' },
      });
    });
    setRowHeight(curRow, 18);
    curRow++;
  }

  // Finalize sheet range, widths, merges, heights, and print setup
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, curRow - 1), c: Math.max(0, maxTableCols - 1) },
  });
  ws['!merges'] = merges;
  ws['!rows'] = rowHeights;
  ws['!cols'] = colMaxChars.map((w, idx) => {
    const isNoCol = idx === 0 && String(headers[0] ?? '').trim().toLowerCase() === 'no';
    return { wch: isNoCol ? Math.max(5.5, Math.min(8, w)) : Math.max(10, Math.min(48, w)) };
  });
  ws['!margins'] = { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
  ws['!pageSetup'] = {
    orientation: orientation === 'portrait' ? 'portrait' : 'landscape',
    paperSize: 9, // A4
    fitToWidth: 1,
    fitToHeight: 0,
  };

  const wb = XLSX.utils.book_new();
  const safeSheetName = title
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Laporan';
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const xlsxFilename =
    filename.replace(/\.pdf$/i, '').replace(/\.csv$/i, '').replace(/\.xlsx$/i, '') +
    '.xlsx';
  XLSX.writeFile(wb, xlsxFilename);
}
