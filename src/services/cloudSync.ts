import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { dbFirestore, handleFirestoreError, OperationType, testFirestoreConnection } from './firebase';
import {
  OPSProfile,
  Pelanggan,
  PembayaranIuran,
  TransaksiPengangkutan,
  TransaksiKas,
  KomposisiConfig,
  AdminAccount,
  KunciBulanKas,
  LogAktivitas,
} from '../types/ops';
import { db } from './db';

export type SyncStatus = 'connecting' | 'connected' | 'syncing' | 'offline' | 'error';

/**
 * Removes all undefined properties recursively from objects before persisting to Cloud Firestore.
 * Firestore will reject any write containing undefined values.
 */
export function cleanFirestoreData<T extends Record<string, any>>(obj: T): Record<string, any> {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => (typeof item === 'object' && item !== null ? cleanFirestoreData(item) : item));
  }
  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        cleaned[key] = cleanFirestoreData(val);
      } else {
        cleaned[key] = val;
      }
    }
  }
  return cleaned;
}

class CloudSyncService {
  private status: SyncStatus = 'connecting';
  private listeners: (() => void)[] = [];
  private onStatusChangeCallbacks: ((status: SyncStatus) => void)[] = [];
  private onDataSyncedCallbacks: (() => void)[] = [];
  private isInitialized = false;

  public getStatus(): SyncStatus {
    return this.status;
  }

  public subscribeStatus(cb: (status: SyncStatus) => void): () => void {
    this.onStatusChangeCallbacks.push(cb);
    cb(this.status);
    return () => {
      this.onStatusChangeCallbacks = this.onStatusChangeCallbacks.filter(c => c !== cb);
    };
  }

  public subscribeDataSynced(cb: () => void): () => void {
    this.onDataSyncedCallbacks.push(cb);
    return () => {
      this.onDataSyncedCallbacks = this.onDataSyncedCallbacks.filter(c => c !== cb);
    };
  }

  private setStatus(status: SyncStatus) {
    this.status = status;
    this.onStatusChangeCallbacks.forEach(cb => cb(status));
  }

  private notifyTimeout: any = null;

  private notifyDataSynced() {
    if (this.notifyTimeout) {
      clearTimeout(this.notifyTimeout);
    }
    this.notifyTimeout = setTimeout(() => {
      this.onDataSyncedCallbacks.forEach(cb => cb());
    }, 120);
  }

  public async init() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    this.setStatus('connecting');

