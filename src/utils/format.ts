import * as XLSX from 'xlsx';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function coerceDateString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const obj = value as { seconds?: number; toDate?: () => Date };
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const d = new Date(obj.seconds * 1000);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
  }
  return String(value);
}

export function formatRupiah(amount: number, includeCents: boolean = true): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const parts = abs.toFixed(2).split('.');
  const integerPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cents = parts[1];

  if (includeCents) {
    return `${isNegative ? '-Rp' : 'Rp'}${integerPart},${cents}`;
  }
  return `${isNegative ? '-Rp ' : 'Rp '}${integerPart}`;
}

export function formatNumberID(value: number, decimals: number = 1): string {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  const dec = Number.isFinite(Number(decimals)) ? Math.max(0, Math.min(6, Math.floor(Number(decimals)))) : 1;
  const parts = safe.toFixed(dec).split('.');
  const integerPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (dec === 0) return integerPart;
  return `${integerPart},${parts[1] || '0'}`;
}

export function getLastDateOfMonth(year: number, month: number): string {
  // month is 1-12, new Date(year, month, 0) returns last day of that month
  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function formatDateID(dateString: string): string {
  const safeStr = coerceDateString(dateString).trim();
  if (!safeStr) return '-';
  try {
    const [year, month, day] = safeStr.split('-').map(Number);
    if (!year || !month || !day) return safeStr;
    const date = new Date(year, month - 1, day);
    const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const dayName = dayNames[date.getDay()];
    const monthName = MONTH_NAMES_ID[month - 1];
    if (!dayName || !monthName) return safeStr;
    return `${dayName}, ${day} ${monthName} ${year}`;
  } catch {
    return safeStr;
  }
}

export function formatShortDateID(dateString: string): string {
  const safeStr = coerceDateString(dateString).trim();
  if (!safeStr) return '-';
  try {
    const [year, month, day] = safeStr.split('-').map(Number);
    if (!year || !month || !day) return safeStr;
    const monthName = MONTH_NAMES_ID[month - 1] || '';
    return `${day} ${monthName} ${year}`;
  } catch {
    return safeStr;
  }
}

export function terbilang(n: number): string {
  const bilangan = [
    '',
    'Satu',
    'Dua',
    'Tiga',
    'Empat',
    'Lima',
    'Enam',
    'Tujuh',
    'Delapan',
    'Sembilan',
    'Sepuluh',
    'Sebelas',
  ];
  const rawNum = Number(n);
  if (!Number.isFinite(rawNum)) return '';
  n = Math.floor(Math.abs(rawNum));

  if (n < 12) return bilangan[n];
  if (n < 20) return terbilang(n - 10) + ' Belas';
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' Puluh ' + terbilang(n % 10);
  if (n < 200) return 'Seratus ' + terbilang(n - 100);
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' Ratus ' + terbilang(n % 100);
  if (n < 2000) return 'Seribu ' + terbilang(n - 1000);
  if (n < 1000000) return terbilang(Math.floor(n / 1000)) + ' Ribu ' + terbilang(n % 1000);
  if (n < 1000000000) return terbilang(Math.floor(n / 1000000)) + ' Juta ' + terbilang(n % 1000000);
  if (n < 1000000000000) return terbilang(Math.floor(n / 1000000000)) + ' Miliar ' + terbilang(n % 1000000000);
  return n.toString();
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const content = [
    headers.map(escapeCell).join(','),
    ...rows.map(row => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadExcel(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
  sheetName = 'Data'
) {
  const xlsxFilename =
    filename.replace(/\.csv$/i, '').replace(/\.xlsx$/i, '') + '.xlsx';
  const normalizedRows = rows.map(row =>
    row.map(cell => (cell === null || cell === undefined ? '' : cell))
  );
  const ws = XLSX.utils.aoa_to_sheet([
    headers.map(h => String(h ?? '')),
    ...normalizedRows,
  ]);

  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (let r = 0; r < normalizedRows.length; r++) {
      const len = String(normalizedRows[r]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });

  const safeSheetName =
    sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  XLSX.writeFile(wb, xlsxFilename);
}

export function parseYearMonthFromDate(dateStr?: string): { year: number; month: number } | null {
  const s = coerceDateString(dateStr).trim();
  if (!s || s === '-') return null;

  // 1. YYYY-MM-DD or YYYY/MM/DD or YYYY-MM
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    if (year >= 1900 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }

  // 2. DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    let month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (month > 12 && day <= 12) {
      month = day;
    }
    if (year >= 1900 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }

  // 3. Indonesian / English month name (e.g. "15 Februari 2026", "Feb 2026", "Februari 2026")
  const indoMonths: Record<string, number> = {
    jan: 1, januari: 1,
    feb: 2, februari: 2,
    mar: 3, maret: 3,
    apr: 4, april: 4,
    mei: 5, may: 5,
    jun: 6, juni: 6,
    jul: 7, juli: 7,
    ags: 8, agu: 8, agustus: 8, aug: 8,
    sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, oct: 10,
    nov: 11, november: 11,
    des: 12, desember: 12, dec: 12,
  };
  const lower = s.toLowerCase();
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const year = parseInt(yearMatch[1], 10);
    for (const [key, mNum] of Object.entries(indoMonths)) {
      if (lower.includes(key)) {
        return { year, month: mNum };
      }
    }
  }

  return null;
}

export function normalizeDateToISO(dateStr?: string): string {
  const s = coerceDateString(dateStr).trim();
  if (!s || s === '-') return '';

  // 1. YYYY-MM-DD or YYYY/M/D
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 2. DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})/);
  if (dmyMatch) {
    let day = parseInt(dmyMatch[1], 10);
    let month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (month > 12 && day <= 12) {
      const tmp = day;
      day = month;
      month = tmp;
    }
    if (year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 3. Fallback using year & month only
  const ym = parseYearMonthFromDate(s);
  if (ym) {
    return `${ym.year}-${String(ym.month).padStart(2, '0')}-01`;
  }

  return '';
}

export function compareKasChronological(
  a: { id?: string; tanggal?: string },
  b: { id?: string; tanggal?: string }
): number {
  const keyA = normalizeDateToISO(a.tanggal);
  const keyB = normalizeDateToISO(b.tanggal);
  if (keyA !== keyB) {
    return keyA.localeCompare(keyB);
  }
  // Pada tanggal yang sama, letakkan baris Rekap Iuran Bulanan di urutan terakhir
  const isRekapA = String(a?.id || '').startsWith('kas-rekap-') ? 1 : 0;
  const isRekapB = String(b?.id || '').startsWith('kas-rekap-') ? 1 : 0;
  if (isRekapA !== isRekapB) {
    return isRekapA - isRekapB;
  }
  return 0;
}

const mahuOpsIdRegistry = new Set<string>(['ops-mahu', 'ops-mh']);
let hasHydratedMahuRegistry = false;

export function syncMahuOpsIdsFromList(
  opsList?: Array<{ id?: string; nama?: string; kode?: string; wilayah?: string }>
): void {
  if (!Array.isArray(opsList)) return;
  if (opsList.length > 0) {
    hasHydratedMahuRegistry = true;
  }
  opsList.forEach(o => {
    if (!o?.id) return;
    const id = String(o.id).toLowerCase();
    const nama = String(o.nama || '').toLowerCase();
    const kode = String(o.kode || '').toUpperCase();
    const wilayah = String(o.wilayah || '').toLowerCase();
    if (
      id === 'ops-mahu' ||
      id === 'ops-mh' ||
      id.includes('mahu') ||
      nama.includes('mahu') ||
      wilayah.includes('mahu') ||
      kode === 'MH' ||
      kode === 'OPS-MH' ||
      kode.includes('MAHU')
    ) {
      mahuOpsIdRegistry.add(o.id);
    }
  });
}

function hydrateMahuRegistryFromStorage(): void {
  if (hasHydratedMahuRegistry) return;
  hasHydratedMahuRegistry = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('si_ops_local_database_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.opsList)) {
          syncMahuOpsIdsFromList(parsed.opsList);
        }
      }
      const savedOpsRaw = localStorage.getItem('siops_ops_v1');
      if (savedOpsRaw) {
        const parsedOps = JSON.parse(savedOpsRaw);
        if (Array.isArray(parsedOps)) {
          syncMahuOpsIdsFromList(parsedOps);
        }
      }
    }
  } catch {
    // ignore storage access errors
  }
}

