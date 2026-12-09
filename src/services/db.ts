import {
  OPSProfile,
  Pelanggan,
  PembayaranIuran,
  TransaksiPengangkutan,
  TransaksiKas,
  KomposisiConfig,
  AdminAccount,
  StatusPelanggan,
  JenisDaurUlangItem,
  TransaksiDaurUlang,
  KunciBulanKas,
  LogAktivitas,
} from '../types/ops';
import {
  INITIAL_OPS_LIST,
  INITIAL_PELANGGAN,
  INITIAL_PEMBAYARAN,
  INITIAL_PENGANGKUTAN,
  INITIAL_KAS,
  DEFAULT_KOMPOSISI,
  INITIAL_ADMIN_ACCOUNTS,
  INITIAL_JENIS_DAUR_ULANG,
  INITIAL_TRANSAKSI_DAUR_ULANG,
} from './seedData';
import {
  getLastDateOfMonth,
  MONTH_NAMES_ID,
  getDefaultArmadaOPS,
  getDefaultDensitasOPS,
  compareKasChronological,
  syncMahuOpsIdsFromList,
  coerceDateString,
  comparePelangganByRT,
  getKarungWeights,
} from '../utils/format';

const DB_KEY = 'si_ops_local_database_v1';

export interface DatabaseState {
  opsList: OPSProfile[];
  pelangganList: Pelanggan[];
  pembayaranList: PembayaranIuran[];
  pengangkutanList: TransaksiPengangkutan[];
  kasList: TransaksiKas[];
  komposisiConfigs: Record<string, KomposisiConfig>;
  activeOPSId: string;
  adminAccounts: AdminAccount[];
  currentAdminId: string | null;
  jenisDaurUlangList?: JenisDaurUlangItem[];
  transaksiDaurUlangList?: TransaksiDaurUlang[];
  lockedKasMonths?: KunciBulanKas[];
  activityLogs?: LogAktivitas[];
}

export const ALL_OPS_PROFILE: OPSProfile = {
  id: 'all',
  nama: 'Semua OPS (Konsolidasikan Data)',
  kode: 'SEMUA-OPS',
  wilayah: 'Seluruh Wilayah / Gabungan Semua OPS',
  ketua: 'Koordinator Gabungan',
  bendahara: 'Bendahara Konsolidasi',
  kontak: '-',
  alamat: 'Rekapitulasi Konsolidasi Seluruh Wilayah',
  metodeUkurDefault: 'bak',
  panjangBakDefaultCm: 190,
  lebarBakDefaultCm: 120,
  densitasOrganikDefault: 320,
  densitasAnorganikDefault: 127,
  beratRataKarungCampurDefault: 20,
  beratRataKarungOrganikDefault: 25,
  beratRataKarungAnorganikDefault: 12,
  tarifDefault: 20000,
};

