import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  BarChart,
  LineChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { BtnCopyGrafik } from './BtnCopyGrafik';
import { OPSProfile, Pelanggan } from '../types/ops';
import { MONTH_NAMES_ID, MONTH_SHORT_ID, downloadCSV, formatNumberID } from '../utils/format';
import { downloadPDF, getPDFTableLayoutMetrics, measurePDFTextWidth } from '../utils/pdfExport';
import {
  Users,
  UserMinus,
  TrendingUp,
  Download,
  FileText,
  FileSpreadsheet,
  BarChart3,
  AreaChart as AreaChartIcon,
  LineChart as LineChartIcon,
  Table as TableIcon,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

export const OPS_LINE_COLORS = [
  '#0d9488',
  '#2563eb',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#059669',
  '#0891b2',
  '#ea580c',
];

interface Props {
  activeOPS: OPSProfile;
  opsList?: OPSProfile[];
  pelangganList: Pelanggan[];
  selectedYear: number;
}

export const GrafikTrenPelanggan: React.FC<Props> = ({
  activeOPS,
  opsList = [],
  pelangganList,
  selectedYear,
}) => {
  const isAllOPS = activeOPS.id === 'all';
  const [chartMode, setChartMode] = useState<'area' | 'perOps' | 'bar' | 'table'>(
    isAllOPS ? 'perOps' : 'area'
  );
  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setChartMode(prev => {
      if (isAllOPS && prev === 'area') return 'perOps';
      if (!isAllOPS && prev === 'perOps') return 'area';
      return prev;
    });
  }, [isAllOPS]);

  const opsMap = useMemo(() => {
    const map = new Map<string, OPSProfile>();
    opsList.forEach(o => {
      if (o && o.id) map.set(o.id, o);
    });
    return map;
  }, [opsList]);

  const getOpsLabel = (opsId: string): string => {
    const found = opsMap.get(opsId);
    if (found?.nama) return found.nama;
    if (opsId === 'ops-tanah-rata') return 'OPS Tanah Rata';
    if (opsId === 'ops-mekar-asri') return 'OPS Mekar Asri';
    if (opsId === 'ops-pulau-rhun') return 'OPS Pulau Rhun';
    if (opsId === 'ops-ouw') return 'OPS Negeri Ouw';
    if (opsId === 'ops-mahu' || opsId === 'ops-mh') return 'OPS Negeri Mahu';
    return found?.kode || 'OPS Lainnya';
  };

  // Filter customers belonging to the active OPS
  const relevantPelanggan = useMemo(() => {
    return pelangganList.filter(
      p => isAllOPS || p.opsId === activeOPS.id
    );
  }, [pelangganList, activeOPS.id, isAllOPS]);

  // Overall counts
  const totalWarga = relevantPelanggan.length;
  const totalAktif = relevantPelanggan.filter(p => p.status === 'Aktif').length;
  const totalBerhenti = relevantPelanggan.filter(p => p.status === 'Berhenti').length;
  const tingkatRetensi = totalWarga > 0 ? Number(((totalAktif / totalWarga) * 100).toFixed(1)) : 100;

  const isPelangganAktifDiAkhirBulan = (p: Pelanggan, year: number, monthNum: number) => {
    const monthStr = String(monthNum).padStart(2, '0');
    const monthEnd = `${year}-${monthStr}-31`;
    const mulai = String(p?.tanggalMulai || '').slice(0, 10) || `${year}-01-01`;
    if (mulai > monthEnd) return false;
    const tglBerhenti = String(p?.tanggalBerhenti || '').slice(0, 10);
    if (p.status === 'Berhenti' && tglBerhenti) {
      return tglBerhenti > monthEnd;
    }
    return true;
  };

  // Per-OPS series & recap for combined All OPS view
  const perOpsData = useMemo(() => {
    if (!isAllOPS) return [];
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    opsList.forEach(o => {
      if (o && o.id && o.id !== 'all' && !seen.has(o.id)) {
        seen.add(o.id);
        orderedIds.push(o.id);
      }
    });
    relevantPelanggan.forEach(p => {
      if (p.opsId && p.opsId !== 'all' && !seen.has(p.opsId)) {
        seen.add(p.opsId);
        orderedIds.push(p.opsId);
      }
    });

    const grouped = new Map<string, Pelanggan[]>();
    relevantPelanggan.forEach(p => {
      const key = p.opsId || 'unknown';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(p);
    });
    if (grouped.has('unknown') && !seen.has('unknown')) {
      orderedIds.push('unknown');
    }

    return orderedIds.map((opsId, idx) => {
      const pels = grouped.get(opsId) || [];
      const monthlyAktif = Array.from({ length: 12 }, (_, mIdx) =>
        pels.filter(p => isPelangganAktifDiAkhirBulan(p, selectedYear, mIdx + 1)).length
      );
      const total = pels.length;
      const aktif = pels.filter(p => p.status === 'Aktif').length;
      const berhenti = total - aktif;
      const retensi = total > 0 ? Number(((aktif / total) * 100).toFixed(1)) : 100;
      return {
        opsId,
        opsName: opsId === 'unknown' ? 'OPS Lainnya' : getOpsLabel(opsId),
        color: OPS_LINE_COLORS[idx % OPS_LINE_COLORS.length],
        monthlyAktif,
        total,
        aktif,
        berhenti,
        retensi,
      };
    });
  }, [isAllOPS, opsList, relevantPelanggan, selectedYear, opsMap]);

  // Monthly customer trajectory for 12 months
  const monthlyData = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const monthNum = idx + 1;
      const monthStr = String(monthNum).padStart(2, '0');
      const monthPrefix = `${selectedYear}-${monthStr}`;

      const baru = relevantPelanggan.filter(p => {
        const mulai = String(p?.tanggalMulai || '').slice(0, 10);
        return Boolean(mulai) && mulai.startsWith(monthPrefix);
      }).length;

      const berhenti = relevantPelanggan.filter(p => {
        const tglBerhenti = String(p?.tanggalBerhenti || '').slice(0, 10);
        return p.status === 'Berhenti' && Boolean(tglBerhenti) && tglBerhenti.startsWith(monthPrefix);
      }).length;

      const aktifKumulatif = relevantPelanggan.filter(p =>
        isPelangganAktifDiAkhirBulan(p, selectedYear, monthNum)
      ).length;

      const netGrowth = baru - berhenti;

      const row: Record<string, string | number> = {
        bulan: MONTH_SHORT_ID[idx],
        bulanLengkap: MONTH_NAMES_ID[idx],
        monthNum,
        pelangganBaru: baru,
        pelangganBerhenti: berhenti,
        pelangganAktifKumulatif: aktifKumulatif,
        netGrowth,
      };

      if (isAllOPS) {
        perOpsData.forEach(series => {
          row[series.opsId] = series.monthlyAktif[idx];
        });
      }

      return row;
    });
  }, [relevantPelanggan, selectedYear, isAllOPS, perOpsData]);

  // Effective chart mode (fall back if single OPS is selected while on 'perOps')
  const effectiveChartMode = !isAllOPS && chartMode === 'perOps' ? 'area' : chartMode;

  // Export CSV
  const handleExportCSV = () => {
    if (isAllOPS && perOpsData.length > 0) {
      const headers = [
        'No',
        'Nama OPS',
        ...MONTH_SHORT_ID,
        'Aktif Saat Ini (KK)',
        'Berhenti (KK)',
        'Retensi (%)',
      ];
      const monthlySums = Array.from({ length: 12 }, (_, idx) =>
        perOpsData.reduce((s, r) => s + r.monthlyAktif[idx], 0)
      );
      const rows = [
        ...perOpsData.map((r, idx) => [
          idx + 1,
          r.opsName,
          ...r.monthlyAktif,
          r.aktif,
          r.berhenti,
          r.retensi,
        ]),
        ['', 'TOTAL GABUNGAN', ...monthlySums, totalAktif, totalBerhenti, tingkatRetensi],
      ];
      downloadCSV(`Tren_Pertumbuhan_Pelanggan_Gabungan_${selectedYear}.csv`, headers, rows);
      return;
    }

    const headers = [
      'Bulan',
      'Pelanggan Baru Bergabung (KK)',
      'Pelanggan Berhenti (KK)',
      'Pertumbuhan Bersih (Net)',
      'Total Pelanggan Aktif Kumulatif (KK)',
    ];
    const rows = monthlyData.map(m => [
      m.bulanLengkap,
      m.pelangganBaru,
      m.pelangganBerhenti,
      m.netGrowth,
      m.pelangganAktifKumulatif,
    ]);
    downloadCSV(`Tren_Pertumbuhan_Pelanggan_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
  };

  // Export PDF / Excel
  const handleExportPDF = (format: 'pdf' | 'excel' = 'pdf') => {
    const headers = [
      'No',
      'Bulan',
      'Pelanggan Baru (+)',
      'Pelanggan Berhenti (-)',
      'Pertumbuhan Bersih',
      'Pelanggan Aktif Kumulatif (KK)',
    ];
    const rows = monthlyData.map((m, idx) => [
      idx + 1,
      m.bulanLengkap,
      `+${m.pelangganBaru} KK`,
      `-${m.pelangganBerhenti} KK`,
      Number(m.netGrowth) >= 0 ? `+${m.netGrowth} KK` : `${m.netGrowth} KK`,
      `${m.pelangganAktifKumulatif} KK`,
    ]);

    const extraTables =
      isAllOPS && perOpsData.length > 0
        ? (() => {
            const opsHeaders = ['No', 'Nama OPS', ...MONTH_SHORT_ID, 'Aktif', 'Berhenti', 'Retensi'];
            const monthlySums = Array.from({ length: 12 }, (_, idx) =>
              perOpsData.reduce((s, r) => s + r.monthlyAktif[idx], 0)
            );
            const opsRows = perOpsData.map((r, idx) => [
              idx + 1,
              r.opsName,
              ...r.monthlyAktif.map(v => formatNumberID(v, 0)),
              formatNumberID(r.aktif, 0),
              formatNumberID(r.berhenti, 0),
              `${r.retensi}%`,
            ]);
            const opsFootRows = [
              [
                '',
                'TOTAL GABUNGAN',
                ...monthlySums.map(v => formatNumberID(v, 0)),
                formatNumberID(totalAktif, 0),
                formatNumberID(totalBerhenti, 0),
                `${tingkatRetensi}%`,
              ],
            ];
            const { fontSize: tblFontSize, horizPadding: tblHorizPad } =
              getPDFTableLayoutMetrics(opsHeaders.length);
            const colWidths = opsHeaders.map((h, cIdx) => {
              let maxW = measurePDFTextWidth(String(h), tblFontSize, 'bold');
              opsRows.forEach(row => {
                const w = measurePDFTextWidth(String(row[cIdx] ?? ''), tblFontSize, 'normal');
                if (w > maxW) maxW = w;
              });
              opsFootRows.forEach(row => {
                const w = measurePDFTextWidth(String(row[cIdx] ?? ''), tblFontSize, 'bold');
                if (w > maxW) maxW = w;
              });
              return Math.ceil((maxW + tblHorizPad + 1.0) * 10) / 10;
            });
            const reqW = colWidths.reduce((s, w) => s + w, 0);
            const spareW = Math.max(0, 273 - reqW);
            const columnStyles: Record<
              number,
              { cellWidth?: number; halign?: 'left' | 'center' | 'right' }
            > = {};
            opsHeaders.forEach((_, cIdx) => {
              columnStyles[cIdx] = {
                cellWidth: Math.round((colWidths[cIdx] + (cIdx === 1 ? spareW : 0)) * 10) / 10,
                halign: cIdx === 1 ? 'left' : 'center',
              };
            });
            return [
              {
                title: `REKAP TREN PELANGGAN AKTIF PER OPS (${selectedYear})`,
                headers: opsHeaders,
                rows: opsRows,
                footRows: opsFootRows,
                columnStyles,
              },
            ];
          })()
        : undefined;

    const bottomChart =
      isAllOPS && perOpsData.length > 0
        ? {
            title: 'Perbandingan Tren Pelanggan Aktif per OPS (KK)',
            subtitle: `${activeOPS.nama} — Tahun ${selectedYear}`,
            labels: MONTH_SHORT_ID,
            series: perOpsData.map(s => ({
              name: s.opsName,
              color: s.color,
              values: s.monthlyAktif,
            })),
            yUnit: 'KK',
            caption: `* Menampilkan perbandingan jumlah pelanggan aktif kumulatif per bulan untuk masing-masing OPS sepanjang tahun ${selectedYear}.`,
          }
        : undefined;

    downloadPDF({
      filename: `Tren_Pertumbuhan_Pelanggan_${activeOPS.kode}_${selectedYear}.pdf`,
      title: `TREN PERTUMBUHAN PELANGGAN WARGA (${selectedYear})`,
      subtitle: `Organisasi: ${activeOPS.nama} | Tahun: ${selectedYear}`,
      opsName: activeOPS.nama,
      orientation: isAllOPS ? 'landscape' : 'portrait',
      exportFormat: format,
      summaryItems: [
        { label: 'Total Terdaftar', value: `${totalWarga} KK` },
        { label: 'Pelanggan Aktif', value: `${totalAktif} KK` },
        { label: 'Pelanggan Berhenti', value: `${totalBerhenti} KK` },
        { label: 'Tingkat Retensi', value: `${tingkatRetensi}%` },
      ],
      headers,
      rows,
      extraTables,
      bottomChart,
    });
  };

  const renderPerOpsChartCard = () => (
    <div ref={chartContainerRef} className="space-y-3 p-4 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
      <div className="flex items-center justify-between pb-1 border-b border-slate-100 flex-wrap gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Perbandingan Tren Pelanggan Aktif per OPS (KK)
          </h4>
          <p className="text-[11px] text-slate-500">
            {activeOPS.nama} — Tahun {selectedYear}
          </p>
        </div>
        <BtnCopyGrafik
          chartRef={chartContainerRef}
          fileName={`Grafik_Tren_Pelanggan_Per_OPS_${selectedYear}`}
          chartTitle="Grafik Tren Pelanggan per OPS"
          variant="slate"
        />
      </div>

      <div className="h-72 w-full pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={monthlyData}
            margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis
              dataKey="bulan"
              tickLine={false}
              axisLine={{ stroke: '#cbd5e1' }}
              tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickFormatter={val => `${val} KK`}
              tick={{ fill: '#64748b', fontSize: 10 }}
            />
            <Tooltip
              formatter={(value: any, name: any) => [`${formatNumberID(Number(value) || 0, 0)} KK`, name]}
              contentStyle={{
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                border: '1px solid #334155',
                borderRadius: '10px',
                color: '#fff',
                fontSize: '12px',
              }}
              labelStyle={{ color: '#5eead4', fontWeight: 700, marginBottom: '4px' }}
            />
            <Legend
              wrapperStyle={{ paddingTop: '8px', fontSize: '11px', fontWeight: 600 }}
              iconType="circle"
              iconSize={8}
            />
            {perOpsData.map(series => (
              <Line
                key={series.opsId}
                type="monotone"
                dataKey={series.opsId}
                name={series.opsName}
                stroke={series.color}
                strokeWidth={2.5}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-2xs text-slate-400 text-center italic">
        * Menampilkan perbandingan jumlah pelanggan aktif kumulatif per bulan untuk masing-masing OPS sepanjang tahun {selectedYear}.
      </p>
    </div>
  );

  // Custom Tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0]?.payload;
      if (!data) return null;
      return (
        <div className="bg-slate-900/95 text-white p-3.5 rounded-xl shadow-xl border border-slate-700 text-xs font-sans min-w-[210px]">
          <p className="font-bold text-sm text-teal-300 border-b border-slate-700 pb-1 mb-2">
            Bulan {data.bulanLengkap} {selectedYear}
          </p>
          <div className="space-y-1.5 font-mono">
            <div className="flex justify-between items-center text-emerald-300 font-bold">
              <span>Warga Aktif:</span>
              <span className="text-sm">{data.pelangganAktifKumulatif} KK</span>
            </div>
            <div className="flex justify-between items-center text-teal-200">
              <span>Warga Baru (+):</span>
              <span>+{data.pelangganBaru} KK</span>
            </div>
            <div className="flex justify-between items-center text-rose-300">
              <span>Warga Berhenti (-):</span>
              <span>-{data.pelangganBerhenti} KK</span>
            </div>
            <div className="pt-1.5 border-t border-slate-700 flex justify-between items-center text-2xs text-slate-400">
              <span>Pertumbuhan Bersih:</span>
              <span className={`font-bold ${data.netGrowth >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {data.netGrowth > 0 ? `+${data.netGrowth}` : data.netGrowth} KK
              </span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 space-y-5">
      {/* Header and Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 bg-teal-100 text-teal-800 rounded-lg">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-base text-slate-900 tracking-tight">
              Tren Pertumbuhan Pelanggan Warga
            </h3>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
              {activeOPS.nama} · {selectedYear}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Dinamika penambahan warga baru, pelanggan berhenti, dan tren akumulasi pelanggan aktif per bulan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart mode switcher */}
          <div className="flex flex-wrap items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setChartMode('area')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                effectiveChartMode === 'area'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AreaChartIcon className="w-3.5 h-3.5" />
              <span>Area Kumulatif</span>
            </button>
            {isAllOPS && perOpsData.length > 0 && (
              <button
                type="button"
                onClick={() => setChartMode('perOps')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                  effectiveChartMode === 'perOps'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LineChartIcon className="w-3.5 h-3.5" />
                <span>Per OPS</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                effectiveChartMode === 'bar'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Baru vs Berhenti</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('table')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                effectiveChartMode === 'table'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Tabel</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Download CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportPDF('excel')}
            className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Download Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportPDF('pdf')}
            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Download PDF"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-2xs font-bold text-slate-500 uppercase tracking-wider mb-1 min-w-0">
            <span className="truncate">Total Terdaftar</span>
            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono truncate">
            {totalWarga} <span className="text-xs font-semibold text-slate-500">KK</span>
          </div>
          <p className="text-2xs text-slate-500 mt-0.5 truncate">Seluruh warga tercatat</p>
        </div>

        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-2xs font-bold text-emerald-800 uppercase tracking-wider mb-1 min-w-0">
            <span className="truncate">Pelanggan Aktif</span>
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 ml-1" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono truncate">
            {totalAktif} <span className="text-xs font-semibold text-emerald-600">KK</span>
          </div>
          <p className="text-2xs text-emerald-800 mt-0.5 truncate">Terlayani rutin setiap rit</p>
        </div>

        <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-2xs font-bold text-rose-800 uppercase tracking-wider mb-1 min-w-0">
            <span className="truncate">Berhenti Berlangganan</span>
            <UserMinus className="w-3.5 h-3.5 text-rose-600 shrink-0 ml-1" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-700 font-mono truncate">
            {totalBerhenti} <span className="text-xs font-semibold text-rose-600">KK</span>
          </div>
          <p className="text-2xs text-rose-800 mt-0.5 truncate">Non-aktif atau pindah</p>
        </div>

        <div className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/50 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-2xs font-bold text-teal-800 uppercase tracking-wider mb-1 min-w-0">
            <span className="truncate">Tingkat Retensi</span>
            <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0 ml-1" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-teal-900 font-mono truncate">
            {tingkatRetensi}%
          </div>
          <div className="w-full bg-slate-200 rounded-full h-1.5 mt-1.5 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-600 transition-all duration-500"
              style={{ width: `${Math.min(100, tingkatRetensi)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Visual Presentation */}
      {effectiveChartMode === 'area' && (
        <div ref={chartContainerRef} className="space-y-3 p-4 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
          {/* Header Sudut Kanan Atas Grafik */}
          <div className="flex items-center justify-between pb-1 border-b border-slate-100 flex-wrap gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Kurva Tren Akumulasi Pelanggan Aktif (KK)
              </h4>
              <p className="text-[11px] text-slate-500">
                {activeOPS.nama} — Tahun {selectedYear}
              </p>
            </div>
            <BtnCopyGrafik
              chartRef={chartContainerRef}
              fileName={`Grafik_Tren_Pelanggan_Area_${activeOPS.kode || 'OPS'}_${selectedYear}`}
              chartTitle="Grafik Tren Pelanggan (Area)"
              variant="slate"
            />
          </div>

          <div className="h-72 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyData}
                margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
              >
                <defs>
                  <linearGradient id="colorPelangganAktif" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0d9488" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#0d9488" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="bulan"
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={val => `${val} KK`}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  wrapperStyle={{ paddingTop: '8px', fontSize: '11px', fontWeight: 600 }}
                  iconType="circle"
                  iconSize={8}
                />
                <Area
                  type="monotone"
                  dataKey="pelangganAktifKumulatif"
                  name="Total Pelanggan Aktif (KK)"
                  stroke="#0d9488"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorPelangganAktif)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="text-2xs text-slate-400 text-center italic">
            * Menampilkan kurva tren jumlah pelanggan aktif yang terakumulasi setiap bulan sepanjang tahun {selectedYear}.
          </p>
        </div>
      )}

      {effectiveChartMode === 'perOps' && isAllOPS && perOpsData.length > 0 && renderPerOpsChartCard()}

      {effectiveChartMode === 'bar' && (
        <div ref={chartContainerRef} className="space-y-3 p-4 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
          {/* Header Sudut Kanan Atas Grafik */}
          <div className="flex items-center justify-between pb-1 border-b border-slate-100 flex-wrap gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Grafik Penambahan Warga Baru vs Warga Berhenti
              </h4>
              <p className="text-[11px] text-slate-500">
                {activeOPS.nama} — Tahun {selectedYear}
              </p>
            </div>
            <BtnCopyGrafik
              chartRef={chartContainerRef}
              fileName={`Grafik_Tren_Pelanggan_Baru_vs_Berhenti_${activeOPS.kode || 'OPS'}_${selectedYear}`}
              chartTitle="Grafik Baru vs Berhenti"
              variant="slate"
            />
          </div>

          <div className="h-72 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyData}
                margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="bulan"
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={val => `${val} KK`}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  wrapperStyle={{ paddingTop: '8px', fontSize: '11px', fontWeight: 600 }}
                  iconType="circle"
                  iconSize={8}
                />
                <Bar
                  dataKey="pelangganBaru"
                  name="Warga Baru Bergabung (+)"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="pelangganBerhenti"
                  name="Warga Berhenti (-)"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-2xs text-slate-400 text-center italic">
            * Batang hijau menunjukkan penambahan warga baru dan batang merah menunjukkan warga yang berhenti berlangganan per bulan.
          </p>
        </div>
      )}

      {effectiveChartMode === 'table' && (
        <div className="space-y-4">
          {isAllOPS && perOpsData.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <div className="px-4 py-2 bg-teal-800 text-white text-[11px] font-bold uppercase tracking-wider">
                Rekap Tren Pelanggan Aktif per OPS ({selectedYear})
              </div>
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-teal-700 text-white font-bold uppercase text-2xs">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center border-r border-teal-600 sticky left-0 z-20 bg-teal-700">No</th>
                    <th className="px-3.5 py-2.5 border-r border-teal-600 min-w-[160px] sticky left-[42px] z-20 bg-teal-700 whitespace-nowrap">Nama OPS</th>
                    {MONTH_SHORT_ID.map(m => (
                      <th key={m} className="px-2.5 py-2.5 text-center border-r border-teal-600 whitespace-nowrap">{m}</th>
                    ))}
                    <th className="px-3 py-2.5 text-center bg-emerald-800 border-r border-emerald-700 whitespace-nowrap">Aktif</th>
                    <th className="px-3 py-2.5 text-center bg-rose-900 border-r border-rose-800 whitespace-nowrap">Berhenti</th>
                    <th className="px-3 py-2.5 text-center bg-teal-900 whitespace-nowrap">Retensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {perOpsData.map((r, idx) => (
                    <tr key={r.opsId} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className={`px-2.5 py-2 text-center text-slate-500 border-r border-slate-200 sticky left-0 z-10 ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                        {idx + 1}
                      </td>
                      <td className={`px-3.5 py-2 font-sans font-bold text-slate-900 border-r border-slate-200 sticky left-[42px] z-10 whitespace-nowrap ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                        {r.opsName}
                      </td>
                      {r.monthlyAktif.map((val, mIdx) => (
                        <td key={mIdx} className="px-2.5 py-2 text-center text-slate-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(val, 0)}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-center font-bold text-emerald-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                        {formatNumberID(r.aktif, 0)}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold text-rose-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                        {r.berhenti > 0 ? formatNumberID(r.berhenti, 0) : '-'}
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-teal-900 bg-teal-50/40 whitespace-nowrap">
                        {r.retensi}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-teal-50 border-t-2 border-teal-700 font-mono font-bold text-slate-900">
                  <tr>
                    <td className="border-r border-teal-200 sticky left-0 z-20 bg-teal-50"></td>
                    <td className="px-3.5 py-2.5 font-sans font-black uppercase text-[11px] text-teal-950 border-r border-teal-200 sticky left-[42px] z-20 bg-teal-50 whitespace-nowrap">
                      Total Gabungan
                    </td>
                    {Array.from({ length: 12 }, (_, mIdx) => {
                      const sum = perOpsData.reduce((s, r) => s + r.monthlyAktif[mIdx], 0);
                      return (
                        <td key={mIdx} className="px-2.5 py-2.5 text-center text-teal-950 border-r border-teal-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(sum, 0)}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-center text-emerald-900 bg-emerald-100/70 border-r border-teal-200 tabular-nums whitespace-nowrap">
                      {formatNumberID(totalAktif, 0)}
                    </td>
                    <td className="px-3 py-2.5 text-center text-rose-900 bg-rose-100/70 border-r border-teal-200 tabular-nums whitespace-nowrap">
                      {formatNumberID(totalBerhenti, 0)}
                    </td>
                    <td className="px-3 py-2.5 text-center text-teal-950 bg-teal-100 whitespace-nowrap">
                      {tingkatRetensi}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {isAllOPS && perOpsData.length > 0 && renderPerOpsChartCard()}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-teal-900 text-white font-bold uppercase text-2xs">
                <tr>
                  <th className="px-4 py-2.5 border-r border-teal-800">Bulan</th>
                  <th className="px-4 py-2.5 text-center bg-emerald-800 text-emerald-100 border-r border-emerald-700">Warga Baru (+)</th>
                  <th className="px-4 py-2.5 text-center bg-rose-900 text-rose-100 border-r border-rose-800">Warga Berhenti (-)</th>
                  <th className="px-4 py-2.5 text-center border-r border-teal-800">Pertumbuhan Bersih</th>
                  <th className="px-4 py-2.5 text-center bg-teal-950 font-bold">Total Warga Aktif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {monthlyData.map(m => (
                  <tr key={m.monthNum} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2 font-sans font-semibold text-slate-900 border-r border-slate-200">
                      {m.bulanLengkap}
                    </td>
                    <td className="px-4 py-2 text-center text-emerald-700 font-bold border-r border-slate-200">
                      {Number(m.pelangganBaru) > 0 ? `+${m.pelangganBaru}` : 0}
                    </td>
                    <td className="px-4 py-2 text-center text-rose-700 font-bold border-r border-slate-200">
                      {Number(m.pelangganBerhenti) > 0 ? `-${m.pelangganBerhenti}` : 0}
                    </td>
                    <td className="px-4 py-2 text-center font-bold border-r border-slate-200">
                      <span className={Number(m.netGrowth) > 0 ? 'text-emerald-700' : Number(m.netGrowth) < 0 ? 'text-rose-700' : 'text-slate-500'}>
                        {Number(m.netGrowth) > 0 ? `+${m.netGrowth}` : m.netGrowth}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-center font-black text-teal-900 bg-teal-50/50">
                      {m.pelangganAktifKumulatif} KK
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