export function isMahuOpsId(opsId?: string): boolean {
  if (!opsId || typeof opsId !== 'string') return false;
  if (mahuOpsIdRegistry.has(opsId)) return true;
  const lower = opsId.toLowerCase();
  if (lower === 'ops-mahu' || lower === 'ops-mh' || lower.includes('mahu')) {
    mahuOpsIdRegistry.add(opsId);
    return true;
  }
  if (!hasHydratedMahuRegistry) {
    hydrateMahuRegistryFromStorage();
    return mahuOpsIdRegistry.has(opsId);
  }
  return false;
}

/**
 * Menentukan apakah pelanggan dihitung dalam target tagihan pada tahun & bulan (1-12) tertentu.
 * Aturan:
 * - Khusus OPS Negeri Mahu, layanan baru dimulai per 1 April 2026 sehingga bulan sebelum April 2026 tidak dihitung.
 * - Dihitung mulai dari bulan dia terdaftar sebagai pelanggan (tanggalMulai) hingga bulan terakhir setiap tahunnya (Desember / bulan 12).
 * - Jika pelanggan berstatus 'Berhenti' dengan tanggalBerhenti, target dihitung hanya sampai bulan berhentinya.
 * - Jika pelanggan non-aktif tanpa tanggal berhenti atau sudah berhenti sebelum tahun bersangkutan, tidak dihitung dalam target.
 */
