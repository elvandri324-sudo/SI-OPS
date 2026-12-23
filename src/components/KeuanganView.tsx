import React, { useState, useEffect } from 'react';
import { TransaksiKas, OPSProfile, KategoriKas, Pelanggan, PembayaranIuran, KunciBulanKas } from '../types/ops';
import {
  formatRupiah,
  downloadCSV,
  MONTH_SHORT_ID,
  MONTH_NAMES_ID,
  compareKasChronological,
  parseYearMonthFromDate,
} from '../utils/format';
import { downloadPDF } from '../utils/pdfExport';
import {
  Wallet,
  Plus,
  Search,
  Download,
  FileText,
  Edit2,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  Layers,
  TrendingUp,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  CheckSquare,
  Square,
  Lock,
  Unlock,
} from 'lucide-react';
import { ModalConfirm } from './modals/ModalConfirm';
import {
  ModalExportPDFPeriode,
  ExportPDFPeriod,
  isDateInExportPeriod,
  isDateBeforeExportPeriod,
} from './modals/ModalExportPDFPeriode';
import { GrafikIuranVsPengeluaran } from './GrafikIuranVsPengeluaran';
import { Pagination } from './Pagination';

interface Props {
  activeOPS: OPSProfile;
  opsList?: OPSProfile[];
  kasList: TransaksiKas[];
  pelangganList?: Pelanggan[];
  pembayaranList?: PembayaranIuran[];
  lockedKasMonths?: KunciBulanKas[];
  selectedYear: number;
  canUnlockKas?: boolean;
  onOpenAddKas: () => void;
  onOpenEditKas: (item: TransaksiKas) => void;
  onDeleteKas: (id: string) => void;
  onDeleteKasBatch?: (ids: string[]) => void;
  onSyncMonthlyRekap?: () => void;
  onLockKasMonth?: (bulan: number, tahun?: number) => void;
  onLockPastKasMonths?: (tahun?: number) => void;
  onUnlockKasMonth?: (bulan: number, tahun?: number) => void;
  onOpenImportExcel?: () => void;
}

