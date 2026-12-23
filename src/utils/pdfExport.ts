import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface PDFSummaryItem {
  label: string;
  value: string;
}

export interface PDFExtraTable {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  footRows?: (string | number)[][];
  columnStyles?: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>;
}

export interface PDFSignatureItem {
  topLabel: string;
  roleTitle: string;
  name?: string;
}

export interface ExportPDFOptions {
  filename: string;
  title: string;
  subtitle?: string;
  opsName?: string;
  orientation?: 'portrait' | 'landscape';
  summaryItems?: PDFSummaryItem[];
  headers: string[];
  rows: (string | number)[][];
  footRows?: (string | number)[][];
  extraTables?: PDFExtraTable[];
  footerNotes?: string[];
  columnStyles?: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>;
  inactiveRowHighlight?: {
    rowIndices: number[];
    nameColIndex: number;
    statusColIndex?: number;
  };
  ketuaName?: string;
  adminName?: string;
  kepalaNegeriName?: string;
  villageName?: string;
  signatures?: PDFSignatureItem[];
  includeSignatures?: boolean;
}

export function extractVillageName(opsName?: string): string {
  const raw = (opsName || '').trim();
  if (!raw || raw.toUpperCase().includes('SISTEM INFORMASI')) {
    return '..................';
  }
  const cleaned = raw
    .replace(/^OPS\s+/i, '')
    .replace(/^(Negeri|Desa|Kelurahan|Kampung)\s+/i, '')
    .trim();
  return cleaned || raw;
}

export interface PDFTableLayoutMetrics {
  fontSize: number;
  cellPadding: number | { top: number; right: number; bottom: number; left: number };
  horizPadding: number;
}

export function getPDFTableLayoutMetrics(colCount: number): PDFTableLayoutMetrics {
  const fontSize =
    colCount > 17 ? 5.6 : colCount > 14 ? 6.2 : colCount > 10 ? 7.0 : 8.5;
  const cellPadding =
    colCount > 17
      ? { top: 1.3, right: 0.85, bottom: 1.3, left: 0.85 }
      : colCount > 14
      ? { top: 1.4, right: 1.0, bottom: 1.4, left: 1.0 }
      : colCount > 10
      ? { top: 1.7, right: 1.3, bottom: 1.7, left: 1.3 }
      : 2.3;
  const horizPadding =
    typeof cellPadding === 'number'
      ? cellPadding * 2
      : cellPadding.left + cellPadding.right;

  return { fontSize, cellPadding, horizPadding };
}

let cachedMeasureDoc: jsPDF | null = null;

export function measurePDFTextWidth(
  text: string,
  fontSize: number,
  fontStyle: 'normal' | 'bold' = 'normal'
): number {
  if (!cachedMeasureDoc) {
    cachedMeasureDoc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  }
  cachedMeasureDoc.setFont('helvetica', fontStyle);
  cachedMeasureDoc.setFontSize(fontSize);
  return cachedMeasureDoc.getTextWidth(text);
}