export function isPelangganTargetDiBulan(
  pelanggan: { opsId?: string; status: string; tanggalMulai?: string; tanggalBerhenti?: string },
  tahun: number,
  bulan: number
): boolean {
  // 0. Aturan khusus OPS Negeri Mahu: layanan resmi dimulai 1 April 2026
  if (isMahuOpsId(pelanggan.opsId) && (tahun < 2026 || (tahun === 2026 && bulan < 4))) {
    return false;
  }

  // 1. Cek tanggal mulai terdaftar
  const parsedStart = parseYearMonthFromDate(pelanggan.tanggalMulai);
  if (parsedStart) {
    if (tahun < parsedStart.year) return false;
    if (tahun === parsedStart.year && bulan < parsedStart.month) return false;
  } else if (pelanggan.status !== 'Aktif') {
    return false;
  }

  // 2. Cek jika pelanggan berhenti
  if (pelanggan.status === 'Berhenti') {
    if (!pelanggan.tanggalBerhenti) return false;
    const parsedEnd = parseYearMonthFromDate(pelanggan.tanggalBerhenti);
    if (parsedEnd) {
      if (tahun > parsedEnd.year) return false;
      if (tahun === parsedEnd.year && bulan > parsedEnd.month) return false;
    } else {
      return false;
    }
  }

  return true;
}

/**
 * Menghitung jumlah bulan target layanan pelanggan dalam 1 tahun tertentu.
 * Menghitung akumulasi bulan sejak pelanggan terdaftar hingga bulan terakhir tahun tersebut (Desember).
 */
export function hitungBulanTargetPelangganSetahun(
  pelanggan: { opsId?: string; status: string; tanggalMulai?: string; tanggalBerhenti?: string },
  tahun: number
): number {
  let count = 0;
  for (let m = 1; m <= 12; m++) {
    if (isPelangganTargetDiBulan(pelanggan, tahun, m)) {
      count++;
    }
  }
  return count;
}

/**
 * Menentukan nominal tarif iuran per bulan untuk seorang pelanggan pada tahun & bulan tertentu.
 * Aturan khusus:
 * - OPS Tanah Rata ('ops-tanah-rata') pada Februari 2026 (bulan 2, tahun 2026) tarifnya Rp 10.000
 *   karena layanan baru resmi dimulai pada tanggal 15 Februari 2026.
 * - Pembayaran Rp 10.000 pada Feb 2026 di Tanah Rata dianggap Lunas penuh.
 */
