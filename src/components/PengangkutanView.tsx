import React, { useState, useEffect } from 'react';
import { TransaksiPengangkutan, OPSProfile } from '../types/ops';
import { formatNumberID, downloadCSV, MONTH_NAMES_ID, getDefaultArmadaOPS, getDefaultDensitasOPS, getKarungWeights, getPengangkutanWeightsKg, calcCombinedAvgServed } from '../utils/format';
import { downloadPDF } from '../utils/pdfExport';
import {
  Truck,
  Plus,
  Search,
  Download,
  FileText,
  Edit2,
  Trash2,
  Calendar,
  Layers,
  Sparkles,
  FileSpreadsheet,
  CheckSquare,
  Square,
  Users,
  Filter,
} from 'lucide-react';
import { ModalConfirm } from './modals/ModalConfirm';
import {
  ModalExportPDFPeriode,
  ExportPDFPeriod,
  isDateInExportPeriod,
} from './modals/ModalExportPDFPeriode';
import { Pagination } from './Pagination';

interface Props {
  activeOPS: OPSProfile;
  opsList?: OPSProfile[];
  pengangkutanList: TransaksiPengangkutan[];
  selectedYear: number;
  onOpenAddPengangkutan: () => void;
  onOpenEditPengangkutan: (item: TransaksiPengangkutan) => void;
  onDeletePengangkutan: (id: string) => void;
  onDeletePengangkutanBatch?: (ids: string[]) => void;
  onOpenImportExcel?: () => void;
}

