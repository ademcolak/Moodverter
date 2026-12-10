// localStorage yedegi: topla / dogrula / uygula. Saf mantik; DOM ve React bilmez.
// Uygulamanin tum anahtarlari bu onekle baslar (bkz. clearYouTubeLocalData); liste elle tutulmaz,
// yeni eklenen anahtar kendiliginden yedege girer.
export const APP_STORAGE_KEY_PREFIX = 'moodverter_';
// Tek seferlik sifirlama isareti kullanici verisi degil. Yedege girmez, ice aktarmada silinmez:
// silinirse App acilista tum veriyi temizler.
export const ONE_TIME_DATA_RESET_KEY = 'moodverter_data_reset_20260209';

export const BACKUP_FORMAT = 'moodverter-local-data';
export const BACKUP_VERSION = 1;

export type BackupStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export interface LocalDataBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  // Degerler localStorage'daki ham metinlerdir; yeniden kodlanmaz.
  data: Record<string, string>;
}

export type BackupParseResult =
  | { ok: true; backup: LocalDataBackup }
  | { ok: false; error: string };

function isBackupKey(key: string): boolean {
  return key.startsWith(APP_STORAGE_KEY_PREFIX) && key !== ONE_TIME_DATA_RESET_KEY;
}

function readAppEntries(storage: BackupStorage): Record<string, string> {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || !isBackupKey(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

export function collectLocalDataBackup(storage: BackupStorage, now: Date = new Date()): LocalDataBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: readAppEntries(storage),
  };
}

export function countLocalDataKeys(storage: BackupStorage): number {
  return Object.keys(readAppEntries(storage)).length;
}

export function parseLocalDataBackup(text: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Dosya geçerli bir JSON değil.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Bu bir Moodverter yedek dosyası değil.' };
  }
  const row = parsed as Record<string, unknown>;
  if (row.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'Bu bir Moodverter yedek dosyası değil.' };
  }
  if (row.version !== BACKUP_VERSION) {
    return { ok: false, error: `Yedek sürümü desteklenmiyor (${String(row.version)}); beklenen ${BACKUP_VERSION}.` };
  }
  if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
    return { ok: false, error: 'Yedek dosyasında veri alanı yok.' };
  }
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(row.data as Record<string, unknown>)) {
    if (!key.startsWith(APP_STORAGE_KEY_PREFIX)) {
      return { ok: false, error: `Yedekte uygulamaya ait olmayan anahtar var: ${key}` };
    }
    if (typeof value !== 'string') {
      return { ok: false, error: `Yedekte metin olmayan değer var: ${key}` };
    }
    if (isBackupKey(key)) data[key] = value;
  }
  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'Yedek dosyası boş; içe aktarılacak veri yok.' };
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: typeof row.exportedAt === 'string' ? row.exportedAt : '',
      data,
    },
  };
}

// Mevcut uygulama verisinin yerine yedegi yazar (birlestirmez). Yazma yarida kalirsa
// (ornegin kota) onceki veriyi geri koyar ve hatayi yeniden firlatir.
export function applyLocalDataBackup(storage: BackupStorage, backup: LocalDataBackup): void {
  const previous = readAppEntries(storage);
  const replaceWith = (entries: Record<string, string>) => {
    Object.keys(readAppEntries(storage)).forEach((key) => storage.removeItem(key));
    Object.entries(entries).forEach(([key, value]) => {
      if (isBackupKey(key)) storage.setItem(key, value);
    });
  };
  try {
    replaceWith(backup.data);
  } catch (error) {
    replaceWith(previous);
    throw error;
  }
}