export function getTarifPelangganBulan(
  pelanggan: { opsId?: string; tarifPerBulan?: number },
  tahun: number,
  bulan: number
): number {
  const parsedTarif = Number(pelanggan?.tarifPerBulan);
  const baseTarif = Number.isFinite(parsedTarif) && parsedTarif > 0 ? parsedTarif : 20000;
  const isTanahRata = pelanggan?.opsId === 'ops-tanah-rata';
  if (isTanahRata && tahun === 2026 && bulan === 2) {
    return 10000;
  }
  return baseTarif;
}

/**
 * Menghitung akumulasi total target tagihan nominal seorang pelanggan dalam 1 tahun.
 * Dihitung sejak dia terdaftar pelanggan hingga bulan terakhir setiap tahunnya (Desember / bulan ke-12).
 * Memperhitungkan variasi tarif khusus bulanan (misal Feb 2026 Tanah Rata = Rp 10.000).
 */
export function hitungTargetTagihanPelangganSetahun(
  pelanggan: { opsId?: string; status: string; tanggalMulai?: string; tanggalBerhenti?: string; tarifPerBulan?: number },
  tahun: number
): number {
  let total = 0;
  for (let m = 1; m <= 12; m++) {
    if (isPelangganTargetDiBulan(pelanggan, tahun, m)) {
      total += getTarifPelangganBulan(pelanggan, tahun, m);
    }
  }
  return total;
}

/**
 * Menentukan kendaraan pengangkut (armada) default untuk masing-masing OPS:
 * - OPS Mahu: Viar Roda 3
 * - OPS Ouw: Tossa
 * - OPS Tanah Rata: Viar Roda 3
 * - OPS Pulau Rhun: Gerobak / Sepeda Motor (default: Gerobak)
 */
export function getDefaultArmadaOPS(
  ops?: { id?: string; nama?: string; kode?: string; wilayah?: string; armadaDefault?: string; metodeUkurDefault?: string } | null
): string {
  const id = (ops?.id || '').toLowerCase();
  const nama = (ops?.nama || '').toLowerCase();
  const kode = (ops?.kode || '').toUpperCase();
  const wilayah = (ops?.wilayah || '').toLowerCase();
  const isRhun =
    id === 'ops-pulau-rhun' ||
    id.includes('rhun') ||
    nama.includes('rhun') ||
    wilayah.includes('rhun') ||
    kode.includes('PR');

  const rawDefault = ops?.armadaDefault?.trim();
  if (
    rawDefault &&
    rawDefault !== '-' &&
    !(isRhun && rawDefault.toLowerCase() === 'gerobak dan sepeda motor')
  ) {
    return rawDefault;
  }

  if (id === 'ops-mahu' || id === 'ops-mh' || id.includes('mahu') || nama.includes('mahu') || wilayah.includes('mahu') || kode.includes('MH')) {
    return 'Viar Roda 3';
  }
  if (id === 'ops-ouw' || id.includes('ouw') || nama.includes('ouw') || wilayah.includes('ouw') || kode.includes('OUW') || kode.includes('OW')) {
    return 'Tossa';
  }
  if (id === 'ops-tanah-rata' || id.includes('tanah-rata') || nama.includes('tanah rata') || wilayah.includes('tanah rata') || kode.includes('TR')) {
    return 'Viar Roda 3';
  }
  if (isRhun) {
    return 'Gerobak';
  }

  return ops?.metodeUkurDefault === 'karung' ? 'Viar Roda 3' : 'Dump Truck 01';
}

/**
 * Daftar pilihan kendaraan pengangkut untuk OPS tertentu.
 * Khusus OPS Pulau Rhun memiliki 2 pilihan kendaraan: Gerobak dan Sepeda Motor.
 */