    try {
      const connected = await testFirestoreConnection();
      if (!connected) {
        this.setStatus('offline');
        if (typeof window !== 'undefined') {
          const handleOnline = () => {
            window.removeEventListener('online', handleOnline);
            this.isInitialized = false;
            this.init();
          };
          window.addEventListener('online', handleOnline);
        }
        return;
      }

      await this.bootstrapInitialDataIfEmpty();

      // Muat daftar bulan terkunci terlebih dahulu sebelum rekonsiliasi kas iuran
      try {
        const lockSnap = await getDocs(collection(dbFirestore, 'kunci_bulan_kas'));
        const lockItems: KunciBulanKas[] = [];
        lockSnap.forEach(docSnap => {
          lockItems.push(docSnap.data() as KunciBulanKas);
        });
        db.syncFromCloud('lockedKasMonths', lockItems);
      } catch (lockErr) {
        console.warn('Could not preload kunci_bulan_kas:', lockErr);
      }

      this.startRealtimeListeners();
      this.setStatus('connected');

      // Harmonisasi rekapitulasi iuran bulanan ke Cloud Firestore hanya jika ada selisih (non-blocking)
      try {
        const initialRekap = db.syncAllIuranMatriksKeKas(2026, undefined, true);
        if (initialRekap.changedRekapList.length > 0) {
          this.batchImportToCloud('transaksi_kas', initialRekap.changedRekapList).catch(err =>
            console.warn('Background rekap sync skipped:', err)
          );
        }
      } catch (rekapErr) {
        console.warn('Initial rekap harmonization warning:', rekapErr);
      }
    } catch (err) {
      console.warn('Cloud sync offline or error:', err);
      this.setStatus('offline');
    }
  }

  /**
   * Jika database Firestore masih baru / kosong, upload initial seed / local data ke Firestore
   */
  private async bootstrapInitialDataIfEmpty() {
    try {
      const opsSnap = await getDocs(collection(dbFirestore, 'ops_profiles'));
      if (opsSnap.empty) {
        this.setStatus('syncing');
        console.info('Firestore is empty. Bootstrapping initial data to Cloud...');
        const batch = writeBatch(dbFirestore);

        // Upload OPS List
        const opsList = db.getOPSList();
        opsList.forEach(ops => {
          if (ops.id !== 'all') {
            const ref = doc(dbFirestore, 'ops_profiles', ops.id);
            batch.set(ref, cleanFirestoreData(ops));
          }
        });

        // Upload Pelanggan List
        const pelList = db.getAllPelanggan();
        pelList.forEach(pel => {
          const clean = cleanFirestoreData(pel);
          if (clean.status === 'Aktif') {
            delete clean.tanggalBerhenti;
          }
          const ref = doc(dbFirestore, 'pelanggan', pel.id);
          batch.set(ref, clean);
        });

        // Upload Pembayaran List
        const byrList = db.getAllPembayaran();
        byrList.forEach(byr => {
          const ref = doc(dbFirestore, 'pembayaran', byr.id);
          batch.set(ref, cleanFirestoreData(byr));
        });

        // Upload Pengangkutan List
        const angkutList = db.getAllPengangkutan();
        angkutList.forEach(angkut => {
          const ref = doc(dbFirestore, 'pengangkutan', angkut.id);
          batch.set(ref, cleanFirestoreData(angkut));
        });

        // Upload Kas List
        const kasList = db.getAllKas();
        kasList.forEach(k => {
          const ref = doc(dbFirestore, 'transaksi_kas', k.id);
          batch.set(ref, cleanFirestoreData(k));
        });

        // Upload Admin Accounts List
        const adminList = db.getAdminAccounts();
        adminList.forEach(acc => {
          const ref = doc(dbFirestore, 'admin_accounts', acc.id);
          batch.set(ref, cleanFirestoreData(acc));
        });

        await batch.commit();
        console.info('Initial data successfully bootstrapped to Cloud Firestore!');
      } else {
        // Also check if admin_accounts is populated
        const adminSnap = await getDocs(collection(dbFirestore, 'admin_accounts'));
        if (adminSnap.empty) {
          const adminBatch = writeBatch(dbFirestore);
          const adminList = db.getAdminAccounts();
          adminList.forEach(acc => {
            const ref = doc(dbFirestore, 'admin_accounts', acc.id);
            adminBatch.set(ref, acc);
          });
          await adminBatch.commit();
        }
      }
    } catch (err) {
      console.error('Error during Firestore bootstrap:', err);
    }
  }

  private handleListenerError(error: any, path: string) {
    const code = error?.code || '';
    const msg = error?.message || '';
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.GET, path);
    } else {
      console.warn(`Firestore listener (${path}) offline/unreachable:`, msg);
      this.setStatus('offline');
    }
  }

  /**
   * Listen to real-time changes across Firestore collections
   */
  private startRealtimeListeners() {
    // 0. Kunci Bulan Kas (Tutup Buku)
    const unsubLocks = onSnapshot(
      collection(dbFirestore, 'kunci_bulan_kas'),
      snapshot => {
        const items: KunciBulanKas[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as KunciBulanKas);
        });
        db.syncFromCloud('lockedKasMonths', items);
        this.notifyDataSynced();
      },
      error => this.handleListenerError(error, 'kunci_bulan_kas')
    );
    this.listeners.push(unsubLocks);

    // 1. OPS Profiles
    const unsubOps = onSnapshot(
      collection(dbFirestore, 'ops_profiles'),
      snapshot => {
        const items: OPSProfile[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as OPSProfile);
        });
        if (items.length > 0) {
          db.syncFromCloud('opsList', items);
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'ops_profiles')
    );
    this.listeners.push(unsubOps);

    // 2. Pelanggan
    const unsubPel = onSnapshot(
      collection(dbFirestore, 'pelanggan'),
      snapshot => {
        const items: Pelanggan[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as Pelanggan);
        });
        if (items.length > 0) {
          db.syncFromCloud('pelangganList', items);
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'pelanggan')
    );
    this.listeners.push(unsubPel);

    // 3. Pembayaran
    const unsubByr = onSnapshot(
      collection(dbFirestore, 'pembayaran'),
      snapshot => {
        const items: PembayaranIuran[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as PembayaranIuran);
        });
        if (items.length > 0) {
          db.syncFromCloud('pembayaranList', items);
          const syncRes = db.syncAllIuranMatriksKeKas(2026, undefined, true);
          if (syncRes.changedRekapList.length > 0) {
            this.batchImportToCloud('transaksi_kas', syncRes.changedRekapList).catch(err =>
              console.warn('Rekap sync skipped:', err)
            );
          }
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'pembayaran')
    );
    this.listeners.push(unsubByr);

    // 4. Pengangkutan
    const unsubAngkut = onSnapshot(
      collection(dbFirestore, 'pengangkutan'),
      snapshot => {
        const items: TransaksiPengangkutan[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as TransaksiPengangkutan);
        });
        if (items.length > 0) {
          db.syncFromCloud('pengangkutanList', items);
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'pengangkutan')
    );
    this.listeners.push(unsubAngkut);

    // 5. Transaksi Kas
    const unsubKas = onSnapshot(
      collection(dbFirestore, 'transaksi_kas'),
      snapshot => {
        const items: TransaksiKas[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as TransaksiKas);
        });
        if (items.length > 0) {
          db.syncFromCloud('kasList', items);
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'transaksi_kas')
    );
    this.listeners.push(unsubKas);

    // 6. Admin Accounts for Each OPS
    const unsubAdmin = onSnapshot(
      collection(dbFirestore, 'admin_accounts'),
      snapshot => {
        const items: AdminAccount[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as AdminAccount);
        });
        if (items.length > 0) {
          db.syncFromCloud('adminAccounts', items);
          this.notifyDataSynced();
        }
      },
      error => this.handleListenerError(error, 'admin_accounts')
    );
    this.listeners.push(unsubAdmin);

    // 7. Log Aktivitas Sistem
    const unsubLogs = onSnapshot(
      collection(dbFirestore, 'log_aktivitas'),
      snapshot => {
        const items: LogAktivitas[] = [];
        snapshot.forEach(docSnap => {
          items.push(docSnap.data() as LogAktivitas);
        });
        db.syncFromCloud('activityLogs', items);
        this.notifyDataSynced();
      },
      error => this.handleListenerError(error, 'log_aktivitas')
    );
    this.listeners.push(unsubLogs);
  }

  // --- Cloud Mutation Helpers ---

  public async saveOPSToCloud(ops: OPSProfile) {
    if (ops.id === 'all') return;
    try {
      const clean = cleanFirestoreData(ops);
      await setDoc(doc(dbFirestore, 'ops_profiles', ops.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `ops_profiles/${ops.id}`);
    }
  }

  public async deleteOPSFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'ops_profiles', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `ops_profiles/${id}`);
    }
  }

  public async savePelangganToCloud(pel: Pelanggan) {
    try {
      const clean = cleanFirestoreData(pel);
      // When status is Aktif, explicitly remove tanggalBerhenti so it does not persist in Firestore
      if (clean.status === 'Aktif') {
        delete clean.tanggalBerhenti;
      }
      await setDoc(doc(dbFirestore, 'pelanggan', pel.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `pelanggan/${pel.id}`);
    }
  }

  public async deletePelangganFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'pelanggan', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `pelanggan/${id}`);
    }
  }

  public async batchUpdatePelangganStatusInCloud(items: Pelanggan[]) {
    if (items.length === 0) return;
    try {
      const chunkSize = 400;
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const batch = writeBatch(dbFirestore);
        chunk.forEach(pel => {
          const clean = cleanFirestoreData(pel);
          if (clean.status === 'Aktif') {
            delete clean.tanggalBerhenti;
          }
          const ref = doc(dbFirestore, 'pelanggan', pel.id);
          batch.set(ref, clean);
        });
        await batch.commit();
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'pelanggan');
    }
  }

  public async savePembayaranToCloud(byr: PembayaranIuran) {
    try {
      const clean = cleanFirestoreData(byr);
      await setDoc(doc(dbFirestore, 'pembayaran', byr.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `pembayaran/${byr.id}`);
    }
  }

  public async deletePembayaranFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'pembayaran', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `pembayaran/${id}`);
    }
  }

  public async savePengangkutanToCloud(item: TransaksiPengangkutan) {
    try {
      const clean = cleanFirestoreData(item);
      await setDoc(doc(dbFirestore, 'pengangkutan', item.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `pengangkutan/${item.id}`);
    }
  }

  public async deletePengangkutanFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'pengangkutan', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `pengangkutan/${id}`);
    }
  }

  public async saveKasToCloud(k: TransaksiKas) {
    try {
      const clean = cleanFirestoreData(k);
      await setDoc(doc(dbFirestore, 'transaksi_kas', k.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `transaksi_kas/${k.id}`);
    }
  }

  public async deleteKasFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'transaksi_kas', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `transaksi_kas/${id}`);
    }
  }

  public async saveKomposisiToCloud(opsId: string, cfg: KomposisiConfig) {
    try {
      const clean = cleanFirestoreData(cfg);
      await setDoc(doc(dbFirestore, 'komposisi', opsId), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `komposisi/${opsId}`);
    }
  }

  private normalizeCollectionName(col: string): string {
    if (col === 'pembayaran_iuran' || col === 'pembayaranList') return 'pembayaran';
    if (col === 'pelangganList') return 'pelanggan';
    if (col === 'pengangkutanList') return 'pengangkutan';
    if (col === 'kasList') return 'transaksi_kas';
    if (col === 'lockedKasMonths') return 'kunci_bulan_kas';
    if (col === 'activityLogs') return 'log_aktivitas';
    return col;
  }

  public async batchImportToCloud<T extends { id: string }>(
    collectionName: string,
    items: T[]
  ) {
    if (items.length === 0) return;
    const targetCollection = this.normalizeCollectionName(collectionName);
    try {
      // Chunk batches by 450 (Firestore limit is 500)
      const chunkSize = 400;
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const batch = writeBatch(dbFirestore);
        chunk.forEach(item => {
          const clean = cleanFirestoreData(item);
          const ref = doc(dbFirestore, targetCollection, item.id);
          batch.set(ref, clean);
        });
        await batch.commit();
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, targetCollection);
    }
  }

  public async batchDeleteFromCloud(collectionName: string, ids: string[]) {
    if (ids.length === 0) return;
    const targetCollection = this.normalizeCollectionName(collectionName);
    try {
      const chunkSize = 400;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const batch = writeBatch(dbFirestore);
        chunk.forEach(id => {
          const ref = doc(dbFirestore, targetCollection, id);
          batch.delete(ref);
        });
        await batch.commit();
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, targetCollection);
    }
  }
  public async saveAdminToCloud(account: AdminAccount) {
    try {
      const clean = cleanFirestoreData(account);
      await setDoc(doc(dbFirestore, 'admin_accounts', account.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `admin_accounts/${account.id}`);
    }
  }

  public async deleteAdminFromCloud(id: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'admin_accounts', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `admin_accounts/${id}`);
    }
  }

  public async saveKunciBulanToCloud(lock: KunciBulanKas) {
    try {
      const clean = cleanFirestoreData(lock);
      await setDoc(doc(dbFirestore, 'kunci_bulan_kas', lock.id), clean);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `kunci_bulan_kas/${lock.id}`);
    }
  }

  public async deleteKunciBulanFromCloud(lockId: string) {
    try {
      await deleteDoc(doc(dbFirestore, 'kunci_bulan_kas', lockId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `kunci_bulan_kas/${lockId}`);
    }
  }

  public async saveActivityLogToCloud(log: LogAktivitas) {
    try {
      const clean = cleanFirestoreData(log);
      await setDoc(doc(dbFirestore, 'log_aktivitas', log.id), clean);
    } catch (e) {
      // Jangan sampai kegagalan logging memblokir UX utama; cukup log ke console jika offline/gagal
      console.warn(`Could not sync activity log ${log.id}:`, e);
    }
  }
}

export const cloudSync = new CloudSyncService();
