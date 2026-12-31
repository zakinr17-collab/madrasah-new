// CBT_PERF_GATE_V1 (spec 31 Des 2026 poin 4d+4e): gerbang konkurensi untuk
// pekerjaan CPU mahal (verifikasi scrypt saat login) dan penghitung request
// in-flight untuk backpressure sopan (503 + Retry-After) di jalur CBT.
//
// scrypt N=16384 itu CPU-bound (~70 ms per verifikasi terukur). Menjalankan
// ribuan sekaligus tidak mempercepat apa pun; yang terjadi antrean threadpool
// tak terlihat dan request lain ikut menunggu. Gate ini membatasi yang
// berjalan bersamaan sejumlah inti CPU, mengantrekan sisanya secara terlihat,
// dan menolak dengan kode LOGIN_BUSY bila antrean sudah penuh supaya endpoint
// bisa menjawab 503 + Retry-After (klien menghormatinya) alih-alih 500/putus.

export class GateBusyError extends Error {
  readonly code = 'LOGIN_BUSY';
  constructor(message = 'Antrean verifikasi login penuh') {
    super(message);
    this.name = 'GateBusyError';
  }
}

export class ConcurrencyGate {
  private readonly maxConcurrent: number;
  private readonly maxQueued: number;
  private running = 0;
  private queue: Array<() => void> = [];
  readonly stats = { admitted: 0, rejected: 0, maxQueueSeen: 0 };

  constructor(maxConcurrent: number, maxQueued: number) {
    this.maxConcurrent = Math.max(1, Math.floor(maxConcurrent) || 1);
    this.maxQueued = Math.max(0, Math.floor(maxQueued) || 0);
  }

  get inFlight(): number {
    return this.running;
  }

  get queued(): number {
    return this.queue.length;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.maxConcurrent) {
      if (this.queue.length >= this.maxQueued) {
        this.stats.rejected += 1;
        throw new GateBusyError();
      }
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
        this.stats.maxQueueSeen = Math.max(this.stats.maxQueueSeen, this.queue.length);
      });
    }
    this.running += 1;
    this.stats.admitted += 1;
    try {
      return await task();
    } finally {
      this.running -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

/**
 * Penghitung request in-flight sederhana untuk backpressure jalur CBT.
 * tryEnter() false berarti server sedang di atas plafon: endpoint menjawab
 * 503 + Retry-After, klien mempertahankan jawaban lokal dan mencoba lagi.
 */
export class InflightLimiter {
  private readonly maxInflight: number;
  private current = 0;
  readonly stats = { admitted: 0, rejected: 0, maxSeen: 0 };

  constructor(maxInflight: number) {
    this.maxInflight = Math.max(1, Math.floor(maxInflight) || 1);
  }

  get inFlight(): number {
    return this.current;
  }

  get limit(): number {
    return this.maxInflight;
  }

  tryEnter(): boolean {
    if (this.current >= this.maxInflight) {
      this.stats.rejected += 1;
      return false;
    }
    this.current += 1;
    this.stats.admitted += 1;
    this.stats.maxSeen = Math.max(this.stats.maxSeen, this.current);
    return true;
  }

  leave(): void {
    if (this.current > 0) this.current -= 1;
  }
}

/** Interval heartbeat adaptif: makin tinggi beban, makin jarang siswa mengetuk. */
export function adaptiveHeartbeatMs(inFlight: number): number {
  if (inFlight < 500) return 15000;
  if (inFlight < 1500) return 20000;
  return 30000;
}