export function getArmadaOptionsOPS(
  ops?: { id?: string; nama?: string; kode?: string; wilayah?: string; armadaDefault?: string; metodeUkurDefault?: string } | null
): string[] {
  const id = (ops?.id || '').toLowerCase();
  const nama = (ops?.nama || '').toLowerCase();
  const kode = (ops?.kode || '').toUpperCase();
  const wilayah = (ops?.wilayah || '').toLowerCase();
  const isRhun =
    id === 'ops-pulau-rhun' ||
    id.includes('rhun') ||
    nama.includes('rhun') ||
    wilayah.includes('rhun') ||
    kode.includes('PR');

  if (isRhun) {
    const base = ['Gerobak', 'Sepeda Motor'];
    const custom = ops?.armadaDefault?.trim();
    if (
      custom &&
      custom !== '-' &&
      custom.toLowerCase() !== 'gerobak dan sepeda motor' &&
      !base.includes(custom)
    ) {
      return [custom, ...base];
    }
    return base;
  }

  return [getDefaultArmadaOPS(ops)];
}

/**
 * Menentukan densitas standar default (kg/m³) berdasarkan Form Pengukuran Densitas Sampah:
 * - OPS Tanah Rata: Organik 286,92 kg/m³, Anorganik 53,80 kg/m³
 * - OPS Mahu:       Organik 203,27 kg/m³, Anorganik 108,32 kg/m³
 * - OPS Ouw:        Organik 226,93 kg/m³, Anorganik 62,86 kg/m³
 *
 * Hanya mengganti jika nilai masih default lama (320 / 127) atau kosong,
 * agar perubahan manual pada profil OPS tetap dihormati.
 */
export function getDefaultDensitasOPS(
  ops?: {
    id?: string;
    nama?: string;
    kode?: string;
    wilayah?: string;
    densitasOrganikDefault?: number;
    densitasAnorganikDefault?: number;
  } | null
): { organik: number; anorganik: number } {
  const id = (ops?.id || '').toLowerCase();
  const nama = (ops?.nama || '').toLowerCase();
  const kode = (ops?.kode || '').toUpperCase();
  const wilayah = (ops?.wilayah || '').toLowerCase();

  let measuredOrg: number | null = null;
  let measuredAnorg: number | null = null;

  if (
    id === 'ops-tanah-rata' ||
    id.includes('tanah-rata') ||
    nama.includes('tanah rata') ||
    wilayah.includes('tanah rata') ||
    kode.includes('TR')
  ) {
    measuredOrg = 286.92;
    measuredAnorg = 53.8;
  } else if (
    id === 'ops-mahu' ||
    id === 'ops-mh' ||
    id.includes('mahu') ||
    nama.includes('mahu') ||
    wilayah.includes('mahu') ||
    kode.includes('MH')
  ) {
    measuredOrg = 203.27;
    measuredAnorg = 108.32;
  } else if (
    id === 'ops-ouw' ||
    id.includes('ouw') ||
    nama.includes('ouw') ||
    wilayah.includes('ouw') ||
    kode.includes('OUW') ||
    kode.includes('OW')
  ) {
    measuredOrg = 226.93;
    measuredAnorg = 62.86;
  }

  const rawOrg = ops?.densitasOrganikDefault;
  const rawAnorg = ops?.densitasAnorganikDefault;

  const organik =
    measuredOrg !== null && (!rawOrg || rawOrg === 320)
      ? measuredOrg
      : rawOrg || 320;
  const anorganik =
    measuredAnorg !== null && (!rawAnorg || rawAnorg === 127)
      ? measuredAnorg
      : rawAnorg || 127;

  return { organik, anorganik };
}

const compareRegionAZ = (valA?: string, valB?: string): number => {
  const sA = String(valA ?? '').trim();
  const sB = String(valB ?? '').trim();
  const emptyA = !sA || sA === '-';
  const emptyB = !sB || sB === '-';
  if (emptyA !== emptyB) return emptyA ? 1 : -1;
  if (emptyA && emptyB) return 0;
  return sA.localeCompare(sB, 'id', { numeric: true, sensitivity: 'base' });
};

