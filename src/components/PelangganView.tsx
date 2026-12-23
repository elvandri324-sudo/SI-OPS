import React, { useState, useEffect, useMemo } from 'react';
import { Pelanggan, PembayaranIuran, OPSProfile, KunciBulanKas } from '../types/ops';
import {
  formatRupiah,
  formatNumberID,
  downloadCSV,
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  isPelangganTargetDiBulan,
  hitungBulanTargetPelangganSetahun,
  getTarifPelangganBulan,
  hitungTargetTagihanPelangganSetahun,
  syncMahuOpsIdsFromList,
  comparePelangganByRT,
} from '../utils/format';
import {
  downloadPDF,
  getPDFTableLayoutMetrics,
  measurePDFTextWidth,
} from '../utils/pdfExport';
import {
  Users,
  Search,
  Plus,
  Edit2,
  Trash2,
  Download,
  FileText,
  CreditCard,
  Filter,
  CheckCircle2,
  Calendar,
  AlertCircle,
  FileSpreadsheet,
  CheckSquare,
  Square,
  BarChart3,
  TrendingUp,
  RefreshCw,
  DollarSign,
  PieChart,
  Home,
  Lock,
} from 'lucide-react';
import { ModalConfirm } from './modals/ModalConfirm';
import {
  ModalExportPDFPeriode,
  ExportPDFPeriod,
} from './modals/ModalExportPDFPeriode';
import { GrafikRealisasiIuran } from './GrafikRealisasiIuran';
import { GrafikTrenPelanggan, OPS_LINE_COLORS } from './GrafikTrenPelanggan';
import { GrafikPenghuniRumah } from './GrafikPenghuniRumah';
import { Pagination } from './Pagination';

interface Props {
  activeOPS: OPSProfile;
  opsList?: OPSProfile[];
  pelangganList: Pelanggan[];
  pembayaranList: PembayaranIuran[];
  lockedKasMonths?: KunciBulanKas[];
  selectedYear: number;
  isReadOnly?: boolean;
  canDelete?: boolean;
  onOpenAddPelanggan: () => void;
  onOpenEditPelanggan: (pelanggan: Pelanggan) => void;
  onDeletePelanggan: (id: string) => void;
  onDeletePelangganBatch?: (ids: string[]) => void;
  onTogglePelangganStatus?: (pelanggan: Pelanggan) => void;
  onUpdatePelangganStatusBatch?: (ids: string[], newStatus: 'Aktif' | 'Berhenti') => void;
  onOpenAddIuranForCell: (pelanggan: Pelanggan, bulan: number) => void;
  onDeletePembayaranBatch?: (ids: string[]) => void;
  onOpenImportExcel?: (type: 'pelanggan' | 'pembayaran') => void;
  onSyncMonthlyRekap?: () => void;
  mode?: 'pelanggan' | 'iuran';
}