export const PengangkutanView: React.FC<Props> = ({
  activeOPS,
  opsList = [],
  pengangkutanList,
  selectedYear,
  onOpenAddPengangkutan,
  onOpenEditPengangkutan,
  onDeletePengangkutan,
  onDeletePengangkutanBatch,
  onOpenImportExcel,
}) => {
  const resolveArmada = (item: TransaksiPengangkutan) => {
    if (item.armada && item.armada.trim() !== '') return item.armada;
    const itemOps = opsList.find(o => o.id === item.opsId) || activeOPS;
    return getDefaultArmadaOPS(itemOps);
  };
  const [filterYear, setFilterYear] = useState<string>(String(selectedYear));
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterOPS, setFilterOPS] = useState<string>('all');
  const [filterZona, setFilterZona] = useState<string>('all');
  const [formatViewMode, setFormatViewMode] = useState<'auto' | 'karung' | 'bak'>('auto');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [itemToDelete, setItemToDelete] = useState<TransaksiPengangkutan | null>(null);
  const [isBatchDeleteConfirmOpen, setIsBatchDeleteConfirmOpen] = useState<boolean>(false);
  const [isExportPDFModalOpen, setIsExportPDFModalOpen] = useState<boolean>(false);

  // Sync with top toolbar year selector
  useEffect(() => {
    setFilterYear(String(selectedYear));
  }, [selectedYear]);

  // Pagination states
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Reset page whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filterYear, filterMonth, filterOPS, filterZona, formatViewMode, searchQuery]);

  const resolveOpsLabel = (opsId: string) => {
    const found = opsList.find(o => o.id === opsId);
    if (found) return found.nama;
    if (opsId === 'ops-tanah-rata') return 'OPS Tanah Rata';
    if (opsId === 'ops-pulau-rhun') return 'OPS Pulau Rhun';
    if (opsId === 'ops-ouw') return 'OPS Negeri Ouw';
    if (opsId === 'ops-mahu' || opsId === 'ops-mh') return 'OPS Negeri Mahu';
    return opsId;
  };

  // Reset filterOPS, filterZona, dan formatViewMode setiap kali unit OPS aktif berubah
  useEffect(() => {
    setFilterOPS('all');
    setFilterZona('all');
    setFormatViewMode('auto');
  }, [activeOPS.id]);

  // Deteksi khusus OPS Pulau Rhun (hanya Pulau Rhun yang menggunakan Zona 1-3)
  const isRhun =
    String(activeOPS.id || '') === 'ops-pulau-rhun' ||
    String(activeOPS.nama || '').toLowerCase().includes('rhun') ||
    String(activeOPS.kode || '').toUpperCase().includes('PR') ||
    String(activeOPS.wilayah || '').toLowerCase().includes('rhun');

  const isOuwOpsObj = (opsObj?: OPSProfile | null) => {
    const idLower = String(opsObj?.id || '').toLowerCase();
    const namaLower = String(opsObj?.nama || '').toLowerCase();
    const kodeUpper = String(opsObj?.kode || '').toUpperCase();
    const wilLower = String(opsObj?.wilayah || '').toLowerCase();
    return (
      idLower === 'ops-ouw' ||
      idLower.includes('ouw') ||
      namaLower.includes('ouw') ||
      wilLower.includes('ouw') ||
      kodeUpper.includes('OUW') ||
      kodeUpper.includes('OW')
    );
  };
  const effectiveSelectedOps =
    activeOPS.id !== 'all'
      ? activeOPS
      : opsList.find(o => o.id === filterOPS) || null;
  const isOuwActive = isOuwOpsObj(effectiveSelectedOps);

  // Hapus clean-up pantai dari Transaksi Sampah OPS (Clean-up Pantai sudah memiliki menu tersendiri)
  const opsListOnly = pengangkutanList.filter(
    item => item && (item.sumberSampah || 'Pemukiman') !== 'Clean-up Pantai'
  );

  // Daftar tahun unik (termasuk 2025 dan tahun yang ada di database)
  const availableYears = Array.from(
    new Set([
      String(selectedYear),
      '2026',
      '2025',
      ...opsListOnly.map(it => String(it?.tanggal || '').slice(0, 4)).filter(Boolean),
    ])
  ).sort((a, b) => b.localeCompare(a));

  // Filter (Tampilkan semua data walaupun diinput sebelum tahun 2026 jika filterYear === 'all')
  const filteredList = opsListOnly.filter(item => {
    const tgl = String(item.tanggal || '');
    const zonaStr = String(item.zona || '');
    const q = searchQuery.toLowerCase();
    const matchesYear = filterYear === 'all' || tgl.startsWith(filterYear);
    const matchesMonth =
      filterMonth === 'all' ||
      (filterYear === 'all'
        ? tgl.slice(5, 7) === filterMonth
        : tgl.startsWith(`${filterYear}-${filterMonth}`));
    const matchesOPS = activeOPS.id !== 'all' || filterOPS === 'all' || item.opsId === filterOPS;
    const matchesZona =
      filterZona === 'all' ||
      zonaStr === filterZona ||
      (filterZona !== 'all' && zonaStr === 'Semua Zona (1-3)') ||
      (zonaStr &&
        filterZona &&
        zonaStr.toLowerCase().replace(/\s+/g, '') === filterZona.toLowerCase().replace(/\s+/g, ''));
    const matchesSearch =
      !q ||
      String(item.hariTanggalLabel || '').toLowerCase().includes(q) ||
      String(item.armada || '').toLowerCase().includes(q) ||
      String(item.catatan || '').toLowerCase().includes(q) ||
      zonaStr.toLowerCase().includes(q);
    return matchesYear && matchesMonth && matchesOPS && matchesZona && matchesSearch;
  });

  // Pagination slice
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedList = filteredList.slice(startIndex, startIndex + pageSize);

  // Tentukan apakah format tabel yang ditampilkan adalah metode karung (Khusus Pulau Rhun atau jika seluruh data yang ditampilkan berformat karung)
  const isKarungTable =
    formatViewMode === 'karung' ||
    (formatViewMode === 'auto' &&
      (isRhun || (activeOPS.id !== 'all' && filteredList.length > 0 && filteredList.every(it => it.metodeUkur === 'karung'))));

  // Kolom Zona hanya relevan untuk OPS Pulau Rhun (atau mode Semua OPS jika memang ada baris berzona)
  const showZonaColumn =
    isRhun || (activeOPS.id === 'all' && filteredList.some(it => Boolean(it.zona)));

  // Multiselect logic
  const allFilteredIds = filteredList.map(it => it.id);
  const isAllSelected =
    filteredList.length > 0 && allFilteredIds.every(id => selectedIds.includes(id));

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

  const getRowOpsHint = (it: TransaksiPengangkutan) =>
    opsList.find(o => o.id === it.opsId) || activeOPS;

  const getKarungRowMetrics = (it: TransaksiPengangkutan) => {
    const opsHint = getRowOpsHint(it);
    const kw = getKarungWeights(it, opsHint);
    const isKarungItem =
      it.metodeUkur === 'karung' ||
      it.karungCampur !== undefined ||
      it.karungOrganik !== undefined;
    const bCmp = isKarungItem ? kw.bCmp : (Number(it.beratCampurKg) || 0);
    const bOrg = isKarungItem ? kw.bOrg : (Number(it.beratOrganikKg) || 0);
    const bAnorg =
      isKarungItem || it.karungAnorganik !== undefined
        ? kw.bAnorg
        : (Number(it.beratAnorganikKg) || 0);
    const totK = isKarungItem ? kw.totalKarung : (Number(it.totalKarung) || kw.totalKarung);
    const totB = Number((bCmp + bOrg + bAnorg).toFixed(1));
    return { ...kw, bCmp, bOrg, bAnorg, totK, totB };
  };

  // Metrics for Totals
  const totalKarungCampur = filteredList.reduce((s, it) => s + getKarungRowMetrics(it).kCmp, 0);
  const totalBeratCampur = filteredList.reduce((s, it) => s + getKarungRowMetrics(it).bCmp, 0);
  const totalKarungOrganik = filteredList.reduce((s, it) => s + getKarungRowMetrics(it).kOrg, 0);
  const totalBeratOrganik = filteredList.reduce((s, it) => s + getKarungRowMetrics(it).bOrg, 0);
  const totalKarungAnorganik = filteredList.reduce((s, it) => s + (Number(it.karungAnorganik) || 0), 0);
  const totalBeratAnorganik = filteredList.reduce((s, it) => s + getKarungRowMetrics(it).bAnorg, 0);
  const totalKarungSemua = Number((totalKarungCampur + totalKarungOrganik + totalKarungAnorganik).toFixed(2));
  const totalBeratSemua = filteredList.reduce((s, it) => {
    if (it.metodeUkur === 'karung' || isKarungTable) {
      return s + getKarungRowMetrics(it).totB;
    }
    return s + getPengangkutanWeightsKg(it).totalKg;
  }, 0);
  const totalPelangganServed = filteredList.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0);

  // Perhitungan Rata-rata Pelanggan Terlayani khusus Pulau Rhun: Rata-rata Zona 1 + Rata-rata Zona 2 + Rata-rata Zona 3
  const z1Items = filteredList.filter(it => it.zona === 'Zona 1');
  const z2Items = filteredList.filter(it => it.zona === 'Zona 2');
  const z3Items = filteredList.filter(it => it.zona === 'Zona 3');
  const hasZonedData = z1Items.length > 0 || z2Items.length > 0 || z3Items.length > 0;

  const avgZ1 = z1Items.length > 0 ? z1Items.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z1Items.length : 0;
  const avgZ2 = z2Items.length > 0 ? z2Items.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z2Items.length : 0;
  const avgZ3 = z3Items.length > 0 ? z3Items.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z3Items.length : 0;

  const effectiveOpsContext =
    activeOPS.id !== 'all'
      ? activeOPS
      : filterOPS !== 'all'
      ? opsList.find(o => o.id === filterOPS) || activeOPS
      : activeOPS;
  const avgServedResult = calcCombinedAvgServed(
    filteredList,
    opsList,
    filterZona !== 'all' ? undefined : effectiveOpsContext
  );
  let avgPelangganServed = 0;
  if (filterZona === 'Zona 1') {
    avgPelangganServed = Math.round(avgZ1);
  } else if (filterZona === 'Zona 2') {
    avgPelangganServed = Math.round(avgZ2);
  } else if (filterZona === 'Zona 3') {
    avgPelangganServed = Math.round(avgZ3);
  } else {
    avgPelangganServed = avgServedResult.avgServed;
  }

  // Export CSV
  const handleExportCSV = () => {
    if (isKarungTable) {
      const headers = [
        'Tanggal Kegiatan',
        ...(showZonaColumn ? ['Zona Wilayah'] : []),
        'Pelanggan Terlayani (KK)',
        ...(isOuwActive
          ? []
          : [
              'Karung Campur (bh)',
              'Berat Rata Campur (kg/krg)',
              'Total Berat Campur (kg)',
              'Karung Organik (bh)',
              'Berat Rata Organik (kg/krg)',
              'Total Berat Organik (kg)',
            ]),
        'Karung Anorganik (bh)',
        'Berat Rata Anorganik (kg/krg)',
        'Total Berat Anorganik (kg)',
        'Total Karung (bh)',
        'Total Berat Sampah (kg)',
        'Armada / Kendaraan',
        'Catatan',
      ];
      const rows = filteredList.map(it => {
        const m = getKarungRowMetrics(it);
        return [
          it.hariTanggalLabel || it.tanggal,
          ...(showZonaColumn ? [it.zona || '-'] : []),
          it.pelangganTerlayani || 0,
          ...(isOuwActive
            ? []
            : [m.kCmp, m.rCmp, m.bCmp, m.kOrg, m.rOrg, m.bOrg]),
          m.kAnorg,
          m.rAnorg,
          m.bAnorg,
          m.totK,
          m.totB,
          it.armada || resolveArmada(it),
          it.catatan || '',
        ];
      });
      downloadCSV(`Log_Sampah_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    } else {
      const headers = [
        'Tanggal Kegiatan',
        'Pelanggan Terlayani (KK)',
        'Panjang Bak (cm)',
        'Lebar Bak (cm)',
        'Tinggi Organik (cm)',
        'Densitas Organik',
        'Volume Organik (m3)',
        'Berat Organik (kg)',
        'Tinggi Anorganik (cm)',
        'Densitas Anorganik',
        'Volume Anorganik (m3)',
        'Berat Anorganik (kg)',
        'Total Berat (kg)',
        'Armada / Kendaraan',
        'Catatan',
      ];
      const rows = filteredList.map(it => [
        it.hariTanggalLabel || it.tanggal,
        it.pelangganTerlayani || 0,
        it.metodeUkur === 'karung' ? '-' : (it.panjangBakCm || 190),
        it.metodeUkur === 'karung' ? '-' : (it.lebarBakCm || 120),
        it.metodeUkur === 'karung'
          ? `${it.karungOrganik || 0} Karung`
          : it.metodeOrganik === 'timbang'
          ? 'Timbang Langsung'
          : it.ketinggianOrganikCm || 0,
        it.metodeUkur === 'karung'
          ? 'Metode Karung'
          : it.metodeOrganik === 'timbang'
          ? 'Timbang Langsung'
          : it.densitasOrganik || 320,
        it.volumeOrganikM3 || 0,
        it.beratOrganikKg || 0,
        it.metodeUkur === 'karung'
          ? `${it.karungAnorganik || 0} Karung`
          : it.metodeAnorganik === 'timbang'
          ? 'Timbang Langsung'
          : it.metodeAnorganik === 'karung'
          ? `${it.karungAnorganik || 0} Karung`
          : it.ketinggianAnorganikCm || 0,
        it.metodeUkur === 'karung'
          ? `${it.beratRataKarungAnorganik || 12} kg/krg`
          : it.metodeAnorganik === 'timbang'
          ? 'Timbang Langsung'
          : it.metodeAnorganik === 'karung'
          ? `${it.beratRataKarungAnorganik || 12} kg/krg`
          : it.densitasAnorganik || 127,
        it.volumeAnorganikM3 || 0,
        it.beratAnorganikKg || 0,
        getPengangkutanWeightsKg(it).totalKg,
        it.armada || resolveArmada(it),
        it.catatan || '',
      ]);
      downloadCSV(`Transaksi_Sampah_${activeOPS.kode}_${selectedYear}.csv`, headers, rows);
    }
  };

  // Filter data pengangkutan berdasarkan periode export PDF (tetap mengikuti filter OPS, Zona, & Pencarian aktif)
  const getExportListForPeriod = (period: ExportPDFPeriod) =>
    opsListOnly.filter(item => {
      if (!isDateInExportPeriod(item.tanggal, period)) return false;
      const matchesOPS = filterOPS === 'all' || item.opsId === filterOPS;
      const matchesZona =
        filterZona === 'all' ||
        item.zona === filterZona ||
        (filterZona !== 'all' && item.zona === 'Semua Zona (1-3)') ||
        (item.zona &&
          filterZona &&
          item.zona.toLowerCase().replace(/\s+/g, '') === filterZona.toLowerCase().replace(/\s+/g, ''));
      const matchesSearch =
        (item.hariTanggalLabel && item.hariTanggalLabel.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.armada && item.armada.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.catatan && item.catatan.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.zona && item.zona.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesOPS && matchesZona && matchesSearch;
    });

  // Buka modal pilihan periode sebelum Export PDF
  const handleExportPDF = () => {
    setIsExportPDFModalOpen(true);
  };

  // Eksekusi Export PDF sesuai periode mulai bulan - sampai bulan
  const executeExportPDF = (period: ExportPDFPeriod) => {
    const exportList = getExportListForPeriod(period);
    const periodLabel = period.periodLabel;

    const expKarungCampur = exportList.reduce((s, it) => s + getKarungRowMetrics(it).kCmp, 0);
    const expBeratCampur = exportList.reduce((s, it) => s + getKarungRowMetrics(it).bCmp, 0);
    const expKarungOrganik = exportList.reduce((s, it) => s + getKarungRowMetrics(it).kOrg, 0);
    const expBeratOrganik = exportList.reduce((s, it) => s + getKarungRowMetrics(it).bOrg, 0);
    const expKarungAnorganik = exportList.reduce((s, it) => s + (it.karungAnorganik || 0), 0);
    const expBeratAnorganik = exportList.reduce((s, it) => s + getKarungRowMetrics(it).bAnorg, 0);
    const expKarungSemua = Number((expKarungCampur + expKarungOrganik + expKarungAnorganik).toFixed(2));
    const expBeratSemua = exportList.reduce((s, it) => {
      if (it.metodeUkur === 'karung' || isKarungTable) {
        return s + getKarungRowMetrics(it).totB;
      }
      return s + getPengangkutanWeightsKg(it).totalKg;
    }, 0);
    const expTotalPelanggan = exportList.reduce((s, it) => s + (it.pelangganTerlayani || 0), 0);
    const expZ1 = exportList.filter(it => it.zona === 'Zona 1');
    const expZ2 = exportList.filter(it => it.zona === 'Zona 2');
    const expZ3 = exportList.filter(it => it.zona === 'Zona 3');
    const expHasZoned = expZ1.length > 0 || expZ2.length > 0 || expZ3.length > 0;
    const expAvgZ1 = expZ1.length > 0 ? expZ1.reduce((s, it) => s + (it.pelangganTerlayani || 0), 0) / expZ1.length : 0;
    const expAvgZ2 = expZ2.length > 0 ? expZ2.reduce((s, it) => s + (it.pelangganTerlayani || 0), 0) / expZ2.length : 0;
    const expAvgZ3 = expZ3.length > 0 ? expZ3.reduce((s, it) => s + (it.pelangganTerlayani || 0), 0) / expZ3.length : 0;

    const exportOpsObj =
      activeOPS.id !== 'all'
        ? activeOPS
        : filterOPS !== 'all'
        ? opsList.find(o => o.id === filterOPS) || activeOPS
        : activeOPS;
    const expAvgResult = calcCombinedAvgServed(exportList, opsList, exportOpsObj);
    let expAvgPelanggan = 0;
    if (filterZona === 'Zona 1') {
      expAvgPelanggan = Math.round(expAvgZ1);
    } else if (filterZona === 'Zona 2') {
      expAvgPelanggan = Math.round(expAvgZ2);
    } else if (filterZona === 'Zona 3') {
      expAvgPelanggan = Math.round(expAvgZ3);
    } else {
      expAvgPelanggan = expAvgResult.avgServed;
    }
    const isRhunExport =
      isRhun ||
      String(exportOpsObj?.id || '') === 'ops-pulau-rhun' ||
      String(exportOpsObj?.nama || '').toLowerCase().includes('rhun') ||
      String(exportOpsObj?.kode || '').toUpperCase().includes('PR') ||
      (exportList.length > 0 &&
        exportList.every(it => String(it.opsId || '').toLowerCase().includes('rhun')));
    const rhunOpsForSign =
      isRhunExport && exportOpsObj.id === 'all'
        ? opsList.find(
            o =>
              o.id === 'ops-pulau-rhun' ||
              String(o.nama || '').toLowerCase().includes('rhun') ||
              String(o.kode || '').toUpperCase().includes('PR')
          ) || exportOpsObj
        : exportOpsObj;

    const exportSignatures = isRhunExport
      ? [
          {
            topLabel: 'Diangkut / Dicatat Oleh,',
            roleTitle: 'Pengangkut Zona 1',
            name: rhunOpsForSign.petugasPengangkutZona1 || rhunOpsForSign.petugasPengangkut,
          },
          {
            topLabel: 'Diangkut / Dicatat Oleh,',
            roleTitle: 'Pengangkut Zona 2 & 3',
            name: rhunOpsForSign.petugasPengangkutZona23,
          },
          {
            topLabel: 'Disetujui Oleh,',
            roleTitle: 'Ketua OPS',
            name: rhunOpsForSign.ketua,
          },
        ]
      : [
          {
            topLabel: 'Diangkut / Dicatat Oleh,',
            roleTitle: 'Pengangkut',
            name: activeOPS.petugasPengangkut,
          },
          {
            topLabel: 'Disetujui Oleh,',
            roleTitle: 'Ketua OPS',
            name: activeOPS.ketua,
          },
        ];

    const formatDensVal = (val: number) =>
      Number.isInteger(val) ? formatNumberID(val, 0) : formatNumberID(val, 2);
    const getRowOpsObj = (it: TransaksiPengangkutan) =>
      opsList.find(o => o.id === it.opsId) || activeOPS;
    const getRowOpsDens = (it: TransaksiPengangkutan) =>
      getDefaultDensitasOPS(getRowOpsObj(it));
    const getOpsDefaultKarung = (opsObj: OPSProfile) => {
      const idLower = String(opsObj?.id || '').toLowerCase();
      const namaLower = String(opsObj?.nama || '').toLowerCase();
      const isOpsRhun = idLower.includes('rhun') || namaLower.includes('rhun');
      const isOpsOuw = idLower.includes('ouw') || namaLower.includes('ouw');
      return {
        campur: opsObj?.beratRataKarungCampurDefault || 20,
        organik: opsObj?.beratRataKarungOrganikDefault || (isOpsRhun ? 15 : 25),
        anorganik: opsObj?.beratRataKarungAnorganikDefault || (isOpsOuw ? 3.4 : 12),
      };
    };

    const buildPengangkutanFooterNotes = (preferKarungFirst: boolean): string[] => {
      let densitasNote = '';
      let karungNote = '';

      const isKarungOnlyOps = (opsObj: OPSProfile) => {
        const idLower = String(opsObj?.id || '').toLowerCase();
        const namaLower = String(opsObj?.nama || '').toLowerCase();
        return (
          idLower.includes('rhun') ||
          namaLower.includes('rhun') ||
          opsObj?.metodeUkurDefault === 'karung'
        );
      };

      const hasAnyBakRows = exportList.some(
        it =>
          it.metodeUkur !== 'karung' &&
          ((it.ketinggianOrganikCm || 0) > 0 || (it.ketinggianAnorganikCm || 0) > 0)
      );
      const hasAnyKarungRows =
        isKarungTable ||
        exportList.some(
          it =>
            it.metodeUkur === 'karung' ||
            it.metodeAnorganik === 'karung' ||
            (it.karungCampur || 0) > 0 ||
            (it.karungOrganik || 0) > 0 ||
            (it.karungAnorganik || 0) > 0
        );

      if (activeOPS.id !== 'all') {
        const activeIsKarungOnly = isKarungOnlyOps(activeOPS) || (isKarungTable && !hasAnyBakRows);

        if (!activeIsKarungOnly) {
          const activeDens = getDefaultDensitasOPS(activeOPS);
          const orgBakVals = Array.from(
            new Set(
              exportList
                .filter(it => it.metodeUkur !== 'karung' && it.metodeOrganik !== 'timbang')
                .map(it => it.densitasOrganik || getRowOpsDens(it).organik)
            )
          );
          const anorgBakVals = Array.from(
            new Set(
              exportList
                .filter(
                  it =>
                    it.metodeUkur !== 'karung' &&
                    it.metodeAnorganik !== 'karung' &&
                    it.metodeAnorganik !== 'timbang' &&
                    !((it.karungAnorganik || 0) > 0 && !(it.ketinggianAnorganikCm || 0))
                )
                .map(it => it.densitasAnorganik || getRowOpsDens(it).anorganik)
            )
          );
          const orgDisplay = (orgBakVals.length > 0 ? orgBakVals : [activeDens.organik])
            .map(v => `${formatDensVal(v)} kg/m³`)
            .join(' / ');
          const anorgDisplay = (anorgBakVals.length > 0 ? anorgBakVals : [activeDens.anorganik])
            .map(v => `${formatDensVal(v)} kg/m³`)
            .join(' / ');
          densitasNote = `Keterangan Densitas (${activeOPS.nama}):  Sampah Organik = ${orgDisplay}   |   Sampah Anorganik = ${anorgDisplay}`;
        }

        if (activeIsKarungOnly || hasAnyKarungRows) {
          const defKrg = getOpsDefaultKarung(activeOPS);
          const armadaKarungMap = new Map<
            string,
            {
              armada: string;
              campurSet: Set<number>;
              organikSet: Set<number>;
              anorganikSet: Set<number>;
            }
          >();

          exportList.forEach(it => {
            const usesKarung =
              it.metodeUkur === 'karung' ||
              it.metodeAnorganik === 'karung' ||
              (it.karungCampur || 0) > 0 ||
              (it.karungOrganik || 0) > 0 ||
              (it.karungAnorganik || 0) > 0;
            if (!usesKarung) return;

            const arm = (it.armada || resolveArmada(it) || 'Armada').trim();
            if (!armadaKarungMap.has(arm)) {
              armadaKarungMap.set(arm, {
                armada: arm,
                campurSet: new Set<number>(),
                organikSet: new Set<number>(),
                anorganikSet: new Set<number>(),
              });
            }
            const entry = armadaKarungMap.get(arm)!;
            if ((it.karungCampur || 0) > 0 && (it.beratRataKarungCampur || 0) > 0) {
              entry.campurSet.add(it.beratRataKarungCampur!);
            }
            if ((it.karungOrganik || 0) > 0 && (it.beratRataKarungOrganik || 0) > 0) {
              entry.organikSet.add(it.beratRataKarungOrganik!);
            }
            if ((it.karungAnorganik || 0) > 0 && (it.beratRataKarungAnorganik || 0) > 0) {
              entry.anorganikSet.add(it.beratRataKarungAnorganik!);
            }
          });

          const armEntries = Array.from(armadaKarungMap.values()).map(e => {
            const cmpArr =
              e.campurSet.size > 0 ? Array.from(e.campurSet) : [defKrg.campur];
            const orgArr =
              e.organikSet.size > 0 ? Array.from(e.organikSet) : [defKrg.organik];
            const anorgArr =
              e.anorganikSet.size > 0 ? Array.from(e.anorganikSet) : [defKrg.anorganik];
            return {
              armada: e.armada,
              cmpText: cmpArr.map(formatDensVal).join('/'),
              orgText: orgArr.map(formatDensVal).join('/'),
              anorgText: anorgArr.map(formatDensVal).join('/'),
            };
          });

          if (isOuwActive) {
            if (armEntries.length === 0) {
              karungNote = `Keterangan Berat per Karung (${activeOPS.nama}):  Anorganik = ${formatDensVal(defKrg.anorganik)} kg/krg`;
            } else if (armEntries.length === 1) {
              const e = armEntries[0];
              karungNote = `Keterangan Berat per Karung (${activeOPS.nama} - ${e.armada}):  Anorganik = ${e.anorgText} kg/krg`;
            } else {
              const parts = armEntries.map(
                e => `${e.armada} (Anorganik: ${e.anorgText} kg/krg)`
              );
              karungNote = `Keterangan Berat per Karung (${activeOPS.nama}):  ${parts.join('   |   ')}`;
            }
          } else if (armEntries.length === 0) {
            karungNote = `Keterangan Berat per Karung (${activeOPS.nama}):  Campur = ${formatDensVal(defKrg.campur)} kg/krg   |   Organik = ${formatDensVal(defKrg.organik)} kg/krg   |   Anorganik = ${formatDensVal(defKrg.anorganik)} kg/krg`;
          } else if (armEntries.length === 1) {
            const e = armEntries[0];
            karungNote = `Keterangan Berat per Karung (${activeOPS.nama} - ${e.armada}):  Campur = ${e.cmpText} kg/krg   |   Organik = ${e.orgText} kg/krg   |   Anorganik = ${e.anorgText} kg/krg`;
          } else {
            const parts = armEntries.map(
              e =>
                `${e.armada} (Campur: ${e.cmpText} kg/krg, Organik: ${e.orgText} kg/krg, Anorganik: ${e.anorgText} kg/krg)`
            );
            karungNote = `Keterangan Berat per Karung (${activeOPS.nama}):  ${parts.join('   |   ')}`;
          }
        }
      } else {
        const opsIdsInExport = Array.from(new Set(exportList.map(it => it.opsId).filter(Boolean)));
        const targetOpsList =
          opsIdsInExport.length > 0
            ? opsList.filter(o => opsIdsInExport.includes(o.id))
            : opsList;
        if (targetOpsList.length > 0) {
          const bakOpsList = targetOpsList.filter(o => !isKarungOnlyOps(o));
          if (bakOpsList.length > 0) {
            const opsDensParts = bakOpsList.map(o => {
              const d = getDefaultDensitasOPS(o);
              return `${o.nama} (Org: ${formatDensVal(d.organik)} kg/m³, Anorg: ${formatDensVal(d.anorganik)} kg/m³)`;
            });
            densitasNote = `Keterangan Densitas:  ${opsDensParts.join('   |   ')}`;
          }

          const karungOpsList = targetOpsList.filter(o => {
            if (isKarungOnlyOps(o)) return true;
            return exportList.some(
              it =>
                it.opsId === o.id &&
                (it.metodeUkur === 'karung' ||
                  it.metodeAnorganik === 'karung' ||
                  (it.karungCampur || 0) > 0 ||
                  (it.karungOrganik || 0) > 0 ||
                  (it.karungAnorganik || 0) > 0)
            );
          });
          if (karungOpsList.length > 0) {
            const opsKarungParts = karungOpsList.map(o => {
              const k = getOpsDefaultKarung(o);
              if (isOuwOpsObj(o)) {
                return `${o.nama} (Anorg: ${formatDensVal(k.anorganik)} kg/krg)`;
              }
              return `${o.nama} (Campur: ${formatDensVal(k.campur)}, Org: ${formatDensVal(k.organik)}, Anorg: ${formatDensVal(k.anorganik)} kg/krg)`;
            });
            karungNote = `Keterangan Berat per Karung:  ${opsKarungParts.join('   |   ')}`;
          }
        }
      }

      return (preferKarungFirst ? [karungNote, densitasNote] : [densitasNote, karungNote]).filter(
        Boolean
      );
    };

    if (isKarungTable) {
      const headers = [
        'No',
        'Tanggal',
        ...(showZonaColumn ? ['Zona'] : []),
        'KK Terlayani',
        ...(isOuwActive
          ? []
          : ['Krg Campur', 'Brt Campur (kg)', 'Krg Organik', 'Brt Organik (kg)']),
        'Krg Anorganik',
        'Brt Anorganik (kg)',
        'Total Krg',
        'Total Berat (kg)',
        'Armada',
      ];
      const rows = exportList.map((it, idx) => {
        const m = getKarungRowMetrics(it);
        return [
          idx + 1,
          it.hariTanggalLabel || it.tanggal,
          ...(showZonaColumn ? [it.zona || '-'] : []),
          it.pelangganTerlayani || 0,
          ...(isOuwActive
            ? []
            : [
                m.kCmp,
                formatNumberID(m.bCmp, 1),
                m.kOrg,
                formatNumberID(m.bOrg, 1),
              ]),
          m.kAnorg,
          formatNumberID(m.bAnorg, 1),
          m.totK,
          formatNumberID(m.totB, 1),
          it.armada || resolveArmada(it),
        ];
      });
      const footRows = [
        [
          '',
          'TOTAL AKUMULASI',
          ...(showZonaColumn ? ['-'] : []),
          `${expAvgPelanggan} KK (Rata²)`,
          ...(isOuwActive
            ? []
            : [
                expKarungCampur,
                formatNumberID(expBeratCampur, 1),
                expKarungOrganik,
                formatNumberID(expBeratOrganik, 1),
              ]),
          expKarungAnorganik,
          formatNumberID(expBeratAnorganik, 1),
          expKarungSemua,
          `${formatNumberID(expBeratSemua, 1)} kg`,
          `${exportList.length} Rit`,
        ],
      ];

      downloadPDF({
        filename: `Data_Sampah_Karung_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `LAPORAN TRANSAKSI PENGANGKUTAN SAMPAH (METODE KARUNG)`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${periodLabel}`,
        opsName: activeOPS.nama,
        orientation: 'landscape',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Total Frekuensi Angkut', value: `${exportList.length} Ritase` },
          { label: 'Total Karung Terangkut', value: `${formatNumberID(expKarungSemua, 0)} Karung` },
          { label: 'Total Berat Sampah', value: `${formatNumberID(expBeratSemua, 1)} Kg (${formatNumberID(expBeratSemua / 1000, 2)} Ton)` },
          {
            label: 'Rata-rata KK Terlayani',
            value: expAvgResult.isMultiOps
              ? `${expAvgPelanggan} KK (${expAvgResult.perOps.map(r => `${r.opsName.replace(/^OPS\s+(Negeri\s+)?/i, '')}: ${r.avgServed}`).join(' + ')})`
              : (isRhun || expHasZoned) && filterZona === 'all' && expHasZoned
              ? `${expAvgPelanggan} KK (Rata² Z1: ${Math.round(expAvgZ1)} + Z2: ${Math.round(expAvgZ2)} + Z3: ${Math.round(expAvgZ3)})`
              : `${expAvgPelanggan} KK / Rit`,
          },
        ],
        headers,
        rows,
        footRows,
        footerNotes: buildPengangkutanFooterNotes(true),
        signatures: exportSignatures,
      });
    } else {
      const headers = [
        'No',
        'Tanggal Kegiatan',
        'KK Terlayani',
        'Dimensi Bak (P×L)',
        'Tinggi Org (cm)',
        'Vol Org (m³)',
        'Berat Org (kg)',
        'Tinggi Anorg (cm)',
        'Vol Anorg (m³)',
        'Berat Anorg (kg)',
        'Total Berat (kg)',
        'Armada',
      ];
      const rows = exportList.map((it, idx) => {
        const isAnorgKrgRow =
          it.metodeUkur === 'karung' ||
          it.metodeAnorganik === 'karung' ||
          (it.metodeAnorganik !== 'timbang' && (it.karungAnorganik || 0) > 0 && !(it.ketinggianAnorganikCm || 0));

        return [
          idx + 1,
          it.hariTanggalLabel || it.tanggal,
          it.pelangganTerlayani || 0,
          it.metodeUkur === 'karung'
            ? 'Karung'
            : `${it.panjangBakCm || 190}×${it.lebarBakCm || 120} cm`,
          it.metodeUkur === 'karung'
            ? `${it.karungOrganik || 0} Krg`
            : it.metodeOrganik === 'timbang'
            ? 'Timbang'
            : it.ketinggianOrganikCm || 0,
          formatNumberID(it.volumeOrganikM3 || 0, 2),
          formatNumberID(it.beratOrganikKg || 0, 1),
          it.metodeUkur === 'karung'
            ? `${it.karungAnorganik || 0} Krg`
            : it.metodeAnorganik === 'timbang'
            ? 'Timbang'
            : isAnorgKrgRow
            ? `${it.karungAnorganik || 0} Krg`
            : it.ketinggianAnorganikCm || 0,
          formatNumberID(it.volumeAnorganikM3 || 0, 2),
          formatNumberID(it.beratAnorganikKg || 0, 1),
          formatNumberID(getPengangkutanWeightsKg(it).totalKg, 1),
          it.armada || resolveArmada(it),
        ];
      });
      const totalVolOrg = exportList.reduce((s, it) => s + (it.volumeOrganikM3 || 0), 0);
      const totalVolAnorg = exportList.reduce((s, it) => s + (it.volumeAnorganikM3 || 0), 0);

      const footRows = [
        [
          '',
          'TOTAL AKUMULASI',
          `${expAvgPelanggan} KK (Rata²)`,
          '-',
          '-',
          `${formatNumberID(totalVolOrg, 2)} m³`,
          `${formatNumberID(expBeratOrganik, 1)} kg`,
          '-',
          `${formatNumberID(totalVolAnorg, 2)} m³`,
          `${formatNumberID(expBeratAnorganik, 1)} kg`,
          `${formatNumberID(expBeratSemua, 1)} kg`,
          `${exportList.length} Rit`,
        ],
      ];

      downloadPDF({
        filename: `Data_Sampah_${activeOPS.kode}_${period.fileSuffix}.pdf`,
        title: `LAPORAN TRANSAKSI PENGANGKUTAN SAMPAH OPS`,
        subtitle: `Organisasi: ${activeOPS.nama} | Periode: ${periodLabel}`,
        opsName: activeOPS.nama,
        orientation: 'landscape',
        includeSignatures: period.includeSignatures,
        exportFormat: period.exportFormat,
        summaryItems: [
          { label: 'Total Frekuensi Angkut', value: `${exportList.length} Ritase` },
          { label: 'Total Sampah Organik', value: `${formatNumberID(expBeratOrganik, 1)} Kg` },
          { label: 'Total Sampah Anorganik', value: `${formatNumberID(expBeratAnorganik, 1)} Kg` },
          { label: 'Total Berat Sampah', value: `${formatNumberID(expBeratSemua, 1)} Kg (${formatNumberID(expBeratSemua / 1000, 2)} Ton)` },
        ],
        headers,
        rows,
        footRows,
        footerNotes: buildPengangkutanFooterNotes(false),
        signatures: exportSignatures,
      });
    }
  };

  const handleConfirmBatchDelete = () => {
    if (onDeletePengangkutanBatch && selectedIds.length > 0) {
      onDeletePengangkutanBatch(selectedIds);
      setSelectedIds([]);
      setIsBatchDeleteConfirmOpen(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Filter and Actions Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-100 text-emerald-800 rounded-lg">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              Transaksi Pengangkutan Sampah OPS
              {isRhun && (
                <span className="px-2 py-0.5 rounded-full text-2xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  OPS Pulau Rhun (Metode Karung &amp; Zona 1-3)
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {isRhun
                ? 'Pencatatan ritase sampah pemukiman berdasarkan hitungan karung (campur, organik, anorganik) & zona'
                : 'Pencatatan ritase sampah pemukiman operasional OPS terlayani'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            {MONTH_NAMES_ID.map((name, idx) => {
              const mStr = String(idx + 1).padStart(2, '0');
              return (
                <option key={mStr} value={mStr}>
                  {name}
                </option>
              );
            })}
          </select>

          {/* Filter OPS saat dalam mode 'Semua OPS' */}
          {activeOPS.id === 'all' && opsList.length > 1 && (
            <select
              value={filterOPS}
              onChange={e => setFilterOPS(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-teal-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-teal-50 text-teal-900"
              title="Filter Ritase Berdasarkan Organisasi OPS"
            >
              <option value="all">Semua OPS</option>
              {opsList.map(o => (
                <option key={o.id} value={o.id}>
                  {o.nama}
                </option>
              ))}
            </select>
          )}

          {/* Filter Zona Khusus Pulau Rhun */}
          {(isRhun || (activeOPS.id === 'all' && opsListOnly.some(it => Boolean(it.zona)))) && (
            <select
              value={filterZona}
              onChange={e => setFilterZona(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-emerald-50 text-emerald-900"
              title="Filter Ritase Berdasarkan Zona"
            >
              <option value="all">Semua Zona</option>
              <option value="Zona 1">Zona 1</option>
              <option value="Zona 2">Zona 2</option>
              <option value="Zona 3">Zona 3</option>
              <option value="Semua Zona (1-3)">Semua Zona (1-3)</option>
            </select>
          )}

          {/* Toggle format tabel jika dalam mode 'Semua OPS' */}
          {activeOPS.id === 'all' && (
            <div className="flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-100">
              <button
                type="button"
                onClick={() => setFormatViewMode('karung')}
                className={`px-2.5 py-1 text-2xs font-bold rounded-md transition-all ${
                  isKarungTable ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Log Karung (Pulau Rhun)
              </button>
              <button
                type="button"
                onClick={() => setFormatViewMode('bak')}
                className={`px-2.5 py-1 text-2xs font-bold rounded-md transition-all ${
                  !isKarungTable ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Log Dimensi Bak
              </button>
            </div>
          )}

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Cari armada, tanggal, zona..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44 focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Import Excel */}
          {onOpenImportExcel && (
            <button
              type="button"
              onClick={onOpenImportExcel}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Import Excel</span>
            </button>
          )}

          {/* Export CSV */}
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {/* Export Excel / PDF */}
          <button
            type="button"
            onClick={handleExportPDF}
            className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Export laporan dalam format Excel (.xlsx) atau PDF"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel / PDF</span>
          </button>

          {/* Add Rit Button */}
          <button
            type="button"
            onClick={onOpenAddPengangkutan}
            className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Catat Rit Sampah</span>
          </button>
        </div>
      </div>

      {/* Floating Multi-select Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 shadow-xs animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
            <span className="text-xs font-bold text-emerald-950">
              {selectedIds.length} data ritase pengangkutan dipilih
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

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {isKarungTable ? (
            /* ========================================================================= */
            /* TABEL METODE KARUNG SESUAI JENIS SAMPAH (KHUSUS OPS PULAU RHUN / KARUNG) */
            /* ========================================================================= */
            <table className="w-full text-xs text-left border-collapse min-w-[1050px]">
              <thead>
                <tr className="bg-emerald-900 text-white font-bold">
                  <th
                    rowSpan={2}
                    className="px-3 py-3 w-10 text-center bg-emerald-950 border-r border-emerald-800"
                  >
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="p-1 hover:bg-emerald-800 rounded-sm cursor-pointer transition-colors"
                      title={isAllSelected ? 'Batalkan Semua' : 'Pilih Semua'}
                    >
                      {isAllSelected ? (
                        <CheckSquare className="w-4 h-4 text-emerald-300" />
                      ) : (
                        <Square className="w-4 h-4 text-emerald-300/70" />
                      )}
                    </button>
                  </th>
                  <th
                    rowSpan={2}
                    className="px-4 py-3 bg-emerald-950 text-white font-bold text-center border-r border-emerald-800 min-w-[160px]"
                  >
                    Tanggal
                  </th>
                  {showZonaColumn && (
                    <th
                      rowSpan={2}
                      className="px-3 py-3 bg-emerald-950 text-white font-bold text-center border-r border-emerald-800 min-w-[90px]"
                    >
                      Zona
                    </th>
                  )}
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-emerald-950 text-white font-bold text-center border-r border-emerald-800 min-w-[80px]"
                  >
                    KK Terlayani
                  </th>

                  {/* Header Sampah Campur - tidak untuk OPS Ouw */}
                  {!isOuwActive && (
                  <th
                    colSpan={3}
                    className="px-3 py-2 bg-indigo-700 text-white font-extrabold text-center tracking-wide border-r border-indigo-600 uppercase"
                  >
                    Sampah Campur
                  </th>
                  )}

                  {/* Header Sampah Organik - tidak untuk OPS Ouw */}
                  {!isOuwActive && (
                  <th
                    colSpan={3}
                    className="px-3 py-2 bg-emerald-700 text-white font-extrabold text-center tracking-wide border-r border-emerald-600 uppercase"
                  >
                    Sampah Organik
                  </th>
                  )}

                  {/* Header Sampah Anorganik */}
                  <th
                    colSpan={3}
                    className="px-3 py-2 bg-amber-600 text-white font-extrabold text-center tracking-wide border-r border-amber-500 uppercase"
                  >
                    Sampah Anorganik
                  </th>

                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-800 text-teal-100 font-extrabold text-center border-r border-teal-700 min-w-[90px]"
                  >
                    Total Karung
                  </th>
                  <th
                    rowSpan={2}
                    className="px-4 py-3 bg-emerald-950 text-emerald-200 font-extrabold text-center border-r border-emerald-800 min-w-[100px]"
                  >
                    Total Berat (kg)
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-emerald-950 text-white font-bold text-center border-r border-emerald-800 min-w-[110px]"
                  >
                    Armada
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-emerald-950 text-white font-bold text-center border-r border-emerald-800 min-w-[130px]"
                  >
                    Catatan
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-3 bg-emerald-950 text-white font-bold text-center min-w-[75px]"
                  >
                    Aksi
                  </th>
                </tr>

                {/* Sub-header Karung & Berat */}
                <tr className="text-2xs font-mono font-semibold text-center border-b border-emerald-800">
                  {/* Campur Sub-headers */}
                  {!isOuwActive && (
                  <>
                  <th className="px-2 py-1.5 bg-indigo-50 text-indigo-900 border-r border-indigo-200">Karung</th>
                  <th className="px-2 py-1.5 bg-indigo-50 text-indigo-700 border-r border-indigo-200">Kg/Krg</th>
                  <th className="px-2 py-1.5 bg-indigo-100 text-indigo-950 font-bold border-r border-indigo-200">Berat (kg)</th>

                  {/* Organik Sub-headers */}
                  <th className="px-2 py-1.5 bg-emerald-50 text-emerald-900 border-r border-emerald-200">Karung</th>
                  <th className="px-2 py-1.5 bg-emerald-50 text-emerald-700 border-r border-emerald-200">Kg/Krg</th>
                  <th className="px-2 py-1.5 bg-emerald-100 text-emerald-950 font-bold border-r border-emerald-200">Berat (kg)</th>
                  </>
                  )}

                  {/* Anorganik Sub-headers */}
                  <th className="px-2 py-1.5 bg-amber-50 text-amber-900 border-r border-amber-200">Karung</th>
                  <th className="px-2 py-1.5 bg-amber-50 text-amber-700 border-r border-amber-200">Kg/Krg</th>
                  <th className="px-2 py-1.5 bg-amber-100 text-amber-950 font-bold border-r border-amber-200">Berat (kg)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={(showZonaColumn ? 18 : 17) - (isOuwActive ? 6 : 0)} className="px-4 py-12 text-center text-slate-400 font-sans">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Truck className="w-8 h-8 text-slate-300" />
                        <p className="text-sm font-medium">Belum ada catatan ritase sampah untuk periode ini.</p>
                        <button
                          type="button"
                          onClick={onOpenAddPengangkutan}
                          className="mt-2 text-xs font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                        >
                          + Catat Rit Sampah Sekarang
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedList.map(item => {
                    const isSelected = selectedIds.includes(item.id);
                    const {
                      kCmp,
                      rCmp,
                      bCmp,
                      kOrg,
                      rOrg,
                      bOrg,
                      kAnorg,
                      rAnorg,
                      bAnorg,
                      totK,
                      totB,
                    } = getKarungRowMetrics(item);

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center border-r border-slate-200">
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
                        <td className="px-4 py-2.5 font-sans font-medium text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          <div>{item.hariTanggalLabel || item.tanggal}</div>
                          {activeOPS.id === 'all' && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              {resolveOpsLabel(item.opsId)}
                            </span>
                          )}
                        </td>
                        {showZonaColumn && (
                          <td className="px-3 py-2.5 text-center font-sans font-bold border-r border-slate-200">
                            {item.zona ? (
                              <span className={`px-2 py-0.5 rounded-full text-2xs ${
                                item.zona === 'Zona 1'
                                  ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                  : item.zona === 'Zona 2'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              }`}>
                                {item.zona}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-2xs font-normal">-</span>
                            )}
                          </td>
                        )}
                        <td className="px-3 py-2.5 text-center font-bold text-slate-800 border-r border-slate-200">
                          {item.pelangganTerlayani || 0}
                        </td>

                        {/* Sampah Campur & Organik (tidak untuk OPS Ouw) */}
                        {!isOuwActive && (
                        <>
                        <td className="px-2 py-2 text-center text-indigo-900 bg-indigo-50/30 border-r border-slate-200">
                          {kCmp}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 text-2xs bg-indigo-50/30 border-r border-slate-200">
                          {rCmp}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-indigo-900 bg-indigo-50/60 border-r border-slate-200">
                          {formatNumberID(bCmp, 1)}
                        </td>

                        {/* Sampah Organik */}
                        <td className="px-2 py-2 text-center text-emerald-900 bg-emerald-50/30 border-r border-slate-200">
                          {kOrg}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 text-2xs bg-emerald-50/30 border-r border-slate-200">
                          {rOrg}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-emerald-900 bg-emerald-50/60 border-r border-slate-200">
                          {formatNumberID(bOrg, 1)}
                        </td>
                        </>
                        )}

                        {/* Sampah Anorganik */}
                        <td className="px-2 py-2 text-center text-amber-900 bg-amber-50/30 border-r border-slate-200">
                          {kAnorg}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 text-2xs bg-amber-50/30 border-r border-slate-200">
                          {rAnorg}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-amber-900 bg-amber-50/60 border-r border-slate-200">
                          {formatNumberID(bAnorg, 1)}
                        </td>

                        {/* Totals */}
                        <td className="px-3 py-2 text-center font-extrabold text-teal-900 bg-teal-50 border-r border-slate-200">
                          {totK}
                        </td>
                        <td className="px-3 py-2 text-right font-black text-emerald-950 bg-emerald-100/60 border-r border-slate-200">
                          {formatNumberID(totB, 1)}
                        </td>

                        <td className="px-3 py-2.5 font-sans text-slate-700 border-r border-slate-200">
                          {resolveArmada(item)}
                        </td>
                        <td className="px-3 py-2.5 font-sans text-slate-600 border-r border-slate-200 text-2xs">
                          {item.catatan || '-'}
                        </td>
                        <td className="px-2 py-2 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenEditPengangkutan(item)}
                              className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-sm cursor-pointer"
                              title="Edit Ritase"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-sm cursor-pointer"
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
              {filteredList.length > 0 && (
                <tfoot className="bg-emerald-950 text-white font-mono font-bold border-t-2 border-emerald-800">
                  <tr>
                    <td colSpan={showZonaColumn ? 3 : 2} className="px-4 py-3 font-sans">
                      TOTAL ({filteredList.length} RITASE)
                    </td>
                    <td className="px-3 py-3 text-center font-sans text-emerald-200">
                      <div className="font-bold">{formatNumberID(totalPelangganServed, 0)} KK</div>
                      <div className="text-[10px] text-emerald-300 font-normal mt-0.5">
                        Rata²: {formatNumberID(avgPelangganServed, 0)} KK
                      </div>
                      {avgServedResult.isMultiOps && filterZona === 'all' ? (
                        <div className="text-[9px] text-emerald-300/80 font-normal">
                          ({avgServedResult.perOps.map(r => `${r.opsName.replace(/^OPS\s+(Negeri\s+)?/i, '')}: ${r.avgServed}`).join(' + ')})
                        </div>
                      ) : (isRhun || hasZonedData) && filterZona === 'all' && hasZonedData ? (
                        <div className="text-[9px] text-emerald-300/80 font-normal">
                          (Z1:{Math.round(avgZ1)} + Z2:{Math.round(avgZ2)} + Z3:{Math.round(avgZ3)})
                        </div>
                      ) : null}
                    </td>
                    {!isOuwActive && (
                    <>
                    <td className="px-2 py-3 text-center bg-indigo-950 text-indigo-200">
                      {totalKarungCampur}
                    </td>
                    <td></td>
                    <td className="px-2 py-3 text-right bg-indigo-900 text-indigo-100">
                      {formatNumberID(totalBeratCampur, 1)} kg
                    </td>
                    <td className="px-2 py-3 text-center bg-emerald-900 text-emerald-200">
                      {totalKarungOrganik}
                    </td>
                    <td></td>
                    <td className="px-2 py-3 text-right bg-emerald-800 text-emerald-100">
                      {formatNumberID(totalBeratOrganik, 1)} kg
                    </td>
                    </>
                    )}
                    <td className="px-2 py-3 text-center bg-amber-950 text-amber-200">
                      {totalKarungAnorganik}
                    </td>
                    <td></td>
                    <td className="px-2 py-3 text-right bg-amber-900 text-amber-100">
                      {formatNumberID(totalBeratAnorganik, 1)} kg
                    </td>
                    <td className="px-3 py-3 text-center bg-teal-900 text-teal-100 font-extrabold text-sm">
                      {totalKarungSemua} Krg
                    </td>
                    <td className="px-3 py-3 text-right bg-emerald-900 text-emerald-100 text-sm font-black">
                      {formatNumberID(totalBeratSemua, 1)} kg
                    </td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            /* ========================================================================= */
            /* TABEL METODE DIMENSI BAK KENDARAAN (OPS NEGERI MAHU / OPS NEGERI OUW)     */
            /* ========================================================================= */
            <table className="w-full text-xs text-left border-collapse min-w-[1050px]">
              <thead>
                <tr className="bg-teal-800 text-white font-bold">
                  <th
                    rowSpan={2}
                    className="px-3 py-3 w-10 text-center bg-teal-900 border-r border-teal-700"
                  >
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="p-1 hover:bg-teal-700 rounded-sm cursor-pointer transition-colors"
                      title={isAllSelected ? 'Batalkan Semua' : 'Pilih Semua'}
                    >
                      {isAllSelected ? (
                        <CheckSquare className="w-4 h-4 text-teal-300" />
                      ) : (
                        <Square className="w-4 h-4 text-teal-300/70" />
                      )}
                    </button>
                  </th>
                  <th
                    rowSpan={2}
                    className="px-4 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700 min-w-[160px]"
                  >
                    Tanggal
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700 min-w-[90px]"
                  >
                    KK Terlayani
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700"
                  >
                    P (cm)
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700"
                  >
                    L (cm)
                  </th>

                  {/* Header Organik */}
                  <th
                    colSpan={4}
                    className="px-4 py-2 bg-emerald-600 text-white font-extrabold text-center tracking-wide border-r border-emerald-500 uppercase"
                  >
                    Sampah Organik
                  </th>

                  {/* Header Anorganik */}
                  <th
                    colSpan={4}
                    className="px-4 py-2 bg-yellow-400 text-slate-900 font-extrabold text-center tracking-wide border-r border-yellow-300 uppercase"
                  >
                    Sampah Anorganik
                  </th>

                  <th
                    rowSpan={2}
                    className="px-4 py-3 bg-teal-900 text-teal-100 font-extrabold text-center border-r border-teal-700 min-w-[100px]"
                  >
                    Total Berat (kg)
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700 min-w-[110px]"
                  >
                    Armada
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3 py-3 bg-teal-900 text-white font-bold text-center border-r border-teal-700 min-w-[130px]"
                  >
                    Catatan
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-3 bg-teal-900 text-white font-bold text-center min-w-[75px]"
                  >
                    Aksi
                  </th>
                </tr>

                <tr className="text-2xs font-mono font-semibold text-center border-b border-teal-700">
                  <th className="px-2 py-1.5 bg-emerald-50 text-emerald-900 border-r border-emerald-200">Tinggi (cm)</th>
                  <th className="px-2 py-1.5 bg-emerald-50 text-emerald-700 border-r border-emerald-200">Densitas</th>
                  <th className="px-2 py-1.5 bg-emerald-100 text-emerald-950 border-r border-emerald-200">Vol (m3)</th>
                  <th className="px-2 py-1.5 bg-emerald-100 text-emerald-950 font-bold border-r border-emerald-200">Berat (kg)</th>

                  <th className="px-2 py-1.5 bg-yellow-50 text-amber-900 border-r border-yellow-200">
                    Tinggi (cm) / Karung
                  </th>
                  <th className="px-2 py-1.5 bg-yellow-50 text-amber-700 border-r border-yellow-200">
                    Densitas / Kg/Krg
                  </th>
                  <th className="px-2 py-1.5 bg-yellow-100 text-amber-950 border-r border-yellow-200">Vol (m3)</th>
                  <th className="px-2 py-1.5 bg-yellow-100 text-amber-950 font-bold border-r border-yellow-200">Berat (kg)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="px-4 py-12 text-center text-slate-400 font-sans">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Truck className="w-8 h-8 text-slate-300" />
                        <p className="text-sm font-medium">Belum ada catatan ritase sampah untuk periode ini.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedList.map(item => {
                    const isSelected = selectedIds.includes(item.id);
                    const totalBerat = getPengangkutanWeightsKg(item).totalKg;
                    const isOrgTimbang = item.metodeOrganik === 'timbang';
                    const isAnorgTimbang = item.metodeAnorganik === 'timbang';
                    const isAnorgKarung =
                      !isAnorgTimbang &&
                      (item.metodeAnorganik === 'karung' ||
                        ((item.karungAnorganik || 0) > 0 && !(item.ketinggianAnorganikCm || 0)));

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center border-r border-slate-200">
                          <button
                            type="button"
                            onClick={() => handleToggleSelectRow(item.id)}
                            className="p-1 hover:bg-slate-200 rounded-sm cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-teal-700" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 font-sans font-medium text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          <div>{item.hariTanggalLabel || item.tanggal}</div>
                          {activeOPS.id === 'all' && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              {resolveOpsLabel(item.opsId)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-slate-800 border-r border-slate-200">
                          {item.pelangganTerlayani || 0}
                        </td>
                        <td className="px-3 py-2.5 text-center border-r border-slate-200 text-slate-600">
                          {item.metodeUkur === 'karung' ? '-' : (item.panjangBakCm || 190)}
                        </td>
                        <td className="px-3 py-2.5 text-center border-r border-slate-200 text-slate-600">
                          {item.metodeUkur === 'karung' ? '-' : (item.lebarBakCm || 120)}
                        </td>

                        {/* Organik (Mendukung Dimensi Bak cm, Metode Karung, maupun Timbang Langsung OPS Mahu) */}
                        <td className="px-2 py-2 text-center text-emerald-900 bg-emerald-50/30 border-r border-slate-200">
                          {item.metodeUkur === 'karung' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-200/80 text-emerald-950 font-bold text-[10px]">
                              {item.karungCampur ? `${item.karungCampur} Cmp + ${item.karungOrganik || 0} Org` : `${item.karungOrganik || 0} Krg`}
                            </span>
                          ) : isOrgTimbang ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-200/80 text-emerald-950 font-bold text-[10px]">
                              Timbang
                            </span>
                          ) : (
                            <span>{item.ketinggianOrganikCm || 0}</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 text-2xs bg-emerald-50/30 border-r border-slate-200">
                          {item.metodeUkur === 'karung'
                            ? `${item.beratRataKarungOrganik || 15} kg/krg`
                            : isOrgTimbang
                            ? 'Langsung'
                            : (item.densitasOrganik || 320)}
                        </td>
                        <td className="px-2 py-2 text-right text-emerald-950 bg-emerald-50/50 border-r border-slate-200">
                          {formatNumberID(item.volumeOrganikM3 || 0, 2)}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-emerald-900 bg-emerald-100/60 border-r border-slate-200">
                          {formatNumberID(item.beratOrganikKg || 0, 1)}
                        </td>

                        {/* Anorganik (Mendukung Dimensi Bak cm, Jumlah Karung OPS Ouw/Rhun, maupun Timbang Langsung OPS Mahu) */}
                        <td className="px-2 py-2 text-center text-amber-900 bg-yellow-50/30 border-r border-slate-200">
                          {item.metodeUkur === 'karung' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 font-bold text-[10px]">
                              {item.karungAnorganik || 0} Krg
                            </span>
                          ) : isAnorgKarung ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 font-bold text-[10px]">
                              {item.karungAnorganik || 0} Krg
                            </span>
                          ) : isAnorgTimbang ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 font-bold text-[10px]">
                              Timbang
                            </span>
                          ) : (
                            <span>{item.ketinggianAnorganikCm || 0} cm</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-500 text-2xs bg-yellow-50/30 border-r border-slate-200">
                          {item.metodeUkur === 'karung' || isAnorgKarung
                            ? `${item.beratRataKarungAnorganik || 12} kg/krg`
                            : isAnorgTimbang
                            ? 'Langsung'
                            : `${item.densitasAnorganik || 127}`}
                        </td>
                        <td className="px-2 py-2 text-right text-amber-950 bg-yellow-50/50 border-r border-slate-200">
                          {formatNumberID(item.volumeAnorganikM3 || 0, 2)}
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-amber-900 bg-yellow-100/60 border-r border-slate-200">
                          {formatNumberID(item.beratAnorganikKg || 0, 1)}
                        </td>

                        {/* Total Berat */}
                        <td className="px-4 py-2 text-right font-black text-teal-950 bg-teal-100/60 border-r border-slate-200">
                          {formatNumberID(totalBerat, 1)}
                        </td>
                        <td className="px-3 py-2.5 font-sans text-slate-700 border-r border-slate-200">
                          {resolveArmada(item)}
                        </td>
                        <td className="px-3 py-2.5 font-sans text-slate-600 border-r border-slate-200 text-2xs">
                          {item.catatan || '-'}
                        </td>
                        <td className="px-2 py-2 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenEditPengangkutan(item)}
                              className="p-1 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-sm cursor-pointer"
                              title="Edit Ritase"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-sm cursor-pointer"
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
          )}
        </div>

        {/* Pagination for Pengangkutan */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredList.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 20, 25, 50, 100]}
          itemLabel="ritase"
        />
      </div>

      {/* Confirmation: Single Delete */}
      <ModalConfirm
        isOpen={Boolean(itemToDelete)}
        title="Hapus Catatan Ritase Sampah"
        message={
          itemToDelete ? (
            <div>
              <p className="text-sm text-slate-600">
                Apakah Anda yakin ingin menghapus catatan ritase tanggal{' '}
                <strong className="text-slate-900">{itemToDelete.hariTanggalLabel || itemToDelete.tanggal}</strong>{' '}
                armada <strong className="text-slate-900">{itemToDelete.armada || 'Ritase'}</strong>?
              </p>
            </div>
          ) : null
        }
        confirmText="Ya, Hapus"
        onConfirm={() => {
          if (itemToDelete) {
            onDeletePengangkutan(itemToDelete.id);
            setSelectedIds(prev => prev.filter(id => id !== itemToDelete.id));
            setItemToDelete(null);
          }
        }}
        onCancel={() => setItemToDelete(null)}
      />

      {/* Confirmation: Batch Delete */}
      <ModalConfirm
        isOpen={isBatchDeleteConfirmOpen}
        title="Hapus Banyak Catatan Ritase Sekaligus"
        message={
          <div>
            <p className="text-sm text-slate-600">
              Apakah Anda yakin ingin menghapus <strong className="text-rose-600 font-bold">{selectedIds.length}</strong> catatan ritase sampah yang dipilih?
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Data yang terhapus tidak dapat dikembalikan dan akan disinkronkan ke Cloud Firestore.
            </p>
          </div>
        }
        confirmText={`Ya, Hapus ${selectedIds.length} Data`}
        onConfirm={handleConfirmBatchDelete}
        onCancel={() => setIsBatchDeleteConfirmOpen(false)}
      />

      {/* Modal Pilih Periode Bulan untuk Export PDF */}
      <ModalExportPDFPeriode
        isOpen={isExportPDFModalOpen}
        onClose={() => setIsExportPDFModalOpen(false)}
        onConfirm={executeExportPDF}
        title="Export PDF Transaksi Sampah"
        subtitle={activeOPS.nama}
        defaultYear={filterYear === 'all' ? selectedYear : Number(filterYear) || selectedYear}
        availableYears={availableYears.map(y => Number(y))}
        defaultStartMonth={filterMonth === 'all' ? 1 : Number(filterMonth) || 1}
        defaultEndMonth={filterMonth === 'all' ? 12 : Number(filterMonth) || 12}
        getPreviewCount={period => ({
          count: getExportListForPeriod(period).length,
          unitLabel: 'ritase',
        })}
      />
    </div>
  );
};