export function comparePelangganByRT(
  a: { zona?: string; rt?: string; sektor?: string; unit?: string; nama?: string; no?: number; opsId?: string },
  b: { zona?: string; rt?: string; sektor?: string; unit?: string; nama?: string; no?: number; opsId?: string },
  opsOrderMap?: Map<string, number>
): number {
  if (opsOrderMap) {
    const opsA = opsOrderMap.get(String(a.opsId || '')) ?? Number.MAX_SAFE_INTEGER;
    const opsB = opsOrderMap.get(String(b.opsId || '')) ?? Number.MAX_SAFE_INTEGER;
    if (opsA !== opsB) return opsA - opsB;
  }

  const cmpZona = compareRegionAZ(a.zona, b.zona);
  if (cmpZona !== 0) return cmpZona;

  const cmpRt = compareRegionAZ(a.rt, b.rt);
  if (cmpRt !== 0) return cmpRt;

  const cmpSek = compareRegionAZ(a.sektor, b.sektor);
  if (cmpSek !== 0) return cmpSek;

  const cmpUnit = compareRegionAZ(a.unit, b.unit);
  if (cmpUnit !== 0) return cmpUnit;

  const namaA = String(a.nama || '').trim();
  const namaB = String(b.nama || '').trim();
  const cmpNama = namaA.localeCompare(namaB, 'id', { numeric: true, sensitivity: 'base' });
  if (cmpNama !== 0) return cmpNama;

  return (Number(a.no) || 0) - (Number(b.no) || 0);
}

/**
 * Menghitung berat murni per kategori (Campur, Organik, Anorganik) untuk metode karung:
 * Setiap jenis dihitung langsung dari jumlah karung × berat per karung sesuai jenisnya.
 * Jika jumlah karung = 0, maka beratnya = 0.
 */
export function getKarungWeights(
  item: {
    opsId?: string;
    karungCampur?: number;
    beratRataKarungCampur?: number;
    karungOrganik?: number;
    beratRataKarungOrganik?: number;
    karungAnorganik?: number;
    beratRataKarungAnorganik?: number;
    totalKarung?: number;
  },
  opsHint?: { id?: string; nama?: string; kode?: string; wilayah?: string } | null
) {
  const idLower = String(item?.opsId || opsHint?.id || '').toLowerCase();
  const namaLower = String(opsHint?.nama || '').toLowerCase();
  const kodeUpper = String(opsHint?.kode || '').toUpperCase();
  const isRhun =
    idLower === 'ops-pulau-rhun' ||
    idLower.includes('rhun') ||
    namaLower.includes('rhun') ||
    kodeUpper.includes('PR');
  const isOuw =
    idLower === 'ops-ouw' ||
    idLower.includes('ouw') ||
    namaLower.includes('ouw') ||
    kodeUpper.includes('OUW') ||
    kodeUpper.includes('OW');

  const kCmp = isOuw ? 0 : Math.max(0, Number(item.karungCampur) || 0);
  const rCmp = Math.max(0.1, Number(item.beratRataKarungCampur) || 20);
  const bCmp = Number((kCmp * rCmp).toFixed(1));

  const kOrg = isOuw ? 0 : Math.max(0, Number(item.karungOrganik) || 0);
  const rOrg = Math.max(0.1, Number(item.beratRataKarungOrganik) || (isRhun ? 15 : 25));
  const bOrg = Number((kOrg * rOrg).toFixed(1));

  const kAnorg = Math.max(0, Number(item.karungAnorganik) || 0);
  const rAnorg = Math.max(0.1, Number(item.beratRataKarungAnorganik) || (isOuw ? 3.4 : 12));
  const bAnorg = Number((kAnorg * rAnorg).toFixed(1));

  const totalKarung = Number((kCmp + kOrg + kAnorg).toFixed(2));
  const totalBerat = Number((bCmp + bOrg + bAnorg).toFixed(1));

  return {
    kCmp,
    rCmp,
    bCmp,
    kOrg,
    rOrg,
    bOrg,
    kAnorg,
    rAnorg,
    bAnorg,
    totalKarung,
    totalBerat,
  };
}

/**
 * Mengembalikan rincian berat (campur, organik, anorganik, total) dalam satuan kg
 * secara konsisten untuk seluruh metode ukur (Karung, Bak, Timbang Langsung, Clean-up Pantai).
 */
