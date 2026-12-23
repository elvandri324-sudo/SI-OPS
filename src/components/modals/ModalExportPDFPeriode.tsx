import React, { useState, useEffect } from 'react';
import { X, FileText, FileSpreadsheet, Calendar, Download, PenLine } from 'lucide-react';
import { MONTH_NAMES_ID, MONTH_SHORT_ID, parseYearMonthFromDate } from '../../utils/format';

export type ExportFileFormat = 'pdf' | 'excel';

export interface ExportPDFPeriod {
  year: number;
  startMonth: number; // 1..12
  endMonth: number;   // 1..12
  periodLabel: string; // e.g. "Januari – Maret 2026" or "Maret 2026"
  fileSuffix: string;  // e.g. "Jan-Mar_2026" or "Mar_2026"
  includeSignatures: boolean;
  exportFormat: ExportFileFormat;
}

export function buildExportPDFPeriod(
  year: number,
  rawStartMonth: number,
  rawEndMonth: number,
  includeSignatures: boolean = true,
  exportFormat: ExportFileFormat = 'pdf'
): ExportPDFPeriod {
  const startMonth = Math.max(1, Math.min(12, Math.round(rawStartMonth)));
  const endMonth = Math.max(startMonth, Math.min(12, Math.round(rawEndMonth)));

  const startName = MONTH_NAMES_ID[startMonth - 1];
  const endName = MONTH_NAMES_ID[endMonth - 1];
  const startShort = MONTH_SHORT_ID[startMonth - 1];
  const endShort = MONTH_SHORT_ID[endMonth - 1];

  const periodLabel =
    startMonth === endMonth
      ? `${startName} ${year}`
      : startMonth === 1 && endMonth === 12
      ? `Januari – Desember ${year} (1 Tahun)`
      : `${startName} – ${endName} ${year}`;

  const fileSuffix =
    startMonth === endMonth
      ? `${startShort}_${year}`
      : `${startShort}-${endShort}_${year}`;

  return {
    year,
    startMonth,
    endMonth,
    periodLabel,
    fileSuffix,
    includeSignatures,
    exportFormat,
  };
}

/**
 * Mengecek apakah tanggal string (berbagai format YYYY-MM-DD, DD/MM/YYYY, dll.) masuk dalam periode bulan terpilih.
 */
export function isDateInExportPeriod(
  dateStr: string | undefined,
  period: ExportPDFPeriod
): boolean {
  const parsed = parseYearMonthFromDate(dateStr);
  if (!parsed) return false;
  return parsed.year === period.year && parsed.month >= period.startMonth && parsed.month <= period.endMonth;
}

/**
 * Mengecek apakah tanggal string berada SEBELUM bulan awal periode export terpilih.
 * Transaksi tanpa tanggal yang valid diurutkan paling awal pada buku kas, sehingga turut dihitung dalam saldo awal.
 */
export function isDateBeforeExportPeriod(
  dateStr: string | undefined,
  period: ExportPDFPeriod
): boolean {
  const parsed = parseYearMonthFromDate(dateStr);
  if (!parsed) return true;
  return parsed.year < period.year || (parsed.year === period.year && parsed.month < period.startMonth);
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (period: ExportPDFPeriod) => void;
  title?: string;
  subtitle?: string;
  defaultYear: number;
  availableYears?: number[];
  defaultStartMonth?: number;
  defaultEndMonth?: number;
  getPreviewCount?: (period: ExportPDFPeriod) => { count: number; unitLabel: string };
  showSignatureOption?: boolean;
  initialFormat?: ExportFileFormat;
}

