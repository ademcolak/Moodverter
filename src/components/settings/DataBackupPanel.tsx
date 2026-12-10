import { useRef, useState, type ChangeEvent } from 'react';
import {
  applyLocalDataBackup,
  collectLocalDataBackup,
  countLocalDataKeys,
  parseLocalDataBackup,
  type LocalDataBackup,
} from '../../services/local-data-backup';

const BUTTON_CLASS =
  'px-3 py-2 border border-white/10 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]';

interface PendingImport {
  fileName: string;
  backup: LocalDataBackup;
  currentKeyCount: number;
}

export function DataBackupPanel() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleExport = () => {
    setError(null);
    setInfo(null);
    const backup = collectLocalDataBackup(window.localStorage);
    const keyCount = Object.keys(backup.data).length;
    if (keyCount === 0) {
      setError('Dışa aktarılacak veri yok.');
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `moodverter-yedek-${backup.exportedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setInfo(`${keyCount} kayıt grubu dışa aktarıldı: ${link.download}`);
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setInfo(null);
    setPending(null);
    try {
      const result = parseLocalDataBackup(await file.text());
      if (!result.ok) {
        setError(`${file.name}: ${result.error}`);
        return;
      }
      setPending({
        fileName: file.name,
        backup: result.backup,
        currentKeyCount: countLocalDataKeys(window.localStorage),
      });
    } catch (readError) {
      console.error('Backup file read failed:', readError);
      setError(`${file.name}: dosya okunamadı.`);
    }
  };

  const handleConfirmImport = () => {
    if (!pending) return;
    try {
      applyLocalDataBackup(window.localStorage, pending.backup);
    } catch (applyError) {
      console.error('Backup import failed:', applyError);
      setPending(null);
      setError('İçe aktarma başarısız (depolama dolu olabilir). Önceki veri geri konuldu.');
      return;
    }
    // Sayfa yenilenene kadar bellekteki eski durum (service.ts, App state) yedegin ustune
    // yazmasin diye yazmalar kapatilir; yenileme her seyi depolamadan yeniden okur.
    Storage.prototype.setItem = () => {};
    Storage.prototype.removeItem = () => {};
    window.location.reload();
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label="Yedek dosyası seç"
        onChange={(event) => {
          void handleFile(event);
        }}
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleExport}
          className={BUTTON_CLASS}
          title="Kütüphane, etiketler, benchmark geçmişi ve geri bildirimi tek JSON dosyasına indir"
        >
          Verileri Dışa Aktar
        </button>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={BUTTON_CLASS}
          title="Daha önce dışa aktarılmış yedek dosyasını seç"
        >
          Verileri İçe Aktar
        </button>
      </div>
      {info && <div className="text-[10px] text-emerald-300">{info}</div>}
      {error && (
        <div role="alert" className="text-[10px] text-red-300">
          {error}
        </div>
      )}
      {pending && (
        <div role="alertdialog" aria-label="İçe aktarma onayı" className="border border-amber-400/50 p-2 space-y-2">
          <div className="text-[11px] text-amber-300">
            {pending.fileName} ({pending.backup.exportedAt || 'tarih yok'}) içindeki{' '}
            {Object.keys(pending.backup.data).length} kayıt grubu yüklenecek. Bu cihazdaki mevcut{' '}
            {pending.currentKeyCount} kayıt grubu silinip yerine yedek yazılır; geri alınamaz.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmImport}
              className="px-3 py-2 border border-red-400/50 text-xs text-red-300 hover:text-red-200"
            >
              Mevcut veriyi sil ve içe aktar
            </button>
            <button type="button" onClick={() => setPending(null)} className={BUTTON_CLASS}>
              Vazgeç
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