export function getPengangkutanWeightsKg(item: {
  opsId?: string;
  sumberSampah?: string;
  metodeUkur?: string;
  karungCampur?: number;
  beratRataKarungCampur?: number;
  beratCampurKg?: number;
  karungOrganik?: number;
  beratRataKarungOrganik?: number;
  beratOrganikKg?: number;
  karungAnorganik?: number;
  beratRataKarungAnorganik?: number;
  beratAnorganikKg?: number;
  totalKarung?: number;
  beratDaurUlangKg?: number;
  beratPlastikKg?: number;
  beratResiduKg?: number;
}) {
  if (item.sumberSampah === 'Clean-up Pantai') {
    const org = Number(item.beratOrganikKg) || Number(item.beratResiduKg) || 0;
    const anorg =
      Number(item.beratAnorganikKg) ||
      (Number(item.beratDaurUlangKg) || 0) + (Number(item.beratPlastikKg) || 0);
    return {
      campurKg: 0,
      organikKg: Number(org.toFixed(1)),
      anorganikKg: Number(anorg.toFixed(1)),
      totalKg: Number((org + anorg).toFixed(1)),
    };
  }

  if (item.metodeUkur === 'karung') {
    const kw = getKarungWeights(item);
    return {
      campurKg: kw.bCmp,
      organikKg: kw.bOrg,
      anorganikKg: kw.bAnorg,
      totalKg: kw.totalBerat,
    };
  }

  const org = Number(item.beratOrganikKg) || 0;
  const anorg = Number(item.beratAnorganikKg) || 0;
  return {
    campurKg: 0,
    organikKg: Number(org.toFixed(1)),
    anorganikKg: Number(anorg.toFixed(1)),
    totalKg: Number((org + anorg).toFixed(1)),
  };
}

export interface OpsIdentifierLike {
  id?: string;
  nama?: string;
  kode?: string;
  wilayah?: string;
}

export function isRhunOPSIdentifier(ops?: OpsIdentifierLike | null): boolean {
  if (!ops) return false;
  return (
    String(ops.id || '') === 'ops-pulau-rhun' ||
    String(ops.nama || '').toLowerCase().includes('rhun') ||
    String(ops.kode || '').toUpperCase().includes('PR') ||
    String(ops.wilayah || '').toLowerCase().includes('rhun')
  );
}

/**
 * Menghitung rata-rata pelanggan terlayani (KK) untuk satu OPS:
 * - Khusus Pulau Rhun dengan data berzona: Rata² Zona 1 + Rata² Zona 2 + Rata² Zona 3
 * - OPS lainnya: rata-rata pelangganTerlayani per rit
 */
export function calcSingleOpsAvgServed(
  hauls: Array<{ pelangganTerlayani?: number; zona?: string; opsId?: string }>,
  ops?: OpsIdentifierLike | null
): {
  avgServed: number;
  avgZ1: number;
  avgZ2: number;
  avgZ3: number;
  hasZonedData: boolean;
} {
  if (!hauls || hauls.length === 0) {
    return { avgServed: 0, avgZ1: 0, avgZ2: 0, avgZ3: 0, hasZonedData: false };
  }

  const z1 = hauls.filter(it => it.zona === 'Zona 1');
  const z2 = hauls.filter(it => it.zona === 'Zona 2');
  const z3 = hauls.filter(it => it.zona === 'Zona 3');
  const hasZonedData = z1.length > 0 || z2.length > 0 || z3.length > 0;

  if (isRhunOPSIdentifier(ops) && hasZonedData) {
    const avgZ1 =
      z1.length > 0
        ? z1.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z1.length
        : 0;
    const avgZ2 =
      z2.length > 0
        ? z2.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z2.length
        : 0;
    const avgZ3 =
      z3.length > 0
        ? z3.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0) / z3.length
        : 0;
    return {
      avgServed: Math.round(avgZ1 + avgZ2 + avgZ3),
      avgZ1,
      avgZ2,
      avgZ3,
      hasZonedData: true,
    };
  }

  const totalServed = hauls.reduce((s, it) => s + (Number(it.pelangganTerlayani) || 0), 0);
  return {
    avgServed: Math.round(totalServed / hauls.length),
    avgZ1: 0,
    avgZ2: 0,
    avgZ3: 0,
    hasZonedData: false,
  };
}