class LocalDB {
  private state: DatabaseState;
  private inMemorySessionAdminId: string | null = null;
  private cloudSaveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.state = this.loadFromStorage();
    // Harmonisasi rekapitulasi iuran arus kas agar 100% konsisten dengan matriks pembayaran
    this.syncAllIuranMatriksKeKas(2026);
  }

  private loadFromStorage(): DatabaseState {
    try {
      const data = localStorage.getItem(DB_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed.opsList && parsed.pelangganList) {
          // Check if there are legacy fragmented kas entries (kas-sync-* or old daily items)
          const hasFragmentedKas = parsed.kasList && (
            parsed.kasList.some((k: TransaksiKas) => String(k?.id || '').startsWith('kas-sync-')) ||
            parsed.kasList.some((k: TransaksiKas) => k?.id === 'kas-1' && k?.kategori === 'Iuran Warga')
          );

          if (hasFragmentedKas) {
            // Remove legacy fragmented iuran entries from kasList
            parsed.kasList = parsed.kasList.filter(
              (k: TransaksiKas) => !String(k?.id || '').startsWith('kas-sync-') &&
              !(k?.kategori === 'Iuran Warga' && ['kas-1','kas-2','kas-3','kas-4','kas-5','kas-8','kas-9','kas-11','kas-13','kas-14','kas-15','kas-17','kas-18','kas-19','kas-21'].includes(k?.id))
            );
            this.saveToStorage(parsed);
          }

          // Ensure clean-up sample data exists in pengangkutanList
          if (parsed.pengangkutanList && !parsed.pengangkutanList.some((p: TransaksiPengangkutan) => p?.sumberSampah === 'Clean-up Pantai')) {
            const cleanUpSamples = INITIAL_PENGANGKUTAN.filter(p => p.sumberSampah === 'Clean-up Pantai');
            parsed.pengangkutanList.push(...cleanUpSamples);
          }

          // Perbaiki catatan pengangkutan yang salah tersimpan ke OPS lain akibat desinkronisasi form ritase OPS Ouw
          if (parsed.pengangkutanList && Array.isArray(parsed.pengangkutanList)) {
            parsed.pengangkutanList.forEach((p: TransaksiPengangkutan) => {
              if (
                p &&
                p.sumberSampah !== 'Clean-up Pantai' &&
                (p.ketinggianOrganikCm === 90 || String(p.catatan || '').toLowerCase().includes('ouw')) &&
                p.opsId !== 'ops-ouw'
              ) {
                p.opsId = 'ops-ouw';
              }
            });
          }

          // Ensure OPS Negeri Mahu is present in opsList if not already added
          if (parsed.opsList && !parsed.opsList.some((o: OPSProfile) => o.id === 'ops-mahu' || o.kode === 'OPS-MH' || o.nama?.toLowerCase().includes('mahu'))) {
            const mahuProfile = INITIAL_OPS_LIST.find(o => o.id === 'ops-mahu');
            if (mahuProfile) {
              parsed.opsList.push(mahuProfile);
            }
          }

          // Ensure every OPS profile has armadaDefault, measured densities, & Ouw anorganik karung default (3.4 kg) populated
          // (Hanya memperbarui profil default OPS; tidak mengubah data pengangkutan yang sudah tersimpan sebelumnya)
          if (parsed.opsList && Array.isArray(parsed.opsList)) {
            parsed.opsList = parsed.opsList.map((o: OPSProfile) => {
              const isOuw =
                o.id === 'ops-ouw' ||
                (o.kode || '').toUpperCase().includes('OUW') ||
                (o.nama || '').toLowerCase().includes('ouw');
              const isRhun =
                o.id === 'ops-pulau-rhun' ||
                (o.id || '').toLowerCase().includes('rhun') ||
                (o.kode || '').toUpperCase().includes('PR') ||
                (o.nama || '').toLowerCase().includes('rhun') ||
                (o.wilayah || '').toLowerCase().includes('rhun');
              const dens = getDefaultDensitasOPS(o);
              return {
                ...o,
                armadaDefault:
                  !o.armadaDefault || o.armadaDefault.trim().toLowerCase() === 'gerobak dan sepeda motor'
                    ? getDefaultArmadaOPS(o)
                    : o.armadaDefault,
                densitasOrganikDefault: dens.organik,
                densitasAnorganikDefault: dens.anorganik,
                ...(isOuw && (!o.beratRataKarungAnorganikDefault || o.beratRataKarungAnorganikDefault === 12)
                  ? { beratRataKarungAnorganikDefault: 3.4 }
                  : {}),
                ...(isRhun && (!o.beratRataKarungOrganikDefault || o.beratRataKarungOrganikDefault === 25 || o.beratRataKarungOrganikDefault === 12)
                  ? { beratRataKarungOrganikDefault: 15 }
                  : {}),
              };
            });
          }

          // Filter out legacy built-in sample demo accounts
          const defaultBuiltinDummyIds = new Set([
            'admin-tanah-rata',
            'admin-mekar-asri',
            'admin-pulau-rhun',
            'admin-negeri-ouw',
            'admin-entri-data',
            'admin-viewer',
          ]);
          const defaultBuiltinDummyUsernames = new Set([
            'admin.tanahrata',
            'admin.mekarasri',
            'admin.rhun',
            'admin.ouw',
            'entri.data',
            'pengamat',
          ]);

          if (parsed.adminAccounts && Array.isArray(parsed.adminAccounts)) {
            parsed.adminAccounts = parsed.adminAccounts.filter(
              (a: any) =>
                a &&
                a.role !== 'viewer' &&
                !defaultBuiltinDummyIds.has(a.id) &&
                !defaultBuiltinDummyUsernames.has(a.username) &&
                !(String(a.id || '').startsWith('admin-ops-') && a.password === 'admin123' && String(a.email || '').endsWith('@siops.id'))
            );
          } else {
            parsed.adminAccounts = [];
          }

          // Ensure master registered superadmin account exists if empty
          if (parsed.adminAccounts.length === 0 || !parsed.adminAccounts.some((a: AdminAccount) => a.role === 'superadmin')) {
            parsed.adminAccounts = [...INITIAL_ADMIN_ACCOUNTS, ...parsed.adminAccounts.filter((a: AdminAccount) => a.id !== 'admin-super')];
          }

          if (localStorage.getItem('si_ops_auth_session_user')) {
            localStorage.removeItem('si_ops_auth_session_user');
          }
          const savedSessionId = localStorage.getItem('si_ops_portal_admin_session_v2');
          if (!savedSessionId || savedSessionId === 'guest-viewer') {
            if (savedSessionId === 'guest-viewer') {
              localStorage.removeItem('si_ops_portal_admin_session_v2');
            }
            parsed.currentAdminId = null;
          } else {
            parsed.currentAdminId = savedSessionId;
          }

          // Normalize customer category: Non Rumah Tangga tidak hitung jiwa, dan pulihkan sektor untuk Mahu
          if (parsed.pelangganList && Array.isArray(parsed.pelangganList)) {
            const opsList = parsed.opsList || [];
            parsed.pelangganList = parsed.pelangganList.map((p: any) => {
              const opsIdStr = String(p?.opsId || '');
              const ops = opsList.find((o: any) => o?.id === opsIdStr);
              const opsNama = ((ops?.nama || '') + ' ' + opsIdStr).toLowerCase();
              const opsKode = ((ops?.kode || '') + ' ' + opsIdStr).toUpperCase();
              const isMahu =
                opsIdStr === 'ops-mahu' ||
                opsIdStr === 'ops-mh' ||
                opsIdStr.includes('mahu') ||
                opsIdStr.includes('mh') ||
                opsNama.includes('mahu') ||
                opsKode.includes('MH');

              let updatedP = { ...p };
              if (isMahu && (!updatedP.sektor || String(updatedP.sektor).trim() === '' || updatedP.sektor === '-')) {
                updatedP.sektor = 'Sektor 1';
              }

              const kat = p.kategori === 'Rumah Tangga' ? 'Rumah Tangga' : 'Non Rumah Tangga';
              if (kat === 'Non Rumah Tangga') {
                return {
                  ...updatedP,
                  kategori: 'Non Rumah Tangga',
                  jumlahPenghuniRumah: undefined,
                  jumlahAnggotaKeluarga: undefined,
                };
              }
              const jiwa = Number(p.jumlahPenghuniRumah || p.jumlahAnggotaKeluarga) > 0 ? Number(p.jumlahPenghuniRumah || p.jumlahAnggotaKeluarga) : 4;
              return {
                ...updatedP,
                kategori: 'Rumah Tangga',
                jumlahPenghuniRumah: jiwa,
                jumlahAnggotaKeluarga: jiwa,
              };
            });
          }

          // Deduplicate and heal pembayaranList so each (pelangganId, tahun, bulan) has exactly 1 valid payment record
          if (parsed.pembayaranList && Array.isArray(parsed.pembayaranList)) {
            const seen = new Map<string, any>();
            parsed.pembayaranList.forEach((byr: any) => {
              if (byr && byr.pelangganId && byr.tahun && byr.bulan) {
                const key = `${byr.pelangganId}_${byr.tahun}_${byr.bulan}`;
                const existing = seen.get(key);
                if (!existing || (Number(byr.jumlah) > 0 && !existing.jumlah)) {
                  seen.set(key, byr);
                } else if (Number(byr.jumlah) > 0) {
                  seen.set(key, byr);
                }
              }
            });
            parsed.pembayaranList = Array.from(seen.values());
          }

          // Ensure Sampah Daur Ulang master list and transactions exist
          if (!parsed.jenisDaurUlangList || parsed.jenisDaurUlangList.length === 0) {
            parsed.jenisDaurUlangList = [...INITIAL_JENIS_DAUR_ULANG];
          } else {
            const migratedBotolOli = localStorage.getItem('si_ops_migrated_botol_oli_v1');
            if (!migratedBotolOli) {
              const hasBotolOli = parsed.jenisDaurUlangList.some(
                (j: JenisDaurUlangItem) =>
                  j.id === 'jdu-11' ||
                  (j.nama || '').trim().toLowerCase() === 'botol oli'
              );
              if (!hasBotolOli) {
                const botolOliItem: JenisDaurUlangItem = {
                  id: 'jdu-11',
                  nama: 'Botol Oli',
                  kategori: 'Plastik',
                  hargaAcuanKg: 2500,
                  ambangJualKg: 30,
                  aktif: true,
                };
                const biruIdx = parsed.jenisDaurUlangList.findIndex(
                  (j: JenisDaurUlangItem) =>
                    j.id === 'jdu-3' || (j.nama || '').trim().toLowerCase() === 'botol biru'
                );
                if (biruIdx >= 0) {
                  parsed.jenisDaurUlangList.splice(biruIdx + 1, 0, botolOliItem);
                } else {
                  parsed.jenisDaurUlangList.push(botolOliItem);
                }
              }
              localStorage.setItem('si_ops_migrated_botol_oli_v1', 'true');
            }
          }
          if (!parsed.transaksiDaurUlangList) {
            parsed.transaksiDaurUlangList = INITIAL_TRANSAKSI_DAUR_ULANG;
          }
          if (!Array.isArray(parsed.lockedKasMonths)) {
            parsed.lockedKasMonths = [];
          }
          if (!Array.isArray(parsed.activityLogs)) {
            parsed.activityLogs = [];
          }

          this.saveToStorage(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse database from localStorage, initializing defaults', e);
    }

    const defaultState: DatabaseState = {
      opsList: INITIAL_OPS_LIST,
      pelangganList: INITIAL_PELANGGAN,
      pembayaranList: INITIAL_PEMBAYARAN,
      pengangkutanList: INITIAL_PENGANGKUTAN,
      kasList: INITIAL_KAS,
      komposisiConfigs: {
        'ops-tanah-rata': DEFAULT_KOMPOSISI,
        'ops-mekar-asri': DEFAULT_KOMPOSISI,
      },
      activeOPSId: 'all',
      adminAccounts: INITIAL_ADMIN_ACCOUNTS,
      currentAdminId: null,
      jenisDaurUlangList: INITIAL_JENIS_DAUR_ULANG,
      transaksiDaurUlangList: INITIAL_TRANSAKSI_DAUR_ULANG,
      lockedKasMonths: [],
      activityLogs: [],
    };
    this.saveToStorage(defaultState);
    return defaultState;
  }

  private saveToStorage(state: DatabaseState) {
    if (this.cloudSaveTimer) {
      clearTimeout(this.cloudSaveTimer);
      this.cloudSaveTimer = null;
    }
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Failed to save to localStorage', e);
    }
  }

  private scheduleSaveToStorage() {
    if (this.cloudSaveTimer) {
      clearTimeout(this.cloudSaveTimer);
    }
    this.cloudSaveTimer = setTimeout(() => {
      this.cloudSaveTimer = null;
      this.saveToStorage(this.state);
    }, 300);
  }

  // --- OPS Management ---
  public getOPSList(): OPSProfile[] {
    syncMahuOpsIdsFromList(this.state.opsList);
    return this.state.opsList;
  }

  public getActiveOPS(): OPSProfile {
    syncMahuOpsIdsFromList(this.state.opsList);
    if (this.state.activeOPSId === 'all') {
      return ALL_OPS_PROFILE;
    }
    const found = this.state.opsList.find(o => o.id === this.state.activeOPSId);
    return found || this.state.opsList[0] || INITIAL_OPS_LIST[0];
  }

  public setActiveOPSId(id: string) {
    this.state.activeOPSId = id;
    this.saveToStorage(this.state);
  }

  public saveOPS(ops: OPSProfile) {
    const idx = this.state.opsList.findIndex(o => o.id === ops.id);
    if (idx >= 0) {
      this.state.opsList[idx] = ops;
    } else {
      this.state.opsList.push(ops);
      this.ensureAdminAccountForOPS(ops);
    }
    syncMahuOpsIdsFromList(this.state.opsList);
    this.saveToStorage(this.state);
  }

  public deleteOPS(id: string) {
    this.state.opsList = this.state.opsList.filter(o => o.id !== id);
    // Clean up records associated with this deleted OPS
    this.state.pelangganList = this.state.pelangganList.filter(p => p.opsId !== id);
    this.state.pengangkutanList = this.state.pengangkutanList.filter(p => p.opsId !== id);
    this.state.kasList = this.state.kasList.filter(k => k.opsId !== id);
    this.state.pembayaranList = this.state.pembayaranList.filter(p => p.opsId !== id);
    this.state.lockedKasMonths = (this.state.lockedKasMonths || []).filter(l => l.opsId !== id);
    delete this.state.komposisiConfigs[id];

    if (this.state.activeOPSId === id) {
      this.state.activeOPSId = this.state.opsList.length > 0 ? this.state.opsList[0].id : 'all';
    }
    this.saveToStorage(this.state);
  }

  // --- Pelanggan Management ---
  private sanitizePelangganRegion(pelanggan: Pelanggan): Pelanggan {
    const clean: Pelanggan = { ...pelanggan };
    if (clean.status === 'Aktif') {
      delete clean.tanggalBerhenti;
    }
    const ops = this.state?.opsList?.find(o => o.id === clean.opsId);
    const opsNama = ((ops?.nama || '') + ' ' + (clean.opsId || '')).toLowerCase();
    const opsKode = ((ops?.kode || '') + ' ' + (clean.opsId || '')).toUpperCase();
    const opsWilayah = ((ops?.wilayah || '')).toLowerCase();

    const isRhun =
      clean.opsId === 'ops-pulau-rhun' ||
      clean.opsId?.includes('rhun') ||
      opsNama.includes('rhun') ||
      opsKode.includes('PR');

    const isOuw =
      clean.opsId === 'ops-ouw' ||
      clean.opsId?.includes('ouw') ||
      opsNama.includes('ouw') ||
      opsKode.includes('OUW') ||
      opsKode.includes('OW');

    const isMahu =
      clean.opsId === 'ops-mahu' ||
      clean.opsId === 'ops-mh' ||
      clean.opsId?.includes('mahu') ||
      clean.opsId?.includes('mh') ||
      opsNama.includes('mahu') ||
      opsKode.includes('MH') ||
      opsWilayah.includes('mahu');

    if (!isRhun && ops) {
      delete clean.zona;
    }
    if (isMahu) {
      if (!clean.sektor || clean.sektor === '-') {
        clean.sektor = 'Sektor 1';
      }
    } else if (isOuw) {
      if (!clean.sektor || clean.sektor === '-') {
        clean.sektor = 'Sektor 1';
      }
    } else if (ops && (isRhun || opsKode.includes('TR') || opsNama.includes('tanah rata'))) {
      delete clean.sektor;
    }
    if (ops && !isOuw) {
      delete clean.unit;
    }
    return clean;
  }

  private sanitizePengangkutanRegion(item: TransaksiPengangkutan): TransaksiPengangkutan {
    if (!item) return item;
    let result: TransaksiPengangkutan = item;

    if (result.sumberSampah !== 'Clean-up Pantai' && result.metodeUkur === 'karung') {
      const opsHint = this.state?.opsList?.find(o => o.id === result.opsId);
      const kw = getKarungWeights(result, opsHint);
      result = {
        ...result,
        karungCampur: kw.kCmp,
        beratRataKarungCampur: kw.rCmp,
        beratCampurKg: kw.bCmp,
        karungOrganik: kw.kOrg,
        beratRataKarungOrganik: kw.rOrg,
        beratOrganikKg: kw.bOrg,
        karungAnorganik: kw.kAnorg,
        beratRataKarungAnorganik: kw.rAnorg,
        beratAnorganikKg: kw.bAnorg,
        totalKarung: kw.totalKarung,
        volumeOrganikM3: Number((kw.bOrg / 320).toFixed(2)),
        volumeAnorganikM3: Number((kw.bAnorg / 127).toFixed(2)),
      };
    }

    if (!result.zona) return result;
    if (!result.opsId || result.opsId === 'all' || result.opsId === 'cleanup-mandiri') return result;
    const ops = this.state?.opsList?.find(o => o.id === result.opsId);
    const idLower = String(result.opsId || '').toLowerCase();
    const opsNama = String(ops?.nama || '').toLowerCase();
    const opsKode = String(ops?.kode || '').toUpperCase();
    const opsWilayah = String(ops?.wilayah || '').toLowerCase();
    const isRhun =
      result.opsId === 'ops-pulau-rhun' ||
      idLower.includes('rhun') ||
      opsNama.includes('rhun') ||
      opsWilayah.includes('rhun') ||
      opsKode.includes('PR');
    if (!isRhun && (ops || idLower.includes('tanah-rata') || idLower.includes('ouw') || idLower.includes('mahu') || idLower.includes('mh') || idLower.includes('mekar-asri'))) {
      const clean: TransaksiPengangkutan = { ...result };
      delete clean.zona;
      return clean;
    }
    return result;
  }

  public getPelangganList(opsId?: string): Pelanggan[] {
    const opsOrderMap = new Map<string, number>();
    (this.state.opsList || []).forEach((o, idx) => {
      if (o?.id) opsOrderMap.set(o.id, idx);
    });
    const list = this.state.pelangganList.map(p => this.sanitizePelangganRegion(p));
    if (!opsId || opsId === 'all') {
      return list.sort((a, b) => comparePelangganByRT(a, b, opsOrderMap));
    }
    return list
      .filter(p => p.opsId === opsId)
      .sort((a, b) => comparePelangganByRT(a, b));
  }

  public savePelanggan(pelanggan: Pelanggan) {
    const cleanPel = this.sanitizePelangganRegion(pelanggan);
    const idx = this.state.pelangganList.findIndex(p => p.id === cleanPel.id);
    if (idx >= 0) {
      this.state.pelangganList[idx] = cleanPel;
    } else {
      // auto calculate no if not provided
      if (!cleanPel.no) {
        const opsItems = this.getPelangganList(cleanPel.opsId);
        const maxNo = opsItems.reduce((max, item) => Math.max(max, item.no || 0), 0);
        cleanPel.no = maxNo + 1;
      }
      this.state.pelangganList.push(cleanPel);
    }
    this.saveToStorage(this.state);
  }

  public batchUpdatePelangganStatus(ids: string[], newStatus: StatusPelanggan): Pelanggan[] {
    const idSet = new Set(ids);
    const today = new Date().toISOString().substring(0, 10);
    const updatedList: Pelanggan[] = [];
    this.state.pelangganList = this.state.pelangganList.map(p => {
      if (idSet.has(p.id)) {
        const updated: Pelanggan = {
          ...p,
          status: newStatus,
        };
        if (newStatus === 'Berhenti') {
          updated.tanggalBerhenti = p.tanggalBerhenti || today;
        } else {
          delete updated.tanggalBerhenti;
        }
        updatedList.push(updated);
        return updated;
      }
      return p;
    });
    this.saveToStorage(this.state);
    return updatedList;
  }

  public deletePelanggan(id: string) {
    this.state.pelangganList = this.state.pelangganList.filter(p => p.id !== id);
    this.state.pembayaranList = this.state.pembayaranList.filter(p => p.pelangganId !== id);
    this.saveToStorage(this.state);
  }

  public deletePelangganBatch(ids: string[]) {
    const idSet = new Set(ids);
    this.state.pelangganList = this.state.pelangganList.filter(p => !idSet.has(p.id));
    this.state.pembayaranList = this.state.pembayaranList.filter(p => !idSet.has(p.pelangganId));
    this.saveToStorage(this.state);
  }

  public importPelangganBatch(items: Pelanggan[], replace: boolean = false, targetOpsId?: string): number {
    if (replace && targetOpsId && targetOpsId !== 'all') {
      this.state.pelangganList = this.state.pelangganList.filter(p => p.opsId !== targetOpsId);
    }
    const targetOpsObj = this.state.opsList?.find(o => o.id === targetOpsId);
    const isMahuTarget =
      targetOpsId === 'ops-mahu' ||
      targetOpsId === 'ops-mh' ||
      targetOpsId?.toLowerCase().includes('mahu') ||
      targetOpsId?.toLowerCase().includes('mh') ||
      (targetOpsObj?.nama || '').toLowerCase().includes('mahu') ||
      (targetOpsObj?.kode || '').toUpperCase().includes('MH');

    items.forEach(item => {
      const cleanItem: Pelanggan = {
        ...item,
        opsId: item.opsId || targetOpsId || 'ops-tanah-rata',
      };
      if (isMahuTarget && (!cleanItem.sektor || cleanItem.sektor === '-')) {
        cleanItem.sektor = 'Sektor 1';
      }
      const idx = this.state.pelangganList.findIndex(p => p.id === cleanItem.id);
      if (idx >= 0) {
        this.state.pelangganList[idx] = cleanItem;
      } else {
        this.state.pelangganList.push(cleanItem);
      }
    });
    this.saveToStorage(this.state);
    return items.length;
  }

  // --- Kunci Bulan Kas (Tutup Buku Iuran) ---
  public isMonthLocked(opsId: string, tahun: number, bulan: number): KunciBulanKas | undefined {
    const locks = this.state.lockedKasMonths || [];
    return locks.find(l => l.opsId === opsId && l.tahun === tahun && l.bulan === bulan);
  }

  public getLockedKasMonths(opsId?: string, tahun?: number): KunciBulanKas[] {
    let locks = this.state.lockedKasMonths || [];
    if (opsId && opsId !== 'all') {
      locks = locks.filter(l => l.opsId === opsId);
    }
    if (tahun) {
      locks = locks.filter(l => l.tahun === tahun);
    }
    return [...locks];
  }

  public lockKasMonth(
    opsId: string,
    tahun: number,
    bulan: number,
    adminName?: string
  ): { locks: KunciBulanKas[]; updatedRekapKas: TransaksiKas[] } {
    if (!Array.isArray(this.state.lockedKasMonths)) {
      this.state.lockedKasMonths = [];
    }
    const targetOpsList = (opsId && opsId !== 'all')
      ? [opsId]
      : this.state.opsList.map(o => o.id).filter(id => id !== 'all');

    const createdLocks: KunciBulanKas[] = [];
    const updatedRekapKas: TransaksiKas[] = [];
    const nowIso = new Date().toISOString();

    targetOpsList.forEach(currentOpsId => {
      const existingLock = this.isMonthLocked(currentOpsId, tahun, bulan);
      if (existingLock) {
        createdLocks.push(existingLock);
        return;
      }

      // Pastikan rekap bulan tersebut tersinkron tepat dengan matriks sebelum dikunci
      const syncedRekap = this.syncRekapIuranBulananKeKas(currentOpsId, tahun, bulan);
      if (syncedRekap) {
        updatedRekapKas.push(syncedRekap);
      }

      const opsPelanggan = this.state.pelangganList.filter(p => p.opsId === currentOpsId);
      const lockedPaymentAmounts: Record<string, number> = {};
      let lockedTotalIuran = 0;

      const payByPelanggan = new Map<string, PembayaranIuran>();
      for (let i = 0; i < this.state.pembayaranList.length; i++) {
        const b = this.state.pembayaranList[i];
        if (b && b.tahun === tahun && b.bulan === bulan) {
          payByPelanggan.set(b.pelangganId, b);
        }
      }

      opsPelanggan.forEach(p => {
        const byr = payByPelanggan.get(p.id);
        if (byr && (byr.jumlah || 0) > 0) {
          lockedPaymentAmounts[byr.id] = byr.jumlah;
          lockedTotalIuran += byr.jumlah;
        }
      });

      const lockId = `${currentOpsId}-${tahun}-${String(bulan).padStart(2, '0')}`;
      const newLock: KunciBulanKas = {
        id: lockId,
        opsId: currentOpsId,
        tahun,
        bulan,
        lockedAt: nowIso,
        lockedBy: adminName || 'Admin',
        lockedTotalIuran,
        lockedPaymentAmounts,
      };

      this.state.lockedKasMonths = [
        ...(this.state.lockedKasMonths || []).filter(l => l.id !== lockId),
        newLock,
      ];
      createdLocks.push(newLock);
    });

    this.saveToStorage(this.state);
    return { locks: createdLocks, updatedRekapKas };
  }

  public lockPastKasMonths(
    opsId: string,
    tahun: number,
    adminName?: string
  ): { locks: KunciBulanKas[]; updatedRekapKas: TransaksiKas[] } {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1..12

    let maxMonthToLock = 0;
    if (tahun < currentYear) {
      maxMonthToLock = 12;
    } else if (tahun === currentYear) {
      maxMonthToLock = Math.max(0, currentMonth - 1);
    }

    const allLocks: KunciBulanKas[] = [];
    const allRekap: TransaksiKas[] = [];

    for (let m = 1; m <= maxMonthToLock; m++) {
      const res = this.lockKasMonth(opsId, tahun, m, adminName);
      allLocks.push(...res.locks);
      allRekap.push(...res.updatedRekapKas);
    }

    return { locks: allLocks, updatedRekapKas: allRekap };
  }

  public unlockKasMonth(
    opsId: string,
    tahun: number,
    bulan: number
  ): {
    removedLockIds: string[];
    removedTunggakanKasIds: string[];
    updatedRekapKas: TransaksiKas[];
    removedRekapKasIds: string[];
  } {
    const targetOpsList = (opsId && opsId !== 'all')
      ? [opsId]
      : this.state.opsList.map(o => o.id).filter(id => id !== 'all');

    const removedLockIds: string[] = [];
    const removedTunggakanKasIds: string[] = [];
    const updatedRekapKas: TransaksiKas[] = [];
    const removedRekapKasIds: string[] = [];

    targetOpsList.forEach(currentOpsId => {
      const lockId = `${currentOpsId}-${tahun}-${String(bulan).padStart(2, '0')}`;
      const hadLock = (this.state.lockedKasMonths || []).some(l => l.id === lockId);
      if (hadLock) {
        removedLockIds.push(lockId);
      }
      this.state.lockedKasMonths = (this.state.lockedKasMonths || []).filter(l => l.id !== lockId);

      // Cari seluruh ID pembayaran untuk (currentOpsId, tahun, bulan) agar entri kas-tunggakan-* bisa dibersihkan
      const matchingPayIds = new Set(
        this.state.pembayaranList
          .filter(b => b.opsId === currentOpsId && b.tahun === tahun && b.bulan === bulan)
          .map(b => `kas-tunggakan-${b.id}`)
      );

      this.state.kasList = this.state.kasList.filter(k => {
        const isMatchingTunggakan =
          k.id.startsWith('kas-tunggakan-') &&
          (matchingPayIds.has(k.id) ||
            (k.opsId === currentOpsId && k.id.endsWith(`-${tahun}-${bulan}`)));
        if (isMatchingTunggakan) {
          removedTunggakanKasIds.push(k.id);
          return false;
        }
        return true;
      });

      const rekapId = `kas-rekap-${currentOpsId}-${tahun}-${String(bulan).padStart(2, '0')}`;
      const rekapItem = this.syncRekapIuranBulananKeKas(currentOpsId, tahun, bulan);
      if (rekapItem) {
        updatedRekapKas.push(rekapItem);
      } else {
        removedRekapKasIds.push(rekapId);
      }
    });

    this.saveToStorage(this.state);
    return { removedLockIds, removedTunggakanKasIds, updatedRekapKas, removedRekapKasIds };
  }

  private upsertOrDeleteTunggakanKas(
    bayar: PembayaranIuran,
    lock: KunciBulanKas,
    pelangganNama?: string
  ) {
    const tunggakanId = `kas-tunggakan-${bayar.id}`;
    const baseAmount = Number(lock.lockedPaymentAmounts?.[bayar.id] || 0);
    const delta = Number(bayar.jumlah || 0) - baseAmount;

    if (delta > 0) {
      const pel = this.state.pelangganList.find(p => p.id === bayar.pelangganId);
      const namaWarga = pelangganNama || pel?.nama || 'Warga';
      const monthName = MONTH_NAMES_ID[bayar.bulan - 1] || `Bulan ${bayar.bulan}`;
      const tanggalSetor = bayar.tanggalBayar || new Date().toISOString().split('T')[0];

      const tunggakanItem: TransaksiKas = {
        id: tunggakanId,
        opsId: bayar.opsId,
        tanggal: tanggalSetor,
        noBukti: bayar.noBukti || `TGG/${bayar.tahun}/${String(bayar.bulan).padStart(2, '0')}`,
        kategori: 'Iuran Warga',
        uraian: `Penerimaan Tunggakan Iuran ${monthName} ${bayar.tahun} — ${namaWarga}`,
        jenisKas: bayar.metode === 'Transfer' ? 'bank' : 'tunai',
        pemasukan: delta,
        pengeluaran: 0,
      };

      const idx = this.state.kasList.findIndex(k => k.id === tunggakanId);
      if (idx >= 0) {
        this.state.kasList[idx] = tunggakanItem;
      } else {
        this.state.kasList.push(tunggakanItem);
      }
    } else {
      this.state.kasList = this.state.kasList.filter(k => k.id !== tunggakanId);
    }
  }

  // --- Pembayaran Iuran Management ---
  public getPembayaranList(opsId?: string, tahun?: number): PembayaranIuran[] {
    let items = this.state.pembayaranList;
    if (opsId && opsId !== 'all') {
      items = items.filter(p => p.opsId === opsId);
    }
    if (tahun) {
      items = items.filter(p => p.tahun === tahun);
    }
    return items;
  }

  public savePembayaran(bayar: PembayaranIuran, _syncToKas: boolean = true, pelangganNama?: string) {
    const pel = this.state.pelangganList.find(p => p.id === bayar.pelangganId);
    const effectiveOpsId =
      bayar.opsId && bayar.opsId !== 'all' ? bayar.opsId : pel?.opsId || bayar.opsId;
    const normalizedBayar: PembayaranIuran = {
      ...bayar,
      opsId: effectiveOpsId,
    };

    const idx = this.state.pembayaranList.findIndex(p => p.id === normalizedBayar.id);
    if (idx >= 0) {
      this.state.pembayaranList[idx] = normalizedBayar;
    } else {
      this.state.pembayaranList.push(normalizedBayar);
    }

    // Clean up any legacy individual sync entry for this payment
    this.state.kasList = this.state.kasList.filter(k => k.id !== 'kas-sync-' + normalizedBayar.id);

    const lock = this.isMonthLocked(normalizedBayar.opsId, normalizedBayar.tahun, normalizedBayar.bulan);
    if (lock) {
      // Bulan sudah Tutup Buku: rekap bulan tersebut DIBEKUKAN, selisih setoran dicatat sebagai Penerimaan Tunggakan di tanggal bayar
      this.upsertOrDeleteTunggakanKas(normalizedBayar, lock, pelangganNama || pel?.nama);
    } else {
      // Pastikan tidak ada entri tunggakan tersisa jika bulan masih terbuka
      this.state.kasList = this.state.kasList.filter(
        k => k.id !== `kas-tunggakan-${normalizedBayar.id}`
      );
      this.syncRekapIuranBulananKeKas(
        normalizedBayar.opsId,
        normalizedBayar.tahun,
        normalizedBayar.bulan
      );
    }

    this.saveToStorage(this.state);
  }

  public deletePembayaran(id: string) {
    const toDelete = this.state.pembayaranList.find(p => p.id === id);
    this.state.pembayaranList = this.state.pembayaranList.filter(p => p.id !== id);
    this.state.kasList = this.state.kasList.filter(
      k => k.id !== 'kas-sync-' + id && k.id !== 'kas-tunggakan-' + id
    );

    if (toDelete && !this.isMonthLocked(toDelete.opsId, toDelete.tahun, toDelete.bulan)) {
      this.syncRekapIuranBulananKeKas(toDelete.opsId, toDelete.tahun, toDelete.bulan);
    }
    this.saveToStorage(this.state);
  }

  public deletePembayaranBatch(ids: string[]): number {
    if (!ids || ids.length === 0) return 0;
    const idSet = new Set(ids);
    const affectedMonths = new Set<string>();

    this.state.pembayaranList.forEach(p => {
      if (idSet.has(p.id)) {
        affectedMonths.add(`${p.opsId}|${p.tahun}|${p.bulan}`);
      }
    });

    this.state.pembayaranList = this.state.pembayaranList.filter(p => !idSet.has(p.id));
    this.state.kasList = this.state.kasList.filter(
      k => !ids.some(id => k.id === 'kas-sync-' + id || k.id === 'kas-tunggakan-' + id)
    );

    affectedMonths.forEach(key => {
      const [opsId, tahunStr, bulanStr] = key.split('|');
      const yr = Number(tahunStr);
      const mo = Number(bulanStr);
      if (!this.isMonthLocked(opsId, yr, mo)) {
        this.syncRekapIuranBulananKeKas(opsId, yr, mo);
      }
    });

    this.saveToStorage(this.state);
    return ids.length;
  }

  public importPembayaranBatch(items: PembayaranIuran[], replace: boolean = false, targetOpsId?: string): number {
    if (replace && targetOpsId && targetOpsId !== 'all') {
      this.state.pembayaranList = this.state.pembayaranList.filter(p => p.opsId !== targetOpsId);
    }

    const affectedMonths = new Set<string>();

    items.forEach(item => {
      const pel = this.state.pelangganList.find(p => p.id === item.pelangganId);
      const effectiveOpsId =
        item.opsId && item.opsId !== 'all' ? item.opsId : pel?.opsId || targetOpsId || item.opsId;
      const normalizedItem: PembayaranIuran = {
        ...item,
        opsId: effectiveOpsId,
      };

      const idx = this.state.pembayaranList.findIndex(
        p =>
          p.id === normalizedItem.id ||
          (p.pelangganId === normalizedItem.pelangganId &&
            p.tahun === normalizedItem.tahun &&
            p.bulan === normalizedItem.bulan)
      );
      if (idx >= 0) {
        this.state.pembayaranList[idx] = normalizedItem;
      } else {
        this.state.pembayaranList.push(normalizedItem);
      }

      const lock = this.isMonthLocked(
        normalizedItem.opsId,
        normalizedItem.tahun,
        normalizedItem.bulan
      );
      if (lock) {
        this.upsertOrDeleteTunggakanKas(normalizedItem, lock, pel?.nama);
      } else {
        this.state.kasList = this.state.kasList.filter(
          k => k.id !== `kas-tunggakan-${normalizedItem.id}`
        );
        affectedMonths.add(`${normalizedItem.opsId}|${normalizedItem.tahun}|${normalizedItem.bulan}`);
      }
    });

    // Re-sync monthly recap ONLY for unlocked affected months
    affectedMonths.forEach(key => {
      const [opsId, tahunStr, bulanStr] = key.split('|');
      this.syncRekapIuranBulananKeKas(opsId, Number(tahunStr), Number(bulanStr));
    });

    this.saveToStorage(this.state);
    return items.length;
  }

  /**
   * Rekap Iuran Bulanan Real-Time:
   * Mengakumulasi seluruh pembayaran iuran bulan tersebut menjadi 1 baris di kasList
   * KECUALI jika bulan tersebut sudah dikunci (Tutup Buku), maka rekap tidak akan diubah.
   */
  public syncRekapIuranBulananKeKas(
    opsId: string,
    tahun: number,
    bulan: number,
    skipSave: boolean = false
  ): TransaksiKas | null {
    const targetOpsList = (opsId && opsId !== 'all')
      ? [opsId]
      : this.state.opsList.map(o => o.id).filter(id => id !== 'all');

    let lastRekap: TransaksiKas | null = null;

    const payByPelanggan = new Map<string, PembayaranIuran>();
    for (let i = 0; i < this.state.pembayaranList.length; i++) {
      const b = this.state.pembayaranList[i];
      if (b && b.tahun === tahun && b.bulan === bulan) {
        payByPelanggan.set(b.pelangganId, b);
      }
    }

    targetOpsList.forEach(currentOpsId => {
      // Lindungi bulan yang sudah Tutup Buku (Terkunci)
      if (this.isMonthLocked(currentOpsId, tahun, bulan)) {
        const rekapId = `kas-rekap-${currentOpsId}-${tahun}-${String(bulan).padStart(2, '0')}`;
        const existing = this.state.kasList.find(k => k.id === rekapId);
        if (existing) lastRekap = existing;
        return;
      }

      // Ambil seluruh pelanggan untuk OPS ini
      const opsPelanggan = this.state.pelangganList.filter(p => p.opsId === currentOpsId);

      // Hitung per pelanggan persis seperti di Matriks Iuran (1 sel per pelanggan)
      let totalUang = 0;
      let totalRumah = 0;

      opsPelanggan.forEach(p => {
        const byr = payByPelanggan.get(p.id);
        if (byr && (byr.jumlah || 0) > 0) {
          totalUang += byr.jumlah;
          totalRumah++;
        }
      });

      const rekapId = `kas-rekap-${currentOpsId}-${tahun}-${String(bulan).padStart(2, '0')}`;
      const tanggalAkhirBulan = getLastDateOfMonth(tahun, bulan);
      const monthName = MONTH_NAMES_ID[bulan - 1] || `Bulan ${bulan}`;

      if (totalUang > 0) {
        const rekapItem: TransaksiKas = {
          id: rekapId,
          opsId: currentOpsId,
          tanggal: tanggalAkhirBulan,
          noBukti: `REKAP/${tahun}/${String(bulan).padStart(2, '0')}`,
          kategori: 'Iuran Warga',
          uraian: `Rekap Penerimaan Iuran Warga Bulan ${monthName} ${tahun} (Total ${totalRumah} Rumah)`,
          jenisKas: 'tunai',
          pemasukan: totalUang,
          pengeluaran: 0,
        };

        const idx = this.state.kasList.findIndex(k => k.id === rekapId);
        if (idx >= 0) {
          this.state.kasList[idx] = rekapItem;
        } else {
          this.state.kasList.push(rekapItem);
        }
        lastRekap = rekapItem;
      } else {
        this.state.kasList = this.state.kasList.filter(k => k.id !== rekapId);
      }
    });

    if (!skipSave) {
      this.saveToStorage(this.state);
    }
    return lastRekap;
  }

  /**
   * Mengonsolidasi seluruh data iuran yang ada ke dalam rekap 1 baris per bulan pada tanggal akhir bulan
   * (bulan yang terkunci otomatis dilewati agar tidak berubah)
   */
  public consolidateAllIuranRekap(targetOpsId?: string): number {
    this.state.kasList = this.state.kasList.filter(k => !String(k?.id || '').startsWith('kas-sync-'));

    const monthKeys = new Set<string>();
    this.state.pembayaranList.forEach(p => {
      if (!targetOpsId || targetOpsId === 'all' || p.opsId === targetOpsId) {
        monthKeys.add(`${p.opsId}|${p.tahun}|${p.bulan}`);
      }
    });

    let count = 0;
    monthKeys.forEach(key => {
      const [opsId, tahunStr, bulanStr] = key.split('|');
      const yr = Number(tahunStr);
      const mo = Number(bulanStr);
      if (!this.isMonthLocked(opsId, yr, mo)) {
        this.syncRekapIuranBulananKeKas(opsId, yr, mo, true);
        count++;
      }
    });

    this.saveToStorage(this.state);
    return count;
  }

  /**
   * Menghitung total pembayaran pada matriks iuran dan menyinkronkannya secara tepat ke Arus Kas
   * untuk bulan-bulan yang belum Tutup Buku (Terbuka).
   */
  public syncAllIuranMatriksKeKas(
    tahun: number,
    targetOpsId?: string,
    skipSave: boolean = false
  ): { count: number; totalUang: number; rekapList: TransaksiKas[]; changedRekapList: TransaksiKas[] } {
    let totalUangSemua = 0;
    let countSynced = 0;
    const rekapList: TransaksiKas[] = [];
    const changedRekapList: TransaksiKas[] = [];

    const targetList = (targetOpsId && targetOpsId !== 'all')
      ? [targetOpsId]
      : this.state.opsList.map(o => o.id).filter(id => id !== 'all');

    // Gunakan Map untuk lookup O(1) cepat tanpa scanning jutaan iterasi
    const payMap = new Map<string, PembayaranIuran>();
    for (let i = 0; i < this.state.pembayaranList.length; i++) {
      const b = this.state.pembayaranList[i];
      if (b && b.tahun === tahun) {
        payMap.set(`${b.pelangganId}_${b.bulan}`, b);
      }
    }

    let hasChanged = false;

    targetList.forEach(opsId => {
      const opsPelanggan = this.state.pelangganList.filter(p => p.opsId === opsId);

      for (let m = 1; m <= 12; m++) {
        // JANGAN ubah atau hapus rekap iuran bulan yang sudah Tutup Buku (Terkunci)!
        if (this.isMonthLocked(opsId, tahun, m)) {
          continue;
        }

        let totalUang = 0;
        let totalRumah = 0;

        for (let pi = 0; pi < opsPelanggan.length; pi++) {
          const p = opsPelanggan[pi];
          const byr = payMap.get(`${p.id}_${m}`);
          if (byr && (byr.jumlah || 0) > 0) {
            totalUang += byr.jumlah;
            totalRumah++;
          }
        }

        const rekapId = `kas-rekap-${opsId}-${tahun}-${String(m).padStart(2, '0')}`;

        if (totalUang > 0) {
          totalUangSemua += totalUang;
          countSynced++;

          const tanggalAkhirBulan = getLastDateOfMonth(tahun, m);
          const monthName = MONTH_NAMES_ID[m - 1] || `Bulan ${m}`;
          const rekapItem: TransaksiKas = {
            id: rekapId,
            opsId: opsId,
            tanggal: tanggalAkhirBulan,
            noBukti: `REKAP/${tahun}/${String(m).padStart(2, '0')}`,
            kategori: 'Iuran Warga',
            uraian: `Rekap Penerimaan Iuran Warga Bulan ${monthName} ${tahun} (Total ${totalRumah} Rumah)`,
            jenisKas: 'tunai',
            pemasukan: totalUang,
            pengeluaran: 0,
          };

          const idx = this.state.kasList.findIndex(k => k.id === rekapId);
          if (idx >= 0) {
            const current = this.state.kasList[idx];
            if (current.pemasukan !== totalUang || current.tanggal !== tanggalAkhirBulan || current.uraian !== rekapItem.uraian) {
              this.state.kasList[idx] = rekapItem;
              hasChanged = true;
              changedRekapList.push(rekapItem);
            }
          } else {
            this.state.kasList.push(rekapItem);
            hasChanged = true;
            changedRekapList.push(rekapItem);
          }
          rekapList.push(rekapItem);
        } else {
          const prevLen = this.state.kasList.length;
          this.state.kasList = this.state.kasList.filter(k => k.id !== rekapId);
          if (this.state.kasList.length !== prevLen) {
            hasChanged = true;
          }
        }
      }
    });

    if (hasChanged && !skipSave) {
      this.saveToStorage(this.state);
    }
    return { count: countSynced, totalUang: totalUangSemua, rekapList, changedRekapList };
  }

  // --- Transaksi Pengangkutan Management ---
  public getPengangkutanList(opsId?: string): TransaksiPengangkutan[] {
    let list = (this.state.pengangkutanList || []).map(p => this.sanitizePengangkutanRegion(p));
    if (opsId && opsId !== 'all') {
      list = list.filter(p => p && p.opsId === opsId);
    }
    return [...list].sort((a, b) =>
      coerceDateString(b?.tanggal).localeCompare(coerceDateString(a?.tanggal))
    );
  }

  public savePengangkutan(rawItem: TransaksiPengangkutan) {
    const item = this.sanitizePengangkutanRegion({ ...rawItem });
    if (item.sumberSampah === 'Clean-up Pantai') {
      const daur = Number(item.beratDaurUlangKg || 0);
      const plast = Number(item.beratPlastikKg || 0);
      const resid = Number(item.beratResiduKg || 0);

      item.beratDaurUlangKg = Number(daur.toFixed(1));
      item.beratPlastikKg = Number(plast.toFixed(1));
      item.beratResiduKg = Number(resid.toFixed(1));

      // Compatibility values for standard total aggregations
      item.beratAnorganikKg = Number((daur + plast).toFixed(1));
      item.beratOrganikKg = Number(resid.toFixed(1));
      item.volumeAnorganikM3 = Number(((daur + plast) / 127).toFixed(2));
      item.volumeOrganikM3 = Number((resid / 250).toFixed(2));
      item.pelangganTerlayani = Number(item.jumlahRelawan || item.pelangganTerlayani || 0);
    } else if (item.metodeUkur === 'karung') {
      // Reguler Pemukiman dengan Alat Ukur Karung (Campur, Organik, Anorganik)
      item.sumberSampah = 'Pemukiman';
      item.metodeUkur = 'karung';

      const kCmp = Math.max(0, Number(item.karungCampur) || 0);
      const rCmp = Math.max(0.1, Number(item.beratRataKarungCampur) || 20);
      const beratCmp = Number((kCmp * rCmp).toFixed(1));

      const kOrg = Math.max(0, Number(item.karungOrganik) || 0);
      const isRhunItem =
        item.opsId === 'ops-pulau-rhun' ||
        String(item.opsId || '').toLowerCase().includes('rhun');
      const rOrg = Math.max(0.1, Number(item.beratRataKarungOrganik) || (isRhunItem ? 15 : 25));
      const beratOrg = Number((kOrg * rOrg).toFixed(1));

      const kAnorg = Math.max(0, Number(item.karungAnorganik) || 0);
      const rAnorg = Math.max(0.1, Number(item.beratRataKarungAnorganik) || 12);
      const beratAnorg = Number((kAnorg * rAnorg).toFixed(1));

      item.karungCampur = kCmp;
      item.beratRataKarungCampur = rCmp;
      item.beratCampurKg = beratCmp;

      item.karungOrganik = kOrg;
      item.beratRataKarungOrganik = rOrg;
      item.beratOrganikKg = beratOrg;

      item.karungAnorganik = kAnorg;
      item.beratRataKarungAnorganik = rAnorg;
      item.beratAnorganikKg = beratAnorg;

      item.totalKarung = Number((kCmp + kOrg + kAnorg).toFixed(2));

      item.volumeOrganikM3 = Number((beratOrg / 320).toFixed(2));
      item.volumeAnorganikM3 = Number((beratAnorg / 127).toFixed(2));
      item.panjangBakCm = 0;
      item.lebarBakCm = 0;
      item.ketinggianOrganikCm = 0;
      item.ketinggianAnorganikCm = 0;
    } else {
      // Reguler Pemukiman dengan Dimensi Bak Kendaraan
      item.sumberSampah = 'Pemukiman';
      item.metodeUkur = 'bak';
      const p = item.panjangBakCm || 190;
      const l = item.lebarBakCm || 120;

      let volOrg = 0;
      let beratOrg = 0;
      if (item.metodeOrganik === 'timbang') {
        beratOrg = Number(Math.max(0, Number(item.beratOrganikKg) || 0).toFixed(1));
        const densOrg = item.densitasOrganik || 203.27;
        volOrg = densOrg > 0 ? Number((beratOrg / densOrg).toFixed(2)) : 0;
        item.ketinggianOrganikCm = 0;
      } else {
        volOrg = (p * l * (item.ketinggianOrganikCm || 0)) / 1000000;
        beratOrg = volOrg * (item.densitasOrganik || 320);

        // JIKA data diimpor dengan volume / berat yang sudah ada (height 0 / tidak diisi):
        if (item.ketinggianOrganikCm === 0 || !item.ketinggianOrganikCm) {
          if (item.beratOrganikKg && item.beratOrganikKg > 0) {
            beratOrg = item.beratOrganikKg;
            volOrg = item.volumeOrganikM3 && item.volumeOrganikM3 > 0
              ? item.volumeOrganikM3
              : Number((beratOrg / (item.densitasOrganik || 320)).toFixed(2));
            if (p > 0 && l > 0) {
              item.ketinggianOrganikCm = Math.round((volOrg * 1000000) / (p * l));
            }
          } else if (item.volumeOrganikM3 && item.volumeOrganikM3 > 0) {
            volOrg = item.volumeOrganikM3;
            beratOrg = Number((volOrg * (item.densitasOrganik || 320)).toFixed(1));
            if (p > 0 && l > 0) {
              item.ketinggianOrganikCm = Math.round((volOrg * 1000000) / (p * l));
            }
          }
        }
      }

      let volAnorg = 0;
      let beratAnorg = 0;
      if (item.metodeAnorganik === 'karung') {
        const kAnorg = Math.max(0, Number(item.karungAnorganik) || 0);
        const rAnorg = Math.max(0.1, Number(item.beratRataKarungAnorganik) || 12);
        beratAnorg = Number((kAnorg * rAnorg).toFixed(1));
        const densAnorg = item.densitasAnorganik || 127;
        volAnorg = densAnorg > 0 ? Number((beratAnorg / densAnorg).toFixed(2)) : Number((kAnorg * 0.05).toFixed(2));
        item.karungAnorganik = kAnorg;
        item.beratRataKarungAnorganik = rAnorg;
        item.ketinggianAnorganikCm = 0;
      } else if (item.metodeAnorganik === 'timbang') {
        beratAnorg = Number(Math.max(0, Number(item.beratAnorganikKg) || 0).toFixed(1));
        const densAnorg = item.densitasAnorganik || 108.32;
        volAnorg = densAnorg > 0 ? Number((beratAnorg / densAnorg).toFixed(2)) : 0;
        item.ketinggianAnorganikCm = 0;
      } else {
        volAnorg = (p * l * (item.ketinggianAnorganikCm || 0)) / 1000000;
        beratAnorg = volAnorg * (item.densitasAnorganik || 127);

        // JIKA data diimpor dengan volume / berat anorganik yang sudah ada:
        if (item.ketinggianAnorganikCm === 0 || !item.ketinggianAnorganikCm) {
          if (item.beratAnorganikKg && item.beratAnorganikKg > 0) {
            beratAnorg = item.beratAnorganikKg;
            volAnorg = item.volumeAnorganikM3 && item.volumeAnorganikM3 > 0
              ? item.volumeAnorganikM3
              : Number((beratAnorg / (item.densitasAnorganik || 127)).toFixed(2));
            if (p > 0 && l > 0) {
              item.ketinggianAnorganikCm = Math.round((volAnorg * 1000000) / (p * l));
            }
          } else if (item.volumeAnorganikM3 && item.volumeAnorganikM3 > 0) {
            volAnorg = item.volumeAnorganikM3;
            beratAnorg = Number((volAnorg * (item.densitasAnorganik || 127)).toFixed(1));
            if (p > 0 && l > 0) {
              item.ketinggianAnorganikCm = Math.round((volAnorg * 1000000) / (p * l));
            }
          }
        }
      }

      item.volumeOrganikM3 = Number(volOrg.toFixed(2));
      item.beratOrganikKg = Number(beratOrg.toFixed(1));
      item.volumeAnorganikM3 = Number(volAnorg.toFixed(2));
      item.beratAnorganikKg = Number(beratAnorg.toFixed(1));
    }

    const idx = this.state.pengangkutanList.findIndex(x => x.id === item.id);
    if (idx >= 0) {
      this.state.pengangkutanList[idx] = item;
    } else {
      this.state.pengangkutanList.push(item);
    }
    this.saveToStorage(this.state);
  }

  public deletePengangkutan(id: string) {
    this.state.pengangkutanList = this.state.pengangkutanList.filter(p => p.id !== id);
    this.saveToStorage(this.state);
  }

  public deletePengangkutanBatch(ids: string[]) {
    const idSet = new Set(ids);
    this.state.pengangkutanList = this.state.pengangkutanList.filter(p => !idSet.has(p.id));
    this.saveToStorage(this.state);
  }

  public importPengangkutanBatch(items: TransaksiPengangkutan[], replace: boolean = false, targetOpsId?: string): number {
    if (replace && targetOpsId && targetOpsId !== 'all') {
      this.state.pengangkutanList = this.state.pengangkutanList.filter(p => p.opsId !== targetOpsId);
    }
    items.forEach(item => {
      this.savePengangkutan(item);
    });
    return items.length;
  }

  // --- Kas / Keuangan Management ---
  public getKasList(opsId?: string): TransaksiKas[] {
    let list = this.state.kasList;
    if (opsId && opsId !== 'all') {
      list = list.filter(k => k.opsId === opsId);
    }
    // Sort chronologically ascending to calculate running balance
    const sorted = [...list].sort(compareKasChronological);
    let currentBalance = 0;
    return sorted.map(item => {
      currentBalance = currentBalance + (Number(item.pemasukan) || 0) - (Number(item.pengeluaran) || 0);
      return {
        ...item,
        saldo: currentBalance,
      };
    });
  }

  public saveKas(item: TransaksiKas) {
    const idx = this.state.kasList.findIndex(k => k.id === item.id);
    if (idx >= 0) {
      this.state.kasList[idx] = item;
    } else {
      this.state.kasList.push(item);
    }
    this.saveToStorage(this.state);
  }

  public deleteKas(id: string) {
    this.state.kasList = this.state.kasList.filter(k => k.id !== id);
    this.saveToStorage(this.state);
  }

  public deleteKasBatch(ids: string[]) {
    const idSet = new Set(ids);
    this.state.kasList = this.state.kasList.filter(k => !idSet.has(k.id));
    this.saveToStorage(this.state);
  }

  public importKasBatch(items: TransaksiKas[], replace: boolean = false, targetOpsId?: string): number {
    if (replace && targetOpsId && targetOpsId !== 'all') {
      this.state.kasList = this.state.kasList.filter(k => k.opsId !== targetOpsId);
    }
    items.forEach(item => {
      this.saveKas(item);
    });
    return items.length;
  }

  // --- Komposisi Configuration ---
  public getKomposisiConfig(opsId: string): KomposisiConfig {
    const stored = this.state.komposisiConfigs?.[opsId];
    return stored ? { ...DEFAULT_KOMPOSISI, ...stored } : { ...DEFAULT_KOMPOSISI };
  }

  public saveKomposisiConfig(opsId: string, config: KomposisiConfig) {
    this.state.komposisiConfigs[opsId] = config;
    this.saveToStorage(this.state);
  }

  // --- Backup & Restore Database ---
  public exportDatabaseJSON(): string {
    return JSON.stringify(this.state, null, 2);
  }

  public importDatabaseJSON(jsonStr: string): boolean {
    try {
      const parsed = JSON.parse(jsonStr) as DatabaseState;
      if (parsed.opsList && parsed.pelangganList) {
        this.state = parsed;
        this.saveToStorage(this.state);
        return true;
      }
      return false;
    } catch (e) {
      console.error('Import failed', e);
      return false;
    }
  }

  public getAllPelanggan(): Pelanggan[] {
    return this.state.pelangganList;
  }

  public getAllPembayaran(): PembayaranIuran[] {
    return this.state.pembayaranList;
  }

  public getAllPengangkutan(): TransaksiPengangkutan[] {
    return this.state.pengangkutanList;
  }

  public getAllKas(): TransaksiKas[] {
    return this.state.kasList;
  }

  public syncFromCloud(key: keyof DatabaseState, items: any[]) {
    if (Array.isArray(items)) {
      if (key === 'adminAccounts') {
        const defaultBuiltinDummyIds = new Set([
          'admin-tanah-rata',
          'admin-mekar-asri',
          'admin-pulau-rhun',
          'admin-negeri-ouw',
          'admin-entri-data',
          'admin-viewer',
        ]);
        const defaultBuiltinDummyUsernames = new Set([
          'admin.tanahrata',
          'admin.mekarasri',
          'admin.rhun',
          'admin.ouw',
          'entri.data',
          'pengamat',
        ]);
        let cleaned = (items as any[]).filter(
          a =>
            a &&
            a.role !== 'viewer' &&
            !defaultBuiltinDummyIds.has(a.id) &&
            !defaultBuiltinDummyUsernames.has(a.username) &&
            !(String(a.id || '').startsWith('admin-ops-') && a.password === 'admin123' && String(a.email || '').endsWith('@siops.id'))
        ) as AdminAccount[];
        if (!cleaned.some(a => a.role === 'superadmin')) {
          cleaned = [...INITIAL_ADMIN_ACCOUNTS, ...cleaned];
        }
        this.state.adminAccounts = cleaned;
      } else if (key === 'lockedKasMonths') {
        this.state.lockedKasMonths = items.filter(Boolean) as KunciBulanKas[];
      } else if (key === 'activityLogs') {
        this.state.activityLogs = (items as LogAktivitas[])
          .filter(Boolean)
          .slice()
          .sort((a, b) => String(b?.timestamp || '').localeCompare(String(a?.timestamp || '')))
          .slice(0, 1500);
      } else if (key === 'kasList') {
        this.state.kasList = items
          .filter(Boolean)
          .map((k: any) => ({
            ...k,
            id: String(k.id || ''),
            opsId: String(k.opsId || ''),
            tanggal: coerceDateString(k.tanggal),
            noBukti: k.noBukti !== undefined && k.noBukti !== null ? String(k.noBukti) : '',
            kategori: k.kategori !== undefined && k.kategori !== null ? String(k.kategori) : 'Lain-lain',
            uraian: k.uraian !== undefined && k.uraian !== null ? String(k.uraian) : '',
            pemasukan: Number(k.pemasukan) || 0,
            pengeluaran: Number(k.pengeluaran) || 0,
          }));
        // Always reconcile monthly rekapitulasi iuran for unlocked months so Arus Kas matches Matriks
        this.syncAllIuranMatriksKeKas(2026, undefined, true);
      } else if (key === 'pengangkutanList') {
        this.state.pengangkutanList = items
          .filter(Boolean)
          .map((p: any) =>
            this.sanitizePengangkutanRegion({
              ...p,
              id: String(p.id || ''),
              opsId: String(p.opsId || ''),
              tanggal: coerceDateString(p.tanggal),
              pelangganTerlayani: Number(p.pelangganTerlayani) || 0,
              volumeOrganikM3: Number(p.volumeOrganikM3) || 0,
              beratOrganikKg: Number(p.beratOrganikKg) || 0,
              volumeAnorganikM3: Number(p.volumeAnorganikM3) || 0,
              beratAnorganikKg: Number(p.beratAnorganikKg) || 0,
              beratCampurKg: p.beratCampurKg !== undefined ? Number(p.beratCampurKg) || 0 : undefined,
              beratDaurUlangKg: p.beratDaurUlangKg !== undefined ? Number(p.beratDaurUlangKg) || 0 : undefined,
              beratPlastikKg: p.beratPlastikKg !== undefined ? Number(p.beratPlastikKg) || 0 : undefined,
              beratResiduKg: p.beratResiduKg !== undefined ? Number(p.beratResiduKg) || 0 : undefined,
              jumlahRelawan: p.jumlahRelawan !== undefined ? Number(p.jumlahRelawan) || 0 : undefined,
            })
          );
      } else if (key === 'pelangganList') {
        this.state.pelangganList = items
          .filter(Boolean)
          .map((p: any) => ({
            ...p,
            id: String(p.id || ''),
            opsId: String(p.opsId || ''),
            nama: p.nama !== undefined && p.nama !== null ? String(p.nama) : '-',
            rt: p.rt !== undefined && p.rt !== null ? String(p.rt) : '',
            zona: p.zona !== undefined && p.zona !== null ? String(p.zona) : undefined,
            sektor: p.sektor !== undefined && p.sektor !== null ? String(p.sektor) : undefined,
            unit: p.unit !== undefined && p.unit !== null ? String(p.unit) : undefined,
            kategori: p.kategori === 'Non Rumah Tangga' ? 'Non Rumah Tangga' : 'Rumah Tangga',
            tanggalMulai: coerceDateString(p.tanggalMulai),
            tanggalBerhenti: p.tanggalBerhenti ? coerceDateString(p.tanggalBerhenti) : undefined,
            tarifPerBulan: Number(p.tarifPerBulan) || 20000,
          }));
        this.syncAllIuranMatriksKeKas(2026, undefined, true);
      } else if (key === 'pembayaranList') {
        this.state.pembayaranList = items
          .filter(Boolean)
          .map((b: any) => ({
            ...b,
            id: String(b.id || ''),
            opsId: String(b.opsId || ''),
            pelangganId: String(b.pelangganId || ''),
            tahun: Number(b.tahun) || 2026,
            bulan: Number(b.bulan) || 1,
            jumlah: Number(b.jumlah) || 0,
            tanggalBayar: b.tanggalBayar ? coerceDateString(b.tanggalBayar) : undefined,
          }));
        this.syncAllIuranMatriksKeKas(2026, undefined, true);
      } else if (key === 'opsList') {
        this.state.opsList = (items as OPSProfile[])
          .filter(o => o && o.id && o.id !== 'all')
          .map(o => {
            const safeNama = String(o.nama || o.kode || o.id || 'OPS');
            const safeKode = String(o.kode || 'OPS');
            const isOuw =
              o.id === 'ops-ouw' ||
              safeKode.toUpperCase().includes('OUW') ||
              safeNama.toLowerCase().includes('ouw');
            const isRhun =
              o.id === 'ops-pulau-rhun' ||
              String(o.id || '').toLowerCase().includes('rhun') ||
              safeKode.toUpperCase().includes('PR') ||
              safeNama.toLowerCase().includes('rhun') ||
              String(o.wilayah || '').toLowerCase().includes('rhun');
            const dens = getDefaultDensitasOPS(o);
            return {
              ...o,
              nama: safeNama,
              kode: safeKode,
              wilayah: String(o.wilayah || '-'),
              armadaDefault:
                !o.armadaDefault || String(o.armadaDefault).trim().toLowerCase() === 'gerobak dan sepeda motor'
                  ? getDefaultArmadaOPS(o)
                  : o.armadaDefault,
              densitasOrganikDefault: dens.organik,
              densitasAnorganikDefault: dens.anorganik,
              ...(isOuw && (!o.beratRataKarungAnorganikDefault || o.beratRataKarungAnorganikDefault === 12)
                ? { beratRataKarungAnorganikDefault: 3.4 }
                : {}),
              ...(isRhun && (!o.beratRataKarungOrganikDefault || o.beratRataKarungOrganikDefault === 25 || o.beratRataKarungOrganikDefault === 12)
                ? { beratRataKarungOrganikDefault: 15 }
                : {}),
            };
          });
        syncMahuOpsIdsFromList(this.state.opsList);
      } else {
        (this.state as any)[key] = items;
      }
      this.scheduleSaveToStorage();
    }
  }

  // --- Admin Accounts Management ---
  public getAdminAccounts(): AdminAccount[] {
    return this.state.adminAccounts || INITIAL_ADMIN_ACCOUNTS;
  }

  public getCurrentAdmin(): AdminAccount | null {
    return this.getSessionUser();
  }

  public setCurrentAdminId(id: string | null, persistToStorage: boolean = true): AdminAccount | null {
    if (!id) {
      this.setSessionUser(null);
      return null;
    }
    const list = this.getAdminAccounts();
    const admin = list.find(a => a.id === id) || null;
    if (!admin) {
      this.setSessionUser(null);
      return null;
    }
    this.inMemorySessionAdminId = admin.id;
    this.state.currentAdminId = admin.id;
    if (persistToStorage) {
      localStorage.setItem('si_ops_portal_admin_session_v2', admin.id);
    } else {
      localStorage.removeItem('si_ops_portal_admin_session_v2');
    }
    // Auto-scope active OPS to their assigned OPS if assigned to a specific OPS
    if (admin.role !== 'superadmin' && admin.opsId && admin.opsId !== 'all') {
      this.state.activeOPSId = admin.opsId;
    }
    this.saveToStorage(this.state);
    return admin;
  }

  public saveAdminAccount(account: AdminAccount): AdminAccount {
    if (!this.state.adminAccounts) {
      this.state.adminAccounts = [...INITIAL_ADMIN_ACCOUNTS];
    }
    const idx = this.state.adminAccounts.findIndex(a => a.id === account.id);
    if (idx >= 0) {
      this.state.adminAccounts[idx] = { ...this.state.adminAccounts[idx], ...account };
    } else {
      this.state.adminAccounts.push(account);
    }
    this.saveToStorage(this.state);
    return account;
  }

  public deleteAdminAccount(id: string): boolean {
    if (!this.state.adminAccounts) return false;
    const target = this.state.adminAccounts.find(a => a.id === id);
    if (target?.role === 'superadmin') {
      const superCount = this.state.adminAccounts.filter(a => a.role === 'superadmin').length;
      if (superCount <= 1) {
        return false; // protect at least 1 superadmin
      }
    }
    this.state.adminAccounts = this.state.adminAccounts.filter(a => a.id !== id);
    if (this.state.currentAdminId === id) {
      this.setSessionUser(null);
    } else {
      this.saveToStorage(this.state);
    }
    return true;
  }

  public authenticateAdmin(usernameOrEmail: string, pass: string, rememberMe: boolean = true): AdminAccount | null {
    const clean = usernameOrEmail.trim().toLowerCase();
    const accounts = this.getAdminAccounts();
    const found = accounts.find(
      a =>
        (a.username.toLowerCase() === clean || a.email.toLowerCase() === clean) &&
        a.password === pass
    );

    if (found) {
      found.lastLogin = new Date().toISOString().replace('T', ' ').substring(0, 19);
      this.saveAdminAccount(found);
      this.setCurrentAdminId(found.id, rememberMe);
      return found;
    }
    return null;
  }

  public getSessionUser(): AdminAccount | null {
    try {
      const savedId = localStorage.getItem('si_ops_portal_admin_session_v2') || this.inMemorySessionAdminId;
      if (!savedId || savedId === 'guest-viewer') return null;
      const accounts = this.getAdminAccounts();
      const found = accounts.find(a => a.id === savedId);
      return found || null;
    } catch {
      return null;
    }
  }

  public setSessionUser(account: AdminAccount | null) {
    try {
      localStorage.removeItem('si_ops_auth_session_user');
      if (account) {
        localStorage.setItem('si_ops_portal_admin_session_v2', account.id);
        this.inMemorySessionAdminId = account.id;
        this.state.currentAdminId = account.id;
      } else {
        localStorage.removeItem('si_ops_portal_admin_session_v2');
        this.inMemorySessionAdminId = null;
        this.state.currentAdminId = null;
        this.state.activeOPSId = 'all';
      }
      this.saveToStorage(this.state);
    } catch (e) {
      console.warn('Failed to update session in localStorage', e);
    }
  }

  public logout() {
    this.setSessionUser(null);
  }

  public ensureAdminAccountForOPS(ops: OPSProfile): AdminAccount {
    if (!this.state.adminAccounts) {
      this.state.adminAccounts = [...INITIAL_ADMIN_ACCOUNTS];
    }
    const existing = this.state.adminAccounts.find(a => a.opsId === ops.id);
    if (existing) {
      existing.opsNama = ops.nama;
      this.saveToStorage(this.state);
      return existing;
    }

    const slug = (ops.kode || ops.nama || 'ops').toLowerCase().replace(/[^a-z0-9]/g, '');
    const newAdmin: AdminAccount = {
      id: `admin-${ops.id}`,
      username: `admin.${slug}`,
      nama: `Admin ${ops.nama}`,
      email: `admin.${slug}@siops.id`,
      password: 'admin123',
      role: 'admin_ops',
      opsId: ops.id,
      opsNama: ops.nama,
      kontak: ops.kontak || '-',
      avatarColor: '#059669',
      createdAt: new Date().toISOString().substring(0, 10),
    };
    this.state.adminAccounts.push(newAdmin);
    this.saveToStorage(this.state);
    return newAdmin;
  }

  // --- Sampah Daur Ulang (Stok & Penjualan) ---
  public getJenisDaurUlangList(): JenisDaurUlangItem[] {
    if (!this.state.jenisDaurUlangList || this.state.jenisDaurUlangList.length === 0) {
      this.state.jenisDaurUlangList = [...INITIAL_JENIS_DAUR_ULANG];
      this.saveToStorage(this.state);
    }
    return this.state.jenisDaurUlangList;
  }

  public saveJenisDaurUlangList(items: JenisDaurUlangItem[]) {
    this.state.jenisDaurUlangList = items;
    this.saveToStorage(this.state);
  }

  public getTransaksiDaurUlangList(opsId?: string): TransaksiDaurUlang[] {
    if (!this.state.transaksiDaurUlangList) {
      this.state.transaksiDaurUlangList = [...INITIAL_TRANSAKSI_DAUR_ULANG];
      this.saveToStorage(this.state);
    }
    if (!opsId || opsId === 'all') {
      return this.state.transaksiDaurUlangList;
    }
    return this.state.transaksiDaurUlangList.filter(t => !t.opsId || t.opsId === 'all' || t.opsId === opsId);
  }

  public saveTransaksiDaurUlang(trx: TransaksiDaurUlang): TransaksiDaurUlang {
    if (!this.state.transaksiDaurUlangList) {
      this.state.transaksiDaurUlangList = [];
    }

    const idx = this.state.transaksiDaurUlangList.findIndex(t => t.id === trx.id);
    if (idx >= 0) {
      this.state.transaksiDaurUlangList[idx] = trx;
    } else {
      this.state.transaksiDaurUlangList.unshift(trx);
    }

    // Jika penjualan bernilai uang dan dicatat ke Kas
    if (trx.tipe === 'keluar' && trx.jenisPengeluaran === 'Dijual' && trx.totalNilai && trx.totalNilai > 0 && trx.catatKeKas) {
      const kasId = trx.kasId || `kas-daurulang-${trx.id}`;
      trx.kasId = kasId;
      const targetOpsId = trx.opsId && trx.opsId !== 'all' ? trx.opsId : this.state.activeOPSId || 'ops-tanah-rata';

      const kasItem: TransaksiKas = {
        id: kasId,
        opsId: targetOpsId,
        tanggal: trx.tanggal,
        noBukti: `PJ-DU-${trx.id.slice(-4).toUpperCase()}`,
        kategori: 'Penjualan Produk',
        uraian: `Penjualan ${trx.jenisSampahNama} (${trx.beratKg} kg @ Rp ${(trx.hargaPerKg || 0).toLocaleString('id-ID')}) ${trx.pembeliPengepul ? 'ke ' + trx.pembeliPengepul : ''}`,
        jenisKas: trx.uangDiterimaDi === 'Bank' ? 'bank' : 'tunai',
        pemasukan: trx.totalNilai,
        pengeluaran: 0,
      };
      this.saveKas(kasItem);
    }

    this.saveToStorage(this.state);
    return trx;
  }

  public deleteTransaksiDaurUlang(id: string) {
    if (!this.state.transaksiDaurUlangList) return;
    const item = this.state.transaksiDaurUlangList.find(t => t.id === id);
    if (item && item.kasId) {
      this.deleteKas(item.kasId);
    }
    this.state.transaksiDaurUlangList = this.state.transaksiDaurUlangList.filter(t => t.id !== id);
    this.saveToStorage(this.state);
  }

  public deleteTransaksiDaurUlangBatch(ids: string[]) {
    const list = this.state.transaksiDaurUlangList || [];
    if (list.length === 0 || ids.length === 0) return;
    const idSet = new Set(ids);
    ids.forEach(id => {
      const item = list.find(t => t.id === id);
      if (item && item.kasId) {
        this.deleteKas(item.kasId);
      }
    });
    this.state.transaksiDaurUlangList = list.filter(t => !idSet.has(t.id));
    this.saveToStorage(this.state);
  }

  // --- Log Aktivitas Sistem ---
  public getActivityLogs(opsId?: string): LogAktivitas[] {
    const list = Array.isArray(this.state.activityLogs) ? this.state.activityLogs : [];
    const filtered =
      opsId && opsId !== 'all' ? list.filter(l => l.opsId === opsId) : list;
    return [...filtered].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }

  public addActivityLog(entry: LogAktivitas): LogAktivitas {
    if (!Array.isArray(this.state.activityLogs)) {
      this.state.activityLogs = [];
    }
    const sanitized: LogAktivitas = {
      ...entry,
      id: entry.id.slice(0, 128),
      timestamp: entry.timestamp.slice(0, 64),
      tanggal: entry.tanggal.slice(0, 20),
      actorId: (entry.actorId || 'system').slice(0, 128),
      actorName: (entry.actorName || 'Sistem').slice(0, 128),
      actorRole: entry.actorRole,
      opsId: (entry.opsId || 'all').slice(0, 128),
      opsNama: (entry.opsNama || 'Semua OPS').slice(0, 160),
      modul: entry.modul,
      aksi: entry.aksi,
      deskripsi: (entry.deskripsi || '').slice(0, 500),
      ...(entry.targetId ? { targetId: entry.targetId.slice(0, 160) } : {}),
      ...(entry.detail ? { detail: entry.detail.slice(0, 1000) } : {}),
    };
    const existingWithoutDup = this.state.activityLogs.filter(l => l.id !== sanitized.id);
    this.state.activityLogs = [sanitized, ...existingWithoutDup].slice(0, 1500);
    this.saveToStorage(this.state);
    return sanitized;
  }

  public deleteActivityLogsBatch(ids: string[]): string[] {
    if (!Array.isArray(this.state.activityLogs) || ids.length === 0) return [];
    const idSet = new Set(ids);
    const removedIds = this.state.activityLogs.filter(l => idSet.has(l.id)).map(l => l.id);
    this.state.activityLogs = this.state.activityLogs.filter(l => !idSet.has(l.id));
    this.saveToStorage(this.state);
    return removedIds;
  }

  public clearActivityLogs(opsId?: string): string[] {
    if (!Array.isArray(this.state.activityLogs)) return [];
    let removedIds: string[] = [];
    if (opsId && opsId !== 'all') {
      removedIds = this.state.activityLogs.filter(l => l.opsId === opsId).map(l => l.id);
      this.state.activityLogs = this.state.activityLogs.filter(l => l.opsId !== opsId);
    } else {
      removedIds = this.state.activityLogs.map(l => l.id);
      this.state.activityLogs = [];
    }
    this.saveToStorage(this.state);
    return removedIds;
  }

  public resetToDefaults() {
    localStorage.removeItem(DB_KEY);
    this.state = this.loadFromStorage();
  }
}

export const db = new LocalDB();
