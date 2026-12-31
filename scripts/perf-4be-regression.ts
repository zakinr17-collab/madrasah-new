// Regresi poin 4b-4e spec CBT 31 Des 2026: delta journal (batching+fsync+
// replay+kill -9), gate scrypt, limiter backpressure, heartbeat adaptif.
// Jalankan: node --import tsx scripts/perf-4be-regression.ts
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { DeltaJournal } from '../src/deltaJournal.ts';
import { ConcurrencyGate, GateBusyError, InflightLimiter, adaptiveHeartbeatMs } from '../src/perfGate.ts';

const key = crypto.createHash('sha256').update('perf-4be-test-secret').digest();
const encrypt = (text: string) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  return iv.toString('hex') + ':' + cipher.update(text, 'utf8', 'hex') + cipher.final('hex');
};
const decrypt = (text: string) => {
  const [ivHex, data] = text.trim().split(':');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, Buffer.from(ivHex, 'hex'));
  return decipher.update(data, 'hex', 'utf8') + decipher.final('utf8');
};

function tempJournal(windowMs = 50) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delta-journal-'));
  const filePath = path.join(dir, 'local_store.journal');
  return { dir, filePath, journal: new DeltaJournal({ filePath, encrypt, decrypt, windowMs }) };
}

test('4b: batching menggabung delta dalam satu jendela, ack sesudah fsync', async () => {
  const { journal, filePath } = tempJournal(80);
  const started = Date.now();
  const pending = Array.from({ length: 500 }, (_, i) =>
    journal.append([{ storeName: 'studentExamAnswers', itemKey: `s${i}_e1`, value: { q1: 'A' } }]));
  // Belum resolve sebelum jendela batch lewat.
  let resolvedEarly = false;
  void Promise.all(pending).then(() => { resolvedEarly = Date.now() - started < 70; });
  await Promise.all(pending);
  assert.equal(resolvedEarly, false);
  assert.equal(journal.stats.batches, 1, '500 delta satu jendela = 1 batch');
  assert.equal(journal.stats.fsyncs, 1, '1 fsync untuk 500 jawaban');
  const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
});

test('4b: replay menerapkan nilai terakhir, hapus null, lewati baris terpotong', async () => {
  const { journal, filePath } = tempJournal(10);
  await journal.append([{ storeName: 'studentExamAnswers', itemKey: 's1_e1', value: { q1: 'A' } }]);
  await journal.append([{ storeName: 'studentExamAnswers', itemKey: 's1_e1', value: { q1: 'B', q2: 'C' } }]);
  await journal.append([{ storeName: 'blockedStudents', itemKey: 's2_e1', value: true }]);
  await journal.append([{ storeName: 'blockedStudents', itemKey: 's2_e1', value: null }]);
  fs.appendFileSync(filePath, 'baris-terpotong-tanpa-ack\n');
  const store: any = { students: [{ id: 's1' }] };
  const applied = journal.replayInto(store);
  assert.equal(applied, 4);
  assert.deepEqual(store.studentExamAnswers.s1_e1, { q1: 'B', q2: 'C' });
  assert.equal(store.blockedStudents.s2_e1, undefined);
});

test('4b: checkpoint mengosongkan journal, append selama checkpoint tidak hilang', async () => {
  const { journal, filePath } = tempJournal(10);
  await journal.append([{ storeName: 'studentExamAnswers', itemKey: 's1_e1', value: { q1: 'A' } }]);
  let releaseCheckpoint: () => void = () => {};
  const checkpointDone = journal.checkpoint(async () => {
    await new Promise<void>((resolve) => { releaseCheckpoint = resolve; });
  });
  // Delta datang saat checkpoint berjalan: antre sesudahnya.
  const lateAppend = journal.append([{ storeName: 'studentExamAnswers', itemKey: 's2_e1', value: { q1: 'D' } }]);
  await new Promise((resolve) => setTimeout(resolve, 60));
  releaseCheckpoint();
  await checkpointDone;
  await lateAppend;
  const store: any = {};
  const applied = journal.replayInto(store);
  assert.equal(applied, 1, 'hanya delta sesudah checkpoint yang tersisa di journal');
  assert.deepEqual(store.studentExamAnswers.s2_e1, { q1: 'D' });
  assert.ok(fs.statSync(filePath).size > 0);
});

test('4b: kill -9 sesudah ack, jawaban terakhir selamat di journal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'delta-journal-kill-'));
  const filePath = path.join(dir, 'local_store.journal');
  const childScript = path.join(dir, 'child.mjs');
  fs.writeFileSync(childScript, `
    import crypto from 'node:crypto';
    import { DeltaJournal } from ${JSON.stringify(path.resolve('src/deltaJournal.ts'))};
    const key = crypto.createHash('sha256').update('perf-4be-test-secret').digest();
    const encrypt = (text) => { const iv = crypto.randomBytes(16); const c = crypto.createCipheriv('aes-256-cbc', key, iv); return iv.toString('hex') + ':' + c.update(text, 'utf8', 'hex') + c.final('hex'); };
    const decrypt = (text) => text;
    const journal = new DeltaJournal({ filePath: ${JSON.stringify(filePath)}, encrypt, decrypt, windowMs: 30 });
    for (let i = 0; i < 200; i++) {
      await journal.append([{ storeName: 'studentExamAnswers', itemKey: 's' + i + '_e1', value: { q1: 'A', seq: i } }]);
    }
    console.log('ACK-200');
    setInterval(() => {}, 1000);
  `);
  const child = spawn(process.execPath, ['--import', path.resolve('node_modules/tsx/dist/loader.mjs'), childScript], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('child timeout: ' + out)), 30000);
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.includes('ACK-200')) { clearTimeout(timer); resolve(); }
    });
    child.on('exit', (code) => { if (!out.includes('ACK-200')) { clearTimeout(timer); reject(new Error('child exit ' + code + ': ' + out)); } });
  });
  child.kill('SIGKILL');
  await new Promise((resolve) => child.on('exit', resolve));
  const journal = new DeltaJournal({ filePath, encrypt, decrypt, windowMs: 10 });
  const store: any = {};
  const applied = journal.replayInto(store);
  assert.equal(applied, 200);
  assert.deepEqual(store.studentExamAnswers.s199_e1, { q1: 'A', seq: 199 });
});

test('4d: gate scrypt membatasi konkurensi dan menolak saat antrean penuh', async () => {
  const gate = new ConcurrencyGate(2, 2);
  let running = 0;
  let maxRunning = 0;
  const task = async () => {
    running += 1;
    maxRunning = Math.max(maxRunning, running);
    await new Promise((resolve) => setTimeout(resolve, 40));
    running -= 1;
    return true;
  };
  const results = await Promise.allSettled([gate.run(task), gate.run(task), gate.run(task), gate.run(task), gate.run(task)]);
  assert.equal(maxRunning, 2);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 4);
  const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof GateBusyError);
  assert.equal((rejected[0].reason as any).code, 'LOGIN_BUSY');
});

test('4e: limiter in-flight menolak di atas plafon, heartbeat adaptif naik', () => {
  const limiter = new InflightLimiter(3);
  assert.equal(limiter.tryEnter(), true);
  assert.equal(limiter.tryEnter(), true);
  assert.equal(limiter.tryEnter(), true);
  assert.equal(limiter.tryEnter(), false);
  limiter.leave();
  assert.equal(limiter.tryEnter(), true);
  assert.equal(adaptiveHeartbeatMs(100), 15000);
  assert.equal(adaptiveHeartbeatMs(1000), 20000);
  assert.equal(adaptiveHeartbeatMs(2500), 30000);
});
