import React, { useState, useEffect } from 'react';
import { TransaksiPengangkutan, OPSProfile, SumberSampah, MetodeUkurSampah } from '../../types/ops';
import { formatDateID, formatNumberID, getDefaultArmadaOPS, getArmadaOptionsOPS, getDefaultDensitasOPS } from '../../utils/format';
import {
  X,
  Truck,
  Check,
  Calculator,
  Sparkles,
  Waves,
  Recycle,
  Trash,
  Users,
  MapPin,
  Package,
  Ruler,
  Scale,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: TransaksiPengangkutan) => void;
  editingItem: TransaksiPengangkutan | null;
  activeOPS: OPSProfile;
  opsList?: OPSProfile[];
  initialSumber?: SumberSampah;
  isSuperAdmin?: boolean;
}

export const ModalFormPengangkutan: React.FC<Props> = ({
  isOpen,
  onClose,
  onSave,
  editingItem,
  activeOPS,
  opsList = [],
  initialSumber = 'Pemukiman',
  isSuperAdmin = false,
}) => {
  const [sumberSampah, setSumberSampah] = useState<SumberSampah>(
    isSuperAdmin ? initialSumber : 'Pemukiman'
  );
  const [selectedOPSId, setSelectedOPSId] = useState<string>(
    activeOPS.id !== 'all' ? activeOPS.id : (opsList[0]?.id || 'ops-ouw')
  );
  const [tanggal, setTanggal] = useState<string>(new Date().toISOString().split('T')[0]);

  // Metode ukur untuk Pemukiman: 'bak' (dimensi bak) vs 'karung' (hitung karung)
  const [metodeUkur, setMetodeUkur] = useState<MetodeUkurSampah>(activeOPS.metodeUkurDefault || 'bak');

  // Fields for Pemukiman (Metode Bak)
  const [pelangganTerlayani, setPelangganTerlayani] = useState<number>(100);
  const [panjangBakCm, setPanjangBakCm] = useState<number>(activeOPS.panjangBakDefaultCm || 190);
  const [lebarBakCm, setLebarBakCm] = useState<number>(activeOPS.lebarBakDefaultCm || 120);
  const [ketinggianOrganikCm, setKetinggianOrganikCm] = useState<number>(0);
  const [densitasOrganik, setDensitasOrganik] = useState<number>(() => getDefaultDensitasOPS(activeOPS).organik);
  const [ketinggianAnorganikCm, setKetinggianAnorganikCm] = useState<number>(0);
  const [densitasAnorganik, setDensitasAnorganik] = useState<number>(() => getDefaultDensitasOPS(activeOPS).anorganik);

  // Fields for Pemukiman (Metode Karung: Campur, Organik, Anorganik dengan berat rata-rata per jenis)
  const [karungCampur, setKarungCampur] = useState<number>(0);
  const [beratRataKarungCampur, setBeratRataKarungCampur] = useState<number>(
    activeOPS.beratRataKarungCampurDefault || 20
  );

  const [karungOrganik, setKarungOrganik] = useState<number>(0);
  const [beratRataKarungOrganik, setBeratRataKarungOrganik] = useState<number>(
    activeOPS.beratRataKarungOrganikDefault || 15
  );

  const [karungAnorganik, setKarungAnorganik] = useState<number>(0);
  const [beratRataKarungAnorganik, setBeratRataKarungAnorganik] = useState<number>(
    activeOPS.beratRataKarungAnorganikDefault || 12
  );

  // Fields for Clean-up di Pantai
  // Input: Sampah Daur Ulang, Plastik, dan Residu
  const [beratDaurUlangKg, setBeratDaurUlangKg] = useState<number>(0);
  const [beratPlastikKg, setBeratPlastikKg] = useState<number>(0);
  const [beratResiduKg, setBeratResiduKg] = useState<number>(0);
  const [lokasiPantai, setLokasiPantai] = useState<string>('Pantai Pesisir Ouw');
  const [jumlahRelawan, setJumlahRelawan] = useState<number>(25);
  const [panjangPesisirMeter, setPanjangPesisirMeter] = useState<number>(500);

  // Shared
  const [armada, setArmada] = useState<string>(() => getDefaultArmadaOPS(activeOPS));
  const [isCustomArmada, setIsCustomArmada] = useState<boolean>(false);
  const [catatan, setCatatan] = useState<string>('');
  const [zona, setZona] = useState<string>('Zona 1');

  // Khusus OPS Mahu ('bak' vs 'timbang') untuk Organik, serta OPS Ouw ('bak' vs 'karung') & OPS Mahu ('bak' vs 'timbang') untuk Anorganik
  const [metodeOrganik, setMetodeOrganik] = useState<'bak' | 'timbang'>('bak');
  const [beratOrganikTimbangKg, setBeratOrganikTimbangKg] = useState<number>(0);
  const [metodeAnorganik, setMetodeAnorganik] = useState<'bak' | 'karung' | 'timbang'>('bak');
  const [karungAnorganikOuw, setKarungAnorganikOuw] = useState<number>(0);
  const [beratAnorganikTimbangKg, setBeratAnorganikTimbangKg] = useState<number>(0);

  const isOuwOps = (ops?: OPSProfile) =>
    Boolean(
      ops &&
        ((ops.nama || '').toLowerCase().includes('ouw') ||
          (ops.kode || '').toUpperCase().includes('OUW') ||
          (ops.id || '').toLowerCase().includes('ouw'))
    );

  const isMahuOps = (ops?: OPSProfile) =>
    Boolean(
      ops &&
        (ops.id === 'ops-mahu' ||
          ops.id === 'ops-mh' ||
          (ops.id || '').toLowerCase().includes('mahu') ||
          (ops.nama || '').toLowerCase().includes('mahu') ||
          (ops.wilayah || '').toLowerCase().includes('mahu') ||
          (ops.kode || '').toUpperCase().includes('MH'))
    );

  const isRhunOps = (ops?: OPSProfile) =>
    Boolean(
      ops &&
        (ops.id === 'ops-pulau-rhun' ||
          (ops.id || '').toLowerCase().includes('rhun') ||
          (ops.nama || '').toLowerCase().includes('rhun') ||
          (ops.kode || '').toUpperCase().includes('PR') ||
          (ops.wilayah || '').toLowerCase().includes('rhun'))
    );

  const getDefaultOrgKarungKg = (ops?: OPSProfile) => {
    if (isRhunOps(ops)) {
      const val = ops?.beratRataKarungOrganikDefault;
      return !val || val === 25 || val === 12 ? 15 : val;
    }
    return ops?.beratRataKarungOrganikDefault || 25;
  };

  const getDefaultAnorgKarungKg = (ops?: OPSProfile) => {
    if (isOuwOps(ops)) {
      const val = ops?.beratRataKarungAnorganikDefault;
      return !val || val === 12 ? 3.4 : val;
    }
    return ops?.beratRataKarungAnorganikDefault || 12;
  };

  // Deteksi khusus OPS Pulau Rhun, OPS Ouw, & OPS Mahu
  const currentSelectedOps =
    activeOPS.id !== 'all' ? activeOPS : (opsList.find(o => o.id === selectedOPSId) || activeOPS);
  const isPulauRhun =
    (currentSelectedOps.nama || '').toLowerCase().includes('rhun') ||
    (currentSelectedOps.kode || '').toUpperCase().includes('PR') ||
    (currentSelectedOps.wilayah || '').toLowerCase().includes('rhun') ||
    (activeOPS.nama || '').toLowerCase().includes('rhun') ||
    (activeOPS.kode || '').toUpperCase().includes('PR');

  const isOuw = isOuwOps(currentSelectedOps) || isOuwOps(activeOPS);
  const isMahu = isMahuOps(currentSelectedOps) || isMahuOps(activeOPS);

  useEffect(() => {
    const targetOpsId = editingItem
      ? editingItem.opsId
      : activeOPS.id !== 'all'
      ? activeOPS.id
      : opsList[0]?.id || 'ops-ouw';
    setSelectedOPSId(targetOpsId);

    if (editingItem) {
      setSumberSampah(editingItem.sumberSampah || 'Pemukiman');
      setMetodeUkur(editingItem.metodeUkur || activeOPS.metodeUkurDefault || 'bak');
      setTanggal(editingItem.tanggal);
      setCatatan(editingItem.catatan || '');
      const itemOps = opsList.find(o => o.id === editingItem.opsId) || activeOPS;
      const initialArmadaVal =
        editingItem.armada ||
        (editingItem.sumberSampah === 'Clean-up Pantai' ? 'Tim Relawan Clean-up' : getDefaultArmadaOPS(itemOps));
      setArmada(initialArmadaVal);
      setIsCustomArmada(false);
      setZona(editingItem.zona || 'Zona 1');

      if (editingItem.sumberSampah === 'Clean-up Pantai') {
        setBeratDaurUlangKg(editingItem.beratDaurUlangKg || 0);
        setBeratPlastikKg(editingItem.beratPlastikKg || 0);
        setBeratResiduKg(editingItem.beratResiduKg || 0);
        setLokasiPantai(editingItem.lokasiPantai || 'Pantai Pesisir Ouw');
        setJumlahRelawan(editingItem.jumlahRelawan || editingItem.pelangganTerlayani || 25);
        setPanjangPesisirMeter(editingItem.panjangPesisirMeter || 500);
      } else {
        setPelangganTerlayani(editingItem.pelangganTerlayani);
        // Bak
        setPanjangBakCm(editingItem.panjangBakCm || activeOPS.panjangBakDefaultCm || 190);
        setLebarBakCm(editingItem.lebarBakCm || activeOPS.lebarBakDefaultCm || 120);
        setKetinggianOrganikCm(editingItem.ketinggianOrganikCm || 0);
        setDensitasOrganik(editingItem.densitasOrganik || 320);
        setKetinggianAnorganikCm(editingItem.ketinggianAnorganikCm || 0);
        setDensitasAnorganik(editingItem.densitasAnorganik || 127);
        // Karung
        setKarungCampur(editingItem.karungCampur || 0);
        setBeratRataKarungCampur(editingItem.beratRataKarungCampur || activeOPS.beratRataKarungCampurDefault || 20);
        setKarungOrganik(editingItem.karungOrganik || 0);
        setBeratRataKarungOrganik(
          editingItem.beratRataKarungOrganik || getDefaultOrgKarungKg(itemOps)
        );
        setKarungAnorganik(editingItem.karungAnorganik || 0);
        setBeratRataKarungAnorganik(
          editingItem.beratRataKarungAnorganik || getDefaultAnorgKarungKg(itemOps)
        );

        // Khusus OPS Mahu (timbang langsung) metode organik
        const isItemOrgTimbang = editingItem.metodeOrganik === 'timbang';
        setMetodeOrganik(isItemOrgTimbang ? 'timbang' : 'bak');
        setBeratOrganikTimbangKg(isItemOrgTimbang ? (editingItem.beratOrganikKg || 0) : 0);

        // Khusus OPS Ouw (karung) & OPS Mahu (timbang langsung) metode anorganik
        const isItemAnorgTimbang = editingItem.metodeAnorganik === 'timbang';
        const isItemAnorgKarung =
          editingItem.metodeAnorganik === 'karung' ||
          ((editingItem.karungAnorganik || 0) > 0 && !(editingItem.ketinggianAnorganikCm && editingItem.ketinggianAnorganikCm > 0));
        setMetodeAnorganik(
          isItemAnorgTimbang ? 'timbang' : isItemAnorgKarung ? 'karung' : (editingItem.metodeAnorganik || 'bak')
        );
        setKarungAnorganikOuw(editingItem.karungAnorganik || 0);
        setBeratAnorganikTimbangKg(isItemAnorgTimbang ? (editingItem.beratAnorganikKg || 0) : 0);
      }
    } else {
      const targetOpsObj =
        activeOPS.id !== 'all' ? activeOPS : (opsList.find(o => o.id === targetOpsId) || activeOPS);
      const targetIsRhun =
        (targetOpsObj.nama || '').toLowerCase().includes('rhun') ||
        (targetOpsObj.kode || '').toUpperCase().includes('PR') ||
        (targetOpsObj.wilayah || '').toLowerCase().includes('rhun');
      const measuredDens = getDefaultDensitasOPS(targetOpsObj);

      setSumberSampah(isSuperAdmin ? initialSumber : 'Pemukiman');
      const defaultMet = (targetIsRhun || targetOpsObj.metodeUkurDefault === 'karung') ? 'karung' : (targetOpsObj.metodeUkurDefault || 'bak');
      setMetodeUkur(defaultMet);
      setTanggal(new Date().toISOString().split('T')[0]);
      setPelangganTerlayani(isOuwOps(targetOpsObj) ? 109 : 115);
      // Bak Defaults (gunakan densitas hasil pengukuran lapangan untuk transaksi baru)
      setPanjangBakCm(targetOpsObj.panjangBakDefaultCm || 190);
      setLebarBakCm(targetOpsObj.lebarBakDefaultCm || 120);
      setKetinggianOrganikCm(0);
      setDensitasOrganik(measuredDens.organik);
      setKetinggianAnorganikCm(0);
      setDensitasAnorganik(measuredDens.anorganik);
      // Khusus OPS Mahu metode organik default
      const rawDefaultOrg = targetOpsObj.metodeOrganikDefault || 'bak';
      setMetodeOrganik(
        rawDefaultOrg === 'timbang' && !isMahuOps(targetOpsObj) ? 'bak' : rawDefaultOrg
      );
      setBeratOrganikTimbangKg(0);
      // Khusus OPS Ouw & OPS Mahu metode anorganik default
      const rawDefaultAnorg = targetOpsObj.metodeAnorganikDefault || 'bak';
      setMetodeAnorganik(
        rawDefaultAnorg === 'karung' && !isOuwOps(targetOpsObj)
          ? 'bak'
          : rawDefaultAnorg === 'timbang' && !isMahuOps(targetOpsObj)
          ? 'bak'
          : rawDefaultAnorg
      );
      setKarungAnorganikOuw(0);
      setBeratAnorganikTimbangKg(0);
      // Karung Defaults
      setKarungCampur(0);
      setBeratRataKarungCampur(targetOpsObj.beratRataKarungCampurDefault || 20);
      setKarungOrganik(0);
      setBeratRataKarungOrganik(getDefaultOrgKarungKg(targetOpsObj));
      setKarungAnorganik(0);
      setBeratRataKarungAnorganik(getDefaultAnorgKarungKg(targetOpsObj));

      // Clean-up defaults
      setBeratDaurUlangKg(25);
      setBeratPlastikKg(50);
      setBeratResiduKg(15);
      setLokasiPantai('Pantai Pesisir Ouw');
      setJumlahRelawan(25);
      setPanjangPesisirMeter(500);

      setArmada(
        initialSumber === 'Clean-up Pantai'
          ? 'Tim Relawan Clean-up'
          : getDefaultArmadaOPS(targetOpsObj)
      );
      setIsCustomArmada(false);
      setCatatan('');
      setZona('Zona 1');
    }
  }, [editingItem, isOpen, activeOPS, initialSumber, opsList]);

  if (!isOpen) return null;

  // Real-time calculations for Pemukiman (Metode Bak, plus opsi Timbang Langsung untuk OPS Mahu)
  const isOrgTimbangMode = isMahu && metodeOrganik === 'timbang';
  const beratOrganik = isOrgTimbangMode
    ? Number(beratOrganikTimbangKg) || 0
    : ((panjangBakCm * lebarBakCm * (ketinggianOrganikCm || 0)) / 1000000) * densitasOrganik;
  const volOrganik = isOrgTimbangMode
    ? (densitasOrganik > 0 ? beratOrganik / densitasOrganik : 0)
    : (panjangBakCm * lebarBakCm * (ketinggianOrganikCm || 0)) / 1000000;

  // Khusus Anorganik (Mendukung Dimensi Bak, Hitung Karung untuk OPS Ouw, atau Timbang Langsung untuk OPS Mahu)
  const isAnorgKarungMode = isOuw && metodeAnorganik === 'karung';
  const isAnorgTimbangMode = isMahu && metodeAnorganik === 'timbang';
  const beratAnorganik = isAnorgKarungMode
    ? (Number(karungAnorganikOuw) || 0) * (Number(beratRataKarungAnorganik) || getDefaultAnorgKarungKg(currentSelectedOps))
    : isAnorgTimbangMode
    ? Number(beratAnorganikTimbangKg) || 0
    : ((panjangBakCm * lebarBakCm * (ketinggianAnorganikCm || 0)) / 1000000) * densitasAnorganik;
  const volAnorganik = isAnorgKarungMode
    ? (densitasAnorganik > 0 ? (beratAnorganik / densitasAnorganik) : (Number(karungAnorganikOuw) || 0) * 0.05)
    : isAnorgTimbangMode
    ? (densitasAnorganik > 0 ? (beratAnorganik / densitasAnorganik) : 0)
    : (panjangBakCm * lebarBakCm * (ketinggianAnorganikCm || 0)) / 1000000;

  const totalBeratBak = beratOrganik + beratAnorganik;
  const totalVolumeBak = volOrganik + volAnorganik;

  // Real-time calculations for Pemukiman (Metode Karung)
  const effectiveKarungCampur = isOuw ? 0 : (Number(karungCampur) || 0);
  const effectiveKarungOrganik = isOuw ? 0 : (Number(karungOrganik) || 0);
  const effectiveKarungAnorganik = Number(karungAnorganik) || 0;
  const beratCampurHasil = effectiveKarungCampur * (Number(beratRataKarungCampur) || 0);
  const beratOrganikKarungHasil = effectiveKarungOrganik * (Number(beratRataKarungOrganik) || 0);
  const beratAnorganikKarungHasil = effectiveKarungAnorganik * (Number(beratRataKarungAnorganik) || 0);
  const totalKarungHitung = Number(
    (effectiveKarungCampur + effectiveKarungOrganik + effectiveKarungAnorganik).toFixed(2)
  );
  const totalBeratKarungHasil = beratCampurHasil + beratOrganikKarungHasil + beratAnorganikKarungHasil;

  // Real-time calculations for Clean-up di Pantai
  const cleanDaur = Number(beratDaurUlangKg || 0);
  const cleanPlastik = Number(beratPlastikKg || 0);
  const cleanResidu = Number(beratResiduKg || 0);
  const totalBeratCleanUp = cleanDaur + cleanPlastik + cleanResidu;
  const daurPct = totalBeratCleanUp > 0 ? ((cleanDaur / totalBeratCleanUp) * 100).toFixed(1) : '0';
  const plastikPct = totalBeratCleanUp > 0 ? ((cleanPlastik / totalBeratCleanUp) * 100).toFixed(1) : '0';
  const residuPct = totalBeratCleanUp > 0 ? ((cleanResidu / totalBeratCleanUp) * 100).toFixed(1) : '0';
  const perRelawanKg = jumlahRelawan > 0 ? (totalBeratCleanUp / jumlahRelawan).toFixed(1) : '0';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const targetOps = editingItem
      ? editingItem.opsId
      : activeOPS.id !== 'all'
      ? activeOPS.id
      : selectedOPSId && selectedOPSId !== 'all'
      ? selectedOPSId
      : opsList[0]?.id || 'ops-ouw';
    const targetOpsObj = opsList.find(o => o.id === targetOps) || activeOPS;
    const defaultArmadaForTarget = getDefaultArmadaOPS(targetOpsObj);

    const zonaValue = isPulauRhun ? (zona || 'Zona 1') : undefined;

    if (sumberSampah === 'Clean-up Pantai') {
      const payload: TransaksiPengangkutan = {
        id: editingItem ? editingItem.id : 'angkut-cleanup-' + Date.now(),
        opsId: 'cleanup-mandiri',
        tanggal,
        hariTanggalLabel: formatDateID(tanggal),
        sumberSampah: 'Clean-up Pantai',
        zona: zonaValue,
        lokasiPantai: lokasiPantai.trim() || 'Pantai Pesisir',
        jumlahRelawan: Number(jumlahRelawan) || 0,
        panjangPesisirMeter: Number(panjangPesisirMeter) || 0,
        beratDaurUlangKg: Number(cleanDaur.toFixed(1)),
        beratPlastikKg: Number(cleanPlastik.toFixed(1)),
        beratResiduKg: Number(cleanResidu.toFixed(1)),
        pelangganTerlayani: Number(jumlahRelawan) || 0,
        // Compatibility values:
        panjangBakCm: 0,
        lebarBakCm: 0,
        ketinggianOrganikCm: 0,
        densitasOrganik: 320,
        volumeOrganikM3: Number((cleanResidu / 250).toFixed(2)),
        beratOrganikKg: Number(cleanResidu.toFixed(1)),
        ketinggianAnorganikCm: 0,
        densitasAnorganik: 127,
        volumeAnorganikM3: Number(((cleanDaur + cleanPlastik) / 127).toFixed(2)),
        beratAnorganikKg: Number((cleanDaur + cleanPlastik).toFixed(1)),
        armada: armada.trim() || 'Tim Clean-up Relawan',
        catatan,
      };
      onSave(payload);
    } else if (metodeUkur === 'karung') {
      // Pemukiman dengan Alat Ukur Karung (Campur, Organik, Anorganik)
      // Berat per jenis = jumlah karung × berat rata per karung sesuai jenisnya
      const finalOrg = Number(beratOrganikKarungHasil.toFixed(1));
      const finalAnorg = Number(beratAnorganikKarungHasil.toFixed(1));

      const payload: TransaksiPengangkutan = {
        id: editingItem ? editingItem.id : 'angkut-karung-' + Date.now(),
        opsId: targetOps,
        tanggal,
        hariTanggalLabel: formatDateID(tanggal),
        sumberSampah: 'Pemukiman',
        metodeUkur: 'karung',
        zona: zonaValue,
        pelangganTerlayani: Number(pelangganTerlayani) || 0,
        // Detail Karung
        karungCampur: effectiveKarungCampur,
        beratRataKarungCampur: Number(beratRataKarungCampur) || 20,
        beratCampurKg: Number(beratCampurHasil.toFixed(1)),
        karungOrganik: effectiveKarungOrganik,
        beratRataKarungOrganik: Number(beratRataKarungOrganik) || getDefaultOrgKarungKg(currentSelectedOps),
        karungAnorganik: effectiveKarungAnorganik,
        beratRataKarungAnorganik: Number(beratRataKarungAnorganik) || getDefaultAnorgKarungKg(currentSelectedOps),
        totalKarung: totalKarungHitung,
        // Berat masing-masing kategori (murni sesuai jumlah karung * berat per karung)
        beratOrganikKg: finalOrg,
        beratAnorganikKg: finalAnorg,
        volumeOrganikM3: Number((finalOrg / 320).toFixed(2)),
        volumeAnorganikM3: Number((finalAnorg / 127).toFixed(2)),
        panjangBakCm: 0,
        lebarBakCm: 0,
        ketinggianOrganikCm: 0,
        densitasOrganik: 320,
        ketinggianAnorganikCm: 0,
        densitasAnorganik: 127,
        armada: armada.trim() || defaultArmadaForTarget,
        catatan,
      };
      onSave(payload);
    } else {
      // Pemukiman dengan Dimensi Bak Kendaraan (dan opsi Timbang Langsung untuk OPS Mahu / Karung Anorganik untuk OPS Ouw)
      const resolvedMetodeOrganik: 'bak' | 'timbang' = isOrgTimbangMode ? 'timbang' : 'bak';
      const resolvedMetodeAnorganik: 'bak' | 'karung' | 'timbang' = isAnorgKarungMode
        ? 'karung'
        : isAnorgTimbangMode
        ? 'timbang'
        : 'bak';
      const payload: TransaksiPengangkutan = {
        id: editingItem ? editingItem.id : 'angkut-' + Date.now(),
        opsId: targetOps,
        tanggal,
        hariTanggalLabel: formatDateID(tanggal),
        sumberSampah: 'Pemukiman',
        metodeUkur: 'bak',
        metodeOrganik: resolvedMetodeOrganik,
        metodeAnorganik: resolvedMetodeAnorganik,
        zona: zonaValue,
        pelangganTerlayani: Number(pelangganTerlayani) || 0,
        panjangBakCm: Number(panjangBakCm) || 190,
        lebarBakCm: Number(lebarBakCm) || 120,
        ketinggianOrganikCm: isOrgTimbangMode ? 0 : (Number(ketinggianOrganikCm) || 0),
        densitasOrganik: Number(densitasOrganik) || 320,
        volumeOrganikM3: Number(volOrganik.toFixed(2)),
        beratOrganikKg: Number(beratOrganik.toFixed(1)),
        ketinggianAnorganikCm:
          isAnorgKarungMode || isAnorgTimbangMode ? 0 : (Number(ketinggianAnorganikCm) || 0),
        densitasAnorganik: Number(densitasAnorganik) || 127,
        karungAnorganik: isAnorgKarungMode ? (Number(karungAnorganikOuw) || 0) : undefined,
        beratRataKarungAnorganik: isAnorgKarungMode
          ? (Number(beratRataKarungAnorganik) || getDefaultAnorgKarungKg(currentSelectedOps))
          : undefined,
        volumeAnorganikM3: Number(volAnorganik.toFixed(2)),
        beratAnorganikKg: Number(beratAnorganik.toFixed(1)),
        armada: armada.trim() || defaultArmadaForTarget,
        catatan,
      };
      onSave(payload);
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[82dvh] sm:max-h-[88vh]">
        {/* Header */}
        <div
          className={`px-4 py-3 sm:px-6 sm:py-4 text-white flex items-center justify-between transition-colors shrink-0 ${
            sumberSampah === 'Clean-up Pantai' ? 'bg-cyan-800' : 'bg-teal-800'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="p-1.5 sm:p-2 rounded-lg bg-white/10 shrink-0">
              {sumberSampah === 'Clean-up Pantai' ? (
                <Waves className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-200" />
              ) : metodeUkur === 'karung' ? (
                <Package className="w-4 h-4 sm:w-5 sm:h-5 text-teal-200" />
              ) : (
                <Truck className="w-4 h-4 sm:w-5 sm:h-5 text-teal-200" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-xs sm:text-base leading-tight truncate">
                {editingItem
                  ? `Edit ${
                      sumberSampah === 'Clean-up Pantai'
                        ? 'Aksi Clean-up Pantai'
                        : metodeUkur === 'karung'
                        ? 'Pengangkutan Sampah (Karung)'
                        : 'Ritase Pengangkutan (Bak)'
                    }`
                  : `Catat ${
                      sumberSampah === 'Clean-up Pantai'
                        ? 'Aksi Clean-up di Pantai'
                        : metodeUkur === 'karung'
                        ? 'Pengangkutan Sampah (Karung)'
                        : 'Pengangkutan Sampah Harian'
                    }`}
              </h3>
              <p className="text-[10px] sm:text-xs text-white/80 truncate">
                {sumberSampah === 'Clean-up Pantai'
                  ? 'Program Mandiri Non-OPS • Pesisir & Komunitas'
                  : activeOPS.nama}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/70 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 overscroll-contain">
          {sumberSampah !== 'Clean-up Pantai' && (
            activeOPS.id === 'all' && opsList.length > 1 ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Pilih Organisasi (OPS Penanggung Jawab) *
                </label>
                <select
                  value={selectedOPSId}
                  onChange={e => {
                    const nextOpsId = e.target.value;
                    setSelectedOPSId(nextOpsId);
                    if (!editingItem) {
                      const nextOps = opsList.find(o => o.id === nextOpsId);
                      if (nextOps) {
                        const nextDens = getDefaultDensitasOPS(nextOps);
                        setArmada(getDefaultArmadaOPS(nextOps));
                        setIsCustomArmada(false);
                        setMetodeUkur(nextOps.metodeUkurDefault || 'bak');
                        const nextOrgDef = nextOps.metodeOrganikDefault || 'bak';
                        setMetodeOrganik(
                          nextOrgDef === 'timbang' && !isMahuOps(nextOps) ? 'bak' : nextOrgDef
                        );
                        setBeratOrganikTimbangKg(0);
                        const nextAnorgDef = nextOps.metodeAnorganikDefault || 'bak';
                        setMetodeAnorganik(
                          nextAnorgDef === 'karung' && !isOuwOps(nextOps)
                            ? 'bak'
                            : nextAnorgDef === 'timbang' && !isMahuOps(nextOps)
                            ? 'bak'
                            : nextAnorgDef
                        );
                        setBeratAnorganikTimbangKg(0);
                        setPanjangBakCm(nextOps.panjangBakDefaultCm || 190);
                        setLebarBakCm(nextOps.lebarBakDefaultCm || 120);
                        setDensitasOrganik(nextDens.organik);
                        setDensitasAnorganik(nextDens.anorganik);
                        setBeratRataKarungCampur(nextOps.beratRataKarungCampurDefault || 20);
                        setBeratRataKarungOrganik(getDefaultOrgKarungKg(nextOps));
                        setBeratRataKarungAnorganik(getDefaultAnorgKarungKg(nextOps));
                      }
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 bg-white rounded-lg focus:ring-2 focus:ring-teal-500 font-semibold text-slate-900"
                >
                  {opsList.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.nama} ({o.kode})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="p-2.5 bg-teal-50/90 border border-teal-200 rounded-lg flex items-center justify-between text-xs">
                <span className="text-teal-900 font-semibold flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-teal-700" />
                  Wilayah / Organisasi OPS Penanggung Jawab:
                </span>
                <span className="font-bold text-teal-950 bg-white px-2.5 py-1 rounded border border-teal-200 shadow-2xs">
                  {activeOPS.nama} ({activeOPS.kode})
                </span>
              </div>
            )
          )}

          {/* ============================================================== */}
          {/* JIKA SUMBER SAMPAH: AKSI CLEAN-UP DI PANTAI                    */}
          {/* ============================================================== */}
          {sumberSampah === 'Clean-up Pantai' ? (
            <div className="space-y-4">
              <div className="p-3.5 bg-cyan-50 border border-cyan-200 rounded-xl flex items-center gap-3">
                <div className="p-2.5 bg-cyan-600 text-white rounded-lg">
                  <Waves className="w-5 h-5" />
                </div>
                <div className="text-xs">
                  <h4 className="font-bold text-cyan-950">Aksi Pembersihan Pantai &amp; Pesisir Laut</h4>
                  <p className="text-cyan-800">
                    Input hasil timbangan sampah dari aksi clean-up: sampah daur ulang, plastik, dan residu.
                  </p>
                </div>
              </div>

              {/* Row 1: Tanggal, Lokasi Pantai, Armada/Tim */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Tanggal Kegiatan *
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const parts = tanggal.split('-');
                          const monthDay = parts.length === 3 ? `${parts[1]}-${parts[2]}` : '08-15';
                          setTanggal(`2025-${monthDay}`);
                        }}
                        className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold cursor-pointer transition-colors border ${
                          tanggal.startsWith('2025')
                            ? 'bg-cyan-700 text-white border-cyan-800'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-300'
                        }`}
                        title="Ubah tahun kegiatan ke 2025"
                      >
                        2025
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parts = tanggal.split('-');
                          const monthDay = parts.length === 3 ? `${parts[1]}-${parts[2]}` : '08-15';
                          setTanggal(`2026-${monthDay}`);
                        }}
                        className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold cursor-pointer transition-colors border ${
                          tanggal.startsWith('2026')
                            ? 'bg-cyan-700 text-white border-cyan-800'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-300'
                        }`}
                        title="Ubah tahun kegiatan ke 2026"
                      >
                        2026
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={e => setTanggal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 font-medium font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-cyan-600" />
                    Lokasi Pantai / Pesisir *
                  </label>
                  <input
                    type="text"
                    required
                    value={lokasiPantai}
                    onChange={e => setLokasiPantai(e.target.value)}
                    placeholder="Contoh: Pantai Ouw / Pesisir Barat"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Tim / Kendaraan Pengangkut
                  </label>
                  <input
                    type="text"
                    value={armada}
                    onChange={e => setArmada(e.target.value)}
                    placeholder="Contoh: Pick-Up Relawan Clean-up"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>

              {/* Row 2: Partisipan & Panjang Pantai */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-cyan-600" />
                    Jumlah Relawan / Peserta (Orang) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={jumlahRelawan}
                    onChange={e => setJumlahRelawan(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 font-mono"
                    placeholder="25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Panjang Garis Pantai (Meter)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={panjangPesisirMeter}
                    onChange={e => setPanjangPesisirMeter(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500 font-mono"
                    placeholder="500"
                  />
                </div>
              </div>

              {/* Tiga Kategori Sampah yang Diminta: Daur Ulang, Plastik, Residu */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Input Sampah Hasil Clean-up (Kilogram / Kg)
                  </span>
                  <span className="text-xs text-slate-500">Timbangan Langsung di Lokasi</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* 1. Sampah Daur Ulang */}
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                        <Recycle className="w-4 h-4 text-emerald-600" />
                        1. Daur Ulang
                      </span>
                      <span className="text-2xs font-semibold px-2 py-0.5 bg-emerald-200 text-emerald-800 rounded-full">
                        {daurPct}%
                      </span>
                    </div>
                    <p className="text-2xs text-emerald-700">Kardus, kertas, botol kaca, kaleng &amp; logam</p>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required
                        value={beratDaurUlangKg}
                        onChange={e => setBeratDaurUlangKg(Number(e.target.value))}
                        className="w-full px-3 py-2 text-base font-bold text-emerald-950 border border-emerald-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 font-mono pr-10"
                        placeholder="0.0"
                      />
                      <span className="absolute right-3 top-2.5 text-xs font-bold text-emerald-600">Kg</span>
                    </div>
                  </div>

                  {/* 2. Sampah Plastik */}
                  <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded-full bg-sky-500 flex items-center justify-center text-white text-2xs font-bold">
                          P
                        </span>
                        2. Sampah Plastik
                      </span>
                      <span className="text-2xs font-semibold px-2 py-0.5 bg-sky-200 text-sky-800 rounded-full">
                        {plastikPct}%
                      </span>
                    </div>
                    <p className="text-2xs text-sky-700">Botol PET, tutup botol, kantong kresek, sachet, cup</p>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required
                        value={beratPlastikKg}
                        onChange={e => setBeratPlastikKg(Number(e.target.value))}
                        className="w-full px-3 py-2 text-base font-bold text-sky-950 border border-sky-300 rounded-lg bg-white focus:ring-2 focus:ring-sky-500 font-mono pr-10"
                        placeholder="0.0"
                      />
                      <span className="absolute right-3 top-2.5 text-xs font-bold text-sky-600">Kg</span>
                    </div>
                  </div>

                  {/* 3. Sampah Residu */}
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                        <Trash className="w-4 h-4 text-rose-600" />
                        3. Sampah Residu
                      </span>
                      <span className="text-2xs font-semibold px-2 py-0.5 bg-rose-200 text-rose-800 rounded-full">
                        {residuPct}%
                      </span>
                    </div>
                    <p className="text-2xs text-rose-700">Puntung, kain/jaring usang, styrofoam, sampah kotor</p>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        required
                        value={beratResiduKg}
                        onChange={e => setBeratResiduKg(Number(e.target.value))}
                        className="w-full px-3 py-2 text-base font-bold text-rose-950 border border-rose-300 rounded-lg bg-white focus:ring-2 focus:ring-rose-500 font-mono pr-10"
                        placeholder="0.0"
                      />
                      <span className="absolute right-3 top-2.5 text-xs font-bold text-rose-600">Kg</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean-up Total Summary Card */}
              <div className="p-4 bg-cyan-950 text-white rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Waves className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-semibold text-cyan-200">
                      Total Sampah Terangkat dari Pantai:
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-extrabold text-cyan-300 font-mono">
                      {formatNumberID(totalBeratCleanUp, 1)} Kg
                    </span>
                    <span className="text-xs text-cyan-400 ml-1.5">
                      ({formatNumberID(totalBeratCleanUp / 1000, 2)} Ton)
                    </span>
                  </div>
                </div>

                <div className="w-full bg-cyan-900/80 h-2.5 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${daurPct}%` }}
                    className="bg-emerald-400 h-full"
                    title={`Daur Ulang: ${daurPct}%`}
                  />
                  <div
                    style={{ width: `${plastikPct}%` }}
                    className="bg-sky-400 h-full"
                    title={`Plastik: ${plastikPct}%`}
                  />
                  <div
                    style={{ width: `${residuPct}%` }}
                    className="bg-rose-400 h-full"
                    title={`Residu: ${residuPct}%`}
                  />
                </div>

                <div className="flex items-center justify-between text-2xs text-cyan-200 pt-1">
                  <span>
                    Efisiensi: <strong>{perRelawanKg} Kg/relawan</strong>
                  </span>
                  <span>
                    Pesisir: <strong>{panjangPesisirMeter} meter</strong>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            /* ============================================================== */
            /* JIKA SUMBER SAMPAH: REGULER PEMUKIMAN                          */
            /* ============================================================== */
            <div className="space-y-4">
              {/* Khusus OPS Pulau Rhun: Pilah Zona 1-3 */}
              {isPulauRhun && (
                <div className="p-3.5 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-300 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-emerald-700" />
                      Pilah Zona Pengangkutan (Khusus OPS Pulau Rhun) *
                    </label>
                    <span className="text-2xs font-extrabold px-2.5 py-0.5 bg-emerald-700 text-white rounded-full">
                      Terpilih: {zona}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['Zona 1', 'Zona 2', 'Zona 3', 'Semua Zona (1-3)'] as const).map(z => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setZona(z)}
                        className={`py-2 px-3 text-xs font-bold rounded-lg border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          zona === z
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs ring-2 ring-emerald-500/40'
                            : 'bg-white text-emerald-950 border-emerald-200 hover:bg-emerald-100/70 hover:border-emerald-300'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${zona === z ? 'bg-white' : 'bg-emerald-500'}`} />
                        <span>{z}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 1: Tanggal, Pelanggan, Armada */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Tanggal Pengambilan *
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const parts = tanggal.split('-');
                          const monthDay = parts.length === 3 ? `${parts[1]}-${parts[2]}` : '08-15';
                          setTanggal(`2025-${monthDay}`);
                        }}
                        className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold cursor-pointer transition-colors border ${
                          tanggal.startsWith('2025')
                            ? 'bg-teal-700 text-white border-teal-800'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-300'
                        }`}
                        title="Ubah tahun kegiatan ke 2025"
                      >
                        2025
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parts = tanggal.split('-');
                          const monthDay = parts.length === 3 ? `${parts[1]}-${parts[2]}` : '08-15';
                          setTanggal(`2026-${monthDay}`);
                        }}
                        className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold cursor-pointer transition-colors border ${
                          tanggal.startsWith('2026')
                            ? 'bg-teal-700 text-white border-teal-800'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-300'
                        }`}
                        title="Ubah tahun kegiatan ke 2026"
                      >
                        2026
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={e => setTanggal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Pelanggan Terlayani (KK) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={pelangganTerlayani}
                    onChange={e => setPelangganTerlayani(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 font-mono tabular-nums"
                    placeholder="109"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Armada / Kendaraan
                  </label>
                  {(() => {
                    const opsArmadaOptions = getArmadaOptionsOPS(currentSelectedOps);
                    if (opsArmadaOptions.length > 1 && !isCustomArmada) {
                      const selectOptions =
                        armada && !opsArmadaOptions.includes(armada)
                          ? [...opsArmadaOptions, armada]
                          : opsArmadaOptions;
                      return (
                        <select
                          value={armada || getDefaultArmadaOPS(currentSelectedOps)}
                          onChange={e => {
                            if (e.target.value === '__custom__') {
                              setIsCustomArmada(true);
                              setArmada('');
                            } else {
                              setArmada(e.target.value);
                            }
                          }}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-teal-500 font-medium text-slate-900 cursor-pointer"
                        >
                          {selectOptions.map(opt => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          <option value="__custom__">+ Ketik Kendaraan Lain...</option>
                        </select>
                      );
                    }
                    return (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={armada}
                          onChange={e => setArmada(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
                          placeholder={getDefaultArmadaOPS(currentSelectedOps)}
                        />
                        {opsArmadaOptions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsCustomArmada(false);
                              setArmada(getDefaultArmadaOPS(currentSelectedOps));
                            }}
                            className="px-2 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer shrink-0"
                            title="Kembali ke pilihan kendaraan OPS"
                          >
                            Pilih
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Selector Alat Ukur: Karung vs Dimensi Bak */}
              <div className="p-3 bg-slate-100 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Calculator className="w-4 h-4 text-emerald-700" />
                    Pilih Alat Ukur Pengangkutan Sampah:
                  </span>
                  <span className="text-2xs text-slate-500 font-medium">
                    {metodeUkur === 'karung' ? 'Metode Hitung Karung' : 'Metode Dimensi Bak'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMetodeUkur('karung')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                      metodeUkur === 'karung'
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <span>
                      {isOuw
                        ? 'Alat Ukur Karung (Khusus Anorganik)'
                        : 'Alat Ukur Karung (Campur, Organik, Anorganik)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetodeUkur('bak')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                      metodeUkur === 'bak'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>Dimensi Bak Kendaraan (P x L x Tinggi cm)</span>
                  </button>
                </div>
              </div>

              {/* ========================================================== */}
              {/* METODE 1: ALAT UKUR KARUNG                                */}
              {/* ========================================================== */}
              {metodeUkur === 'karung' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                      Hitung Jumlah Karung Sesuai Jenis Sampah
                      {isPulauRhun && (
                        <span className="text-2xs font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full border border-emerald-300">
                          📍 {zona}
                        </span>
                      )}
                    </span>
                    <span className="text-2xs text-slate-500 font-mono">
                      Total: {totalKarungHitung} Karung
                    </span>
                  </div>

                  <div className={`grid grid-cols-1 ${isOuw ? '' : 'md:grid-cols-3'} gap-3`}>
                    {/* Card 1: Sampah Campur (Purple/Indigo) - tidak untuk OPS Ouw */}
                    {!isOuw && (
                    <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between border-b border-indigo-200 pb-2">
                        <span className="text-xs font-bold text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                          Sampah Campur
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jumlah Karung Campur
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={karungCampur}
                            onChange={e => setKarungCampur(Number(e.target.value))}
                            className="w-full px-3 py-2 text-base font-bold text-indigo-950 border border-indigo-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 font-mono pr-14"
                            placeholder="0"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-indigo-600 font-bold">
                            Karung
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-2xs text-slate-500 mb-1">
                          Berat Rata-rata per Karung (Kg/Karung)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            value={beratRataKarungCampur}
                            onChange={e => setBeratRataKarungCampur(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs border border-indigo-200 rounded-md bg-white font-mono pr-7"
                          />
                          <span className="absolute right-2 top-1.5 text-2xs text-indigo-600 font-bold">
                            Kg
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-indigo-200/80">
                        <div className="p-2 bg-indigo-100/70 rounded-md flex items-center justify-between text-xs">
                          <span className="text-indigo-900 font-medium">Berat Hasil:</span>
                          <span className="text-base font-bold text-indigo-950 font-mono">
                            {formatNumberID(beratCampurHasil, 1)} kg
                          </span>
                        </div>
                      </div>
                    </div>
                    )}

                    {/* Card 2: Sampah Organik (Green/Emerald) - tidak untuk OPS Ouw */}
                    {!isOuw && (
                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between border-b border-emerald-200 pb-2">
                        <span className="text-xs font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                          Sampah Organik
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jumlah Karung Organik
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={karungOrganik}
                            onChange={e => setKarungOrganik(Number(e.target.value))}
                            className="w-full px-3 py-2 text-base font-bold text-emerald-950 border border-emerald-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 font-mono pr-14"
                            placeholder="0"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-emerald-600 font-bold">
                            Karung
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-2xs text-slate-500 mb-1">
                          Berat Rata-rata per Karung (Kg/Karung)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            value={beratRataKarungOrganik}
                            onChange={e => setBeratRataKarungOrganik(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs border border-emerald-200 rounded-md bg-white font-mono pr-7"
                          />
                          <span className="absolute right-2 top-1.5 text-2xs text-emerald-600 font-bold">
                            Kg
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-emerald-200/80">
                        <div className="p-2 bg-emerald-100/70 rounded-md flex items-center justify-between text-xs">
                          <span className="text-emerald-900 font-medium">Berat Hasil:</span>
                          <span className="text-base font-bold text-emerald-950 font-mono">
                            {formatNumberID(beratOrganikKarungHasil, 1)} kg
                          </span>
                        </div>
                      </div>
                    </div>
                    )}

                    {/* Card 3: Sampah Anorganik (Yellow/Amber) */}
                    <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                      <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                        <span className="text-xs font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                          Sampah Anorganik
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jumlah Karung Anorganik
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={karungAnorganik}
                            onChange={e => setKarungAnorganik(Number(e.target.value))}
                            className="w-full px-3 py-2 text-base font-bold text-amber-950 border border-amber-300 rounded-lg bg-white focus:ring-2 focus:ring-amber-500 font-mono pr-14"
                            placeholder="0"
                          />
                          <span className="absolute right-3 top-2.5 text-xs text-amber-600 font-bold">
                            Karung
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-2xs text-slate-500 mb-1">
                          Berat Rata-rata per Karung (Kg/Karung)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            value={beratRataKarungAnorganik}
                            onChange={e => setBeratRataKarungAnorganik(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs border border-amber-200 rounded-md bg-white font-mono pr-7"
                          />
                          <span className="absolute right-2 top-1.5 text-2xs text-amber-600 font-bold">
                            Kg
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-amber-200/80">
                        <div className="p-2 bg-amber-100/70 rounded-md flex items-center justify-between text-xs">
                          <span className="text-amber-900 font-medium">Berat Hasil:</span>
                          <span className="text-base font-bold text-amber-950 font-mono">
                            {formatNumberID(beratAnorganikKarungHasil, 1)} kg
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Combined Calculation Strip for Karung */}
                  <div className="p-3 bg-slate-900 text-white rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-semibold text-slate-200">
                        Total Sampah Berdasarkan Karung:
                      </span>
                    </div>
                    <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
                      <span>
                        Total Karung:{' '}
                        <strong className="text-white">{totalKarungHitung} Karung</strong>
                      </span>
                      <span>
                        Total Berat:{' '}
                        <strong className="text-emerald-400">
                          {formatNumberID(totalBeratKarungHasil, 1)} kg
                        </strong>{' '}
                        <span className="text-xs text-slate-400">
                          ({formatNumberID(totalBeratKarungHasil / 1000, 2)} Ton)
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* ========================================================== */
                /* METODE 2: ALAT UKUR DIMENSI BAK KENDARAAN (P x L x T)     */
                /* ========================================================== */
                <div className="space-y-4">
                  {/* Bak Dimensions */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Calculator className="w-4 h-4 text-slate-500" />
                        Dimensi Bak Kendaraan
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        Luas Dasar: {((panjangBakCm * lebarBakCm) / 10000).toFixed(2)} m²
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Panjang Bak (cm)</label>
                        <input
                          type="number"
                          required
                          min="1"
                          value={panjangBakCm}
                          onChange={e => setPanjangBakCm(Number(e.target.value))}
                          className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Lebar Bak (cm)</label>
                        <input
                          type="number"
                          required
                          min="1"
                          value={lebarBakCm}
                          onChange={e => setLebarBakCm(Number(e.target.value))}
                          className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Two Columns: Organik (Green) & Anorganik (Yellow) as shown in user screenshot */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Organik Card */}
                    <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-3">
                      <div className="flex items-center justify-between border-b border-emerald-200 pb-2">
                        <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                          SAMPAH ORGANIK (TONG HIJAU)
                        </span>
                        <span className="text-xs font-medium text-emerald-700 font-mono tabular-nums">
                          {isOrgTimbangMode
                            ? 'Timbang Langsung'
                            : `Densitas: ${densitasOrganik} kg/m³`}
                        </span>
                      </div>

                      {/* Opsi Khusus OPS Negeri Mahu: Pilih Metode Pencatatan Organik (Densitas vs Timbang Langsung) */}
                      {isMahu && (
                        <div className="p-2 bg-emerald-100/70 border border-emerald-300/80 rounded-lg space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                            Metode Ukur Organik (Khusus OPS Mahu):
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMetodeOrganik('bak')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeOrganik !== 'timbang'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-white text-emerald-900 border border-emerald-300 hover:bg-emerald-50'
                              }`}
                            >
                              <Ruler className="w-3 h-3" />
                              <span>Densitas (Bak)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMetodeOrganik('timbang')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeOrganik === 'timbang'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-white text-emerald-900 border border-emerald-300 hover:bg-emerald-50'
                              }`}
                            >
                              <Scale className="w-3 h-3" />
                              <span>Timbang Langsung</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isOrgTimbangMode ? (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Berat Timbang Langsung (kg)
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={beratOrganikTimbangKg}
                                onChange={e => setBeratOrganikTimbangKg(Number(e.target.value))}
                                className="w-full px-3 py-2 pr-10 text-sm border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white font-mono tabular-nums font-bold text-emerald-950"
                                placeholder="0.0"
                              />
                              <span className="absolute right-3 top-2 text-xs font-bold text-emerald-700">
                                kg
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs text-slate-500 mb-1">
                              Densitas Acuan Estimasi Volume (kg/m³)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              value={densitasOrganik}
                              onChange={e => setDensitasOrganik(Number(e.target.value))}
                              className="w-full px-3 py-1.5 text-xs border border-emerald-200 rounded-md bg-white/80 font-mono tabular-nums"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Ketinggian Sampah (cm)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={ketinggianOrganikCm}
                              onChange={e => setKetinggianOrganikCm(Number(e.target.value))}
                              className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white font-mono tabular-nums"
                              placeholder="0"
                            />
                          </div>

                          <div>
                            <label className="block text-xs text-slate-500 mb-1">
                              Densitas Standar (kg/m³)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              value={densitasOrganik}
                              onChange={e => setDensitasOrganik(Number(e.target.value))}
                              className="w-full px-3 py-1.5 text-xs border border-emerald-200 rounded-md bg-white/80 font-mono tabular-nums"
                            />
                          </div>
                        </>
                      )}

                      <div className="pt-2 border-t border-emerald-200/80 grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2 bg-emerald-100/70 rounded-md">
                          <div className="text-emerald-800 font-medium">
                            {isOrgTimbangMode ? 'Est. Volume:' : 'Volume:'}
                          </div>
                          <div className="text-base font-bold text-emerald-950 font-mono tabular-nums">
                            {formatNumberID(volOrganik, 2)} m³
                          </div>
                        </div>
                        <div className="p-2 bg-emerald-200/60 rounded-md">
                          <div className="text-emerald-800 font-medium">Berat Hasil:</div>
                          <div className="text-base font-bold text-emerald-950 font-mono tabular-nums">
                            {formatNumberID(beratOrganik, 1)} kg
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Anorganik Card */}
                    <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-lg space-y-3">
                      <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                        <span className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                          SAMPAH ANORGANIK (TONG KUNING)
                        </span>
                        <span className="text-xs font-medium text-amber-700 font-mono tabular-nums">
                          {isAnorgKarungMode
                            ? `Rata: ${beratRataKarungAnorganik} kg/krg`
                            : isAnorgTimbangMode
                            ? 'Timbang Langsung'
                            : `Densitas: ${densitasAnorganik} kg/m³`}
                        </span>
                      </div>

                      {/* Opsi Khusus OPS Negeri Ouw: Pilih Metode Pencatatan Anorganik (Dimensi Bak vs Jumlah Karung) */}
                      {isOuw && (
                        <div className="p-2 bg-amber-100/70 border border-amber-300/80 rounded-lg space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                            Metode Ukur Anorganik (Khusus OPS Ouw):
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMetodeAnorganik('bak')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeAnorganik === 'bak'
                                  ? 'bg-amber-600 text-white shadow-2xs'
                                  : 'bg-white text-amber-900 border border-amber-300 hover:bg-amber-50'
                              }`}
                            >
                              <Ruler className="w-3 h-3" />
                              <span>Dimensi Bak (cm)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMetodeAnorganik('karung')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeAnorganik === 'karung'
                                  ? 'bg-amber-600 text-white shadow-2xs'
                                  : 'bg-white text-amber-900 border border-amber-300 hover:bg-amber-50'
                              }`}
                            >
                              <Package className="w-3 h-3" />
                              <span>Jumlah Karung</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Opsi Khusus OPS Negeri Mahu: Pilih Metode Pencatatan Anorganik (Densitas vs Timbang Langsung) */}
                      {isMahu && (
                        <div className="p-2 bg-amber-100/70 border border-amber-300/80 rounded-lg space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                            Metode Ukur Anorganik (Khusus OPS Mahu):
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMetodeAnorganik('bak')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeAnorganik !== 'timbang'
                                  ? 'bg-amber-600 text-white shadow-2xs'
                                  : 'bg-white text-amber-900 border border-amber-300 hover:bg-amber-50'
                              }`}
                            >
                              <Ruler className="w-3 h-3" />
                              <span>Densitas (Bak)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMetodeAnorganik('timbang')}
                              className={`py-1.5 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                metodeAnorganik === 'timbang'
                                  ? 'bg-amber-600 text-white shadow-2xs'
                                  : 'bg-white text-amber-900 border border-amber-300 hover:bg-amber-50'
                              }`}
                            >
                              <Scale className="w-3 h-3" />
                              <span>Timbang Langsung</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isAnorgKarungMode ? (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Jumlah Karung Anorganik (Karung)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={karungAnorganikOuw}
                              onChange={e => setKarungAnorganikOuw(Number(e.target.value))}
                              className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 bg-white font-mono tabular-nums"
                              placeholder="0"
                            />
                          </div>

                          <div>
                            <label className="block text-xs text-slate-500 mb-1">
                              Berat Rata-rata per Karung (kg/karung)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.1"
                              value={beratRataKarungAnorganik}
                              onChange={e => setBeratRataKarungAnorganik(Number(e.target.value))}
                              className="w-full px-3 py-1.5 text-xs border border-amber-200 rounded-md bg-white/80 font-mono tabular-nums"
                            />
                          </div>
                        </>
                      ) : isAnorgTimbangMode ? (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Berat Timbang Langsung (kg)
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={beratAnorganikTimbangKg}
                                onChange={e => setBeratAnorganikTimbangKg(Number(e.target.value))}
                                className="w-full px-3 py-2 pr-10 text-sm border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 bg-white font-mono tabular-nums font-bold text-amber-950"
                                placeholder="0.0"
                              />
                              <span className="absolute right-3 top-2 text-xs font-bold text-amber-700">
                                kg
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs text-slate-500 mb-1">
                              Densitas Acuan Estimasi Volume (kg/m³)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              value={densitasAnorganik}
                              onChange={e => setDensitasAnorganik(Number(e.target.value))}
                              className="w-full px-3 py-1.5 text-xs border border-amber-200 rounded-md bg-white/80 font-mono tabular-nums"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Ketinggian Sampah (cm)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={ketinggianAnorganikCm}
                              onChange={e => setKetinggianAnorganikCm(Number(e.target.value))}
                              className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 bg-white font-mono tabular-nums"
                              placeholder="0"
                            />
                          </div>

                          <div>
                            <label className="block text-xs text-slate-500 mb-1">
                              Densitas Standar (kg/m³)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              value={densitasAnorganik}
                              onChange={e => setDensitasAnorganik(Number(e.target.value))}
                              className="w-full px-3 py-1.5 text-xs border border-amber-200 rounded-md bg-white/80 font-mono tabular-nums"
                            />
                          </div>
                        </>
                      )}

                      <div className="pt-2 border-t border-amber-200/80 grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2 bg-amber-100/70 rounded-md">
                          <div className="text-amber-800 font-medium">
                            {isAnorgKarungMode || isAnorgTimbangMode ? 'Est. Volume:' : 'Volume:'}
                          </div>
                          <div className="text-base font-bold text-amber-950 font-mono tabular-nums">
                            {formatNumberID(volAnorganik, 2)} m³
                          </div>
                        </div>
                        <div className="p-2 bg-amber-200/60 rounded-md">
                          <div className="text-amber-800 font-medium">Berat Hasil:</div>
                          <div className="text-base font-bold text-amber-950 font-mono tabular-nums">
                            {formatNumberID(beratAnorganik, 1)} kg
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Combined Calculation Strip for Bak */}
                  <div className="p-3 bg-emerald-950 text-white rounded-lg flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-medium text-emerald-200">
                        Total Pengangkutan Hari Ini (Metode Bak):
                      </span>
                    </div>
                    <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
                      <span>
                        Total Volume:{' '}
                        <strong className="text-white">
                          {formatNumberID(totalVolumeBak, 2)} m³
                        </strong>
                      </span>
                      <span>
                        Total Berat:{' '}
                        <strong className="text-emerald-400">
                          {formatNumberID(totalBeratBak, 1)} kg
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Shared Catatan */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Catatan / Kondisi Kegiatan
            </label>
            <input
              type="text"
              value={catatan}
              onChange={e => setCatatan(e.target.value)}
              placeholder={
                sumberSampah === 'Clean-up Pantai'
                  ? 'Contoh: Clean-up pantai bersama Karang Taruna & pelajar, cuaca cerah'
                  : metodeUkur === 'karung'
                  ? 'Contoh: Sampah warga diangkut menggunakan karung ukuran 50kg'
                  : 'Contoh: Kondisi cuaca hujan, pengangkutan selesai pukul 11:30'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {/* Form Actions */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className={`px-5 py-2 text-xs font-semibold text-white rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                sumberSampah === 'Clean-up Pantai'
                  ? 'bg-cyan-700 hover:bg-cyan-800'
                  : 'bg-teal-700 hover:bg-teal-800'
              }`}
            >
              <Check className="w-4 h-4" />
              Simpan {sumberSampah === 'Clean-up Pantai' ? 'Data Clean-up' : 'Transaksi Ritase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
