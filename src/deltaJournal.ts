// CBT_DELTA_JOURNAL_V1 (spec 31 Des 2026 poin 4b): write-ahead journal untuk
// delta jawaban/sesi ujian di mode offline.
//
// Masalah lama: setiap jawaban memicu writeLocalStore yang, maksimal sekali
// per 3 detik, men-stringify + mengenkripsi SELURUH local_store secara sinkron
// di event loop (terukur ~105-138 ms blokir untuk store 4,9 MB) dan menulis
// ulang file ~2x ukuran JSON. Di soak 2.500 siswa itu ikut membuat heartbeat
// gagal 292 kali, dan jawaban yang baru di-ack bisa hilang bila proses mati
// sebelum throttle 3 detik berikutnya.
//
// Journal ini: delta digabung dalam jendela singkat (default 250 ms),
// di-append sebagai satu baris terenkripsi, lalu fsync. Promise append baru
// resolve sesudah fsync, jadi ack ke siswa berarti jawaban sudah di disk.
// Penulisan penuh local_store.json menjadi checkpoint berkala; sesudah
// checkpoint sukses journal dikosongkan. Saat boot, journal di-replay di atas
// local_store.json (idempoten: nilai terakhir per store+key yang menang).
import fs from 'fs';
import path from 'path';

export type DeltaJournalItem = {
  storeName: string;
  itemKey: string;
  value: any;
};

type PendingBatch = {
  items: Map<string, DeltaJournalItem>;
  waiters: Array<{ resolve: () => void; reject: (err: any) => void }>;
};

export class DeltaJournal {
  private readonly filePath: string;
  private readonly encrypt: (text: string) => string;
  private readonly decrypt: (text: string) => string;
  private readonly windowMs: number;
  private readonly maxBatchItems: number;
  private pending: PendingBatch | null = null;
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<void> = Promise.resolve();
  private bytesSinceCheckpoint = 0;
  /** Statistik untuk laporan/bukti beban; bukan untuk logika. */
  readonly stats = { appends: 0, batches: 0, fsyncs: 0, bytesWritten: 0, checkpoints: 0 };

  constructor(options: {
    filePath: string;
    encrypt: (text: string) => string;
    decrypt: (text: string) => string;
    windowMs?: number;
    maxBatchItems?: number;
  }) {
    this.filePath = options.filePath;
    this.encrypt = options.encrypt;
    this.decrypt = options.decrypt;
    this.windowMs = Math.max(0, options.windowMs ?? 250);
    this.maxBatchItems = Math.max(1, options.maxBatchItems ?? 1000);
    try {
      this.bytesSinceCheckpoint = fs.statSync(this.filePath).size;
    } catch (_) {
      this.bytesSinceCheckpoint = 0;
    }
  }

  get pendingBytes(): number {
    return this.bytesSinceCheckpoint;
  }

  /**
   * Antrekan delta; resolve sesudah batch-nya ter-append + fsync.
   * Delta dengan store+key sama dalam satu jendela digabung (nilai terakhir).
   */
  append(items: DeltaJournalItem[]): Promise<void> {
    const valid = (items || []).filter((item) => item?.storeName && item?.itemKey);
    if (valid.length === 0) return Promise.resolve();
    this.stats.appends += valid.length;
    if (!this.pending) {
      this.pending = { items: new Map(), waiters: [] };
      // Timer tidak di-unref: ack yang belum ter-fsync harus menahan proses
      // maksimal sejendela batch (250 ms), bukan hilang karena proses keluar.
      this.timer = setTimeout(() => this.flushPending(), this.windowMs);
    }
    const batch = this.pending;
    for (const item of valid) {
      batch.items.set(`${item.storeName}::${item.itemKey}`, item);
    }
    const promise = new Promise<void>((resolve, reject) => {
      batch.waiters.push({ resolve, reject });
    });
    if (batch.items.size >= this.maxBatchItems) {
      this.flushPending();
    }
    return promise;
  }

  private flushPending(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const batch = this.pending;
    this.pending = null;
    if (!batch || batch.items.size === 0) return;
    const items = Array.from(batch.items.values());
    this.chain = this.chain.then(async () => {
      try {
        await this.appendBatchToDisk(items);
        for (const waiter of batch.waiters) waiter.resolve();
      } catch (err) {
        for (const waiter of batch.waiters) waiter.reject(err);
      }
    });
  }

  private async appendBatchToDisk(items: DeltaJournalItem[]): Promise<void> {
    const line = this.encrypt(JSON.stringify(items)) + '\n';
    const dir = path.dirname(this.filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const handle = await fs.promises.open(this.filePath, 'a');
    try {
      await handle.appendFile(line, 'utf8');
      await handle.sync(); // fsync: ack hanya sesudah data sampai disk
    } finally {
      await handle.close();
    }
    this.stats.batches += 1;
    this.stats.fsyncs += 1;
    this.stats.bytesWritten += Buffer.byteLength(line, 'utf8');
    this.bytesSinceCheckpoint += Buffer.byteLength(line, 'utf8');
  }

  /** Tunggu semua batch yang sudah diantrekan selesai ter-fsync. */
  async flush(): Promise<void> {
    this.flushPending();
    await this.chain;
  }

  /**
   * Checkpoint: jalankan penulisan penuh local_store (di dalam antrean yang
   * sama dengan append, jadi tidak ada race), lalu kosongkan journal.
   * Append yang datang selama checkpoint antre sesudahnya dan tertulis di
   * journal baru; replay-nya idempoten terhadap snapshot checkpoint.
   */
  async checkpoint(writeFullStore: () => Promise<void> | void): Promise<void> {
    this.flushPending();
    const run = this.chain.then(async () => {
      await writeFullStore();
      const handle = await fs.promises.open(this.filePath, 'w');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      this.bytesSinceCheckpoint = 0;
      this.stats.checkpoints += 1;
    });
    // Rantai berikutnya tidak boleh ikut gagal karena checkpoint ini gagal.
    this.chain = run.catch(() => undefined);
    await run;
  }

  /**
   * Replay journal ke objek store (dipanggil sekali saat boot, sesudah
   * local_store.json terbaca). Baris rusak/terpotong di akhir (kill -9 di
   * tengah append) dilewati; batch itu memang belum pernah di-ack.
   * Mengembalikan jumlah item yang diterapkan.
   */
  replayInto(store: any): number {
    if (!store || typeof store !== 'object') return 0;
    let raw = '';
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (_) {
      return 0;
    }
    let applied = 0;
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let items: any;
      try {
        items = JSON.parse(this.decrypt(trimmed));
      } catch (_) {
        continue; // baris terpotong/rusak: belum di-ack, aman dilewati
      }
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!item?.storeName || !item?.itemKey) continue;
        if (!store[item.storeName] || typeof store[item.storeName] !== 'object') {
          store[item.storeName] = {};
        }
        if (item.value === null || item.value === undefined) {
          delete store[item.storeName][item.itemKey];
        } else {
          store[item.storeName][item.itemKey] = item.value;
        }
        applied += 1;
      }
    }
    return applied;
  }
}