/**
 * Menghitung rata-rata pelanggan terlayani (KK) gabungan beberapa OPS:
 * Menjumlahkan rata-rata per masing-masing OPS (mis. Mahu + Ouw + Tanah Rata + Pulau Rhun),
 * BUKAN merata-ratakan seluruh rit dari beberapa OPS sekaligus.
 */
export function calcCombinedAvgServed(
  hauls: Array<{ pelangganTerlayani?: number; zona?: string; opsId?: string }>,
  opsList?: OpsIdentifierLike[],
  activeOPS?: OpsIdentifierLike | null
): {
  avgServed: number;
  isMultiOps: boolean;
  perOps: Array<{ opsId: string; opsName: string; avgServed: number; ritCount: number }>;
  avgZ1: number;
  avgZ2: number;
  avgZ3: number;
  hasZonedData: boolean;
} {
  if (!hauls || hauls.length === 0) {
    return {
      avgServed: 0,
      isMultiOps: false,
      perOps: [],
      avgZ1: 0,
      avgZ2: 0,
      avgZ3: 0,
      hasZonedData: false,
    };
  }

  const safeOpsList = (opsList || []).filter(o => o && o.id && o.id !== 'all');
  const isAllMode = !activeOPS || activeOPS.id === 'all';

  if (!isAllMode) {
    const single = calcSingleOpsAvgServed(hauls, activeOPS);
    return {
      ...single,
      isMultiOps: false,
      perOps: [
        {
          opsId: String(activeOPS.id || ''),
          opsName: String(activeOPS.nama || activeOPS.kode || activeOPS.id || 'OPS'),
          avgServed: single.avgServed,
          ritCount: hauls.length,
        },
      ],
    };
  }

  // Group hauls by opsId
  const groups = new Map<string, Array<{ pelangganTerlayani?: number; zona?: string; opsId?: string }>>();
  hauls.forEach(it => {
    const key = String(it.opsId || '').trim() || '__unknown__';
    const arr = groups.get(key);
    if (arr) arr.push(it);
    else groups.set(key, [it]);
  });

  if (groups.size <= 1) {
    const onlyOpsId = Array.from(groups.keys())[0];
    const matchedOps =
      safeOpsList.find(o => o.id === onlyOpsId) ||
      (onlyOpsId.toLowerCase().includes('rhun') ? { id: onlyOpsId, nama: 'Pulau Rhun' } : undefined);
    const single = calcSingleOpsAvgServed(hauls, matchedOps);
    return {
      ...single,
      isMultiOps: false,
      perOps: [
        {
          opsId: onlyOpsId,
          opsName: String(matchedOps?.nama || matchedOps?.kode || onlyOpsId || 'OPS'),
          avgServed: single.avgServed,
          ritCount: hauls.length,
        },
      ],
    };
  }

  // Order groups according to safeOpsList first, then any remaining opsIds
  const orderedIds: string[] = [];
  safeOpsList.forEach(o => {
    if (o.id && groups.has(o.id)) orderedIds.push(o.id);
  });
  groups.forEach((_, key) => {
    if (!orderedIds.includes(key)) orderedIds.push(key);
  });

  const perOps = orderedIds.map(opsId => {
    const groupHauls = groups.get(opsId) || [];
    const matchedOps =
      safeOpsList.find(o => o.id === opsId) ||
      (opsId.toLowerCase().includes('rhun') ? { id: opsId, nama: 'Pulau Rhun' } : undefined);
    const res = calcSingleOpsAvgServed(groupHauls, matchedOps);
    return {
      opsId,
      opsName: String(matchedOps?.nama || matchedOps?.kode || opsId || 'OPS'),
      avgServed: res.avgServed,
      ritCount: groupHauls.length,
    };
  });

  return {
    avgServed: perOps.reduce((s, r) => s + r.avgServed, 0),
    isMultiOps: true,
    perOps,
    avgZ1: 0,
    avgZ2: 0,
    avgZ3: 0,
    hasZonedData: false,
  };
}