export function downloadPDF(options: ExportPDFOptions): void {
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

  // Resolve Signatory Names from options or saved OPS profile in localStorage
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

  const formatSignName = (name?: string) => {
    const clean = name?.trim();
    return clean && clean !== '-' ? `( ${clean} )` : '( ........................................ )';
  };

  const activeSignatures: PDFSignatureItem[] =
    signatures && signatures.length > 0
      ? signatures
      : [
          {
            topLabel: 'Disetujui Oleh,',
            roleTitle: 'Ketua OPS',
            name: resolvedKetua,
          },
          {
            topLabel: 'Disiapkan Oleh,',
            roleTitle: 'Admin OPS',
            name: resolvedAdmin,
          },
          {
            topLabel: 'Mengetahui,',
            roleTitle: 'Kepala Pemerintah Negeri',
            name: resolvedKepalaNegeri,
          },
        ];

  const sigBlockHeight = 36;
  const sigTopGap = 10;
  const bottomFooterSafeMargin = 12;

  interface RenderPassOptions {
    /** Index pemisahan baris untuk tabel terakhir (memindahkan sisa baris + footer ke halaman baru bersama tanda tangan) */
    splitLastTableAtRow?: number;
    /** Paksa tabel tambahan terakhir (bila hanya 1 baris) pindah utuh ke halaman baru bersama tanda tangan */
    pushLastExtraTableToNewPage?: boolean;
    /** Lebar kolom hasil pengukuran pass pertama agar tabel yang dipisah tetap sejajar sempurna */
    lockedColWidths?: number[];
  }

  const prepareFooterNoteLines = (doc: jsPDF, pageWidth: number, marginX: number) => {
    if (!footerNotes || footerNotes.length === 0) {
      return { lines: [] as string[], topGap: 0, boxHeight: 0, totalHeight: 0 };
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const maxNoteW = pageWidth - marginX * 2 - 10;
    const lines: string[] = [];
    footerNotes.forEach(note => {
      if (note && note.trim()) {
        const wrapped = doc.splitTextToSize(note.trim(), maxNoteW) as string[];
        lines.push(...wrapped);
      }
    });
    if (lines.length === 0) {
      return { lines, topGap: 0, boxHeight: 0, totalHeight: 0 };
    }
    const topGap = 4;
    const boxHeight = lines.length * 4.2 + 4.5;
    return { lines, topGap, boxHeight, totalHeight: topGap + boxHeight };
  };

  interface RenderPassResult {
    doc: jsPDF;
    pageWidth: number;
    pageHeight: number;
    lastTableY: number;
    sigFitsOnLastPage: boolean;
    lastTableRowsCount: number;
    lastTableRowsOnFinalPage: number;
    capturedColWidths: number[];
  }

  const renderPDFPass = (passOpts: RenderPassOptions = {}): RenderPassResult => {
    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 12;

    // Header Banner
    doc.setFillColor(15, 118, 110); // Teal-700
    doc.rect(0, 0, pageWidth, 24, 'F');

    // Organization / System Name
    doc.setTextColor(204, 251, 241); // Teal-100
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(opsName.toUpperCase(), marginX, 7.5);

    // Main Report Title
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(title, marginX, 14.5);

    // Subtitle
    doc.setTextColor(204, 251, 241);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (subtitle) {
      doc.text(subtitle, marginX, 20.5);
    }

    let currentY = 30;

    // Optional Summary KPI Strip
    if (summaryItems.length > 0) {
      const maxCols = Math.min(summaryItems.length, 4);
      const gap = 3;
      const boxWidth = (pageWidth - marginX * 2 - gap * (maxCols - 1)) / maxCols;
      const boxHeight = 14;

      summaryItems.forEach((item, index) => {
        const col = index % maxCols;
        const row = Math.floor(index / maxCols);
        const x = marginX + col * (boxWidth + gap);
        const y = currentY + row * (boxHeight + gap);

        doc.setFillColor(240, 253, 250); // Teal-50
        doc.setDrawColor(153, 246, 228); // Teal-200
        doc.roundedRect(x, y, boxWidth, boxHeight, 1.5, 1.5, 'FD');

        doc.setTextColor(71, 85, 105); // Slate-600
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.text(item.label.toUpperCase(), x + 3, y + 5);

        doc.setTextColor(15, 23, 42); // Slate-900
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text(String(item.value), x + 3, y + 11);
      });

      const totalRows = Math.ceil(summaryItems.length / maxCols);
      currentY += totalRows * (boxHeight + gap) + 3;
    }

    const { fontSize: tableFontSize, cellPadding } = getPDFTableLayoutMetrics(headers.length);

    const isMainTableLast = extraTables.length === 0;
    const lockedColStyles:
      | Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>
      | undefined =
      passOpts.lockedColWidths && passOpts.lockedColWidths.length > 0
        ? passOpts.lockedColWidths.reduce((acc, w, idx) => {
            const customHalign = columnStyles?.[idx]?.halign;
            if (w > 0 || customHalign) {
              acc[idx] = {
                ...(w > 0 ? { cellWidth: w } : {}),
                ...(customHalign ? { halign: customHalign } : {}),
              };
            }
            return acc;
          }, {} as Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>)
        : undefined;

    let capturedColWidths: number[] = [];
    const bodyRowPageMap = new Map<number, number>();
    let lastTableEndPage = 1;
    let lastTableRowsCount = rows.length;

    const commonTableStyle = (
      fontSize: number,
      padding: number | { top: number; right: number; bottom: number; left: number }
    ) => ({
      tableWidth: pageWidth - marginX * 2,
      margin: { left: marginX, right: marginX, bottom: 14 },
      styles: {
        fontSize,
        cellPadding: padding,
        lineColor: [203, 213, 225] as [number, number, number],
        lineWidth: 0.15,
        textColor: [30, 41, 59] as [number, number, number],
        valign: 'middle' as const,
        overflow: 'linebreak' as const,
      },
      headStyles: {
        fillColor: [15, 118, 110] as [number, number, number], // Teal-700
        textColor: [255, 255, 255] as [number, number, number],
        fontStyle: 'bold' as const,
        halign: 'center' as const,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252] as [number, number, number],
      },
      footStyles: {
        fillColor: [204, 251, 241] as [number, number, number], // Teal-100
        textColor: [15, 23, 42] as [number, number, number],
        fontStyle: 'bold' as const,
      },
    });

    const renderTableWithOptionalSplit = (
      tStartY: number,
      tHeaders: string[],
      tRows: (string | number)[][],
      tFootRows: (string | number)[][],
      tFontSize: number,
      tCellPadding: number | { top: number; right: number; bottom: number; left: number },
      isLastTable: boolean,
      tColumnStyles?: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }>,
      tInactiveHighlight?: {
        rowIndices: number[];
        nameColIndex: number;
        statusColIndex?: number;
      }
    ) => {
      const headData = [tHeaders.map(h => String(h ?? ''))];
      const footData = tFootRows.length > 0 ? tFootRows.map(r => r.map(c => String(c ?? ''))) : undefined;
      const baseStyle = commonTableStyle(tFontSize, tCellPadding);
      const effectiveColStyles = isLastTable ? (lockedColStyles || tColumnStyles) : tColumnStyles;
      const inactiveSet =
        tInactiveHighlight && tInactiveHighlight.rowIndices.length > 0
          ? new Set(tInactiveHighlight.rowIndices)
          : null;

      const buildDidParseCell = (rowOffset: number) =>
        inactiveSet
          ? (data: any) => {
              if (data.section === 'body' && inactiveSet.has(rowOffset + data.row.index)) {
                const colIdx = data.column.index;
                if (
                  colIdx === tInactiveHighlight!.nameColIndex ||
                  colIdx === tInactiveHighlight!.statusColIndex
                ) {
                  data.cell.styles.fillColor = [254, 226, 226]; // Red-100 block
                  data.cell.styles.textColor = [185, 28, 28]; // Red-700 text
                  data.cell.styles.fontStyle = 'bold';
                } else {
                  data.cell.styles.fillColor = [255, 241, 242]; // Rose-50 subtle row tint
                  data.cell.styles.textColor = [127, 29, 29];
                }
              }
            }
          : undefined;

      const drawInactiveNameLine = (data: any, rowOffset: number) => {
        if (
          !inactiveSet ||
          !tInactiveHighlight ||
          data.section !== 'body' ||
          data.column.index !== tInactiveHighlight.nameColIndex ||
          !inactiveSet.has(rowOffset + data.row.index)
        ) {
          return;
        }
        // Left red accent bar on the customer name cell
        doc.setFillColor(220, 38, 38); // Red-600
        doc.rect(data.cell.x, data.cell.y, 1.0, data.cell.height, 'F');

        // Red strikethrough line across each line of the customer name
        const lines: string[] = Array.isArray(data.cell.text)
          ? data.cell.text
          : [String(data.cell.text ?? '')];
        const fontSizePt = data.cell.styles.fontSize || tFontSize;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(fontSizePt);
        const lineHeightMm = fontSizePt * 0.352778 * 1.15;
        const totalTextH = lines.length * lineHeightMm;
        const pad = data.cell.styles.cellPadding;
        const padLeft = typeof pad === 'number' ? pad : pad?.left ?? 1;
        const startTextY =
          data.cell.y + data.cell.height / 2 - totalTextH / 2 + lineHeightMm * 0.45;

        doc.setDrawColor(220, 38, 38); // Red-600
        doc.setLineWidth(0.32);
        lines.forEach((lineStr, li) => {
          const cleanStr = String(lineStr ?? '');
          if (!cleanStr.trim()) return;
          const textW = doc.getTextWidth(cleanStr);
          if (textW > 0) {
            const lineY = startTextY + li * lineHeightMm;
            const x1 = data.cell.x + padLeft;
            const x2 = Math.min(data.cell.x + data.cell.width - 1, x1 + textW);
            doc.line(x1, lineY, x2, lineY);
          }
        });
      };

      if (isLastTable) {
        lastTableRowsCount = tRows.length;
      }

      const splitAt =
        isLastTable &&
        typeof passOpts.splitLastTableAtRow === 'number' &&
        passOpts.splitLastTableAtRow > 0 &&
        passOpts.splitLastTableAtRow < tRows.length
          ? passOpts.splitLastTableAtRow
          : null;

      if (splitAt !== null) {
        // Bagian 1: baris sebelum pemisahan (tanpa footer total)
        autoTable(doc, {
          startY: tStartY,
          head: headData,
          body: tRows.slice(0, splitAt).map(r => r.map(c => String(c ?? ''))),
          columnStyles: effectiveColStyles,
          ...baseStyle,
          didParseCell: buildDidParseCell(0),
          didDrawCell: data => drawInactiveNameLine(data, 0),
        });

        // Bagian 2: pindah ke halaman baru membawa beberapa baris terakhir + footer total agar tanda tangan tidak pernah sendirian
        doc.addPage();
        autoTable(doc, {
          startY: 16,
          head: headData,
          body: tRows.slice(splitAt).map(r => r.map(c => String(c ?? ''))),
          foot: footData,
          showFoot: 'lastPage',
          columnStyles: effectiveColStyles,
          ...baseStyle,
          didParseCell: buildDidParseCell(splitAt),
          didDrawCell: data => drawInactiveNameLine(data, splitAt),
        });
      } else {
        autoTable(doc, {
          startY: tStartY,
          head: headData,
          body: tRows.map(r => r.map(c => String(c ?? ''))),
          foot: footData,
          showFoot: 'lastPage',
          columnStyles: effectiveColStyles,
          ...baseStyle,
          didParseCell: buildDidParseCell(0),
          didDrawCell: data => {
            drawInactiveNameLine(data, 0);
            if (isLastTable && data.section === 'body') {
              bodyRowPageMap.set(data.row.index, data.pageNumber);
            }
          },
          didDrawPage: isLastTable
            ? data => {
                lastTableEndPage = data.pageNumber;
                if (capturedColWidths.length === 0 && data.table?.columns?.length) {
                  capturedColWidths = data.table.columns.map(col => col.width);
                }
              }
            : undefined,
        });
      }
    };

    // Main Table
    renderTableWithOptionalSplit(
      currentY,
      headers,
      rows,
      footRows,
      tableFontSize,
      cellPadding,
      isMainTableLast,
      columnStyles,
      inactiveRowHighlight
    );

    // Extra tables if any
    extraTables.forEach((extra, extraIdx) => {
      const isThisLastTable = extraIdx === extraTables.length - 1;
      const lastY = (doc as any).lastAutoTable?.finalY || currentY + 20;
      let nextY = lastY + 8;

      if (
        nextY + 25 > pageHeight ||
        (isThisLastTable && passOpts.pushLastExtraTableToNewPage)
      ) {
        doc.addPage();
        nextY = 16;
      }

      doc.setTextColor(15, 118, 110);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(extra.title, marginX, nextY);

      renderTableWithOptionalSplit(
        nextY + 3,
        extra.headers,
        extra.rows,
        extra.footRows || [],
        extra.headers.length > 10 ? 7.2 : 8.5,
        2,
        isThisLastTable,
        extra.columnStyles
      );
    });

    const lastTableY = (doc as any).lastAutoTable?.finalY || currentY + 20;
    const noteMetrics = prepareFooterNoteLines(doc, pageWidth, marginX);
    const effectiveSigTopGap = noteMetrics.lines.length > 0 ? 7 : sigTopGap;
    const sigFitsOnLastPage = !includeSignatures
      ? true
      : lastTableY + noteMetrics.totalHeight + effectiveSigTopGap + sigBlockHeight <=
        pageHeight - bottomFooterSafeMargin;

    let lastTableRowsOnFinalPage = 0;
    bodyRowPageMap.forEach(pageNum => {
      if (pageNum === lastTableEndPage) {
        lastTableRowsOnFinalPage += 1;
      }
    });

    return {
      doc,
      pageWidth,
      pageHeight,
      lastTableY,
      sigFitsOnLastPage,
      lastTableRowsCount,
      lastTableRowsOnFinalPage,
      capturedColWidths,
    };
  };

  // Pass 1: Render normal untuk memeriksa apakah blok tanda tangan muat di halaman terakhir bersama data
  let finalRender = renderPDFPass();

  // Jika blok tanda tangan tidak muat di halaman terakhir, turunkan beberapa baris terakhir (+ total) ke halaman baru
  // sehingga tanda tangan TIDAK PERNAH berdiri sendiri di halaman kosong tanpa data.
  if (!finalRender.sigFitsOnLastPage) {
    const totalRowsInLastTable = finalRender.lastTableRowsCount;
    const rowsOnFinalPage = finalRender.lastTableRowsOnFinalPage || totalRowsInLastTable;
    const baseColWidths = finalRender.capturedColWidths;

    if (totalRowsInLastTable >= 2) {
      // Pilih jumlah baris yang diturunkan ke halaman tanda tangan (ideal 3 baris; fallback 2 atau 1 bila baris sangat tinggi)
      const preferredCarry =
        rowsOnFinalPage >= 4 ? 3 : rowsOnFinalPage === 3 ? 2 : 1;
      const carryCandidates = Array.from(
        new Set(
          [preferredCarry, 2, 1].filter(c => c > 0 && c < totalRowsInLastTable)
        )
      );

      for (const carryCount of carryCandidates) {
        const candidateRender = renderPDFPass({
          splitLastTableAtRow: totalRowsInLastTable - carryCount,
          lockedColWidths: baseColWidths,
        });
        finalRender = candidateRender;
        if (candidateRender.sigFitsOnLastPage) {
          break;
        }
      }
    } else if (extraTables.length > 0 && totalRowsInLastTable >= 1) {
      // Bila tabel tambahan terakhir hanya memiliki 1 baris, pindahkan utuh ke halaman baru bersama tanda tangan
      finalRender = renderPDFPass({
        pushLastExtraTableToNewPage: true,
      });
    }
  }

  const { doc, pageWidth, pageHeight, lastTableY } = finalRender;
  const marginX = 12;

  // Optional Footer Notes below the last table (e.g. density explanations)
  const noteMetrics = prepareFooterNoteLines(doc, pageWidth, marginX);
  let afterNotesY = lastTableY;
  if (noteMetrics.lines.length > 0) {
    let noteY = lastTableY + noteMetrics.topGap;
    if (noteY + noteMetrics.boxHeight > pageHeight - bottomFooterSafeMargin) {
      doc.addPage();
      noteY = 16;
    }
    const noteBoxW = pageWidth - marginX * 2;
    doc.setFillColor(240, 253, 250); // Teal-50
    doc.setDrawColor(153, 246, 228); // Teal-200
    doc.roundedRect(marginX, noteY, noteBoxW, noteMetrics.boxHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 118, 110); // Teal-700
    noteMetrics.lines.forEach((line, idx) => {
      doc.text(line, marginX + 4, noteY + 5 + idx * 4.2);
    });
    afterNotesY = noteY + noteMetrics.boxHeight;
  }

  // Signature Block (opsional)
  if (includeSignatures) {
    let sigY = afterNotesY + (noteMetrics.lines.length > 0 ? 7 : sigTopGap);

    if (sigY + sigBlockHeight > pageHeight - bottomFooterSafeMargin) {
      doc.addPage();
      sigY = 20;
    }

    const usableWidth = pageWidth - marginX * 2;
    const colW = usableWidth / activeSignatures.length;

    // Place & blank date line above rightmost signature column (e.g., "Mahu, .................. 20...")
    const resolvedVillage = extractVillageName(villageName || opsName);
    const placeDateText = `${resolvedVillage}, .................. 20...`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const rightColCenterX = marginX + colW * (activeSignatures.length - 0.5);
    const placeDateWidth = doc.getTextWidth(placeDateText);
    const clampedPlaceDateX = Math.min(rightColCenterX, pageWidth - marginX - placeDateWidth / 2);
    doc.text(placeDateText, clampedPlaceDateX, sigY, { align: 'center' });

    const rowTopLabelY = sigY + 6;
    const rowRoleTitleY = sigY + 10.5;
    const rowNameY = sigY + 29;

    activeSignatures.forEach((sig, idx) => {
      const colX = marginX + colW * (idx + 0.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(sig.topLabel, colX, rowTopLabelY, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(sig.roleTitle, colX, rowRoleTitleY, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(formatSignName(sig.name), colX, rowNameY, { align: 'center' });
    });
  }

  // Page numbering footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${opsName} — ${title}`, marginX, pageHeight - 6);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - marginX, pageHeight - 6, {
      align: 'right',
    });
  }

  const finalFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(finalFilename);
}