export const PelangganView: React.FC<Props> = ({
  mode = 'pelanggan',
  activeOPS,
  opsList = [],
  pelangganList,
  pembayaranList,
  lockedKasMonths = [],
  selectedYear,
  isReadOnly = false,
  canDelete = true,
  onOpenAddPelanggan,
  onOpenEditPelanggan,
  onDeletePelanggan,
  onDeletePelangganBatch,
  onTogglePelangganStatus,
  onUpdatePelangganStatusBatch,
  onOpenAddIuranForCell,
  onDeletePembayaranBatch,
  onOpenImportExcel,
  onSyncMonthlyRekap,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'daftar' | 'matriks' | 'realisasi' | 'tren' | 'penghuni'>(
    mode === 'iuran' ? 'matriks' : 'daftar'
  );

  // State untuk Mode Hapus Beberapa Iuran (Multi-select di Matriks)
  const [isDeleteIuranMode, setIsDeleteIuranMode] = useState<boolean>(false);
  const [selectedIuranKeys, setSelectedIuranKeys] = useState<Set<string>>(new Set());
  const [isConfirmDeleteIuranOpen, setIsConfirmDeleteIuranOpen] = useState<boolean>(false);

  // Sync activeSubTab when mode prop changes
  useEffect(() => {
    if (mode === 'iuran') {
      if (activeSubTab !== 'matriks' && activeSubTab !== 'realisasi') {
        setActiveSubTab('matriks');
      }
    } else {
      if (activeSubTab !== 'daftar' && activeSubTab !== 'penghuni' && activeSubTab !== 'tren') {
        setActiveSubTab('daftar');
      }
    }
  }, [mode]);

  const [matriksYear, setMatriksYear] = useState<number>(selectedYear);
  const [matriksMonthFilter, setMatriksMonthFilter] = useState<'all' | number>('all');
  const selectedMatriksMonth = matriksMonthFilter === 'all' ? 1 : matriksMonthFilter;

  // Sync matriksYear when top toolbar selectedYear changes
  useEffect(() => {
    setMatriksYear(selectedYear);
  }, [selectedYear]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterRT, setFilterRT] = useState<string>('all');
  const [filterZona, setFilterZona] = useState<string>('all');
  const [filterSektor, setFilterSektor] = useState<string>('all');
  const [filterUnit, setFilterUnit] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [pelangganToDelete, setPelangganToDelete] = useState<Pelanggan | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBatchDeleteConfirmOpen, setIsBatchDeleteConfirmOpen] = useState<boolean>(false);
  const [isExportPDFModalOpen, setIsExportPDFModalOpen] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Pagination states
  const [daftarPage, setDaftarPage] = useState<number>(1);
  const [daftarPageSize, setDaftarPageSize] = useState<number>(25);
  const [matriksPage, setMatriksPage] = useState<number>(1);
  const [matriksPageSize, setMatriksPageSize] = useState<number>(25);

  // Reset page number whenever search or filters change
  useEffect(() => {
    setDaftarPage(1);
    setMatriksPage(1);
  }, [searchQuery, filterRT, filterZona, filterSektor, filterUnit, filterStatus, activeOPS.id]);

  // Reset regional filters when switching active OPS
  useEffect(() => {
    setFilterRT('all');
    setFilterZona('all');
    setFilterSektor('all');
    setFilterUnit('all');
  }, [activeOPS.id]);

  // Deteksi khusus OPS Pulau Rhun, OPS Ouw & OPS Negeri Mahu
  const isOuwActive =
    activeOPS.id === 'ops-ouw' ||
    (activeOPS.nama || '').toLowerCase().includes('ouw') ||
    (activeOPS.kode || '').toUpperCase().includes('OUW');

  // Pastikan registry ID OPS Negeri Mahu selalu terisi sebelum perhitungan target bulan iuran
  syncMahuOpsIdsFromList(opsList);
  if (activeOPS && activeOPS.id !== 'all') {
    syncMahuOpsIdsFromList([activeOPS]);
  }

  const activeOpsIdLower = String(activeOPS?.id || '').toLowerCase();
  const isMahuActive =
    activeOPS.id === 'ops-mahu' ||
    activeOPS.id === 'ops-mh' ||
    activeOpsIdLower.includes('mahu') ||
    activeOpsIdLower.includes('mh') ||
    String(activeOPS.nama || '').toLowerCase().includes('mahu') ||
    String(activeOPS.kode || '').toUpperCase().includes('MH') ||
    String(activeOPS.wilayah || '').toLowerCase().includes('mahu');

  const isRhunActive =
    activeOPS.id === 'ops-pulau-rhun' ||
    (activeOPS.nama || '').toLowerCase().includes('rhun') ||
    (activeOPS.kode || '').toUpperCase().includes('PR');

  const isAllOPS = activeOPS.id === 'all';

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
    return found?.kode || 'OPS Terdaftar';
  };

  const getOpsBadgeCode = (opsId: string): string => {
    const found = opsMap.get(opsId);
    if (found?.kode) {
      return found.kode.replace(/^OPS[-\s]?/i, '').toUpperCase();
    }
    if (found?.nama) {
      const words = found.nama.replace(/^OPS\s+/i, '').trim().split(/\s+/);
      return words.map(w => w[0] || '').join('').toUpperCase().slice(0, 4) || 'OPS';
    }
    if (opsId === 'ops-tanah-rata') return 'TR';
    if (opsId === 'ops-mekar-asri') return 'MA';
    if (opsId === 'ops-pulau-rhun') return 'PR';
    if (opsId === 'ops-ouw') return 'OUW';
    if (opsId === 'ops-mahu' || opsId === 'ops-mh') return 'MH';
    return 'OPS';
  };

  // Zona: OPS Pulau Rhun (atau mode Semua OPS)
  // Sektor: OPS Negeri Ouw, OPS Negeri Mahu (atau mode Semua OPS)
  // Unit: Khusus OPS Negeri Ouw (atau mode Semua OPS)
  // RT: OPS Tanah Rata, OPS Pulau Rhun, OPS Negeri Mahu (OPS Ouw tidak menggunakan RT)
  const hasRhun = isRhunActive || isAllOPS;
  const hasSektor = isOuwActive || isMahuActive || isAllOPS;
  const hasUnit = isOuwActive || isAllOPS;

  // Status counts for real-time filter indicators
  const totalCount = pelangganList.length;
  const aktifCount = pelangganList.filter(p => p.status === 'Aktif').length;
  const berhentiCount = pelangganList.filter(p => p.status === 'Berhenti').length;

  const opsOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    opsList.forEach((o, idx) => {
      if (o && o.id) map.set(o.id, idx);
    });
    return map;
  }, [opsList]);

  // Filter options
  const uniqueRTs = Array.from(
    new Set(pelangganList.map(p => (p.rt !== undefined && p.rt !== null ? String(p.rt) : '')).filter(r => r && r !== '-'))
  ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  const uniqueZonas = Array.from(
    new Set(pelangganList.map(p => (p.zona !== undefined && p.zona !== null ? String(p.zona) : '')).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  const uniqueSektors = Array.from(
    new Set(pelangganList.map(p => (p.sektor !== undefined && p.sektor !== null ? String(p.sektor) : '')).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
  const uniqueUnits = Array.from(
    new Set(pelangganList.map(p => (p.unit !== undefined && p.unit !== null ? String(p.unit) : '')).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));

  // High-performance O(1) Map lookup for fee payments
  // Eliminates tens of millions of linear array scanning operations during matrix rendering
  const paymentMap = useMemo(() => {
    const map = new Map<string, PembayaranIuran>();
    for (let i = 0; i < pembayaranList.length; i++) {
      const b = pembayaranList[i];
      if (b) {
        map.set(`${b.pelangganId}_${Number(b.tahun)}_${Number(b.bulan)}`, b);
      }
    }
    return map;
  }, [pembayaranList]);

  // Filtered and RT-sorted customer list (memoized to avoid unneeded filtering on unrelated re-renders)
  const filteredPelanggan = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return pelangganList
      .filter(p => {
        if (!p) return false;
        const rtStr = p.rt !== undefined && p.rt !== null ? String(p.rt) : '';
        const zonaStr = p.zona !== undefined && p.zona !== null ? String(p.zona) : '';
        const sektorStr = p.sektor !== undefined && p.sektor !== null ? String(p.sektor) : '';
        const unitStr = p.unit !== undefined && p.unit !== null ? String(p.unit) : '';
        const matchesSearch =
          !q ||
          String(p.nama || '').toLowerCase().includes(q) ||
          (!isOuwActive && rtStr && rtStr.toLowerCase().includes(q)) ||
          (hasRhun && zonaStr && zonaStr.toLowerCase().includes(q)) ||
          (hasSektor && sektorStr && sektorStr.toLowerCase().includes(q)) ||
          (hasUnit && unitStr && unitStr.toLowerCase().includes(q)) ||
          String(p.kategori || '').toLowerCase().includes(q);
        const matchesRT = isOuwActive ? true : (filterRT === 'all' || rtStr === filterRT);
        const matchesZona = !hasRhun ? true : (filterZona === 'all' || zonaStr === filterZona);
        const matchesSektor = !hasSektor ? true : (filterSektor === 'all' || sektorStr === filterSektor);
        const matchesUnit = !hasUnit ? true : (filterUnit === 'all' || unitStr === filterUnit);
        const matchesStatus = filterStatus === 'all' || p.status === filterStatus;
        return matchesSearch && matchesRT && matchesZona && matchesSektor && matchesUnit && matchesStatus;
      })
      .sort((a, b) => comparePelangganByRT(a, b, isAllOPS ? opsOrderMap : undefined));
  }, [
    pelangganList,
    searchQuery,
    isOuwActive,
    isAllOPS,
    opsOrderMap,
    hasRhun,
    hasSektor,
    hasUnit,
    filterRT,
    filterZona,
    filterSektor,
    filterUnit,
    filterStatus,
  ]);

  // Multiselect logic
  const allFilteredIds = filteredPelanggan.map(p => p.id);
  const isAllSelected =
    filteredPelanggan.length > 0 && allFilteredIds.every(id => selectedIds.includes(id));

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
    if (onDeletePelangganBatch && selectedIds.length > 0) {
      onDeletePelangganBatch(selectedIds);
      setSelectedIds([]);
      setIsBatchDeleteConfirmOpen(false);
    }
  };

  const handleConfirmBatchDeleteIuran = () => {
    if (selectedIuranKeys.size === 0) return;
    const idsToDelete: string[] = [];
    selectedIuranKeys.forEach(key => {
      const [pelangganId, bulanStr] = key.split('_');
      const bulan = Number(bulanStr);
      const payment = pembayaranList.find(
        b => b.pelangganId === pelangganId && b.tahun === matriksYear && b.bulan === bulan
      );
      if (payment && payment.id) {
        idsToDelete.push(payment.id);
      }
    });

    if (idsToDelete.length > 0 && onDeletePembayaranBatch) {
      onDeletePembayaranBatch(idsToDelete);
    }
    setSelectedIuranKeys(new Set());
    setIsDeleteIuranMode(false);
    setIsConfirmDeleteIuranOpen(false);
  };

  // Export CSV for customer list
  const handleExportCSV = () => {
    if (activeSubTab === 'daftar' && isAllOPS) {
      const recap = buildCombinedOpsPelangganRecap(filteredPelanggan);
      const headers = [
        'No',
        'Nama OPS',
        'Pelanggan Aktif (KK)',
        'Berhenti (KK)',
        'Total Pelanggan (KK)',
        'Rumah Tangga',
        'Non Rumah Tangga',
        'Penghuni Aktif (Jiwa)',
        'Potensi Iuran Aktif/Bln (Rp)',
      ];
      const rows = [
        ...recap.rows.map((r, idx) => [
          idx + 1,
          r.opsName,
          r.aktif,
          r.berhenti,
          r.total,
          r.rumahTangga,
          r.nonRumahTangga,
          r.totalJiwaAktif,
          r.potensiIuranAktif,
        ]),
        [
          '',
          'TOTAL GABUNGAN',
          recap.totals.aktif,
          recap.totals.berhenti,
          recap.totals.total,
          recap.totals.rumahTangga,
          recap.totals.nonRumahTangga,
          recap.totals.totalJiwaAktif,
          recap.totals.potensiIuranAktif,
        ],
      ];
      downloadCSV(`Rekap_Pelanggan_Gabungan_${selectedYear}.csv`, headers, rows);
    } else if (activeSubTab === 'daftar') {
      const headers = [
        'No',
        'Nama Pelanggan',
        'Penghuni Rumah (Jiwa)',
        'Kategori',
        ...(hasRhun && !isOuwActive ? ['Zona'] : []),
        ...(hasSektor ? ['Sektor'] : []),
        ...(hasUnit ? ['Unit'] : []),
        ...(!isOuwActive ? ['RT'] : []),
        'Tanggal Mulai Ikut Layanan',
        'Status',
        'Tanggal Mulai Tidak Aktif',
        'Tarif (Rp/bulan)',
      ];
      const rows = filteredPelanggan.map((p, idx) => [
        idx + 1,
        p.nama,
        p.kategori === 'Non Rumah Tangga' ? '-' : (p.jumlahPenghuniRumah || p.jumlahAnggotaKeluarga || 4),
        p.kategori,
        ...(hasRhun && !isOuwActive ? [p.zona || '-'] : []),
        ...(hasSektor ? [p.sektor || '-'] : []),
        ...(hasUnit ? [p.unit || '-'] : []),
        ...(!isOuwActive ? [p.rt] : []),
        p.tanggalMulai,
        p.status,
        p.tanggalBerhenti || '-',
        p.tarifPerBulan,
      ]);
      downloadCSV(`Data_Pelanggan_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    } else if (isAllOPS) {
      // Export Rekap Iuran Gabungan: hanya Nama OPS + total uang terkumpul tiap bulan
      const isSingleMonthCSV = matriksMonthFilter !== 'all';
      const csvMonths = isSingleMonthCSV
        ? [matriksMonthFilter]
        : Array.from({ length: 12 }, (_, i) => i + 1);
      const recap = buildCombinedOpsIuranRecap(matriksYear, csvMonths);
      const headers = isSingleMonthCSV
        ? ['No', 'Nama OPS', `${MONTH_NAMES_ID[csvMonths[0] - 1]} ${matriksYear}`]
        : ['No', 'Nama OPS', ...csvMonths.map(m => MONTH_NAMES_ID[m - 1]), 'Total Terkumpul'];
      const rows = [
        ...recap.rows.map((r, idx) =>
          isSingleMonthCSV
            ? [idx + 1, r.opsName, r.total]
            : [idx + 1, r.opsName, ...r.monthly, r.total]
        ),
        isSingleMonthCSV
          ? ['', 'TOTAL GABUNGAN', recap.grandTotal]
          : ['', 'TOTAL GABUNGAN', ...recap.monthlyTotals, recap.grandTotal],
      ];
      const csvSuffix = isSingleMonthCSV
        ? `${MONTH_SHORT_ID[matriksMonthFilter - 1]}_${matriksYear}`
        : `${matriksYear}`;
      downloadCSV(`Rekap_Iuran_Gabungan_${csvSuffix}.csv`, headers, rows);
    } else {
      // Export Iuran Matrix (all 12 months or selected month)
      const isSingleMonthCSV = matriksMonthFilter !== 'all';
      const csvMonths = isSingleMonthCSV
        ? [matriksMonthFilter]
        : Array.from({ length: 12 }, (_, i) => i + 1);
      const headers = [
        'No',
        'Nama Pelanggan',
        ...(hasSektor ? ['Sektor'] : []),
        ...(hasUnit ? ['Unit'] : []),
        ...(hasRhun && !isOuwActive ? ['Zona'] : []),
        ...(!isOuwActive ? ['RT'] : []),
        'Tarif/Bulan',
        ...csvMonths.map(m => `Bayar_${MONTH_SHORT_ID[m - 1]}`),
      ];
      const rows = filteredPelanggan.map((p, idx) => {
        const monthAmounts = csvMonths.map(mNum => {
          const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
          return byr ? byr.jumlah : 0;
        });
        return [
          idx + 1,
          p.nama,
          ...(hasSektor ? [p.sektor || '-'] : []),
          ...(hasUnit ? [p.unit || '-'] : []),
          ...(hasRhun && !isOuwActive ? [p.zona || '-'] : []),
          ...(!isOuwActive ? [p.rt] : []),
          p.tarifPerBulan,
          ...monthAmounts,
        ];
      });
      const csvSuffix = isSingleMonthCSV
        ? `${MONTH_SHORT_ID[matriksMonthFilter - 1]}_${matriksYear}`
        : `${matriksYear}`;
      downloadCSV(`Matriks_Iuran_${activeOPS.kode}_${csvSuffix}.csv`, headers, rows);
    }
  };

  const buildCombinedOpsIuranRecap = (yearToUse: number, monthNumbers: number[]) => {
    const orderedOpsIds: string[] = [];
    const seen = new Set<string>();
    opsList.forEach(o => {
      if (o && o.id && o.id !== 'all' && !seen.has(o.id)) {
        seen.add(o.id);
        orderedOpsIds.push(o.id);
      }
    });
    filteredPelanggan.forEach(p => {
      if (p.opsId && p.opsId !== 'all' && !seen.has(p.opsId)) {
        seen.add(p.opsId);
        orderedOpsIds.push(p.opsId);
      }
    });

    const pelByOps = new Map<string, Pelanggan[]>();
    filteredPelanggan.forEach(p => {
      const key = p.opsId || 'unknown';
      if (!pelByOps.has(key)) pelByOps.set(key, []);
      pelByOps.get(key)!.push(p);
    });
    if (pelByOps.has('unknown') && !seen.has('unknown')) {
      orderedOpsIds.push('unknown');
    }

    const rows = orderedOpsIds.map(opsId => {
      const pels = pelByOps.get(opsId) || [];
      const monthly = monthNumbers.map(mNum =>
        pels.reduce((sum, p) => {
          const byr = paymentMap.get(`${p.id}_${yearToUse}_${mNum}`);
          return sum + (byr?.jumlah || 0);
        }, 0)
      );
      const total = monthly.reduce((s, v) => s + v, 0);
      return {
        opsId,
        opsName: opsId === 'unknown' ? 'OPS Lainnya' : getOpsLabel(opsId),
        monthly,
        total,
      };
    });

    const monthlyTotals = monthNumbers.map((_, idx) =>
      rows.reduce((s, r) => s + r.monthly[idx], 0)
    );
    const grandTotal = monthlyTotals.reduce((s, v) => s + v, 0);

    return { rows, monthlyTotals, grandTotal };
  };

  const getPelangganForExportPeriod = (period: ExportPDFPeriod) => {
    const startDateStr = `${period.year}-${String(period.startMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(period.year, period.endMonth, 0).getDate();
    const endDateStr = `${period.year}-${String(period.endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return filteredPelanggan.filter(p => {
      if (p.tanggalMulai && p.tanggalMulai > endDateStr) return false;
      if (p.status === 'Berhenti' && p.tanggalBerhenti && p.tanggalBerhenti < startDateStr) return false;
      return true;
    });
  };

  const buildCombinedOpsPelangganRecap = (sourceList: Pelanggan[]) => {
    const orderedOpsIds: string[] = [];
    const seen = new Set<string>();
    opsList.forEach(o => {
      if (o && o.id && o.id !== 'all' && !seen.has(o.id)) {
        seen.add(o.id);
        orderedOpsIds.push(o.id);
      }
    });
    sourceList.forEach(p => {
      if (p.opsId && p.opsId !== 'all' && !seen.has(p.opsId)) {
        seen.add(p.opsId);
        orderedOpsIds.push(p.opsId);
      }
    });

    const pelByOps = new Map<string, Pelanggan[]>();
    sourceList.forEach(p => {
      const key = p.opsId || 'unknown';
      if (!pelByOps.has(key)) pelByOps.set(key, []);
      pelByOps.get(key)!.push(p);
    });
    if (pelByOps.has('unknown') && !seen.has('unknown')) {
      orderedOpsIds.push('unknown');
    }

    const rows = orderedOpsIds.map(opsId => {
      const pels = pelByOps.get(opsId) || [];
      let aktif = 0;
      let berhenti = 0;
      let rumahTangga = 0;
      let nonRumahTangga = 0;
      let totalJiwaAktif = 0;
      let potensiIuranAktif = 0;

      pels.forEach(p => {
        const isAktif = p.status === 'Aktif';
        const isNonRT = p.kategori === 'Non Rumah Tangga';
        if (isAktif) {
          aktif++;
          potensiIuranAktif += Number(p.tarifPerBulan) || 0;
        } else {
          berhenti++;
        }
        if (isNonRT) {
          nonRumahTangga++;
        } else {
          rumahTangga++;
          if (isAktif) {
            const rawJiwa = Number(p.jumlahPenghuniRumah || p.jumlahAnggotaKeluarga);
            totalJiwaAktif += rawJiwa > 0 ? rawJiwa : 4;
          }
        }
      });

      return {
        opsId,
        opsName: opsId === 'unknown' ? 'OPS Lainnya' : getOpsLabel(opsId),
        aktif,
        berhenti,
        total: pels.length,
        rumahTangga,
        nonRumahTangga,
        totalJiwaAktif,
        potensiIuranAktif,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        aktif: acc.aktif + r.aktif,
        berhenti: acc.berhenti + r.berhenti,
        total: acc.total + r.total,
        rumahTangga: acc.rumahTangga + r.rumahTangga,
        nonRumahTangga: acc.nonRumahTangga + r.nonRumahTangga,
        totalJiwaAktif: acc.totalJiwaAktif + r.totalJiwaAktif,
        potensiIuranAktif: acc.potensiIuranAktif + r.potensiIuranAktif,
      }),
      {
        aktif: 0,
        berhenti: 0,
        total: 0,
        rumahTangga: 0,
        nonRumahTangga: 0,
        totalJiwaAktif: 0,
        potensiIuranAktif: 0,
      }
    );

    return { rows, totals };
  };

  // Buka modal pilihan periode bulan sebelum Export PDF
  const handleExportPDF = () => {
    setIsExportPDFModalOpen(true);
  };

  // Export PDF for customer list or matrix sesuai periode mulai bulan - sampai bulan
  const executeExportPDF = (period: ExportPDFPeriod) => {
    if (activeSubTab === 'daftar' && isAllOPS) {
      const exportPelanggan = getPelangganForExportPeriod(period);
      const recap = buildCombinedOpsPelangganRecap(exportPelanggan);
      const headers = [
        'No',
        'Nama OPS',
        'Aktif',
        'Berhenti',
        'Total',
        'Rumah Tangga',
        'Non RT',
        'Penghuni (Jiwa)',
        'Potensi Iuran / Bln',
      ];
      const rows: (string | number)[][] = recap.rows.map((r, idx) => [
        idx + 1,
        r.opsName,
        formatNumberID(r.aktif, 0),
        formatNumberID(r.berhenti, 0),
        formatNumberID(r.total, 0),
        formatNumberID(r.rumahTangga, 0),
        formatNumberID(r.nonRumahTangga, 0),
        formatNumberID(r.totalJiwaAktif, 0),
        formatRupiah(r.potensiIuranAktif, false),
      ]);
      const footRows: (string | number)[][] = [
        [
          '',
          'TOTAL GABUNGAN',
          formatNumberID(recap.totals.aktif, 0),
          formatNumberID(recap.totals.berhenti, 0),
          formatNumberID(recap.totals.total, 0),
          formatNumberID(recap.totals.rumahTangga, 0),
          formatNumberID(recap.totals.nonRumahTangga, 0),
          formatNumberID(recap.totals.totalJiwaAktif, 0),
          formatRupiah(recap.totals.potensiIuranAktif, false),
        ],
      ];

      const { fontSize: tblFontSize, horizPadding: tblHorizPad } =
        getPDFTableLayoutMetrics(headers.length);
      const safetyPad = 1.2;

      const measureColMinW = (cIdx: number): number => {
        let maxW = measurePDFTextWidth(String(headers[cIdx] ?? ''), tblFontSize, 'bold');
        rows.forEach(row => {
          const val = String(row[cIdx] ?? '');
          if (!val || val === '-') return;
          const w = measurePDFTextWidth(val, tblFontSize, 'normal');
          if (w > maxW) maxW = w;
        });
        footRows.forEach(row => {
          const val = String(row[cIdx] ?? '');
          if (!val || val === '-') return;
          const w = measurePDFTextWidth(val, tblFontSize, 'bold');
          if (w > maxW) maxW = w;
        });
        return Math.ceil((maxW + tblHorizPad + safetyPad) * 10) / 10;
      };

      const colWidths = headers.map((_, idx) => measureColMinW(idx));
      const requiredTotalW = colWidths.reduce((s, w) => s + w, 0);
      const exportOrientation: 'portrait' | 'landscape' =
        requiredTotalW <= 186 ? 'portrait' : 'landscape';
      const usableW = exportOrientation === 'portrait' ? 186 : 273;
      const spareW = Math.max(0, usableW - requiredTotalW);

      const columnStyles: Record<
        number,
        { cellWidth?: number; halign?: 'left' | 'center' | 'right' }
      > = {};
      headers.forEach((_, idx) => {
        const extra = idx === 1 ? spareW : 0;
        columnStyles[idx] = {
          cellWidth: Math.round((colWidths[idx] + extra) * 10) / 10,
          halign:
            idx === 0
              ? 'center'
              : idx === 1
              ? 'left'
              : idx === 8
              ? 'right'
              : 'center',
        };
      });

      const chartYear = period.year;
      const chartMonthNumbers = Array.from({ length: 12 }, (_, i) => i + 1);
      const isAktifDiAkhirBulan = (p: Pelanggan, mNum: number) => {
        const mStr = String(mNum).padStart(2, '0');
        const monthEnd = `${chartYear}-${mStr}-31`;
        const mulai = String(p?.tanggalMulai || '').slice(0, 10) || `${chartYear}-01-01`;
        if (mulai > monthEnd) return false;
        const tglBerhenti = String(p?.tanggalBerhenti || '').slice(0, 10);
        if (p.status === 'Berhenti' && tglBerhenti) {
          return tglBerhenti > monthEnd;
        }
        return true;
      };
      const bottomChartSeries = recap.rows.map((r, idx) => {
        const pels = exportPelanggan.filter(p => (p.opsId || 'unknown') === r.opsId);
        return {
          name: r.opsName,
          color: OPS_LINE_COLORS[idx % OPS_LINE_COLORS.length],
          values: chartMonthNumbers.map(mNum =>
            pels.filter(p => isAktifDiAkhirBulan(p, mNum)).length
          ),
        };
      });

      downloadPDF({
        filename: `Rekap_Pelanggan_Gabungan_${period.fileSuffix}.pdf`,
        title: `REKAPITULASI DATA PELANGGAN GABUNGAN PER OPS (${period.periodLabel.toUpperCase()})`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${period.periodLabel} | Filter Status: ${
          filterStatus === 'all' ? 'Semua' : filterStatus
        }`,
        opsName: activeOPS.nama,
        orientation: exportOrientation,
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Jumlah OPS', value: `${recap.rows.length} OPS` },
          { label: 'Total Pelanggan', value: `${formatNumberID(recap.totals.total, 0)} KK` },
          { label: 'Pelanggan Aktif', value: `${formatNumberID(recap.totals.aktif, 0)} KK` },
          { label: 'Potensi Iuran Aktif / Bln', value: formatRupiah(recap.totals.potensiIuranAktif, false) },
        ],
        headers,
        rows,
        footRows,
        footerNotes: [
          'Keterangan: Kolom Penghuni (Jiwa) dan Potensi Iuran / Bln dihitung khusus dari pelanggan Rumah Tangga / pelanggan berstatus Aktif.',
        ],
        bottomChart:
          bottomChartSeries.length > 0
            ? {
                title: 'Perbandingan Tren Pelanggan Aktif per OPS (KK)',
                subtitle: `${activeOPS.nama} — Tahun ${chartYear}`,
                labels: MONTH_SHORT_ID,
                series: bottomChartSeries,
                yUnit: 'KK',
                caption: `* Menampilkan perbandingan jumlah pelanggan aktif kumulatif per bulan untuk masing-masing OPS sepanjang tahun ${chartYear}.`,
              }
            : undefined,
        columnStyles,
      });
    } else if (activeSubTab === 'daftar') {
      const exportPelanggan = getPelangganForExportPeriod(period);
      const headers = [
        'No',
        'Nama Pelanggan',
        'Penghuni Rumah (Jiwa)',
        'Kategori',
        ...(hasRhun && !isOuwActive ? ['Zona'] : []),
        ...(hasSektor ? ['Sektor'] : []),
        ...(hasUnit ? ['Unit'] : []),
        ...(!isOuwActive ? ['RT'] : []),
        'Tgl Mulai Layanan',
        'Status',
        'Tgl Berhenti',
        'Tarif/Bln (Rp)',
      ];
      const rows = exportPelanggan.map((p, idx) => [
        idx + 1,
        p.nama,
        p.kategori === 'Non Rumah Tangga' ? '-' : `${p.jumlahPenghuniRumah || p.jumlahAnggotaKeluarga || 4} Jiwa`,
        p.kategori,
        ...(hasRhun && !isOuwActive ? [p.zona || '-'] : []),
        ...(hasSektor ? [p.sektor || '-'] : []),
        ...(hasUnit ? [p.unit || '-'] : []),
        ...(!isOuwActive ? [p.rt] : []),
        p.tanggalMulai,
        p.status,
        p.tanggalBerhenti || '-',
        formatRupiah(p.tarifPerBulan, false),
      ]);
      const totalTarifAktif = exportPelanggan
        .filter(p => p.status === 'Aktif')
        .reduce((s, p) => s + (p.tarifPerBulan || 0), 0);

      const daftarInactiveRowIndices = exportPelanggan
        .map((p, idx) => (p.status !== 'Aktif' ? idx : -1))
        .filter(idx => idx !== -1);
      const daftarInactiveSet = new Set(daftarInactiveRowIndices);
      const { fontSize: daftarFontSize, horizPadding: daftarHorizPad } =
        getPDFTableLayoutMetrics(headers.length);
      const daftarUsableW = 273;
      const daftarSafetyPad = 1.0;

      const measureDaftarColW = (cIdx: number, forceBoldBody = false) => {
        let maxW = measurePDFTextWidth(String(headers[cIdx] ?? ''), daftarFontSize, 'bold');
        for (let r = 0; r < rows.length; r++) {
          const val = String(rows[r][cIdx] ?? '');
          if (!val || val === '-') continue;
          const w = measurePDFTextWidth(
            val,
            daftarFontSize,
            forceBoldBody || daftarInactiveSet.has(r) ? 'bold' : 'normal'
          );
          if (w > maxW) maxW = w;
        }
        return Math.ceil((maxW + daftarHorizPad + daftarSafetyPad) * 10) / 10;
      };

      const daftarStatusIdx = headers.indexOf('Status');
      const daftarTarifIdx = headers.indexOf('Tarif/Bln (Rp)');
      const daftarOtherColsW = headers.reduce((acc, _h, cIdx) => {
        if (cIdx === 1) return acc;
        return acc + measureDaftarColW(cIdx, cIdx === daftarStatusIdx);
      }, 0);
      const daftarNameW = Math.max(
        34,
        Math.round((daftarUsableW - daftarOtherColsW) * 10) / 10
      );
      const daftarScale =
        daftarOtherColsW + daftarNameW > daftarUsableW
          ? (daftarUsableW - daftarNameW) / Math.max(1, daftarOtherColsW)
          : 1;

      const daftarColumnStyles: Record<
        number,
        { cellWidth?: number; halign?: 'left' | 'center' | 'right' }
      > = {};
      headers.forEach((_h, cIdx) => {
        if (cIdx === 1) {
          daftarColumnStyles[cIdx] = { cellWidth: daftarNameW, halign: 'left' };
        } else {
          const rawW = measureDaftarColW(cIdx, cIdx === daftarStatusIdx);
          const colW =
            daftarScale < 1 ? Math.floor(rawW * daftarScale * 10) / 10 : rawW;
          const halign: 'left' | 'center' | 'right' =
            cIdx === daftarTarifIdx
              ? 'right'
              : cIdx === 3
              ? 'left'
              : 'center';
          daftarColumnStyles[cIdx] = { cellWidth: colW, halign };
        }
      });

      downloadPDF({
        filename: `Data_Pelanggan_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `DAFTAR PELANGGAN LAYANAN SAMPAH`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${period.periodLabel} | Filter Status: ${
          filterStatus === 'all' ? 'Semua' : filterStatus
        }`,
        opsName: activeOPS.nama,
        orientation: 'landscape',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Total Pelanggan (Periode)', value: `${exportPelanggan.length} KK` },
          {
            label: 'Pelanggan Aktif',
            value: `${exportPelanggan.filter(p => p.status === 'Aktif').length} KK`,
          },
          {
            label: 'Pelanggan Berhenti',
            value: `${exportPelanggan.filter(p => p.status === 'Berhenti').length} KK`,
          },
          {
            label: 'Potensi Iuran Aktif / Bln',
            value: formatRupiah(totalTarifAktif, false),
          },
        ],
        headers,
        rows,
        columnStyles: daftarColumnStyles,
        inactiveRowHighlight: {
          rowIndices: daftarInactiveRowIndices,
          nameColIndex: 1,
          statusColIndex: daftarStatusIdx,
        },
      });
    } else if (isAllOPS) {
      // Export Rekap Iuran Gabungan: hanya Nama OPS + total uang terkumpul tiap bulan
      const yearToUse = period.year;
      const monthNumbers = Array.from(
        { length: period.endMonth - period.startMonth + 1 },
        (_, i) => period.startMonth + i
      );
      const isSingleMonth = monthNumbers.length === 1;
      const recap = buildCombinedOpsIuranRecap(yearToUse, monthNumbers);

      const headers = isSingleMonth
        ? ['No', 'Nama OPS', `${MONTH_NAMES_ID[monthNumbers[0] - 1]} ${yearToUse}`]
        : ['No', 'Nama OPS', ...monthNumbers.map(m => MONTH_SHORT_ID[m - 1]), 'Total Terkumpul'];

      const rows: (string | number)[][] = recap.rows.map((r, idx) =>
        isSingleMonth
          ? [idx + 1, r.opsName, r.total > 0 ? formatRupiah(r.total, false) : '-']
          : [
              idx + 1,
              r.opsName,
              ...r.monthly.map(v => (v > 0 ? formatNumberID(v, 0) : '-')),
              r.total > 0 ? formatRupiah(r.total, false) : '-',
            ]
      );

      const footRows: (string | number)[][] = [
        isSingleMonth
          ? ['', 'TOTAL GABUNGAN', formatRupiah(recap.grandTotal, false)]
          : [
              '',
              'TOTAL GABUNGAN',
              ...recap.monthlyTotals.map(v => (v > 0 ? formatNumberID(v, 0) : '-')),
              formatRupiah(recap.grandTotal, false),
            ],
      ];

      const { fontSize: tblFontSize, horizPadding: tblHorizPad } =
        getPDFTableLayoutMetrics(headers.length);
      const safetyPad = 1.2;

      const measureColMinW = (cIdx: number, includeFoot = true): number => {
        let maxW = measurePDFTextWidth(String(headers[cIdx] ?? ''), tblFontSize, 'bold');
        rows.forEach(row => {
          const val = String(row[cIdx] ?? '');
          if (!val || val === '-') return;
          const w = measurePDFTextWidth(val, tblFontSize, 'normal');
          if (w > maxW) maxW = w;
        });
        if (includeFoot) {
          footRows.forEach(row => {
            const val = String(row[cIdx] ?? '');
            if (!val || val === '-') return;
            const w = measurePDFTextWidth(val, tblFontSize, 'bold');
            if (w > maxW) maxW = w;
          });
        }
        return Math.ceil((maxW + tblHorizPad + safetyPad) * 10) / 10;
      };

      const colWidths = headers.map((_, idx) => measureColMinW(idx, true));
      const requiredTotalW = colWidths.reduce((s, w) => s + w, 0);
      const exportOrientation: 'portrait' | 'landscape' =
        requiredTotalW <= 186 ? 'portrait' : 'landscape';
      const usableW = exportOrientation === 'portrait' ? 186 : 273;
      const spareW = Math.max(0, usableW - requiredTotalW);

      const columnStyles: Record<
        number,
        { cellWidth?: number; halign?: 'left' | 'center' | 'right' }
      > = {};
      headers.forEach((_, idx) => {
        const extra = idx === 1 ? spareW : 0;
        columnStyles[idx] = {
          cellWidth: Math.round((colWidths[idx] + extra) * 10) / 10,
          halign: idx === 0 ? 'center' : idx === 1 ? 'left' : 'right',
        };
      });

      downloadPDF({
        filename: `Rekap_Iuran_Gabungan_${period.fileSuffix}.pdf`,
        title: `REKAPITULASI IURAN GABUNGAN PER OPS (${period.periodLabel.toUpperCase()})`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${period.periodLabel}`,
        opsName: activeOPS.nama,
        orientation: exportOrientation,
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Jumlah OPS', value: `${recap.rows.length} OPS` },
          { label: 'Periode Rekap', value: period.periodLabel },
          { label: 'Total Uang Terkumpul', value: formatRupiah(recap.grandTotal, false) },
        ],
        headers,
        rows,
        footRows,
        footerNotes: isSingleMonth
          ? undefined
          : [
              `Keterangan: Nominal per bulan (${MONTH_SHORT_ID[period.startMonth - 1]}–${MONTH_SHORT_ID[period.endMonth - 1]}) dinyatakan dalam Rupiah (Rp). Tanda "-" menandakan belum ada uang terkumpul pada bulan tersebut.`,
            ],
        columnStyles,
      });
    } else {
      // Export Matriks Pembayaran Iuran: jika > 1 bulan gunakan Landscape dengan rincian 1 kolom per bulan; jika 1 bulan gunakan Portrait 8 kolom ringkas
      const yearToUse = period.year;
      const monthNumbers = Array.from(
        { length: period.endMonth - period.startMonth + 1 },
        (_, i) => period.startMonth + i
      );
      const isFullYearRange = period.startMonth === 1 && period.endMonth === 12;
      const isMultiMonth = monthNumbers.length > 1;

      const regionalHeaders = isMultiMonth
        ? [
            ...(hasRhun && !isOuwActive ? ['Zona'] : []),
            ...(hasSektor ? ['Sektor'] : []),
            ...(hasUnit ? ['Unit'] : []),
            ...(!isOuwActive ? ['RT'] : []),
          ]
        : ['Sektor', 'RT'];

      const monthHeaders = isMultiMonth
        ? monthNumbers.map(mNum => MONTH_SHORT_ID[mNum - 1])
        : [];

      const headers = [
        'No',
        'Nama Pelanggan',
        'Status',
        ...regionalHeaders,
        'Tarif',
        ...monthHeaders,
        'Total Bayar',
        isFullYearRange ? 'Jumlah Tunggakan' : 'Tunggakan',
      ];

      const monthlyTotals = monthNumbers.map(mNum =>
        filteredPelanggan.reduce((sum, p) => {
          const byr = paymentMap.get(`${p.id}_${yearToUse}_${mNum}`);
          return sum + (byr?.jumlah || 0);
        }, 0)
      );

      const monthlyTargets = monthNumbers.map(mNum =>
        filteredPelanggan.reduce((sum, p) => {
          if (!isPelangganTargetDiBulan(p, yearToUse, mNum)) return sum;
          return sum + getTarifPelangganBulan(p, yearToUse, mNum);
        }, 0)
      );

      const monthlyCustomerStats = monthNumbers.map(mNum => {
        let targetCount = 0;
        let payingCount = 0;
        filteredPelanggan.forEach(p => {
          if (!isPelangganTargetDiBulan(p, yearToUse, mNum)) return;
          targetCount++;
          const paidInM = paymentMap.get(`${p.id}_${yearToUse}_${mNum}`)?.jumlah || 0;
          if (paidInM > 0) {
            payingCount++;
            return;
          }
          // Cek apakah sudah tercover pembayaran rapel/lunas s.d. bulan mNum atau lunas setahun
          let paidUpToM = 0;
          let targetUpToM = 0;
          for (let m = 1; m <= mNum; m++) {
            paidUpToM += paymentMap.get(`${p.id}_${yearToUse}_${m}`)?.jumlah || 0;
            if (isPelangganTargetDiBulan(p, yearToUse, m)) {
              targetUpToM += getTarifPelangganBulan(p, yearToUse, m);
            }
          }
          let paidYear = paidUpToM;
          for (let m = mNum + 1; m <= 12; m++) {
            paidYear += paymentMap.get(`${p.id}_${yearToUse}_${m}`)?.jumlah || 0;
          }
          const targetYear = hitungTargetTagihanPelangganSetahun(p, yearToUse);
          if (
            (targetUpToM > 0 && paidUpToM >= targetUpToM) ||
            (targetYear > 0 && paidYear >= targetYear)
          ) {
            payingCount++;
          }
        });
        return {
          targetCount,
          payingCount,
          pct: targetCount > 0 ? (payingCount / targetCount) * 100 : 0,
        };
      });

      const grandTotalRealisasi = monthlyTotals.reduce((s, a) => s + a, 0);
      const grandTotalTarget = monthlyTargets.reduce((s, a) => s + a, 0);
      const grandTotalPct = grandTotalTarget > 0 ? (grandTotalRealisasi / grandTotalTarget) * 100 : 0;

      let grandTotalTunggakan = 0;
      let targetPelangganCount = 0;
      let payingTargetCount = 0;
      let payingAllCount = 0;

      const rows = filteredPelanggan.map((p, idx) => {
        const monthCells = isMultiMonth
          ? monthNumbers.map(mNum => {
              const byr = paymentMap.get(`${p.id}_${yearToUse}_${mNum}`);
              const amt = byr?.jumlah || 0;
              return amt > 0 ? formatNumberID(amt, 0) : '-';
            })
          : [];

        const rowPaid = monthNumbers.reduce((s, mNum) => {
          const byr = paymentMap.get(`${p.id}_${yearToUse}_${mNum}`);
          return s + (byr?.jumlah || 0);
        }, 0);

        const rowTargetPeriod = monthNumbers.reduce((s, mNum) => {
          if (!isPelangganTargetDiBulan(p, yearToUse, mNum)) return s;
          return s + getTarifPelangganBulan(p, yearToUse, mNum);
        }, 0);

        let rowPaidYear = 0;
        for (let m = 1; m <= 12; m++) {
          const byr = paymentMap.get(`${p.id}_${yearToUse}_${m}`);
          rowPaidYear += byr?.jumlah || 0;
        }
        const rowTargetYear = hitungTargetTagihanPelangganSetahun(p, yearToUse);
        const isLunasSetahun = rowTargetYear > 0 && rowPaidYear >= rowTargetYear;

        let rowPaidUpToEnd = 0;
        let rowTargetUpToEnd = 0;
        for (let m = 1; m <= period.endMonth; m++) {
          const byr = paymentMap.get(`${p.id}_${yearToUse}_${m}`);
          rowPaidUpToEnd += byr?.jumlah || 0;
          if (isPelangganTargetDiBulan(p, yearToUse, m)) {
            rowTargetUpToEnd += getTarifPelangganBulan(p, yearToUse, m);
          }
        }
        const isLunasSdAkhirPeriode = rowTargetUpToEnd > 0 && rowPaidUpToEnd >= rowTargetUpToEnd;

        let rowTunggakan = 0;
        let tunggakanLabel = '-';

        if (isFullYearRange) {
          if (rowTargetYear > 0) {
            targetPelangganCount++;
            if (rowPaidYear > 0) {
              payingTargetCount++;
            }
            rowTunggakan = Math.max(0, rowTargetYear - rowPaidYear);
            tunggakanLabel = rowTunggakan === 0 ? 'Lunas' : formatRupiah(rowTunggakan, false);
          } else if (rowPaidYear > 0) {
            tunggakanLabel = 'Lunas';
          }
          if (rowPaidYear > 0) {
            payingAllCount++;
          }
        } else {
          const isCoveredPeriod = rowPaid > 0 || (rowTargetPeriod > 0 && (isLunasSetahun || isLunasSdAkhirPeriode));
          if (isCoveredPeriod) {
            payingAllCount++;
          }
          if (rowTargetPeriod > 0) {
            targetPelangganCount++;
            if (isCoveredPeriod) {
              payingTargetCount++;
            }
            if (isLunasSetahun || rowPaid >= rowTargetPeriod || isLunasSdAkhirPeriode) {
              rowTunggakan = 0;
              tunggakanLabel = 'Lunas';
            } else {
              rowTunggakan = Math.max(0, rowTargetPeriod - rowPaid);
              tunggakanLabel = formatRupiah(rowTunggakan, false);
            }
          } else if (rowPaid > 0) {
            tunggakanLabel = 'Lunas';
          }
        }

        grandTotalTunggakan += rowTunggakan;

        const regionalValues = isMultiMonth
          ? [
              ...(hasRhun && !isOuwActive ? [p.zona || '-'] : []),
              ...(hasSektor ? [p.sektor || '-'] : []),
              ...(hasUnit ? [p.unit || '-'] : []),
              ...(!isOuwActive ? [p.rt || '-'] : []),
            ]
          : [p.sektor || p.unit || p.zona || '-', p.rt || '-'];

        return [
          idx + 1,
          p.nama,
          p.status,
          ...regionalValues,
          isMultiMonth ? formatNumberID(p.tarifPerBulan, 0) : formatRupiah(p.tarifPerBulan, false),
          ...monthCells,
          formatRupiah(rowPaid, false),
          tunggakanLabel,
        ];
      });

      const denominatorPelanggan = targetPelangganCount > 0 ? targetPelangganCount : filteredPelanggan.length;
      const numeratorPelanggan = targetPelangganCount > 0 ? payingTargetCount : payingAllCount;
      const pelangganBayarPct = denominatorPelanggan > 0 ? (numeratorPelanggan / denominatorPelanggan) * 100 : 0;

      const buildFootRow = (
        label: string,
        monthVals: (string | number)[],
        totalBayarVal: string | number,
        tunggakanVal: string | number
      ): (string | number)[] => [
        '',
        label,
        '',
        ...regionalHeaders.map(() => ''),
        '',
        ...monthVals,
        totalBayarVal,
        tunggakanVal,
      ];

      const footRows: (string | number)[][] = [
        buildFootRow(
          'TOTAL REALISASI',
          isMultiMonth ? monthlyTotals.map(v => formatNumberID(v, 0)) : [],
          formatRupiah(grandTotalRealisasi, false),
          '-'
        ),
        buildFootRow(
          isFullYearRange ? 'TARGET TAGIHAN SETAHUN' : 'TARGET TAGIHAN PERIODE',
          isMultiMonth ? monthlyTargets.map(v => formatNumberID(v, 0)) : [],
          formatRupiah(grandTotalTarget, false),
          '-'
        ),
        buildFootRow(
          'TOTAL TUNGGAKAN',
          isMultiMonth
            ? monthNumbers.map((_, i) => formatNumberID(Math.max(0, monthlyTargets[i] - monthlyTotals[i]), 0))
            : [],
          '-',
          formatRupiah(grandTotalTunggakan, false)
        ),
        buildFootRow(
          '% CAPAIAN REALISASI (UANG / TARGET)',
          isMultiMonth
            ? monthNumbers.map((_, i) =>
                monthlyTargets[i] > 0
                  ? `${formatNumberID((monthlyTotals[i] / monthlyTargets[i]) * 100, 1)}%`
                  : '-'
              )
            : [],
          `${formatNumberID(grandTotalPct, 1)}%`,
          '-'
        ),
        buildFootRow(
          '% CAPAIAN REALISASI (PELANGGAN BAYAR)',
          isMultiMonth
            ? monthlyCustomerStats.map(st =>
                st.targetCount > 0 ? `${formatNumberID(st.pct, 1)}%` : '-'
              )
            : [],
          `${formatNumberID(pelangganBayarPct, 1)}%`,
          `${numeratorPelanggan}/${denominatorPelanggan} KK`
        ),
      ];

      const matriksInactiveRowIndices = filteredPelanggan
        .map((p, idx) => (p.status !== 'Aktif' ? idx : -1))
        .filter(idx => idx !== -1);
      const matriksInactiveSet = new Set(matriksInactiveRowIndices);

      const { fontSize: tblFontSize, horizPadding: tblHorizPad } =
        getPDFTableLayoutMetrics(headers.length);
      const safetyPad = 1.0;

      const measureColMinWidth = (
        cIdx: number,
        includeFootRows = true,
        forceBoldBody = false
      ): number => {
        let maxTextW = measurePDFTextWidth(
          String(headers[cIdx] ?? ''),
          tblFontSize,
          'bold'
        );
        for (let r = 0; r < rows.length; r++) {
          const val = String(rows[r][cIdx] ?? '');
          if (!val || val === '-') continue;
          const isBold = forceBoldBody || matriksInactiveSet.has(r);
          const w = measurePDFTextWidth(
            val,
            tblFontSize,
            isBold ? 'bold' : 'normal'
          );
          if (w > maxTextW) maxTextW = w;
        }
        if (includeFootRows) {
          for (let fr = 0; fr < footRows.length; fr++) {
            const val = String(footRows[fr][cIdx] ?? '');
            if (!val || val === '-') continue;
            const w = measurePDFTextWidth(val, tblFontSize, 'bold');
            if (w > maxTextW) maxTextW = w;
          }
        }
        return Math.ceil((maxTextW + tblHorizPad + safetyPad) * 10) / 10;
      };

      const noW = measureColMinWidth(0, false);
      const minBodyNameW = measureColMinWidth(1, false);
      const minFootNameW = measureColMinWidth(1, true);
      const statusW = measureColMinWidth(2, false, true);
      const regWidths = regionalHeaders.map((_, i) =>
        measureColMinWidth(3 + i, false)
      );
      const regTotalW = regWidths.reduce((s, w) => s + w, 0);
      const tarifColIdx = 3 + regionalHeaders.length;
      const tarifW = measureColMinWidth(tarifColIdx, false);
      const monthStartIdx = tarifColIdx + 1;
      const requiredMonthColW = isMultiMonth
        ? Math.max(
            ...monthNumbers.map((_, mIdx) =>
              measureColMinWidth(monthStartIdx + mIdx, true)
            )
          )
        : 0;
      const totalBayarColIdx = monthStartIdx + monthHeaders.length;
      const totalBayarW = measureColMinWidth(totalBayarColIdx, true);
      const tunggakanColIdx = totalBayarColIdx + 1;
      const tunggakanW = measureColMinWidth(tunggakanColIdx, true);

      const fixedNonNameW =
        noW + statusW + regTotalW + tarifW + totalBayarW + tunggakanW;
      const minSingleLineNameW = Math.max(36, minBodyNameW);
      const requiredPortraitTotalW =
        fixedNonNameW +
        minSingleLineNameW +
        (isMultiMonth ? requiredMonthColW * monthNumbers.length : 0);

      // Auto-select Portrait hanya jika semua kolom + nama pelanggan + bulan muat 1 baris rapi di kertas Portrait (186mm)
      const fitsPortrait = requiredPortraitTotalW <= 186;
      const exportOrientation: 'portrait' | 'landscape' = fitsPortrait
        ? 'portrait'
        : 'landscape';

      const usableW = exportOrientation === 'portrait' ? 186 : 273;
      const remainingW = usableW - fixedNonNameW;

      let nameW = Math.max(34, Math.round(remainingW * 10) / 10);
      let monthColW = 0;
      if (isMultiMonth) {
        const minNameFloor = Math.max(34, minBodyNameW);
        if (requiredMonthColW * monthNumbers.length + minNameFloor <= remainingW) {
          const desiredNameW = Math.max(minNameFloor, minFootNameW);
          const spareAfterMinName =
            remainingW - desiredNameW - requiredMonthColW * monthNumbers.length;
          if (spareAfterMinName > 0) {
            const maxMonthW = exportOrientation === 'portrait' ? 22 : 24;
            const bonusPerMonth = Math.floor((spareAfterMinName / monthNumbers.length) * 10) / 10;
            monthColW = Math.min(maxMonthW, requiredMonthColW + bonusPerMonth);
          } else {
            monthColW = requiredMonthColW;
          }
          nameW = Math.round((remainingW - monthColW * monthNumbers.length) * 100) / 100;
        } else if (remainingW - requiredMonthColW * monthNumbers.length >= 30) {
          monthColW = requiredMonthColW;
          nameW = Math.round((remainingW - monthColW * monthNumbers.length) * 100) / 100;
        } else {
          const fallbackMinName = 30;
          monthColW = Math.max(
            9.5,
            Math.floor(((remainingW - fallbackMinName) / monthNumbers.length) * 10) / 10
          );
          nameW = Math.round((remainingW - monthColW * monthNumbers.length) * 100) / 100;
        }
      }

      const columnStyles: Record<
        number,
        { cellWidth?: number; halign?: 'left' | 'center' | 'right' }
      > = {};

      let colIdx = 0;
      columnStyles[colIdx++] = { cellWidth: noW, halign: 'center' };
      columnStyles[colIdx++] = { cellWidth: nameW, halign: 'left' };
      columnStyles[colIdx++] = { cellWidth: statusW, halign: 'center' };
      regWidths.forEach(w => {
        columnStyles[colIdx++] = { cellWidth: w, halign: 'center' };
      });
      columnStyles[colIdx++] = { cellWidth: tarifW, halign: 'right' };
      if (isMultiMonth) {
        monthNumbers.forEach(() => {
          columnStyles[colIdx++] = { cellWidth: monthColW, halign: 'center' };
        });
      }
      columnStyles[colIdx++] = { cellWidth: totalBayarW, halign: 'right' };
      columnStyles[colIdx++] = { cellWidth: tunggakanW, halign: 'right' };

      const footerNotes = isMultiMonth
        ? [
            `Keterangan: Nominal tarif & rincian per bulan (${MONTH_SHORT_ID[period.startMonth - 1]}–${MONTH_SHORT_ID[period.endMonth - 1]}) dinyatakan dalam Rupiah (Rp). Tanda "-" menandakan belum ada pembayaran pada bulan tersebut.`,
          ]
        : undefined;

      downloadPDF({
        filename: `Matriks_Pembayaran_Iuran_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `LAPORAN PEMBAYARAN IURAN WARGA (${period.periodLabel.toUpperCase()})`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${period.periodLabel}`,
        opsName: activeOPS.nama,
        orientation: exportOrientation,
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: `Total Realisasi (${period.periodLabel})`, value: formatRupiah(grandTotalRealisasi, false) },
          { label: isFullYearRange ? 'Target Tagihan Setahun' : 'Target Tagihan Periode', value: formatRupiah(grandTotalTarget, false) },
          { label: 'Persentase Realisasi', value: `${formatNumberID(grandTotalPct, 1)}%` },
          {
            label: 'Pelanggan Aktif',
            value: `${filteredPelanggan.filter(p => p.status === 'Aktif').length} KK`,
          },
        ],
        headers,
        rows,
        footRows,
        footerNotes,
        columnStyles,
        inactiveRowHighlight: {
          rowIndices: matriksInactiveRowIndices,
          nameColIndex: 1,
          statusColIndex: 2,
        },
      });
    }
  };

  // Helper for matrix cell payment styling
  const getCellPaymentStyle = (amount: number, tarif: number) => {
    if (!amount || amount === 0) {
      return 'bg-white text-transparent hover:bg-slate-100 hover:text-slate-400';
    }
    if (amount >= tarif) {
      // Full payment (Green like Excel image)
      return 'bg-emerald-600 text-white font-semibold hover:bg-emerald-500';
    }
    if (amount >= tarif * 0.5) {
      // Partial ~50-90% (Lime / Yellow-green like Excel image)
      return 'bg-lime-400 text-slate-900 font-semibold hover:bg-lime-300';
    }
    if (amount >= tarif * 0.25) {
      // Partial ~25-50% (Amber / Orange like Excel image)
      return 'bg-amber-400 text-slate-900 font-semibold hover:bg-amber-300';
    }
    // Very low payment (Red-orange like Excel image)
    return 'bg-rose-500 text-white font-semibold hover:bg-rose-400';
  };

  return (
    <div className="space-y-4">
      {/* Top Bar with Subtabs & Search */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Left: View Mode Segmented Controls */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {mode === 'pelanggan' ? (
            <>
              <button
                onClick={() => setActiveSubTab('daftar')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'daftar'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>{isAllOPS ? 'Rekap Pelanggan Gabungan' : 'Daftar Pelanggan'}</span>
              </button>
              <button
                onClick={() => setActiveSubTab('penghuni')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'penghuni'
                    ? 'bg-white text-teal-800 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Home className="w-3.5 h-3.5 text-teal-600" />
                <span>Grafik Penghuni Rumah</span>
              </button>
              <button
                onClick={() => setActiveSubTab('tren')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'tren'
                    ? 'bg-white text-blue-800 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                <span>Tren Pertumbuhan Pelanggan</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setActiveSubTab('matriks')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'matriks'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>
                  {isAllOPS
                    ? `Rekap Iuran Gabungan (${matriksYear})`
                    : `Matriks Pembayaran Iuran (${matriksYear})`}
                </span>
              </button>
              <button
                onClick={() => setActiveSubTab('realisasi')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'realisasi'
                    ? 'bg-white text-emerald-800 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Persentase &amp; Realisasi Iuran</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={
                isOuwActive
                  ? 'Cari nama, sektor, unit...'
                  : hasRhun
                  ? 'Cari nama, RT, zona...'
                  : 'Cari nama, RT...'
              }
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 w-36 sm:w-48"
            />
          </div>

          {/* Zona Filter (for OPS Rhun or All) */}
          {hasRhun && !isOuwActive && (
            <select
              value={filterZona}
              onChange={e => setFilterZona(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-emerald-50/60 font-semibold text-emerald-950 cursor-pointer"
              title="Filter Pelanggan berdasarkan Zona (OPS Rhun)"
            >
              <option value="all">Semua Zona</option>
              <option value="Zona 1">Zona 1</option>
              <option value="Zona 2">Zona 2</option>
              <option value="Zona 3">Zona 3</option>
            </select>
          )}

          {/* Sektor Filter (for OPS Ouw, OPS Mahu, or All) */}
          {hasSektor && (
            <select
              value={filterSektor}
              onChange={e => setFilterSektor(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-cyan-300 rounded-lg focus:ring-2 focus:ring-cyan-500 bg-cyan-50/60 font-semibold text-cyan-950 cursor-pointer"
              title="Filter Pelanggan berdasarkan Sektor"
            >
              <option value="all">Semua Sektor</option>
              {uniqueSektors.length > 0 ? (
                uniqueSektors.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))
              ) : (
                <>
                  <option value="Sektor 1">Sektor 1</option>
                  <option value="Sektor 2">Sektor 2</option>
                  <option value="Sektor 3">Sektor 3</option>
                </>
              )}
            </select>
          )}

          {/* Unit Filter (for OPS Ouw or All) */}
          {hasUnit && (
            <select
              value={filterUnit}
              onChange={e => setFilterUnit(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-cyan-300 rounded-lg focus:ring-2 focus:ring-cyan-500 bg-cyan-50/60 font-semibold text-cyan-950 cursor-pointer"
              title="Filter Pelanggan berdasarkan Unit (OPS Ouw)"
            >
              <option value="all">Semua Unit</option>
              {uniqueUnits.length > 0 ? (
                uniqueUnits.map(u => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))
              ) : (
                <>
                  <option value="Unit 1">Unit 1</option>
                  <option value="Unit 2">Unit 2</option>
                  <option value="Unit 3">Unit 3</option>
                </>
              )}
            </select>
          )}

          {/* RT Filter (Hanya untuk non-Ouw karena OPS Ouw tidak memiliki RT) */}
          {!isOuwActive && (
            <select
              value={filterRT}
              onChange={e => setFilterRT(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
            >
              <option value="all">Semua RT</option>
              {uniqueRTs.map(rt => (
                <option key={rt} value={rt}>
                  RT {rt}
                </option>
              ))}
            </select>
          )}

          {/* Interactive Status Filter Toggle Buttons */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold ring-1 ring-slate-300'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
              }`}
              title="Tampilkan semua pelanggan aktif maupun berhenti"
            >
              <span>Semua</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 font-mono text-slate-700">
                {totalCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFilterStatus('Aktif')}
              className={`px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'Aktif'
                  ? 'bg-emerald-600 text-white shadow-2xs font-bold ring-1 ring-emerald-500'
                  : 'text-emerald-800 hover:text-emerald-950 hover:bg-emerald-50 font-medium'
              }`}
              title="Filter hanya pelanggan yang masih aktif berlangganan"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
              <span>Aktif</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  filterStatus === 'Aktif'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {aktifCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFilterStatus('Berhenti')}
              className={`px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'Berhenti'
                  ? 'bg-rose-600 text-white shadow-2xs font-bold ring-1 ring-rose-500'
                  : 'text-rose-800 hover:text-rose-950 hover:bg-rose-50 font-medium'
              }`}
              title="Filter pelanggan yang sudah berhenti berlangganan"
            >
              <AlertCircle className="w-3.5 h-3.5 text-rose-300" />
              <span>Berhenti</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  filterStatus === 'Berhenti'
                    ? 'bg-rose-700 text-white'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {berhentiCount}
              </span>
            </button>
          </div>

          {/* Export CSV */}
          <button
            onClick={handleExportCSV}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            title="Download file CSV spreadsheet"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          {/* Export Excel / PDF */}
          <button
            type="button"
            onClick={handleExportPDF}
            className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            title="Download laporan dalam format Excel (.xlsx) atau PDF"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel / PDF</span>
          </button>

          {/* Import Excel: Dynamically targets Warga or Pembayaran Iuran based on mode */}
          {!isReadOnly && onOpenImportExcel && (
            <div className="flex items-center gap-1">
              {mode === 'pelanggan' ? (
                <button
                  type="button"
                  onClick={() => onOpenImportExcel('pelanggan')}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Import daftar nama warga / pelanggan dari file Excel (.xlsx) atau CSV"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Import Data Warga</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenImportExcel('pembayaran')}
                  className="px-3 py-1.5 text-xs font-bold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Import rekap pembayaran iuran warga 12 bulan dari file Excel (.xlsx) atau CSV"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
                  <span>Import Pembayaran Iuran</span>
                </button>
              )}
            </div>
          )}

          {/* Add Customer Button (Only in Data Pelanggan mode) */}
          {!isReadOnly && mode === 'pelanggan' && (
            <button
              onClick={onOpenAddPelanggan}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Pelanggan</span>
            </button>
          )}

          {isReadOnly && (
            <span className="px-2.5 py-1 text-xs font-bold bg-slate-100 text-slate-600 rounded-lg border border-slate-200">
              👁️ Mode Hanya Lihat
            </span>
          )}
        </div>
      </div>

      {/* SUBTAB 1: DAFTAR DATA PELANGGAN (OR REKAP GABUNGAN PER OPS) */}
      {activeSubTab === 'daftar' && isAllOPS && (() => {
        const recap = buildCombinedOpsPelangganRecap(filteredPelanggan);
        return (
          <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3 bg-teal-800 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-300" />
                <div>
                  <h3 className="font-bold text-xs uppercase tracking-wider">
                    Rekapitulasi Data Pelanggan Gabungan per OPS
                  </h3>
                  <p className="text-[11px] text-teal-200">
                    Ringkasan jumlah pelanggan aktif, berhenti, kategori, penghuni aktif, dan potensi iuran bulanan tiap OPS
                  </p>
                </div>
              </div>
              <span className="text-xs text-teal-200 font-mono">
                Total: {recap.rows.length} OPS ({formatNumberID(recap.totals.total, 0)} Pelanggan)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-teal-700 text-white uppercase text-[11px] font-bold tracking-wider">
                  <tr>
                    <th className="px-3 py-3 text-center w-14 min-w-[56px] border-r border-teal-600 sticky left-0 z-30 bg-teal-700 whitespace-nowrap">
                      No
                    </th>
                    <th className="px-4 py-3 border-r border-teal-600 min-w-[200px] sticky left-[56px] z-30 bg-teal-700 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.2)] whitespace-nowrap">
                      Nama OPS
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Aktif (KK)
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Berhenti (KK)
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Total (KK)
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Rumah Tangga
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Non RT
                    </th>
                    <th className="px-3.5 py-3 text-center border-r border-teal-600 whitespace-nowrap">
                      Penghuni Aktif (Jiwa)
                    </th>
                    <th className="px-4 py-3 text-right bg-teal-800 whitespace-nowrap">
                      Potensi Iuran / Bln
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {recap.rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-400 text-xs">
                        Belum ada data OPS terdaftar.
                      </td>
                    </tr>
                  ) : (
                    recap.rows.map((row, idx) => (
                      <tr
                        key={row.opsId}
                        className={idx % 2 === 1 ? 'bg-slate-50/70 hover:bg-teal-50/50 transition-colors' : 'bg-white hover:bg-teal-50/50 transition-colors'}
                      >
                        <td className={`px-3 py-3 text-center font-mono text-slate-500 border-r border-slate-200 sticky left-0 z-10 w-14 min-w-[56px] ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                          {idx + 1}
                        </td>
                        <td className={`px-4 py-3 font-bold text-slate-900 border-r border-slate-200 sticky left-[56px] z-10 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)] whitespace-nowrap ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                          {row.opsName}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-bold text-emerald-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(row.aktif, 0)}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold text-rose-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {row.berhenti > 0 ? formatNumberID(row.berhenti, 0) : '-'}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-bold text-slate-900 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(row.total, 0)}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono text-slate-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(row.rumahTangga, 0)}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono text-slate-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {row.nonRumahTangga > 0 ? formatNumberID(row.nonRumahTangga, 0) : '-'}
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold text-teal-800 border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {formatNumberID(row.totalJiwaAktif, 0)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-emerald-800 bg-emerald-50/50 tabular-nums whitespace-nowrap">
                          {formatRupiah(row.potensiIuranAktif, true)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="border-t-2 border-teal-700 bg-teal-50 font-bold text-slate-900">
                  <tr>
                    <td className="sticky left-0 z-20 w-14 min-w-[56px] border-r border-teal-200 bg-teal-50"></td>
                    <td className="px-4 py-3 uppercase text-[11px] text-teal-950 font-black border-r border-teal-200 sticky left-[56px] z-20 bg-teal-50 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] whitespace-nowrap">
                      Total Gabungan
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-extrabold text-emerald-900 border-r border-teal-200 bg-emerald-50/70 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.aktif, 0)}
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-extrabold text-rose-800 border-r border-teal-200 bg-rose-50/70 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.berhenti, 0)}
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-black text-slate-950 border-r border-teal-200 bg-teal-100/70 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.total, 0)}
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-extrabold text-slate-800 border-r border-teal-200 bg-teal-50 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.rumahTangga, 0)}
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-extrabold text-slate-800 border-r border-teal-200 bg-teal-50 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.nonRumahTangga, 0)}
                    </td>
                    <td className="px-3.5 py-3 text-center font-mono text-xs font-extrabold text-teal-900 border-r border-teal-200 bg-teal-100/50 tabular-nums whitespace-nowrap">
                      {formatNumberID(recap.totals.totalJiwaAktif, 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-black text-emerald-950 bg-emerald-100 tabular-nums whitespace-nowrap">
                      {formatRupiah(recap.totals.potensiIuranAktif, true)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          <GrafikTrenPelanggan
            activeOPS={activeOPS}
            opsList={opsList}
            pelangganList={filteredPelanggan}
            selectedYear={matriksYear}
          />
          </div>
        );
      })()}

      {activeSubTab === 'daftar' && !isAllOPS && (
        <div className="space-y-3">
          {/* Floating Multi-select Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex items-center justify-between bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 shadow-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-600 animate-pulse" />
                <span className="text-xs font-bold text-teal-950">
                  {selectedIds.length} pelanggan dipilih
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onUpdatePelangganStatusBatch && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePelangganStatusBatch(selectedIds, 'Aktif');
                        setSelectedIds([]);
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      title="Ubah status seluruh pelanggan terpilih menjadi Aktif"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Jadikan Aktif ({selectedIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePelangganStatusBatch(selectedIds, 'Berhenti');
                        setSelectedIds([]);
                      }}
                      className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      title="Ubah status seluruh pelanggan terpilih menjadi Berhenti"
                    >
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Jadikan Berhenti ({selectedIds.length})</span>
                    </button>
                  </>
                )}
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
            <div className="px-5 py-3 bg-teal-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-teal-300" />
                <h3 className="font-bold text-xs uppercase tracking-wider">
                  Daftar Pelanggan Layanan Sampah {activeOPS.nama}
                </h3>
              </div>
              <span className="text-xs text-teal-200 font-mono">
                Total: {filteredPelanggan.length} Pelanggan
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                {/* Header with Teal Styling matching original spreadsheet */}
                <thead className="bg-teal-700 text-white uppercase text-[11px] font-bold tracking-wider">
                  <tr>
                    <th className="px-3 py-3 text-center w-10 border-r border-teal-600">
                      <button
                        type="button"
                        onClick={handleToggleSelectAll}
                        className="p-1 hover:bg-teal-600 rounded-sm cursor-pointer transition-colors"
                        title={isAllSelected ? 'Batalkan Semua' : 'Pilih Semua'}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-teal-300" />
                        ) : (
                          <Square className="w-4 h-4 text-teal-300/70" />
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-center w-12 border-r border-teal-600">No</th>
                    {activeOPS.id === 'all' && (
                      <th className="px-3 py-3 border-r border-teal-600 text-center min-w-[140px]">OPS</th>
                    )}
                    <th className="px-4 py-3 border-r border-teal-600">Nama Pelanggan</th>
                    <th className="px-3 py-3 text-center border-r border-teal-600 min-w-[110px]" title="Jumlah Penghuni Rumah (Jiwa)">
                      Penghuni Rumah
                    </th>
                    <th className="px-4 py-3 border-r border-teal-600">Kategori</th>
                    {hasRhun && !isOuwActive && (
                      <th className="px-3 py-3 text-center border-r border-teal-600 min-w-[85px]">Zona</th>
                    )}
                    {hasSektor && (
                      <th className="px-3 py-3 text-center border-r border-teal-600 min-w-[80px]">Sektor</th>
                    )}
                    {hasUnit && (
                      <th className="px-3 py-3 text-center border-r border-teal-600 min-w-[70px]">Unit</th>
                    )}
                    {!isOuwActive && (
                      <th className="px-3 py-3 text-center border-r border-teal-600">RT</th>
                    )}
                    <th className="px-4 py-3 border-r border-teal-600">Tanggal Mulai Ikut Layanan</th>
                    <th className="px-4 py-3 text-center border-r border-teal-600">Status</th>
                    <th className="px-4 py-3 border-r border-teal-600">Tanggal Mulai Tidak Aktif</th>
                    <th className="px-4 py-3 text-right border-r border-teal-600">Tarif (Rp/bulan)</th>
                    <th className="px-4 py-3 text-center w-20">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPelanggan.length === 0 ? (
                    <tr>
                      <td
                        colSpan={
                          9 +
                          (activeOPS.id === 'all' ? 1 : 0) +
                          (hasRhun && !isOuwActive ? 1 : 0) +
                          (hasSektor ? 1 : 0) +
                          (hasUnit ? 1 : 0) +
                          (!isOuwActive ? 1 : 0)
                        }
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        Tidak ada data pelanggan yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const startIndexDaftar = (daftarPage - 1) * daftarPageSize;
                      const paginatedDaftarPelanggan = filteredPelanggan.slice(
                        startIndexDaftar,
                        startIndexDaftar + daftarPageSize
                      );
                      return paginatedDaftarPelanggan.map((pelanggan, index) => {
                        const isAktif = pelanggan.status === 'Aktif';
                        const isSelected = selectedIds.includes(pelanggan.id);
                        return (
                          <tr
                            key={pelanggan.id}
                            className={`transition-colors group ${
                              isSelected
                                ? 'bg-teal-50/70'
                                : !isAktif
                                ? 'bg-rose-50/70 hover:bg-rose-100/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-3 py-2.5 text-center border-r border-slate-200">
                              <button
                                type="button"
                                onClick={() => handleToggleSelectRow(pelanggan.id)}
                                className="p-1 hover:bg-slate-200 rounded-sm cursor-pointer"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-teal-700" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-300" />
                                )}
                              </button>
                            </td>
                            <td className={`px-4 py-2.5 text-center font-mono border-r border-slate-200 ${!isAktif ? 'text-rose-700 font-bold' : 'text-slate-600'}`}>
                              {startIndexDaftar + index + 1}
                            </td>
                        {activeOPS.id === 'all' && (
                          <td className="px-3 py-2.5 text-center border-r border-slate-200 whitespace-nowrap">
                            <span
                              className="inline-block px-2 py-0.5 rounded-xs bg-emerald-100 text-emerald-800 font-semibold text-[11px] whitespace-nowrap"
                              title={opsMap.get(pelanggan.opsId)?.kode || pelanggan.opsId}
                            >
                              {getOpsLabel(pelanggan.opsId)}
                            </span>
                          </td>
                        )}
                        <td
                          className={`px-4 py-2.5 font-semibold border-r border-slate-200 ${
                            !isAktif
                              ? 'bg-rose-100/90 text-rose-800 border-l-4 border-l-rose-600'
                              : 'text-slate-900'
                          }`}
                        >
                          <span
                            className={
                              !isAktif
                                ? 'line-through decoration-rose-600 decoration-2 text-rose-800 font-bold'
                                : ''
                            }
                          >
                            {pelanggan.nama}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-bold text-teal-800 bg-teal-50/30 border-r border-slate-200">
                          {pelanggan.kategori === 'Non Rumah Tangga' ? (
                            <span className="text-slate-400 font-normal font-sans" title="Non Rumah Tangga tidak hitung jiwa">-</span>
                          ) : (
                            `${pelanggan.jumlahPenghuniRumah || pelanggan.jumlahAnggotaKeluarga || 4} Jiwa`
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 border-r border-slate-200">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                              pelanggan.kategori === 'Non Rumah Tangga'
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {pelanggan.kategori}
                          </span>
                        </td>
                        {hasRhun && !isOuwActive && (
                          <td className="px-3 py-2.5 text-center border-r border-slate-200">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-xs font-bold font-mono">
                              {pelanggan.zona || '-'}
                            </span>
                          </td>
                        )}
                        {hasSektor && (
                          <td className="px-3 py-2.5 text-center font-semibold text-cyan-950 border-r border-slate-200">
                            {pelanggan.sektor || '-'}
                          </td>
                        )}
                        {hasUnit && (
                          <td className="px-3 py-2.5 text-center font-semibold text-cyan-950 border-r border-slate-200">
                            {pelanggan.unit || '-'}
                          </td>
                        )}
                        {!isOuwActive && (
                          <td className="px-3 py-2.5 text-center font-mono text-slate-700 border-r border-slate-200">
                            {pelanggan.rt}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-slate-700 border-r border-slate-200">
                          {pelanggan.tanggalMulai}
                        </td>
                        <td className="px-4 py-2.5 text-center border-r border-slate-200">
                          {onTogglePelangganStatus ? (
                            <button
                              type="button"
                              onClick={() => onTogglePelangganStatus(pelanggan)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95 ${
                                isAktif
                                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                  : 'bg-rose-700 hover:bg-rose-800 text-white'
                              }`}
                              title={`Status saat ini: ${pelanggan.status}. Klik untuk langsung beralih ke "${isAktif ? 'Berhenti' : 'Aktif'}".`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${isAktif ? 'bg-emerald-200 animate-pulse' : 'bg-rose-200'}`} />
                              <span>{pelanggan.status}</span>
                            </button>
                          ) : (
                            <span
                              className={`inline-block px-3 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${
                                isAktif
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-rose-700 text-white'
                              }`}
                            >
                              {pelanggan.status}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 border-r border-slate-200 font-mono">
                          {pelanggan.tanggalBerhenti || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900 border-r border-slate-200 tabular-nums">
                          {formatRupiah(pelanggan.tarifPerBulan, true)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {isReadOnly ? (
                            <span className="text-[11px] text-slate-400 font-medium">Lihat Saja</span>
                          ) : (
                            <div className="flex items-center justify-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => onOpenEditPelanggan(pelanggan)}
                                className="p-1 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                                title="Edit Data Pelanggan"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setPelangganToDelete(pelanggan)}
                                  className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                                  title="Hapus Pelanggan"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                      );
                    });
                  })()
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination for Daftar Pelanggan */}
          <Pagination
            currentPage={daftarPage}
            totalItems={filteredPelanggan.length}
            pageSize={daftarPageSize}
            onPageChange={setDaftarPage}
            onPageSizeChange={setDaftarPageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            itemLabel="pelanggan"
          />
        </div>
      </div>
    )}

      {/* SUBTAB 2: MATRIKS PEMBAYARAN IURAN */}
      {activeSubTab === 'matriks' && (() => {
        // Calculations for Matrix columns & footer (O(1) Map lookup - Instant calculation)
        const monthlyTotals = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.reduce((sum, p) => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
            return sum + (byr?.jumlah || 0);
          }, 0);
        });

        const monthlyPayerCounts = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.filter(p => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
            return (byr?.jumlah || 0) > 0;
          }).length;
        });

        // 1. KK Bayar Lunas Penuh (nominal bayar >= tarif bulan tersebut)
        const monthlyLunasCounts = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.filter(p => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
            const amount = byr?.jumlah || 0;
            const tarif = getTarifPelangganBulan(p, matriksYear, mNum);
            return amount >= tarif && amount > 0;
          }).length;
        });

        // 2. KK Bayar Kurang / Belum Lunas Sesuai Tarif (0 < nominal bayar < tarif bulan tersebut)
        const monthlyKurangCounts = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.filter(p => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
            const amount = byr?.jumlah || 0;
            const tarif = getTarifPelangganBulan(p, matriksYear, mNum);
            return amount > 0 && amount < tarif;
          }).length;
        });

        // 3. KK Belum Bayar / Nunggak Penuh (nominal bayar === 0 untuk pelanggan target aktif)
        const monthlyBelumBayarCounts = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.filter(p => {
            if (!isPelangganTargetDiBulan(p, matriksYear, mNum)) return false;
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
            const amount = byr?.jumlah || 0;
            return amount === 0;
          }).length;
        });

        const monthlyTargets = Array.from({ length: 12 }, (_, mIdx) => {
          const mNum = mIdx + 1;
          return filteredPelanggan.reduce((sum, p) => {
            if (!isPelangganTargetDiBulan(p, matriksYear, mNum)) {
              return sum;
            }
            return sum + getTarifPelangganBulan(p, matriksYear, mNum);
          }, 0);
        });

        const monthlyPcts = Array.from({ length: 12 }, (_, mIdx) => {
          const tgt = monthlyTargets[mIdx];
          const tot = monthlyTotals[mIdx];
          return tgt > 0 ? (tot / tgt) * 100 : 0;
        });

        const grandTotalRealisasi = monthlyTotals.reduce((s, a) => s + a, 0);
        const grandTotalTarget = monthlyTargets.reduce((s, a) => s + a, 0);
        const grandTotalPct = grandTotalTarget > 0 ? (grandTotalRealisasi / grandTotalTarget) * 100 : 0;
        const grandTotalPayers = filteredPelanggan.filter(p => {
          return Array.from({ length: 12 }, (_, m) => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${m + 1}`);
            return byr?.jumlah || 0;
          }).some(a => a > 0);
        }).length;

        // Akumulasi Status KK Tahunan (Setahun)
        let grandTotalLunasKK = 0;
        let grandTotalKurangKK = 0;
        let grandTotalBelumBayarKK = 0;

        filteredPelanggan.forEach(p => {
          const targetMonthsCount = hitungBulanTargetPelangganSetahun(p, matriksYear);
          if (targetMonthsCount === 0) return;
          const rowTargetRp = hitungTargetTagihanPelangganSetahun(p, matriksYear);
          const rowTotalPaid = Array.from({ length: 12 }, (_, m) => {
            const byr = paymentMap.get(`${p.id}_${matriksYear}_${m + 1}`);
            return byr?.jumlah || 0;
          }).reduce((s, a) => s + a, 0);

          if (rowTotalPaid >= rowTargetRp && rowTotalPaid > 0) {
            grandTotalLunasKK++;
          } else if (rowTotalPaid > 0 && rowTotalPaid < rowTargetRp) {
            grandTotalKurangKK++;
          } else if (rowTotalPaid === 0) {
            grandTotalBelumBayarKK++;
          }
        });

        const availableYears = Array.from(
          new Set([
            selectedYear,
            ...pembayaranList.map(p => p.tahun).filter(Boolean),
            2026,
            2025,
            2024,
          ])
        ).sort((a, b) => b - a);

        const handleSyncMatriksKeKas = () => {
          setIsSyncing(true);
          setTimeout(() => {
            if (onSyncMonthlyRekap) {
              onSyncMonthlyRekap();
            }
            setSyncNotice(`Matriks Iuran ${matriksYear} berhasil disinkronkan ke Buku Arus Kas (${formatRupiah(grandTotalRealisasi, true)}).`);
            setIsSyncing(false);
            setTimeout(() => setSyncNotice(null), 5000);
          }, 250);
        };

        const isSingleMonthView = matriksMonthFilter !== 'all';
        const visibleMonthNumbers = isSingleMonthView
          ? [matriksMonthFilter]
          : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const singleMonthIdx = isSingleMonthView ? matriksMonthFilter - 1 : -1;
        const singleMonthName = isSingleMonthView ? MONTH_NAMES_ID[singleMonthIdx] : '';
        const singleMonthTargetKK = isSingleMonthView
          ? filteredPelanggan.filter(p =>
              isPelangganTargetDiBulan(p, matriksYear, matriksMonthFilter)
            ).length
          : 0;

        return (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden space-y-0">
            {/* Sync Notice Alert */}
            {syncNotice && (
              <div className="bg-emerald-600 text-white px-5 py-2.5 text-xs font-semibold flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                  <span>{syncNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="text-emerald-200 hover:text-white text-xs underline cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            )}

            {/* Header Controls: Title, Year & Month Picker, Arus Kas Sync Button, & Export */}
            <div className="px-5 py-3.5 bg-teal-800 text-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-bold text-xs uppercase tracking-wider flex items-center gap-2 text-white">
                    <CreditCard className="w-4 h-4 text-teal-300" />
                    {isAllOPS
                      ? 'Rekapitulasi Iuran Gabungan per OPS'
                      : 'Matriks Pembayaran Iuran Warga'}
                  </h3>
                  {/* Matrix Year Picker */}
                  <div className="flex items-center gap-1.5 bg-teal-900/90 px-2 py-0.5 rounded-md border border-teal-600/70">
                    <span className="text-[10px] text-teal-200 uppercase font-bold">Tahun:</span>
                    <select
                      value={matriksYear}
                      onChange={e => setMatriksYear(Number(e.target.value))}
                      className="bg-transparent text-white text-xs font-bold font-mono focus:outline-hidden cursor-pointer"
                    >
                      {availableYears.map(yr => (
                        <option key={yr} value={yr} className="text-slate-900 bg-white font-sans">
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Matrix Month Picker */}
                  <div className="flex items-center gap-1.5 bg-teal-900/90 px-2 py-0.5 rounded-md border border-teal-600/70">
                    <span className="text-[10px] text-teal-200 uppercase font-bold">Bulan:</span>
                    <select
                      value={matriksMonthFilter}
                      onChange={e => {
                        const val = e.target.value;
                        setMatriksMonthFilter(val === 'all' ? 'all' : Number(val));
                        setSelectedIuranKeys(new Set());
                      }}
                      className="bg-transparent text-white text-xs font-bold font-mono focus:outline-hidden cursor-pointer"
                    >
                      <option value="all" className="text-slate-900 bg-white font-sans">
                        Semua (1 Tahun)
                      </option>
                      {MONTH_NAMES_ID.map((mName, idx) => (
                        <option key={idx + 1} value={idx + 1} className="text-slate-900 bg-white font-sans">
                          {mName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-teal-200 mt-0.5">
                  {isAllOPS
                    ? 'Ringkasan total uang iuran terkumpul per OPS untuk setiap bulannya'
                    : 'Klik pada kotak bulan untuk mencatat atau mengubah nominal pembayaran iuran warga'}
                </p>
              </div>

              {/* Action Buttons: Sync to Arus Kas & Export */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncMatriksKeKas}
                  disabled={isSyncing}
                  className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  title="Hitung total pembayaran pada matriks dan sinkronkan tepat ke catatan Arus Kas"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan ke Arus Kas'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="px-3 py-1.5 bg-teal-700 hover:bg-teal-600 text-white text-xs rounded-lg transition-all border border-teal-500/50 flex items-center gap-1.5 cursor-pointer font-medium"
                  title={isAllOPS ? 'Download rekap iuran gabungan ke CSV' : 'Download data matriks pembayaran ke CSV'}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAllOPS ? 'Export Rekap CSV' : 'Export Matriks CSV'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPDF}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs rounded-lg transition-all border border-emerald-400/50 flex items-center gap-1.5 cursor-pointer font-bold shadow-xs"
                  title={isAllOPS ? 'Download rekap iuran gabungan ke Excel (.xlsx) atau PDF' : 'Download data matriks pembayaran ke Excel (.xlsx) atau PDF'}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isAllOPS ? 'Rekap Excel / PDF' : 'Matriks Excel / PDF'}</span>
                </button>
              </div>
            </div>

            {/* Catatan Khusus Feb 2026 Tanah Rata */}
            {matriksYear === 2026 && (activeOPS.id === 'ops-tanah-rata' || activeOPS.id === 'all') && (
              <div className="bg-emerald-50/90 border-b border-emerald-200 px-3.5 py-2 flex items-center gap-2.5 text-xs text-emerald-950 font-medium">
                <span className="font-bold px-2 py-0.5 rounded bg-emerald-200 text-emerald-900 text-[10px] uppercase tracking-wider shrink-0">
                  Tarif Khusus Feb 2026
                </span>
                <span className="text-[11px] leading-tight">
                  Khusus <strong>OPS Tanah Rata pada Februari 2026</strong>, tarif iuran dihitung <strong>Rp 10.000</strong> (layanan dimulai per 15 Februari 2026). Warga yang membayar Rp 10.000 otomatis dihitung <strong>Lunas Sesuai Tarif</strong>.
                </span>
              </div>
            )}

            {/* Summary KPI Strip on Top of Matrix (Tahunan / Bulan Terpilih) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 p-3 bg-teal-900/10 border-b border-teal-200/50 text-xs font-medium">
              <div className="bg-white p-2.5 rounded-lg border border-teal-200/80 shadow-2xs min-w-0 overflow-hidden">
                <div className="text-[10px] text-slate-500 uppercase font-semibold truncate">
                  Total Terkumpul ({isSingleMonthView ? `${singleMonthName} ${matriksYear}` : matriksYear})
                </div>
                <div className="text-sm font-bold text-emerald-700 font-mono tabular-nums mt-0.5 truncate">
                  {formatRupiah(
                    isSingleMonthView ? (monthlyTotals[singleMonthIdx] || 0) : grandTotalRealisasi,
                    true
                  )}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-teal-200/80 shadow-2xs min-w-0 overflow-hidden">
                <div className="text-[10px] text-slate-500 uppercase font-semibold truncate">
                  {isSingleMonthView ? `Target Tagihan (${singleMonthName} ${matriksYear})` : 'Target Tagihan Setahun'}
                </div>
                <div className="text-sm font-bold text-slate-800 font-mono tabular-nums mt-0.5 truncate">
                  {formatRupiah(
                    isSingleMonthView ? (monthlyTargets[singleMonthIdx] || 0) : grandTotalTarget,
                    true
                  )}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  {isSingleMonthView
                    ? `Target pelanggan aktif di bulan ${singleMonthName}`
                    : 'Khusus pelanggan Aktif sejak mulai layanan'}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-teal-200/80 shadow-2xs min-w-0 overflow-hidden">
                <div className="text-[10px] text-slate-500 uppercase font-semibold truncate">
                  Persentase Realisasi {isSingleMonthView ? `(${singleMonthName})` : ''}
                </div>
                <div className="text-sm font-bold text-teal-700 font-mono tabular-nums mt-0.5 truncate">
                  {formatNumberID(
                    isSingleMonthView ? (monthlyPcts[singleMonthIdx] || 0) : grandTotalPct,
                    1
                  )}%
                </div>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-teal-200/80 shadow-2xs min-w-0 overflow-hidden">
                <div className="text-[10px] text-slate-500 uppercase font-semibold truncate">
                  Status Warga Iuran ({isSingleMonthView ? `${singleMonthName} ${matriksYear}` : matriksYear})
                </div>
                <div className="text-sm font-bold text-slate-800 font-mono tabular-nums mt-0.5 truncate">
                  {isSingleMonthView
                    ? `${monthlyPayerCounts[singleMonthIdx] || 0} / ${singleMonthTargetKK} KK`
                    : `${grandTotalPayers} / ${filteredPelanggan.filter(p => p.status === 'Aktif').length} KK Aktif`}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-mono">
                  <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    {isSingleMonthView ? (monthlyLunasCounts[singleMonthIdx] || 0) : grandTotalLunasKK} Lunas
                  </span>
                  <span className="text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                    {isSingleMonthView ? (monthlyKurangCounts[singleMonthIdx] || 0) : grandTotalKurangKK} Kurang
                  </span>
                  <span className="text-rose-700 font-bold bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                    {isSingleMonthView ? (monthlyBelumBayarCounts[singleMonthIdx] || 0) : grandTotalBelumBayarKK} Nunggak
                  </span>
                </div>
              </div>
            </div>

            {/* Summary Table vs Individual Matrix */}
            {isAllOPS ? (() => {
              const combinedRecap = buildCombinedOpsIuranRecap(matriksYear, visibleMonthNumbers);
              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-teal-700 text-white uppercase text-[11px] font-bold">
                      <tr>
                        <th className="px-2 py-3 text-center w-14 min-w-[56px] max-w-[56px] border-r border-teal-600 sticky left-0 z-30 bg-teal-700 whitespace-nowrap">
                          No
                        </th>
                        <th className="px-3.5 py-3 border-r border-teal-600 min-w-[200px] sticky left-[56px] z-30 bg-teal-700 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.2)] whitespace-nowrap">
                          Nama OPS
                        </th>
                        {isSingleMonthView ? (
                          <th className="px-4 py-3 text-right whitespace-nowrap">
                            Total Uang Terkumpul ({singleMonthName} {matriksYear})
                          </th>
                        ) : (
                          <>
                            {visibleMonthNumbers.map(mNum => (
                              <th
                                key={mNum}
                                className="px-3 py-3 text-right border-r border-teal-600 min-w-[100px] whitespace-nowrap"
                              >
                                {MONTH_SHORT_ID[mNum - 1]}
                              </th>
                            ))}
                            <th className="px-4 py-3 text-right bg-teal-800 min-w-[140px] whitespace-nowrap">
                              Total Terkumpul
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {combinedRecap.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={isSingleMonthView ? 3 : visibleMonthNumbers.length + 3}
                            className="px-6 py-10 text-center text-slate-400 text-xs"
                          >
                            Belum ada data OPS terdaftar.
                          </td>
                        </tr>
                      ) : (
                        combinedRecap.rows.map((row, idx) => (
                          <tr
                            key={row.opsId}
                            className={idx % 2 === 1 ? 'bg-slate-50/70 hover:bg-teal-50/50 transition-colors' : 'bg-white hover:bg-teal-50/50 transition-colors'}
                          >
                            <td className={`px-2 py-3 text-center font-mono text-slate-500 border-r border-slate-200 sticky left-0 z-10 w-14 min-w-[56px] max-w-[56px] ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                              {idx + 1}
                            </td>
                            <td className={`px-3.5 py-3 font-bold text-slate-900 border-r border-slate-200 sticky left-[56px] z-10 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)] whitespace-nowrap ${idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}`}>
                              {row.opsName}
                            </td>
                            {isSingleMonthView ? (
                              <td className="px-4 py-3 text-right font-mono font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                                {row.total > 0 ? formatRupiah(row.total, true) : '-'}
                              </td>
                            ) : (
                              <>
                                {row.monthly.map((amt, mIdx) => (
                                  <td
                                    key={visibleMonthNumbers[mIdx]}
                                    className={`px-3 py-3 text-right font-mono border-r border-slate-200 tabular-nums whitespace-nowrap ${
                                      amt > 0 ? 'text-slate-800 font-semibold' : 'text-slate-400'
                                    }`}
                                  >
                                    {amt > 0 ? formatRupiah(amt, false) : '-'}
                                  </td>
                                ))}
                                <td className="px-4 py-3 text-right font-mono font-black text-emerald-800 bg-emerald-50/50 tabular-nums whitespace-nowrap">
                                  {row.total > 0 ? formatRupiah(row.total, true) : '-'}
                                </td>
                              </>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="border-t-2 border-teal-700 bg-teal-50 font-bold text-slate-900">
                      <tr>
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-teal-200 bg-teal-50"></td>
                        <td className="px-3.5 py-3 uppercase text-[11px] text-teal-950 font-black border-r border-teal-200 sticky left-[56px] z-20 bg-teal-50 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] whitespace-nowrap">
                          Total Gabungan
                        </td>
                        {isSingleMonthView ? (
                          <td className="px-4 py-3 text-right font-mono text-xs font-black text-emerald-900 bg-emerald-100 tabular-nums whitespace-nowrap">
                            {formatRupiah(combinedRecap.grandTotal, true)}
                          </td>
                        ) : (
                          <>
                            {combinedRecap.monthlyTotals.map((tot, mIdx) => (
                              <td
                                key={visibleMonthNumbers[mIdx]}
                                className="px-3 py-3 text-right font-mono text-[11px] font-extrabold text-emerald-900 border-r border-teal-200 bg-emerald-50/70 tabular-nums whitespace-nowrap"
                              >
                                {tot > 0 ? formatRupiah(tot, false) : '-'}
                              </td>
                            ))}
                            <td className="px-4 py-3 text-right font-mono text-xs font-black text-emerald-950 bg-emerald-100 tabular-nums whitespace-nowrap">
                              {formatRupiah(combinedRecap.grandTotal, true)}
                            </td>
                          </>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })() : (
              <>
            {/* Color Legend from Spreadsheet */}
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">Keterangan Warna Status:</span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-emerald-600"></span>
                  <span>Lunas (Sesuai Tarif)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-lime-400 border border-lime-500"></span>
                  <span>Cicil Tinggi (≥50%)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-amber-400 border border-amber-500"></span>
                  <span>Cicil Rendah (≥25%)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-rose-500"></span>
                  <span>Di Bawah 25%</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-slate-200 border border-slate-300"></span>
                  <span>Belum Bayar</span>
                </div>
              </div>
            </div>

            {/* Action Bar for Hapus Beberapa Iuran (Multi-select) */}
            {!isReadOnly && canDelete && (
              <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsDeleteIuranMode(!isDeleteIuranMode);
                      setSelectedIuranKeys(new Set());
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                      isDeleteIuranMode
                        ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm'
                        : 'bg-white text-rose-700 border border-rose-300 hover:bg-rose-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeleteIuranMode ? 'Tutup Mode Hapus Iuran' : 'Hapus Beberapa Iuran'}</span>
                  </button>

                  <span className="text-slate-600 text-xs font-medium">
                    {isDeleteIuranMode
                      ? selectedIuranKeys.size > 0
                        ? `${selectedIuranKeys.size} iuran dipilih untuk dihapus`
                        : 'Klik kotak nominal iuran di tabel untuk memilih yang ingin dihapus'
                      : 'Klik pada sel iuran di tabel jika ingin mengedit atau menghapus.'}
                  </span>
                </div>

                {isDeleteIuranMode && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const mNum = selectedMatriksMonth;
                        const next = new Set(selectedIuranKeys);
                        filteredPelanggan.forEach(p => {
                          const payment = paymentMap.get(`${p.id}_${matriksYear}_${mNum}`);
                          if (payment && (payment.jumlah || 0) > 0) {
                            next.add(`${p.id}_${mNum}`);
                          }
                        });
                        setSelectedIuranKeys(next);
                      }}
                      className="px-2.5 py-1 text-2xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md cursor-pointer transition-colors"
                      title={`Pilih semua iuran yang sudah terisi di bulan ${MONTH_NAMES_ID[selectedMatriksMonth - 1]}`}
                    >
                      Pilih Semua Bulan {MONTH_NAMES_ID[selectedMatriksMonth - 1]}
                    </button>

                    {selectedIuranKeys.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedIuranKeys(new Set())}
                        className="px-2 py-1 text-2xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Batal Pilihan ({selectedIuranKeys.size})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={selectedIuranKeys.size === 0}
                      onClick={() => setIsConfirmDeleteIuranOpen(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                        selectedIuranKeys.size > 0
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedIuranKeys.size}) Terpilih</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-teal-700 text-white uppercase text-[11px] font-bold">
                  <tr>
                    <th className="px-2 py-2.5 text-center w-14 min-w-[56px] max-w-[56px] border-r border-teal-600 sticky left-0 z-30 bg-teal-700">No</th>
                    <th className="px-3 py-2.5 border-r border-teal-600 w-[220px] min-w-[220px] max-w-[220px] sticky left-[56px] z-30 bg-teal-700 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)]">Nama Pelanggan</th>
                    {activeOPS.id === 'all' && (
                      <th className="px-3 py-2.5 text-center border-r border-teal-600 min-w-[140px]">OPS</th>
                    )}
                    {hasSektor && (
                      <th className="px-2 py-2.5 text-center border-r border-teal-600 min-w-[70px]">Sektor</th>
                    )}
                    {hasUnit && (
                      <th className="px-2 py-2.5 text-center border-r border-teal-600 min-w-[65px]">Unit</th>
                    )}
                    {hasRhun && !isOuwActive && (
                      <th className="px-2 py-2.5 text-center border-r border-teal-600 min-w-[70px]">Zona</th>
                    )}
                    {!isOuwActive && (
                      <th className="px-2 py-2.5 text-center border-r border-teal-600">RT</th>
                    )}
                    <th className="px-3 py-2.5 text-right border-r border-teal-600 min-w-[95px]">Tarif/Bln</th>
                    {visibleMonthNumbers.map(mNum => {
                      const idx = mNum - 1;
                      const monthName = MONTH_NAMES_ID[idx];
                      const isLockedHeader =
                        activeOPS.id !== 'all'
                          ? lockedKasMonths.some(
                              l => l.opsId === activeOPS.id && l.tahun === matriksYear && l.bulan === mNum
                            )
                          : lockedKasMonths.some(
                              l => l.tahun === matriksYear && l.bulan === mNum
                            );
                      return (
                        <th
                          key={mNum}
                          className="px-2 py-2.5 text-center border-r border-teal-600 min-w-[105px]"
                          title={
                            isLockedHeader
                              ? `Kas ${monthName} ${matriksYear} sudah Tutup Buku (Terkunci). Setoran baru masuk ke Penerimaan Tunggakan di tanggal bayar.`
                              : undefined
                          }
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <span>{monthName}</span>
                            {isLockedHeader && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                          </div>
                        </th>
                      );
                    })}
                    {/* Customer Row Total Columns */}
                    <th className="px-3 py-2.5 text-right border-r border-teal-600 min-w-[115px] bg-teal-800">
                      {isSingleMonthView ? `Bayar ${singleMonthName}` : 'Total Terbayar'}
                    </th>
                    <th className="px-2 py-2.5 text-center min-w-[100px] bg-teal-800">
                      Status Setor
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(() => {
                    const startIndexMatriks = (matriksPage - 1) * matriksPageSize;
                    const paginatedMatriksPelanggan = filteredPelanggan.slice(
                      startIndexMatriks,
                      startIndexMatriks + matriksPageSize
                    );
                    return paginatedMatriksPelanggan.map((pelanggan, idx) => {
                      const isBerhenti = pelanggan.status === 'Berhenti';

                      // 12 months array for this row (O(1) Map lookup)
                      const customerMonthlyPayments = Array.from({ length: 12 }, (_, mIdx) => {
                        const mNum = mIdx + 1;
                        const payment = paymentMap.get(`${pelanggan.id}_${matriksYear}_${mNum}`);
                        return payment?.jumlah || 0;
                      });

                      const rowTotalPaid = customerMonthlyPayments.reduce((s, a) => s + a, 0);
                      const rowMonthsCount = customerMonthlyPayments.filter(a => a > 0).length;
                      const targetMonthsCount = hitungBulanTargetPelangganSetahun(pelanggan, matriksYear);
                      const rowTargetRp = hitungTargetTagihanPelangganSetahun(pelanggan, matriksYear);

                      return (
                        <tr
                          key={pelanggan.id}
                          className={`group transition-colors ${
                            isBerhenti
                              ? 'bg-rose-50/50 hover:bg-rose-100/60'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className={`px-2 py-2 text-center font-mono border-r border-slate-200 sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] ${
                            isBerhenti ? 'bg-rose-100 text-rose-800 font-bold' : 'bg-white text-slate-500 group-hover:bg-slate-50'
                          }`}>
                            {startIndexMatriks + idx + 1}
                          </td>
                          <td className={`px-3 py-2 font-medium border-r border-slate-200 whitespace-nowrap sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] ${
                            isBerhenti ? 'bg-rose-100 text-rose-800 border-l-4 border-l-rose-600' : 'bg-white text-slate-900 group-hover:bg-slate-50'
                          }`}>
                            <div className="flex items-center gap-1.5 truncate">
                              <span
                                className={
                                  isBerhenti
                                    ? 'text-rose-800 font-bold line-through decoration-rose-600 decoration-2 truncate'
                                    : 'text-slate-900 font-bold truncate'
                                }
                                title={pelanggan.nama}
                              >
                                {pelanggan.nama}
                              </span>
                              {activeOPS.id === 'all' && (
                                <span
                                  className="px-1 py-0.2 rounded-xs bg-teal-100 text-teal-800 font-mono text-[9px] font-bold shrink-0"
                                  title={getOpsLabel(pelanggan.opsId)}
                                >
                                  {getOpsBadgeCode(pelanggan.opsId)}
                                </span>
                              )}
                              {isBerhenti ? (
                                <span
                                  className="px-1.5 py-0.2 rounded-xs bg-rose-100 text-rose-800 font-bold text-[9px] border border-rose-200 inline-flex items-center gap-0.5 shrink-0"
                                  title={pelanggan.tanggalBerhenti ? `Tidak aktif sejak: ${pelanggan.tanggalBerhenti} (Tidak dihitung target tagihan)` : 'Tidak aktif (Tidak dihitung target tagihan)'}
                                >
                                  <AlertCircle className="w-2.5 h-2.5 text-rose-600" />
                                  <span>Berhenti</span>
                                </span>
                              ) : (
                                <span
                                  className="px-1 py-0.2 rounded-xs bg-emerald-100 text-emerald-800 font-semibold text-[9px] shrink-0"
                                  title={`Mulai layanan: ${pelanggan.tanggalMulai} (${targetMonthsCount} bulan target di ${matriksYear})`}
                                >
                                  Aktif
                                </span>
                              )}
                            </div>
                          </td>
                          {activeOPS.id === 'all' && (
                            <td className="px-2.5 py-2 text-center border-r border-slate-200 whitespace-nowrap">
                              <span
                                className="inline-block px-2 py-0.5 rounded-xs bg-emerald-100 text-emerald-800 font-semibold text-[11px] whitespace-nowrap"
                                title={opsMap.get(pelanggan.opsId)?.kode || pelanggan.opsId}
                              >
                                {getOpsLabel(pelanggan.opsId)}
                              </span>
                            </td>
                          )}
                          {hasSektor && (
                            <td className="px-2 py-2 text-center font-semibold text-cyan-950 border-r border-slate-200 whitespace-nowrap">
                              {pelanggan.sektor || '-'}
                            </td>
                          )}
                          {hasUnit && (
                            <td className="px-2 py-2 text-center font-semibold text-cyan-950 border-r border-slate-200 whitespace-nowrap">
                              {pelanggan.unit || '-'}
                            </td>
                          )}
                          {hasRhun && !isOuwActive && (
                            <td className="px-2 py-2 text-center font-bold text-emerald-900 border-r border-slate-200 whitespace-nowrap font-mono text-xs">
                              {pelanggan.zona || '-'}
                            </td>
                          )}
                          {!isOuwActive && (
                            <td className="px-2 py-2 text-center font-mono text-slate-600 border-r border-slate-200">
                              {pelanggan.rt}
                            </td>
                          )}
                          <td className="px-3 py-2 text-right font-mono text-slate-800 border-r border-slate-200 tabular-nums">
                            {formatRupiah(pelanggan.tarifPerBulan, false)}
                          </td>

                        {/* Month Cells (12 months or selected single month) */}
                        {visibleMonthNumbers.map(mNum => {
                          const mIdx = mNum - 1;
                          const amount = customerMonthlyPayments[mIdx] || 0;
                          const isTargetMonth = isPelangganTargetDiBulan(pelanggan, matriksYear, mNum);
                          const targetTarif = getTarifPelangganBulan(pelanggan, matriksYear, mNum);
                          const cellStyle = getCellPaymentStyle(amount, targetTarif);
                          const cellKey = `${pelanggan.id}_${mNum}`;
                          const isSelectedForDelete = selectedIuranKeys.has(cellKey);

                          return (
                            <td
                              key={mNum}
                              onClick={() => {
                                if (isDeleteIuranMode) {
                                  if (amount > 0) {
                                    const next = new Set(selectedIuranKeys);
                                    if (next.has(cellKey)) {
                                      next.delete(cellKey);
                                    } else {
                                      next.add(cellKey);
                                    }
                                    setSelectedIuranKeys(next);
                                  }
                                } else {
                                  onOpenAddIuranForCell(pelanggan, mNum);
                                }
                              }}
                              className={`p-1 border-r border-slate-200 text-center cursor-pointer transition-all ${
                                isSelectedForDelete
                                  ? 'bg-rose-100 ring-2 ring-rose-500 shadow-xs'
                                  : isDeleteIuranMode && amount > 0
                                  ? 'hover:ring-2 hover:ring-rose-400 hover:bg-rose-50'
                                  : 'hover:ring-1 hover:ring-emerald-500'
                              } ${!isTargetMonth && amount === 0 ? 'bg-slate-50/80' : ''}`}
                              title={
                                isDeleteIuranMode
                                  ? amount > 0
                                    ? isSelectedForDelete
                                      ? `Klik untuk batal memilih ${pelanggan.nama} (${MONTH_NAMES_ID[mIdx]})`
                                      : `Klik untuk memilih pembayaran ${pelanggan.nama} (${MONTH_NAMES_ID[mIdx]}) untuk dihapus`
                                    : `Tidak ada pembayaran terisi di ${MONTH_NAMES_ID[mIdx]}`
                                  : isBerhenti
                                  ? `${pelanggan.nama} berstatus Berhenti (tidak dihitung target tagihan). Klik jika ingin mencatat riwayat.`
                                  : !isTargetMonth
                                  ? `${pelanggan.nama} belum ikut layanan pada ${MONTH_NAMES_ID[mIdx]} ${matriksYear} (Mulai: ${pelanggan.tanggalMulai}).`
                                  : `${pelanggan.nama} (${MONTH_NAMES_ID[mIdx]} ${matriksYear}) - Setor: ${formatRupiah(amount, false)} / Target: ${formatRupiah(targetTarif, false)}${matriksYear === 2026 && mNum === 2 && pelanggan.opsId === 'ops-tanah-rata' ? ' (Khusus Feb 2026 Tanah Rata: tarif Rp 10.000 karena mulai 15 Feb, lunas penuh)' : ''}. Klik untuk edit.`
                              }
                            >
                              <div
                                className={`py-1.5 px-1 rounded-sm text-[11px] font-mono tabular-nums transition-colors relative ${
                                  isSelectedForDelete
                                    ? 'bg-rose-600 text-white font-bold line-through'
                                    : cellStyle
                                }`}
                              >
                                {amount > 0 ? formatRupiah(amount, false) : '-'}
                                {isSelectedForDelete && (
                                  <span className="absolute -top-1 -right-1 bg-rose-900 text-white rounded-full w-3.5 h-3.5 flex items-center justify-center text-[9px] shadow-xs">
                                    ✓
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}

                        {/* Customer Row Total Terbayar & Target */}
                        {(() => {
                          if (!isSingleMonthView) {
                            return (
                              <>
                                <td className="px-3 py-2 text-right font-mono border-r border-slate-200 tabular-nums bg-emerald-50/40">
                                  <div className="font-bold text-emerald-800">
                                    {formatRupiah(rowTotalPaid, false)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {isBerhenti
                                      ? 'Tgt: Rp 0 (Non-Aktif)'
                                      : `Tgt: ${formatRupiah(rowTargetRp, false)} (${targetMonthsCount} bln)`}
                                  </div>
                                </td>

                                <td className="px-2 py-2 text-center bg-slate-50/50">
                                  {isBerhenti ? (
                                    <span
                                      className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-semibold text-[10px]"
                                      title="Pelanggan tidak aktif tidak dihitung dalam target tagihan"
                                    >
                                      Non-Aktif
                                    </span>
                                  ) : targetMonthsCount > 0 && rowTotalPaid >= rowTargetRp ? (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-0.5">
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      Lunas {targetMonthsCount} Bln
                                    </span>
                                  ) : rowMonthsCount > 0 ? (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
                                      {rowMonthsCount}/{targetMonthsCount} Bln
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium text-[10px]">
                                      0/{targetMonthsCount} Bln
                                    </span>
                                  )}
                                </td>
                              </>
                            );
                          }

                          const mPaid = customerMonthlyPayments[singleMonthIdx] || 0;
                          const isTargetSingleMonth = isPelangganTargetDiBulan(pelanggan, matriksYear, matriksMonthFilter);
                          const mTarget = isTargetSingleMonth
                            ? getTarifPelangganBulan(pelanggan, matriksYear, matriksMonthFilter)
                            : 0;
                          const isLunasSetahunRow = rowTargetRp > 0 && rowTotalPaid >= rowTargetRp;

                          return (
                            <>
                              <td className="px-3 py-2 text-right font-mono border-r border-slate-200 tabular-nums bg-emerald-50/40">
                                <div className="font-bold text-emerald-800">
                                  {formatRupiah(mPaid, false)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {isBerhenti
                                    ? 'Tgt: Rp 0 (Non-Aktif)'
                                    : !isTargetSingleMonth
                                    ? 'Belum Mulai'
                                    : `Tgt: ${formatRupiah(mTarget, false)}`}
                                </div>
                              </td>

                              <td className="px-2 py-2 text-center bg-slate-50/50">
                                {isBerhenti ? (
                                  <span
                                    className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-semibold text-[10px]"
                                    title="Pelanggan tidak aktif tidak dihitung dalam target tagihan"
                                  >
                                    Non-Aktif
                                  </span>
                                ) : !isTargetSingleMonth && mPaid === 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium text-[10px]">
                                    Belum Mulai
                                  </span>
                                ) : mPaid >= mTarget || isLunasSetahunRow ? (
                                  <span
                                    className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-0.5"
                                    title={isLunasSetahunRow && mPaid < mTarget ? 'Sudah lunas sampai akhir tahun' : 'Lunas'}
                                  >
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Lunas
                                  </span>
                                ) : mPaid > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
                                    Kurang
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-semibold text-[10px]">
                                    Belum Bayar
                                  </span>
                                )}
                              </td>
                            </>
                          );
                        })()}
                      </tr>
                    );
                  });
                })()}
              </tbody>

                {/* TFOOT: Calculation of Monthly Totals & Realization Pct */}
                {(() => {
                  const middleColsSpan =
                    (activeOPS.id === 'all' ? 1 : 0) +
                    (hasSektor ? 1 : 0) +
                    (hasUnit ? 1 : 0) +
                    (hasRhun && !isOuwActive ? 1 : 0) +
                    (!isOuwActive ? 1 : 0) +
                    1; // Tarif/Bln

                  const footRealisasiVal = isSingleMonthView ? (monthlyTotals[singleMonthIdx] || 0) : grandTotalRealisasi;
                  const footLunasVal = isSingleMonthView ? (monthlyLunasCounts[singleMonthIdx] || 0) : grandTotalLunasKK;
                  const footKurangVal = isSingleMonthView ? (monthlyKurangCounts[singleMonthIdx] || 0) : grandTotalKurangKK;
                  const footBelumBayarVal = isSingleMonthView ? (monthlyBelumBayarCounts[singleMonthIdx] || 0) : grandTotalBelumBayarKK;
                  const footPayersVal = isSingleMonthView ? (monthlyPayerCounts[singleMonthIdx] || 0) : grandTotalPayers;
                  const footTargetVal = isSingleMonthView ? (monthlyTargets[singleMonthIdx] || 0) : grandTotalTarget;
                  const footPctVal = isSingleMonthView ? (monthlyPcts[singleMonthIdx] || 0) : grandTotalPct;

                  return (
                    <tfoot className="border-t-2 border-teal-700 bg-slate-100 font-bold text-slate-900">
                      {/* Row 1: Total Realisasi Rupiah */}
                      <tr className="bg-teal-50 border-b border-teal-200">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-teal-200 bg-teal-50"></td>
                        <td className="px-3 py-2.5 text-right uppercase text-[11px] text-teal-900 font-extrabold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-teal-200 bg-teal-50 whitespace-nowrap overflow-hidden text-ellipsis">
                          Total Realisasi (Rp):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-teal-200 bg-teal-50"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const tot = monthlyTotals[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2.5 text-center font-mono text-[11px] text-emerald-800 border-r border-teal-200 tabular-nums bg-emerald-50/60 font-extrabold"
                            >
                              {tot > 0 ? formatRupiah(tot, false) : '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right font-mono text-xs font-black text-emerald-900 border-r border-teal-300 tabular-nums bg-emerald-100">
                          {formatRupiah(footRealisasiVal, true)}
                        </td>
                        <td className="px-2 py-2.5 text-center text-[10px] text-emerald-800 bg-emerald-100 font-bold">
                          {isSingleMonthView ? singleMonthName : 'Setahun'}
                        </td>
                      </tr>

                      {/* Row 2A: KK Bayar Lunas Sesuai Tarif */}
                      <tr className="bg-emerald-50/60 border-b border-emerald-100">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-emerald-100 bg-emerald-50"></td>
                        <td className="px-3 py-2 text-right uppercase text-[10px] text-emerald-800 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-emerald-100 bg-emerald-50 whitespace-nowrap overflow-hidden text-ellipsis">
                          KK Lunas (Sesuai Tarif):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-emerald-100 bg-emerald-50/60"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const cnt = monthlyLunasCounts[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2 text-center font-mono text-[11px] text-emerald-800 font-bold border-r border-emerald-100 bg-emerald-50/40"
                            >
                              {cnt > 0 ? `${cnt} KK` : '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold text-emerald-900 border-r border-emerald-200 bg-emerald-100/70">
                          {footLunasVal} KK
                        </td>
                        <td className="px-2 py-2 text-center text-[10px] text-emerald-800 font-medium bg-emerald-50/50">
                          Lunas Penuh
                        </td>
                      </tr>

                      {/* Row 2B: KK Bayar Kurang (< Tarif) */}
                      <tr className="bg-amber-50/50 border-b border-amber-100">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-amber-100 bg-amber-50"></td>
                        <td className="px-3 py-2 text-right uppercase text-[10px] text-amber-800 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-amber-100 bg-amber-50 whitespace-nowrap overflow-hidden text-ellipsis">
                          KK Bayar Kurang (&lt; Tarif):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-amber-100 bg-amber-50/50"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const cnt = monthlyKurangCounts[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2 text-center font-mono text-[11px] text-amber-800 font-bold border-r border-amber-100 bg-amber-50/30"
                            >
                              {cnt > 0 ? `${cnt} KK` : '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold text-amber-900 border-r border-amber-200 bg-amber-100/70">
                          {footKurangVal} KK
                        </td>
                        <td className="px-2 py-2 text-center text-[10px] text-amber-800 font-medium bg-amber-50/50">
                          Kurang Tarif
                        </td>
                      </tr>

                      {/* Row 2C: KK Belum Bayar (Nunggak Penuh) */}
                      <tr className="bg-rose-50/50 border-b border-rose-100">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-rose-100 bg-rose-50"></td>
                        <td className="px-3 py-2 text-right uppercase text-[10px] text-rose-800 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-rose-100 bg-rose-50 whitespace-nowrap overflow-hidden text-ellipsis">
                          KK Belum Bayar (Nunggak):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-rose-100 bg-rose-50/50"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const cnt = monthlyBelumBayarCounts[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2 text-center font-mono text-[11px] text-rose-700 font-bold border-r border-rose-100 bg-rose-50/30"
                            >
                              {cnt > 0 ? `${cnt} KK` : '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold text-rose-900 border-r border-rose-200 bg-rose-100/70">
                          {footBelumBayarVal} KK
                        </td>
                        <td className="px-2 py-2 text-center text-[10px] text-rose-800 font-medium bg-rose-50/50">
                          Nunggak
                        </td>
                      </tr>

                      {/* Row 2D: Total Warga Setor Iuran (KK) */}
                      <tr className="bg-white border-b border-slate-200">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-slate-200 bg-white"></td>
                        <td className="px-3 py-2 text-right uppercase text-[10px] text-slate-700 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-slate-200 bg-white whitespace-nowrap overflow-hidden text-ellipsis">
                          Total Warga Setor Iuran (KK):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-slate-200 bg-white"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const cnt = monthlyPayerCounts[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2 text-center font-mono text-[11px] text-slate-800 font-bold border-r border-slate-200"
                            >
                              {cnt > 0 ? `${cnt} KK` : '-'}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold text-slate-800 border-r border-slate-200 bg-slate-100/70">
                          {footPayersVal} KK
                        </td>
                        <td className="px-2 py-2 text-center text-[10px] text-slate-500 font-medium">
                          Ada Setoran
                        </td>
                      </tr>

                      {/* Row 3: Target Tagihan Bulanan */}
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-slate-200 bg-slate-50"></td>
                        <td className="px-3 py-2 text-right uppercase text-[10px] text-slate-600 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r border-slate-200 bg-slate-50 whitespace-nowrap overflow-hidden text-ellipsis">
                          Target Tagihan (Rp):
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-slate-200 bg-slate-50"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const tgt = monthlyTargets[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2 text-center font-mono text-[11px] text-slate-600 border-r border-slate-200 tabular-nums"
                            >
                              {formatRupiah(tgt, false)}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold text-slate-700 border-r border-slate-200 tabular-nums">
                          {formatRupiah(footTargetVal, true)}
                        </td>
                        <td className="px-2 py-2 text-center text-[10px] text-slate-600 font-semibold">
                          {isSingleMonthView ? 'Target Bln' : 'Target 1 Thn'}
                        </td>
                      </tr>

                      {/* Row 4: Persentase Realisasi */}
                      <tr className="bg-teal-900 text-white">
                        <td className="sticky left-0 z-20 w-14 min-w-[56px] max-w-[56px] border-r border-teal-800 bg-teal-900"></td>
                        <td className="px-3 py-2.5 text-right uppercase text-[11px] text-teal-200 font-bold sticky left-[56px] z-20 w-[220px] min-w-[220px] max-w-[220px] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r border-teal-800 bg-teal-900 whitespace-nowrap overflow-hidden text-ellipsis">
                          % Realisasi Capaian:
                        </td>
                        <td colSpan={middleColsSpan} className="border-r border-teal-800 bg-teal-900"></td>
                        {visibleMonthNumbers.map(mNum => {
                          const pct = monthlyPcts[mNum - 1] || 0;
                          return (
                            <td
                              key={mNum}
                              className="px-2 py-2.5 text-center font-mono text-[11px] font-bold border-r border-teal-800"
                            >
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] ${
                                  pct >= 90
                                    ? 'bg-emerald-500 text-slate-950 font-black'
                                    : pct >= 60
                                    ? 'bg-lime-400 text-slate-950 font-bold'
                                    : pct >= 30
                                    ? 'bg-amber-400 text-slate-950 font-bold'
                                    : 'bg-teal-800 text-teal-200'
                                }`}
                              >
                                {pct > 0 ? `${formatNumberID(pct, 0)}%` : '-'}
                              </span>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-right font-mono text-xs font-black text-amber-300 border-r border-teal-800 tabular-nums bg-teal-950">
                          {formatNumberID(footPctVal, 1)}%
                        </td>
                        <td className="px-2 py-2.5 text-center text-[10px] text-amber-200 bg-teal-950 font-bold">
                          {isSingleMonthView ? 'Capaian Bln' : 'Capaian Thn'}
                        </td>
                      </tr>
                    </tfoot>
                  );
                })()}
              </table>
            </div>

            {/* Pagination for Matriks Iuran */}
            <Pagination
              currentPage={matriksPage}
              totalItems={filteredPelanggan.length}
              pageSize={matriksPageSize}
              onPageChange={setMatriksPage}
              onPageSizeChange={setMatriksPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="pelanggan matriks"
            />
              </>
            )}
          </div>
        );
      })()}

      {/* SUBTAB 3: PERSENTASE & GRAFIK REALISASI IURAN */}
      {activeSubTab === 'realisasi' && (
        <GrafikRealisasiIuran
          activeOPS={activeOPS}
          pelangganList={filteredPelanggan}
          pembayaranList={pembayaranList}
          selectedYear={matriksYear}
        />
      )}

      {/* SUBTAB 4: TREN PERTUMBUHAN PELANGGAN */}
      {activeSubTab === 'tren' && (
        <GrafikTrenPelanggan
          activeOPS={activeOPS}
          opsList={opsList}
          pelangganList={filteredPelanggan}
          selectedYear={matriksYear}
        />
      )}

      {/* SUBTAB 5: GRAFIK PENGHUNI RUMAH */}
      {activeSubTab === 'penghuni' && (
        <GrafikPenghuniRumah
          activeOPS={activeOPS}
          pelangganList={filteredPelanggan}
          selectedYear={matriksYear}
        />
      )}

      {/* Modal Confirm Hapus Pelanggan */}
      <ModalConfirm
        isOpen={pelangganToDelete !== null}
        title="Hapus Data Pelanggan"
        message={
          pelangganToDelete ? (
            <div>
              Yakin ingin menghapus data pelanggan <strong>{pelangganToDelete.nama}</strong> (RT {pelangganToDelete.rt})?
            </div>
          ) : null
        }
        confirmText="Ya, Hapus"
        cancelText="Batal"
        variant="danger"
        onConfirm={() => {
          if (pelangganToDelete) {
            onDeletePelanggan(pelangganToDelete.id);
            setSelectedIds(prev => prev.filter(id => id !== pelangganToDelete.id));
            setPelangganToDelete(null);
          }
        }}
        onCancel={() => setPelangganToDelete(null)}
      />

      {/* Modal Confirm Batch Delete Pelanggan */}
      <ModalConfirm
        isOpen={isBatchDeleteConfirmOpen}
        title="Hapus Banyak Data Pelanggan Sekaligus"
        message={
          <div>
            <p className="text-sm text-slate-600">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-bold">{selectedIds.length}</strong> data pelanggan yang dipilih?
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Seluruh riwayat pembayaran iuran yang terafiliasi dengan pelanggan terpilih juga akan ikut dibersihkan.
            </p>
          </div>
        }
        confirmText={`Ya, Hapus ${selectedIds.length} Pelanggan`}
        cancelText="Batal"
        variant="danger"
        onConfirm={handleConfirmBatchDelete}
        onCancel={() => setIsBatchDeleteConfirmOpen(false)}
      />

      {/* Modal Confirm Batch Delete Iuran */}
      <ModalConfirm
        isOpen={isConfirmDeleteIuranOpen}
        title="Hapus Pembayaran Iuran Terpilih"
        message={
          <div>
            <p className="text-sm text-slate-700">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-bold">{selectedIuranKeys.size}</strong> catatan pembayaran iuran yang dipilih?
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Sel iuran yang dihapus akan kembali kosong (-) dan rekapitulasi arus kas bulanan akan otomatis disinkronkan kembali.
            </p>
          </div>
        }
        confirmText={`Ya, Hapus ${selectedIuranKeys.size} Iuran`}
        cancelText="Batal"
        variant="danger"
        onConfirm={handleConfirmBatchDeleteIuran}
        onCancel={() => setIsConfirmDeleteIuranOpen(false)}
      />

      {/* Modal Pilih Periode Bulan untuk Export PDF */}
      <ModalExportPDFPeriode
        isOpen={isExportPDFModalOpen}
        onClose={() => setIsExportPDFModalOpen(false)}
        onConfirm={executeExportPDF}
        title={
          activeSubTab === 'daftar'
            ? isAllOPS
              ? 'Export PDF Rekap Pelanggan Gabungan'
              : 'Export PDF Daftar Pelanggan'
            : isAllOPS
            ? 'Export PDF Rekap Iuran Gabungan'
            : 'Export PDF Matriks Iuran Warga'
        }
        subtitle={activeOPS.nama}
        defaultYear={activeSubTab === 'matriks' ? matriksYear : selectedYear}
        defaultStartMonth={activeSubTab === 'matriks' && matriksMonthFilter !== 'all' ? matriksMonthFilter : 1}
        defaultEndMonth={activeSubTab === 'matriks' && matriksMonthFilter !== 'all' ? matriksMonthFilter : 12}
        getPreviewCount={period =>
          activeSubTab === 'daftar'
            ? {
                count: getPelangganForExportPeriod(period).length,
                unitLabel: 'pelanggan',
              }
            : {
                count: period.endMonth - period.startMonth + 1,
                unitLabel: 'bulan',
              }
        }
      />
    </div>
  );
};