export const ModalExportPDFPeriode: React.FC<Props> = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Export Laporan',
  subtitle,
  defaultYear,
  availableYears,
  defaultStartMonth = 1,
  defaultEndMonth = 12,
  getPreviewCount,
  showSignatureOption = true,
  initialFormat = 'pdf',
}) => {
  const [year, setYear] = useState<number>(defaultYear);
  const [startMonth, setStartMonth] = useState<number>(defaultStartMonth);
  const [endMonth, setEndMonth] = useState<number>(defaultEndMonth);
  const [includeSignatures, setIncludeSignatures] = useState<boolean>(true);
  const [exportFormat, setExportFormat] = useState<ExportFileFormat>(initialFormat);

  useEffect(() => {
    if (isOpen) {
      setYear(defaultYear);
      const s = Math.max(1, Math.min(12, defaultStartMonth || 1));
      const e = Math.max(s, Math.min(12, defaultEndMonth || 12));
      setStartMonth(s);
      setEndMonth(e);
      setIncludeSignatures(true);
      setExportFormat(initialFormat);
    }
  }, [isOpen, defaultYear, defaultStartMonth, defaultEndMonth, initialFormat]);

  if (!isOpen) return null;

  const yearOptions = Array.from(
    new Set([
      ...(availableYears || []),
      defaultYear,
      year,
      2026,
      2025,
    ])
  )
    .filter(y => !Number.isNaN(y) && y > 2000)
    .sort((a, b) => b - a);

  const currentPeriod = buildExportPDFPeriod(
    year,
    startMonth,
    endMonth,
    includeSignatures,
    exportFormat
  );
  const isExcel = exportFormat === 'excel';
  const displayTitle = isExcel
    ? title.replace(/\bPDF\b/gi, 'Excel (.xlsx)')
    : title;
  const preview = getPreviewCount ? getPreviewCount(currentPeriod) : null;
  const monthSpan = endMonth - startMonth + 1;

  const handleStartChange = (nextStart: number) => {
    setStartMonth(nextStart);
    if (nextStart > endMonth) {
      setEndMonth(nextStart);
    }
  };

  const handleEndChange = (nextEnd: number) => {
    setEndMonth(nextEnd);
    if (nextEnd < startMonth) {
      setStartMonth(nextEnd);
    }
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(currentPeriod);
    onClose();
  };

  const presets: { label: string; start: number; end: number }[] = [
    { label: '1 Tahun (Jan–Des)', start: 1, end: 12 },
    { label: 'Sem 1 (Jan–Jun)', start: 1, end: 6 },
    { label: 'Sem 2 (Jul–Des)', start: 7, end: 12 },
    { label: 'TW 1 (Jan–Mar)', start: 1, end: 3 },
    { label: 'TW 2 (Apr–Jun)', start: 4, end: 6 },
    { label: 'TW 3 (Jul–Sep)', start: 7, end: 9 },
    { label: 'TW 4 (Okt–Des)', start: 10, end: 12 },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div
          className={`px-5 py-4 text-white flex items-center justify-between transition-colors ${
            isExcel ? 'bg-emerald-700' : 'bg-rose-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-white/15 rounded-lg shrink-0">
              {isExcel ? (
                <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
              ) : (
                <FileText className="w-4 h-4 text-rose-100" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">{displayTitle}</h3>
              {subtitle && (
                <p
                  className={`text-[11px] truncate mt-0.5 ${
                    isExcel ? 'text-emerald-100/90' : 'text-rose-100/90'
                  }`}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          {/* Format File Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Format File Export
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setExportFormat('pdf')}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  !isExcel
                    ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF (.pdf)</span>
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('excel')}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isExcel
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Year selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Tahun Data
            </label>
            <select
              value={year}
              onChange={e => setYear(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600 cursor-pointer"
            >
              {yearOptions.map(y => (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              ))}
            </select>
          </div>

          {/* Start Month - End Month */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Mulai Bulan
              </label>
              <select
                value={startMonth}
                onChange={e => handleStartChange(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600 cursor-pointer"
              >
                {MONTH_NAMES_ID.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Sampai Bulan
              </label>
              <select
                value={endMonth}
                onChange={e => handleEndChange(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600 cursor-pointer"
              >
                {MONTH_NAMES_ID.map((name, idx) => (
                  <option key={name} value={idx + 1} disabled={idx + 1 < startMonth}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Presets */}
          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
              Pilihan Cepat Periode:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map(p => {
                const isActive = startMonth === p.start && endMonth === p.end;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setStartMonth(p.start);
                      setEndMonth(p.end);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Opsi Tanda Tangan */}
          {showSignatureOption && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <PenLine className="w-3.5 h-3.5 text-slate-500" />
                <span>Tanda Tangan di Bagian Bawah</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIncludeSignatures(true)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    includeSignatures
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Dengan Tanda Tangan
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeSignatures(false)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    !includeSignatures
                      ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Tanpa Tanda Tangan
                </button>
              </div>
            </div>
          )}

          {/* Preview Box */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-rose-100 text-rose-700 rounded-lg shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Periode Dipilih ({monthSpan} Bulan)
                </div>
                <div className="text-sm font-bold text-slate-900 truncate">
                  {currentPeriod.periodLabel}
                </div>
              </div>
            </div>
            {preview && (
              <div className="text-right shrink-0">
                <span
                  className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold ${
                    preview.count > 0
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                  }`}
                >
                  {preview.count} {preview.unitLabel}
                </span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                isExcel
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExcel ? 'Export Excel (.xlsx)' : 'Export PDF'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