export const KeuanganView: React.FC<Props> = ({
  activeOPS,
  opsList = [],
  kasList,
  pelangganList = [],
  pembayaranList = [],
  lockedKasMonths = [],
  selectedYear,
  canUnlockKas = true,
  onOpenAddKas,
  onOpenEditKas,
  onDeleteKas,
  onDeleteKasBatch,
  onSyncMonthlyRekap,
  onLockKasMonth,
  onLockPastKasMonths,
  onUnlockKasMonth,
  onOpenImportExcel,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'bukuKas' | 'laporanBulanan' | 'rekapKategori' | 'grafikKomparasi'>('bukuKas');
  const [filterYear, setFilterYear] = useState<string>(String(selectedYear));
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterOPS, setFilterOPS] = useState<string>('all');
  const [filterKategori, setFilterKategori] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [itemToDelete, setItemToDelete] = useState<TransaksiKas | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBatchDeleteConfirmOpen, setIsBatchDeleteConfirmOpen] = useState<boolean>(false);
  const [monthToUnlock, setMonthToUnlock] = useState<number | null>(null);
  const [isExportPDFModalOpen, setIsExportPDFModalOpen] = useState<boolean>(false);

  // Sync with top toolbar year selector
  useEffect(() => {
    setFilterYear(String(selectedYear));
  }, [selectedYear]);

  // Pagination states
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Reset filterOPS setiap kali unit OPS aktif berubah agar tidak tertinggal filter lama
  useEffect(() => {
    setFilterOPS('all');
  }, [activeOPS.id]);

  // Reset page whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filterYear, filterMonth, filterOPS, filterKategori, searchQuery]);

  const effectiveFilterOPS = activeOPS.id === 'all' ? filterOPS : 'all';

  // Sumber kebenaran tunggal untuk urutan kronologis & saldo berjalan (identik di layar & PDF)
  const scopedKasWithSaldo = (() => {
    const scoped =
      effectiveFilterOPS === 'all'
        ? kasList
        : kasList.filter(item => item.opsId === effectiveFilterOPS);
    const sorted = [...scoped].sort(compareKasChronological);
    let running = 0;
    return sorted.map(item => {
      running = running + (Number(item.pemasukan) || 0) - (Number(item.pengeluaran) || 0);
      return {
        ...item,
        saldo: running,
      };
    });
  })();

  // Daftar tahun unik (termasuk 2025 dan tahun yang ada di kasList)
  const availableYears = Array.from(
    new Set([
      String(selectedYear),
      '2026',
      '2025',
      ...scopedKasWithSaldo
        .map(k => {
          const parsed = parseYearMonthFromDate(k.tanggal);
          return parsed ? String(parsed.year) : String(k?.tanggal || '').slice(0, 4);
        })
        .filter(Boolean),
    ])
  ).sort((a, b) => b.localeCompare(a));

  // Filtered transactions (tampilkan semua data walaupun diinput sebelum tahun 2026 jika filterYear === 'all')
  const filteredKas = scopedKasWithSaldo.filter(item => {
    const tgl = String(item?.tanggal || '');
    const parsed = parseYearMonthFromDate(tgl);
    const itemYear = parsed ? String(parsed.year) : tgl.slice(0, 4);
    const itemMonth = parsed ? String(parsed.month).padStart(2, '0') : tgl.slice(5, 7);
    const matchesYear = filterYear === 'all' || itemYear === filterYear;
    const matchesMonth = filterMonth === 'all' || itemMonth === filterMonth;
    const matchesKat = filterKategori === 'all' || item.kategori === filterKategori;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      String(item.uraian || '').toLowerCase().includes(q) ||
      String(item.noBukti || '').toLowerCase().includes(q) ||
      String(item.kategori || '').toLowerCase().includes(q);
    return matchesYear && matchesMonth && matchesKat && matchesSearch;
  });

  // Pagination slice
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedKas = filteredKas.slice(startIndex, startIndex + pageSize);

  // Multiselect logic
  const allFilteredIds = filteredKas.map(k => k.id);
  const isAllSelected =
    filteredKas.length > 0 && allFilteredIds.every(id => selectedIds.includes(id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds(prev => prev.filter(id => !allFilteredIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...allFilteredIds])));
    }
  };

  const handleToggleSelectRow = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleConfirmBatchDelete = () => {
    if (onDeleteKasBatch && selectedIds.length > 0) {
      onDeleteKasBatch(selectedIds);
      setSelectedIds([]);
      setIsBatchDeleteConfirmOpen(false);
    }
  };

  // Calculate annual summary table by 12 months (melanjutkan saldo akhir tahun sebelumnya)
  let cumulativeBalance = scopedKasWithSaldo
    .filter(k => {
      const parsed = parseYearMonthFromDate(k.tanggal);
      return !parsed || parsed.year < selectedYear;
    })
    .reduce((s, it) => s + (Number(it.pemasukan) || 0) - (Number(it.pengeluaran) || 0), 0);

  const annualReportRows = Array.from({ length: 12 }, (_, idx) => {
    const mNum = idx + 1;
    const label = `${selectedYear}-${MONTH_SHORT_ID[idx]}`;

    const items = scopedKasWithSaldo.filter(k => {
      const parsed = parseYearMonthFromDate(k.tanggal);
      return parsed !== null && parsed.year === selectedYear && parsed.month === mNum;
    });
    const pemasukan = items.reduce((s, it) => s + (Number(it.pemasukan) || 0), 0);
    const pengeluaran = items.reduce((s, it) => s + (Number(it.pengeluaran) || 0), 0);

    // Saldo akhir accumulates month-by-month
    cumulativeBalance = cumulativeBalance + pemasukan - pengeluaran;

    const realOpsIds = opsList.filter(o => o.id !== 'all').map(o => o.id);
    const monthLocks = lockedKasMonths.filter(l => l.tahun === selectedYear && l.bulan === mNum);
    const isLockedSingle =
      activeOPS.id !== 'all'
        ? monthLocks.some(l => l.opsId === activeOPS.id)
        : realOpsIds.length > 0 && realOpsIds.every(oId => monthLocks.some(l => l.opsId === oId));
    const isPartiallyLocked =
      activeOPS.id === 'all' && !isLockedSingle && monthLocks.length > 0;

    return {
      monthNum: mNum,
      monthLabel: label,
      monthName: MONTH_NAMES_ID[idx],
      pemasukan,
      pengeluaran,
      saldoAkhir: cumulativeBalance,
      netBulanIni: pemasukan - pengeluaran,
      transaksiCount: items.length,
      isLocked: isLockedSingle,
      isPartiallyLocked,
      lockedOpsCount: monthLocks.length,
      totalRealOpsCount: realOpsIds.length,
    };
  });

  const lockedMonthsCountInYear = annualReportRows.filter(r => r.isLocked).length;

  const totalYearPemasukan = annualReportRows.reduce((s, r) => s + r.pemasukan, 0);
  const totalYearPengeluaran = annualReportRows.reduce((s, r) => s + r.pengeluaran, 0);
  const finalYearSaldo = annualReportRows[11]?.saldoAkhir || 0;

  // Breakdown per Category according to User's Specification (image_515836fb.png)
  const kategoriPengeluaranList = [
    'Gaji Petugas OPS',
    'BBM & Transport',
    'Air dan Listrik',
    'Perawatan Alat',
    'ATK & Operasional Kantor',
    'Lain-lain',
    'Pembelian Peralatan',
  ];

  const kategoriPemasukanList = [
    'Iuran Warga',
    'Penjualan Produk',
    'Hibah',
    'Lain-lain',
  ];

  const pengeluaranPerKategori = kategoriPengeluaranList.map(nama => {
    const total = filteredKas
      .filter(k => k.pengeluaran > 0 && k.kategori === nama)
      .reduce((s, it) => s + (it.pengeluaran || 0), 0);
    return { nama, total };
  });
  const totalRekapPengeluaran = pengeluaranPerKategori.reduce((s, it) => s + it.total, 0);

  const pemasukanPerKategori = kategoriPemasukanList.map(nama => {
    const total = filteredKas
      .filter(k => k.pemasukan > 0 && k.kategori === nama)
      .reduce((s, it) => s + (it.pemasukan || 0), 0);
    return { nama, total };
  });
  const totalRekapPemasukan = pemasukanPerKategori.reduce((s, it) => s + it.total, 0);

  // Export CSV
  const handleExportCSV = () => {
    if (activeSubTab === 'bukuKas') {
      const headers = [
        'Tanggal',
        'No Bukti',
        'Kategori',
        'Uraian',
        'Jenis Kas (Tunai/Bank)',
        'Pemasukan',
        'Pengeluaran',
        'Saldo',
      ];
      const rows = filteredKas.map(k => [
        k.tanggal,
        k.noBukti,
        k.kategori,
        k.uraian,
        k.jenisKas,
        k.pemasukan,
        k.pengeluaran,
        k.saldo || 0,
      ]);
      downloadCSV(`Buku_Kas_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    } else if (activeSubTab === 'laporanBulanan') {
      const headers = ['Bulan', 'Total Pemasukan', 'Total Pengeluaran', 'Saldo Akhir'];
      const rows = annualReportRows.map(r => [
        r.monthLabel,
        r.pemasukan,
        r.pengeluaran,
        r.saldoAkhir,
      ]);
      downloadCSV(`Laporan_Keuangan_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    } else {
      const headers = ['Tipe', 'Nama Kategori', 'Total Nominal (Rp)'];
      const rows = [
        ...pengeluaranPerKategori.map(p => ['Pengeluaran', p.nama, p.total]),
        ['Pengeluaran', 'TOTAL PENGELUARAN', totalRekapPengeluaran],
        ...pemasukanPerKategori.map(p => ['Pemasukan', p.nama, p.total]),
        ['Pemasukan', 'TOTAL PEMASUKAN', totalRekapPemasukan],
      ];
      downloadCSV(`Rekap_Kategori_Kas_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    }
  };

  // Filter kas berdasarkan periode export PDF (tetap mengikuti filter OPS, Kategori, & Pencarian)
  const getExportKasForPeriod = (period: ExportPDFPeriod) =>
    scopedKasWithSaldo.filter(item => {
      if (!isDateInExportPeriod(item.tanggal, period)) return false;
      const matchesKat = filterKategori === 'all' || item.kategori === filterKategori;
      const matchesSearch =
        item.uraian.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.noBukti.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.kategori.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesKat && matchesSearch;
    });

  // Buka modal pilih periode mulai bulan - sampai bulan sebelum Export PDF
  const handleExportPDF = () => {
    setIsExportPDFModalOpen(true);
  };

  // Eksekusi Export PDF sesuai periode bulan terpilih
  const executeExportPDF = (period: ExportPDFPeriod) => {
    const periodLabel = period.periodLabel;
    const exportKas = getExportKasForPeriod(period);

    // Ambil saldo akhir transaksi terakhir sebelum bulan awal periode langsung dari scopedKasWithSaldo
    // sehingga 100% identik dengan kolom Saldo pada tabel Buku Kas di layar
    const prevKasItems = scopedKasWithSaldo.filter(item =>
      isDateBeforeExportPeriod(item.tanggal, period)
    );
    const saldoSebelumnya =
      prevKasItems.length > 0 ? prevKasItems[prevKasItems.length - 1].saldo || 0 : 0;
    const isPartialOrCarryOver =
      period.startMonth > 1 || period.endMonth < 12 || prevKasItems.length > 0;
    const prevMonthLabel =
      period.startMonth > 1
        ? `${MONTH_NAMES_ID[period.startMonth - 2]} ${period.year}`
        : `Desember ${period.year - 1}`;

    if (activeSubTab === 'bukuKas') {
      const totalMasuk = exportKas.reduce((s, k) => s + (Number(k.pemasukan) || 0), 0);
      const totalKeluar = exportKas.reduce((s, k) => s + (Number(k.pengeluaran) || 0), 0);
      const saldoAkhirKas = saldoSebelumnya + totalMasuk - totalKeluar;

      let runningSaldo = saldoSebelumnya;
      const headers = [
        'No',
        'Tanggal',
        'No Bukti',
        'Kategori',
        'Uraian Transaksi',
        'Jenis Kas',
        'Pemasukan (Rp)',
        'Pengeluaran (Rp)',
        'Saldo (Rp)',
      ];
      const openingRow: (string | number)[][] = isPartialOrCarryOver
        ? [
            [
              '-',
              '-',
              '-',
              'Saldo Awal',
              `Saldo Akhir Bulan Sebelumnya (${prevMonthLabel})`,
              '-',
              '-',
              '-',
              formatRupiah(saldoSebelumnya, false),
            ],
          ]
        : [];
      const rows: (string | number)[][] = [
        ...openingRow,
        ...exportKas.map((k, idx) => {
          runningSaldo += (Number(k.pemasukan) || 0) - (Number(k.pengeluaran) || 0);
          return [
            idx + 1,
            k.tanggal,
            k.noBukti,
            k.kategori,
            k.uraian,
            k.jenisKas,
            Number(k.pemasukan) > 0 ? formatRupiah(Number(k.pemasukan), false) : '-',
            Number(k.pengeluaran) > 0 ? formatRupiah(Number(k.pengeluaran), false) : '-',
            formatRupiah(runningSaldo, false),
          ];
        }),
      ];
      const footRows = [
        [
          '',
          '',
          '',
          '',
          'TOTAL ARUS KAS',
          '-',
          formatRupiah(totalMasuk, false),
          formatRupiah(totalKeluar, false),
          formatRupiah(saldoAkhirKas, false),
        ],
      ];

      downloadPDF({
        filename: `Buku_Kas_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `BUKU KAS & ARUS KEUANGAN OPERASIONAL`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${periodLabel}`,
        opsName: activeOPS.nama,
        orientation: 'landscape',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: isPartialOrCarryOver
          ? [
              { label: `Saldo Awal (${prevMonthLabel})`, value: formatRupiah(saldoSebelumnya, false) },
              { label: 'Total Pemasukan', value: formatRupiah(totalMasuk, false) },
              { label: 'Total Pengeluaran', value: formatRupiah(totalKeluar, false) },
              { label: 'Saldo Akhir Periode', value: formatRupiah(saldoAkhirKas, false) },
            ]
          : [
              { label: 'Total Transaksi', value: `${exportKas.length} Transaksi` },
              { label: 'Total Pemasukan', value: formatRupiah(totalMasuk, false) },
              { label: 'Total Pengeluaran', value: formatRupiah(totalKeluar, false) },
              { label: 'Surplus / Saldo Bersih', value: formatRupiah(saldoAkhirKas, false) },
            ],
        headers,
        rows,
        footRows,
      });
    } else if (activeSubTab === 'laporanBulanan') {
      let runningYearSaldo = scopedKasWithSaldo
        .filter(k => {
          const parsed = parseYearMonthFromDate(k.tanggal);
          return !parsed || parsed.year < period.year;
        })
        .reduce((s, k) => s + (Number(k.pemasukan) || 0) - (Number(k.pengeluaran) || 0), 0);
      const allMonthsForYear = Array.from({ length: 12 }, (_, idx) => {
        const mNum = idx + 1;
        const items = scopedKasWithSaldo.filter(k => {
          const parsed = parseYearMonthFromDate(k.tanggal);
          return parsed !== null && parsed.year === period.year && parsed.month === mNum;
        });
        const pemasukan = items.reduce((s, it) => s + (Number(it.pemasukan) || 0), 0);
        const pengeluaran = items.reduce((s, it) => s + (Number(it.pengeluaran) || 0), 0);
        runningYearSaldo += pemasukan - pengeluaran;
        return {
          monthNum: mNum,
          monthName: MONTH_NAMES_ID[idx],
          transaksiCount: items.length,
          pemasukan,
          pengeluaran,
          netBulanIni: pemasukan - pengeluaran,
          saldoAkhir: runningYearSaldo,
        };
      });
      const rangeRows = allMonthsForYear.filter(
        r => r.monthNum >= period.startMonth && r.monthNum <= period.endMonth
      );
      const totalPeriodMasuk = rangeRows.reduce((s, r) => s + r.pemasukan, 0);
      const totalPeriodKeluar = rangeRows.reduce((s, r) => s + r.pengeluaran, 0);
      const saldoAkhirPeriod =
        rangeRows.length > 0 ? rangeRows[rangeRows.length - 1].saldoAkhir : saldoSebelumnya;

      const headers = [
        'No',
        'Bulan / Periode',
        'Frekuensi Transaksi',
        'Total Pemasukan (Rp)',
        'Total Pengeluaran (Rp)',
        'Selisih Bulanan (Rp)',
        'Saldo Akumulasi (Rp)',
      ];
      const openingBulananRow: (string | number)[][] = isPartialOrCarryOver
        ? [
            [
              '-',
              `Saldo Akhir Bulan Sebelumnya (${prevMonthLabel})`,
              '-',
              '-',
              '-',
              '-',
              formatRupiah(saldoSebelumnya, false),
            ],
          ]
        : [];
      const rows: (string | number)[][] = [
        ...openingBulananRow,
        ...rangeRows.map((r, idx) => [
          idx + 1,
          `${r.monthName} ${period.year}`,
          `${r.transaksiCount} Trx`,
          formatRupiah(r.pemasukan, false),
          formatRupiah(r.pengeluaran, false),
          formatRupiah(r.netBulanIni, false),
          formatRupiah(r.saldoAkhir, false),
        ]),
      ];
      const footRows = [
        [
          '',
          'TOTAL PERIODE',
          `${rangeRows.reduce((s, r) => s + r.transaksiCount, 0)} Trx`,
          formatRupiah(totalPeriodMasuk, false),
          formatRupiah(totalPeriodKeluar, false),
          formatRupiah(totalPeriodMasuk - totalPeriodKeluar, false),
          formatRupiah(saldoAkhirPeriod, false),
        ],
      ];

      downloadPDF({
        filename: `Laporan_Keuangan_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `LAPORAN KEUANGAN BULANAN (${periodLabel.toUpperCase()})`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${periodLabel}`,
        opsName: activeOPS.nama,
        orientation: 'landscape',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: isPartialOrCarryOver
          ? [
              { label: `Saldo Awal (${prevMonthLabel})`, value: formatRupiah(saldoSebelumnya, false) },
              { label: 'Total Pemasukan Periode', value: formatRupiah(totalPeriodMasuk, false) },
              { label: 'Total Pengeluaran Periode', value: formatRupiah(totalPeriodKeluar, false) },
              { label: 'Saldo Akumulasi Akhir', value: formatRupiah(saldoAkhirPeriod, false) },
            ]
          : [
              { label: 'Total Pemasukan Periode', value: formatRupiah(totalPeriodMasuk, false) },
              { label: 'Total Pengeluaran Periode', value: formatRupiah(totalPeriodKeluar, false) },
              { label: 'Saldo Akumulasi Akhir', value: formatRupiah(saldoAkhirPeriod, false) },
            ],
        headers,
        rows,
        footRows,
      });
    } else {
      const expPemasukanPerKat = kategoriPemasukanList.map(nama => ({
        nama,
        total: exportKas
          .filter(k => k.pemasukan > 0 && k.kategori === nama)
          .reduce((s, it) => s + (it.pemasukan || 0), 0),
      }));
      const expPengeluaranPerKat = kategoriPengeluaranList.map(nama => ({
        nama,
        total: exportKas
          .filter(k => k.pengeluaran > 0 && k.kategori === nama)
          .reduce((s, it) => s + (it.pengeluaran || 0), 0),
      }));
      const expTotalMasuk = expPemasukanPerKat.reduce((s, it) => s + it.total, 0);
      const expTotalKeluar = expPengeluaranPerKat.reduce((s, it) => s + it.total, 0);

      const headers = ['No', 'Tipe Kas', 'Nama Kategori', 'Total Nominal (Rp)'];
      const rows = [
        ...expPemasukanPerKat.map((p, idx) => [
          idx + 1,
          'Pemasukan',
          p.nama,
          formatRupiah(p.total, false),
        ]),
        ...expPengeluaranPerKat.map((p, idx) => [
          expPemasukanPerKat.length + idx + 1,
          'Pengeluaran',
          p.nama,
          formatRupiah(p.total, false),
        ]),
      ];
      const footRows = [
        ['', 'PEMASUKAN', 'TOTAL PEMASUKAN', formatRupiah(expTotalMasuk, false)],
        ['', 'PENGELUARAN', 'TOTAL PENGELUARAN', formatRupiah(expTotalKeluar, false)],
        [
          '',
          'SALDO BERSIH',
          'SURPLUS / DEFISIT',
          formatRupiah(expTotalMasuk - expTotalKeluar, false),
        ],
      ];

      downloadPDF({
        filename: `Rekap_Kategori_Kas_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `REKAPITULASI KATEGORI PEMASUKAN & PENGELUARAN KAS`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${periodLabel}`,
        opsName: activeOPS.nama,
        orientation: 'portrait',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Total Pemasukan', value: formatRupiah(expTotalMasuk, false) },
          { label: 'Total Pengeluaran', value: formatRupiah(expTotalKeluar, false) },
          {
            label: 'Saldo Bersih',
            value: formatRupiah(expTotalMasuk - expTotalKeluar, false),
          },
        ],
        headers,
        rows,
        footRows,
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Tab Controls */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        {/* Subtabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveSubTab('bukuKas')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'bukuKas'
                ? 'bg-white text-emerald-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Pencatatan Arus Kas</span>
          </button>
          <button
            onClick={() => setActiveSubTab('laporanBulanan')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'laporanBulanan'
                ? 'bg-white text-emerald-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Laporan Tahunan ({selectedYear})</span>
          </button>
          <button
            onClick={() => setActiveSubTab('rekapKategori')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'rekapKategori'
                ? 'bg-white text-emerald-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Rekap Kategori Kas</span>
          </button>
          <button
            onClick={() => setActiveSubTab('grafikKomparasi')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeSubTab === 'grafikKomparasi'
                ? 'bg-white text-emerald-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">Grafik Iuran vs Biaya</span>
          </button>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* OPS filter when in Semua OPS mode */}
          {activeOPS.id === 'all' && (
            <select
              value={filterOPS}
              onChange={e => setFilterOPS(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-emerald-50 text-emerald-900"
            >
              <option value="all">Semua Asal OPS</option>
              {opsList.filter(o => o.id !== 'all').length > 0 ? (
                opsList
                  .filter(o => o.id !== 'all')
                  .map(ops => (
                    <option key={ops.id} value={ops.id}>
                      {ops.nama} ({ops.kode})
                    </option>
                  ))
              ) : (
                <>
                  <option value="ops-tanah-rata">OPS Tanah Rata (OPS-TR)</option>
                  <option value="ops-mekar-asri">OPS Mekar Asri (OPS-MA)</option>
                </>
              )}
            </select>
          )}

          {/* Year filter */}
          <select
            value={filterYear}
            onChange={e => setFilterYear(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white text-slate-800"
          >
            <option value="all">Semua Tahun (Termasuk 2025 &amp; Sebelumnya)</option>
            {availableYears.map(yr => (
              <option key={yr} value={yr}>
                Tahun {yr}
              </option>
            ))}
          </select>

          {/* Month filter */}
          <select
            value={filterMonth}
            onChange={e => setFilterMonth(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
          >
            <option value="all">Semua Bulan</option>
            {MONTH_NAMES_ID.map((name, idx) => (
              <option key={idx + 1} value={String(idx + 1).padStart(2, '0')}>
                {name}
              </option>
            ))}
          </select>

          {activeSubTab === 'bukuKas' && (
            <>
              {/* Category filter with exact groups */}
              <select
                value={filterKategori}
                onChange={e => setFilterKategori(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
              >
                <option value="all">Semua Kategori</option>
                <optgroup label="── Kategori Pemasukan ──">
                  <option value="Iuran Warga">Iuran Warga</option>
                  <option value="Penjualan Produk">Penjualan Produk</option>
                  <option value="Hibah">Hibah</option>
                  <option value="Lain-lain">Lain-lain</option>
                </optgroup>
                <optgroup label="── Kategori Pengeluaran ──">
                  <option value="Gaji Petugas OPS">Gaji Petugas OPS</option>
                  <option value="BBM & Transport">BBM &amp; Transport</option>
                  <option value="Air dan Listrik">Air dan Listrik</option>
                  <option value="Perawatan Alat">Perawatan Alat</option>
                  <option value="ATK & Operasional Kantor">ATK &amp; Operasional Kantor</option>
                  <option value="Pembelian Peralatan">Pembelian Peralatan</option>
                  <option value="Lain-lain">Lain-lain</option>
                </optgroup>
              </select>

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari uraian, no bukti..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 w-44"
                />
              </div>
            </>
          )}

          <button
            onClick={handleExportCSV}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            title="Download CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            className="px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            title="Download laporan dalam format Excel (.xlsx) atau PDF"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel / PDF</span>
          </button>

          {onOpenImportExcel && (
            <button
              type="button"
              onClick={onOpenImportExcel}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center gap-1.5 shadow-2xs"
              title="Import data transaksi kas / keuangan dari file Excel (.xlsx, .xls) atau CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Import Excel</span>
            </button>
          )}

          {onSyncMonthlyRekap && (
            <button
              type="button"
              onClick={onSyncMonthlyRekap}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Perbarui rekapitulasi iuran menjadi 1 baris per bulan pada tanggal akhir bulan"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Rekap Iuran Bulanan</span>
            </button>
          )}

          <button
            onClick={onOpenAddKas}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Kas</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: BUKU KAS UMUM / PENCATATAN ARUS KAS (MATCHING IMAGE 6) */}
      {activeSubTab === 'bukuKas' && (
        <div className="space-y-3">
          {/* Floating Multi-select Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 shadow-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                <span className="text-xs font-bold text-emerald-950">
                  {selectedIds.length} transaksi kas dipilih
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
                >
                  Batal Pilihan
                </button>
                <button
                  type="button"
                  onClick={() => setIsBatchDeleteConfirmOpen(true)}
                  className="px-3.5 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih ({selectedIds.length})</span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3 bg-emerald-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-xs uppercase tracking-wider">
                  Pencatatan Arus Kas {activeOPS.nama.toUpperCase()}
                </h3>
                <p className="text-[11px] text-emerald-200">
                  Penerimaan Iuran, Penjualan Sampah Daur Ulang, BBM Armada, &amp; Biaya Operasional Lingkungan
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-emerald-200">Saldo Akhir:</span>
                <div className="text-sm font-bold font-mono text-emerald-300 tabular-nums">
                  {formatRupiah(finalYearSaldo, true)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-emerald-800 text-white uppercase text-[11px] font-bold">
                  <tr>
                    <th className="px-3 py-3 w-10 text-center border-r border-emerald-700">
                      <button
                        type="button"
                        onClick={handleToggleSelectAll}
                        className="p-1 hover:bg-emerald-700 rounded-sm cursor-pointer transition-colors"
                        title={isAllSelected ? 'Batalkan Semua' : 'Pilih Semua'}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-300" />
                        ) : (
                          <Square className="w-4 h-4 text-emerald-300/70" />
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3 border-r border-emerald-700 min-w-[130px]">Tanggal</th>
                    {activeOPS.id === 'all' && (
                      <th className="px-3 py-3 border-r border-emerald-700 text-center min-w-[85px]">Asal OPS</th>
                    )}
                    <th className="px-3 py-3 text-center border-r border-emerald-700 w-24">No Bukti</th>
                    <th className="px-4 py-3 border-r border-emerald-700 min-w-[150px]">Kategori</th>
                    <th className="px-4 py-3 border-r border-emerald-700 min-w-[200px]">Uraian</th>
                    <th className="px-3 py-3 text-center border-r border-emerald-700 min-w-[120px]">
                      Jenis Kas (Tunai/Bank)
                    </th>
                    <th className="px-4 py-3 text-right border-r border-emerald-700 min-w-[130px]">
                      Pemasukan
                    </th>
                    <th className="px-4 py-3 text-right border-r border-emerald-700 min-w-[130px]">
                      Pengeluaran
                    </th>
                    <th className="px-4 py-3 text-right border-r border-emerald-700 min-w-[140px]">
                      Saldo
                    </th>
                    <th className="px-3 py-3 text-center w-16">Aksi</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 font-mono">
                  {filteredKas.length === 0 ? (
                    <tr>
                      <td colSpan={activeOPS.id === 'all' ? 11 : 10} className="px-4 py-8 text-center text-slate-400 font-sans">
                        Belum ada transaksi kas untuk kriteria yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    paginatedKas.map(item => {
                      const isNeg = (item.saldo || 0) < 0;
                      const isSelected = selectedIds.includes(item.id);
                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors group ${
                            isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={() => handleToggleSelectRow(item.id)}
                              className="p-1 hover:bg-slate-200 rounded-sm cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-emerald-700" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-2 font-sans font-medium text-slate-900 border-r border-slate-200 whitespace-nowrap">
                            {item.tanggal}
                          </td>
                        {activeOPS.id === 'all' && (
                          <td className="px-2.5 py-2 text-center border-r border-slate-200 font-sans whitespace-nowrap">
                            <span
                              className="inline-block px-2 py-0.5 rounded-xs bg-emerald-100 text-emerald-800 font-semibold text-[11px] whitespace-nowrap"
                              title={opsList.find(o => o.id === item.opsId)?.kode || item.opsId}
                            >
                              {opsList.find(o => o.id === item.opsId)?.nama ||
                                (item.opsId === 'ops-tanah-rata'
                                  ? 'OPS Tanah Rata'
                                  : item.opsId === 'ops-mekar-asri'
                                  ? 'OPS Mekar Asri'
                                  : item.opsId === 'ops-pulau-rhun'
                                  ? 'OPS Pulau Rhun'
                                  : item.opsId === 'ops-ouw'
                                  ? 'OPS Negeri Ouw'
                                  : item.opsId === 'ops-mahu'
                                  ? 'OPS Negeri Mahu'
                                  : 'OPS Terdaftar')}
                            </span>
                          </td>
                        )}
                        <td className="px-3 py-2 text-center text-slate-600 border-r border-slate-200">
                          {item.noBukti}
                        </td>
                        <td className="px-4 py-2 text-slate-800 border-r border-slate-200 font-sans font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{item.kategori}</span>
                            {item.id.startsWith('kas-tunggakan-') && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 border border-amber-200">
                                Tunggakan
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-slate-700 border-r border-slate-200 font-sans">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{item.uraian}</span>
                            {item.id.startsWith('kas-rekap-') &&
                              lockedKasMonths.some(
                                l =>
                                  item.id ===
                                  `kas-rekap-${l.opsId}-${l.tahun}-${String(l.bulan).padStart(2, '0')}`
                              ) && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-100 text-slate-700 border border-slate-300"
                                  title="Bulan ini sudah Tutup Buku (Terkunci) sehingga rekap iurannya tidak berubah"
                                >
                                  <Lock className="w-2.5 h-2.5 text-amber-600" />
                                  Tutup Buku
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center text-slate-600 border-r border-slate-200 capitalize font-sans">
                          {item.jenisKas}
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-700 font-semibold border-r border-slate-200 tabular-nums">
                          {item.pemasukan > 0 ? formatRupiah(item.pemasukan, true) : ''}
                        </td>
                        <td className="px-4 py-2 text-right text-rose-700 font-semibold border-r border-slate-200 tabular-nums">
                          {item.pengeluaran > 0 ? formatRupiah(item.pengeluaran, true) : ''}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-bold border-r border-slate-200 tabular-nums ${
                            isNeg ? 'text-rose-600 bg-rose-50/50' : 'text-slate-900'
                          }`}
                        >
                          {formatRupiah(item.saldo || 0, true)}
                        </td>
                        <td className="px-2 py-2 text-center font-sans">
                          <div className="flex items-center justify-center gap-1 opacity-70 group-hover:opacity-100">
                            <button
                              onClick={() => onOpenEditKas(item)}
                              className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-xs"
                              title="Edit Transaksi"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xs cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Pagination for Buku Kas */}
            <Pagination
              currentPage={currentPage}
              totalItems={filteredKas.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[10, 20, 25, 50, 100]}
              itemLabel="transaksi kas"
            />
          </div>
        </div>
      </div>
    )}

      {/* VIEW 2: LAPORAN KEUANGAN TAHUNAN BULAN PER BULAN (MATCHING IMAGE 7) */}
      {activeSubTab === 'laporanBulanan' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden max-w-5xl mx-auto">
          <div className="p-6 bg-emerald-950 text-white text-center border-b border-emerald-800">
            <h2 className="text-base font-extrabold tracking-wider uppercase">
              Laporan Keuangan {activeOPS.nama.toUpperCase()}
            </h2>
            <h3 className="text-sm font-semibold text-emerald-300 mt-1">
              TAHUN {selectedYear}
            </h3>
          </div>

          {/* Kontrol Tutup Buku / Kunci Bulan Kas */}
          {onLockKasMonth && (
            <div className="px-5 py-3.5 bg-amber-50/90 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold flex items-center gap-2 flex-wrap">
                    <span>Tutup Buku / Kunci Rekap Iuran Bulanan ({selectedYear})</span>
                    <span className="px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[10px] font-mono">
                      {lockedMonthsCountInYear} / 12 Bulan Terkunci
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                    Bulan yang sudah dikunci nominal rekap iuran kasnya <strong>tidak akan berubah</strong> meski ada pelunasan iuran bulan lalu. Pembayaran susulan otomatis dicatat pada bulan tanggal bayar sebagai <strong>Penerimaan Tunggakan</strong>.
                  </p>
                </div>
              </div>
              {onLockPastKasMonths && (
                <button
                  type="button"
                  onClick={() => onLockPastKasMonths(selectedYear)}
                  className="px-3.5 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg shadow-xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Kunci seluruh bulan sebelum bulan berjalan saat ini"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Kunci Bulan Yang Sudah Lewat</span>
                </button>
              )}
            </div>
          )}

          <div className="overflow-x-auto p-4">
            <table className="w-full text-xs text-left border-collapse border border-slate-200">
              <thead className="bg-emerald-800 text-white font-bold text-center">
                <tr>
                  <th className="px-5 py-3 border border-emerald-700 text-left">Bulan</th>
                  <th className="px-5 py-3 border border-emerald-700 text-right">Total Pemasukan</th>
                  <th className="px-5 py-3 border border-emerald-700 text-right">Total Pengeluaran</th>
                  <th className="px-5 py-3 border border-emerald-700 text-right">Saldo Akhir</th>
                  {onLockKasMonth && (
                    <th className="px-4 py-3 border border-emerald-700 text-center w-48">Status Tutup Buku</th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 font-mono">
                {annualReportRows.map(row => {
                  const isNeg = row.saldoAkhir < 0;
                  return (
                    <tr key={row.monthLabel} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-2.5 font-sans font-medium text-slate-800 border-r border-slate-200">
                        <div className="flex items-center gap-2">
                          <span>{row.monthLabel}</span>
                          {row.isLocked && (
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right text-emerald-800 border-r border-slate-200 tabular-nums">
                        {formatRupiah(row.pemasukan, true)}
                      </td>
                      <td className="px-5 py-2.5 text-right text-rose-800 border-r border-slate-200 tabular-nums">
                        {formatRupiah(row.pengeluaran, true)}
                      </td>
                      <td
                        className={`px-5 py-2.5 text-right font-bold border-r border-slate-200 tabular-nums ${
                          isNeg ? 'text-rose-600 bg-rose-50/50' : 'text-slate-900'
                        }`}
                      >
                        {formatRupiah(row.saldoAkhir, true)}
                      </td>
                      {onLockKasMonth && (
                        <td className="px-4 py-2 text-center font-sans">
                          <div className="flex items-center justify-center gap-1.5">
                            {row.isLocked ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px] border border-amber-300">
                                  <Lock className="w-2.5 h-2.5" />
                                  Terkunci
                                </span>
                                {canUnlockKas && onUnlockKasMonth && (
                                  <button
                                    type="button"
                                    onClick={() => setMonthToUnlock(row.monthNum)}
                                    className="px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 border border-slate-300 rounded transition-colors cursor-pointer flex items-center gap-1"
                                    title="Buka kunci Tutup Buku bulan ini"
                                  >
                                    <Unlock className="w-2.5 h-2.5" />
                                    Buka
                                  </button>
                                )}
                              </>
                            ) : row.isPartiallyLocked ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold text-[10px] border border-amber-200">
                                  {row.lockedOpsCount}/{row.totalRealOpsCount} OPS
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onLockKasMonth(row.monthNum, selectedYear)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded transition-colors cursor-pointer"
                                >
                                  Kunci Semua
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onLockKasMonth(row.monthNum, selectedYear)}
                                className="px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:text-amber-950 bg-emerald-50 hover:bg-amber-100 border border-emerald-300 hover:border-amber-300 rounded transition-colors cursor-pointer inline-flex items-center gap-1"
                                title={`Kunci rekap kas ${row.monthName} ${selectedYear}`}
                              >
                                <Lock className="w-3 h-3" />
                                Tutup Buku
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>

              <tfoot className="bg-slate-100 font-mono font-black text-slate-900 border-t-2 border-slate-400">
                <tr>
                  <td className="px-5 py-3 font-sans">TOTAL TAHUNAN</td>
                  <td className="px-5 py-3 text-right text-emerald-900 tabular-nums">
                    {formatRupiah(totalYearPemasukan, true)}
                  </td>
                  <td className="px-5 py-3 text-right text-rose-900 tabular-nums">
                    {formatRupiah(totalYearPengeluaran, true)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right text-base tabular-nums ${
                      finalYearSaldo < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatRupiah(finalYearSaldo, true)}
                  </td>
                  {onLockKasMonth && (
                    <td className="px-4 py-3 text-center font-sans text-[11px] font-bold text-slate-600">
                      {lockedMonthsCountInYear}/12 Terkunci
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
            <span>
              Keterangan: Saldo akhir terakumulasi dari bulan ke bulan (running net balance).
            </span>
            <span className="font-semibold text-slate-700">
              Bendahara: {activeOPS.bendahara || 'Petugas Keuangan OPS'}
            </span>
          </div>
        </div>
      )}

      {/* VIEW 3: REKAPITULASI KATEGORI KAS (EXACT REPLICA OF USER'S SPREADSHEET) */}
      {activeSubTab === 'rekapKategori' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl mx-auto">
          {/* Card 1: Pengeluaran per Kategori */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  REKAP KAS KELUAR
                </span>
                <h3 className="font-extrabold text-sm uppercase">Nama Kategori Pengeluaran</h3>
              </div>
              <span className="text-xs font-mono font-bold text-rose-300">
                {formatRupiah(totalRekapPengeluaran, true)}
              </span>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-emerald-900 text-white font-bold uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5 border-r border-emerald-800">Nama Kategori</th>
                  <th className="px-4 py-2.5 text-right">Total Pengeluaran (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {pengeluaranPerKategori.map(item => (
                  <tr key={item.nama} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-slate-900 border-r border-slate-100">
                      {item.nama}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-700 tabular-nums">
                      {item.total > 0 ? formatRupiah(item.total, true) : 'Rp 0,00'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                <tr>
                  <td className="px-4 py-3 uppercase tracking-wider text-slate-900 border-r border-slate-200">
                    Total
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-rose-800 text-sm tabular-nums">
                    {formatRupiah(totalRekapPengeluaran, true)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Card 2: Pemasukan per Kategori */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  REKAP KAS MASUK
                </span>
                <h3 className="font-extrabold text-sm uppercase">Nama Kategori Pemasukan</h3>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-300">
                {formatRupiah(totalRekapPemasukan, true)}
              </span>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-emerald-900 text-white font-bold uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5 border-r border-emerald-800">Nama Kategori</th>
                  <th className="px-4 py-2.5 text-right">Total Pemasukan (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {pemasukanPerKategori.map(item => (
                  <tr key={item.nama} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-slate-900 border-r border-slate-100">
                      {item.nama}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                      {item.total > 0 ? formatRupiah(item.total, true) : 'Rp 0,00'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                <tr>
                  <td className="px-4 py-3 uppercase tracking-wider text-slate-900 border-r border-slate-200">
                    Total
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-emerald-800 text-sm tabular-nums">
                    {formatRupiah(totalRekapPemasukan, true)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 4: GRAFIK KOMPARASI POTENSI IURAN VS REALISASI IURAN VS PENGELUARAN */}
      {activeSubTab === 'grafikKomparasi' && (
        <GrafikIuranVsPengeluaran
          activeOPS={activeOPS}
          pelangganList={pelangganList}
          pembayaranList={pembayaranList}
          kasList={kasList}
          selectedYear={selectedYear}
        />
      )}

      <ModalConfirm
        isOpen={!!itemToDelete}
        title="Hapus Catatan Kas"
        message={`Hapus transaksi kas tanggal "${itemToDelete?.tanggal || ''}" [${itemToDelete?.noBukti || '-'}] "${itemToDelete?.uraian || ''}"? Tindakan ini tidak dapat dibatalkan.`}
        confirmText="Ya, Hapus"
        cancelText="Batal"
        variant="danger"
        onConfirm={() => {
          if (itemToDelete) {
            onDeleteKas(itemToDelete.id);
            setSelectedIds(prev => prev.filter(id => id !== itemToDelete.id));
            setItemToDelete(null);
          }
        }}
        onClose={() => setItemToDelete(null)}
      />

      <ModalConfirm
        isOpen={isBatchDeleteConfirmOpen}
        title="Hapus Banyak Catatan Kas Sekaligus"
        message={
          <div>
            <p className="text-sm text-slate-600">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-bold">{selectedIds.length}</strong> transaksi kas yang dipilih?
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Tindakan ini akan memperbarui saldo buku kas umum dan menyinkronkan data ke Cloud Firestore.
            </p>
          </div>
        }
        confirmText={`Ya, Hapus ${selectedIds.length} Transaksi`}
        cancelText="Batal"
        variant="danger"
        onConfirm={handleConfirmBatchDelete}
        onCancel={() => setIsBatchDeleteConfirmOpen(false)}
      />

      <ModalConfirm
        isOpen={monthToUnlock !== null}
        title="Buka Kunci Tutup Buku Bulan Kas"
        message={
          monthToUnlock !== null ? (
            <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                Buka kunci Tutup Buku untuk bulan{' '}
                <strong>
                  {MONTH_NAMES_ID[monthToUnlock - 1]} {selectedYear}
                </strong>
                ?
              </p>
              <p className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-950">
                Rekap kas iuran bulan {MONTH_NAMES_ID[monthToUnlock - 1]} {selectedYear} akan dihitung ulang sesuai total Matriks Iuran saat ini, dan catatan <strong>Penerimaan Tunggakan</strong> pasca-kunci untuk bulan tersebut akan digabungkan kembali ke bulan asalnya.
              </p>
            </div>
          ) : null
        }
        confirmText="Ya, Buka Kunci"
        cancelText="Batal"
        variant="warning"
        onConfirm={() => {
          if (monthToUnlock !== null && onUnlockKasMonth) {
            onUnlockKasMonth(monthToUnlock, selectedYear);
          }
          setMonthToUnlock(null);
        }}
        onCancel={() => setMonthToUnlock(null)}
      />

      {/* Modal Pilih Periode Bulan untuk Export PDF */}
      <ModalExportPDFPeriode
        isOpen={isExportPDFModalOpen}
        onClose={() => setIsExportPDFModalOpen(false)}
        onConfirm={executeExportPDF}
        title={
          activeSubTab === 'bukuKas'
            ? 'Export PDF Buku Kas Umum'
            : activeSubTab === 'laporanBulanan'
            ? 'Export PDF Laporan Bulanan Keuangan'
            : 'Export PDF Rekap Kategori Kas'
        }
        subtitle={activeOPS.nama}
        defaultYear={filterYear === 'all' ? selectedYear : Number(filterYear) || selectedYear}
        availableYears={availableYears.map(y => Number(y))}
        defaultStartMonth={filterMonth === 'all' ? 1 : Number(filterMonth) || 1}
        defaultEndMonth={filterMonth === 'all' ? 12 : Number(filterMonth) || 12}
        getPreviewCount={period =>
          activeSubTab === 'laporanBulanan'
            ? {
                count: period.endMonth - period.startMonth + 1,
                unitLabel: 'bulan',
              }
            : {
                count: getExportKasForPeriod(period).length,
                unitLabel: 'transaksi',
              }
        }
      />
    </div>
  );
};
