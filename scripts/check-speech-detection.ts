/**
 * Kiểm tra bộ phát hiện "chỉ có tiếng nền": mô phỏng một lượt thu ~1,9 giây của app
 * (tiếng nền + lượt đọc đặt ở giữa) rồi xem VAD có nhận ra có/không có giọng đọc.
 * Chạy: npx tsx scripts/check-speech-detection.ts
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { readWav } from './lib/dataset';
import { VadPreprocessor } from '../src/services/vadPreprocessor';
import { PitchEstimator } from '../src/services/pitchEstimator';

const DATA = path.resolve(process.cwd(), '../data');
const SR = 44100;
const LEN = Math.round(SR * 1.9);

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.wav') ? [path.join(dir, d.name)] : []
  );
}
function resample(x: Float32Array, from: number): Float32Array {
  if (from === SR) return x;
  const n = Math.floor((x.length * SR) / from);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i * from) / SR, a = Math.floor(p), f = p - a;
    y[i] = x[a] * (1 - f) + (x[Math.min(a + 1, x.length - 1)] ?? 0) * f;
  }
  return y;
}
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
/** Tiếng nền tổng hợp: nhiễu trắng + tiếng ù 100 Hz (quạt, điện) + tuỳ chọn vài tiếng "cạch" */
function synthNoise(level: number, hum: number, clicks = 0): Float32Array {
  const y = new Float32Array(LEN);
  for (let i = 0; i < LEN; i++) y[i] = rnd() * level + Math.sin((2 * Math.PI * 100 * i) / SR) * hum + Math.sin((2 * Math.PI * 200 * i) / SR) * hum * 0.5;
  for (let c = 0; c < clicks; c++) {
    const at = Math.floor(((c + 1) / (clicks + 1)) * LEN);
    for (let i = 0; i < 400; i++) y[at + i] += rnd() * 0.5 * Math.exp(-i / 80);
  }
  return y;
}
function judge(buf: Float32Array) {
  const vad = VadPreprocessor.processAudio(buf, SR);
  const contour = PitchEstimator.extractF0Contour(vad.speechDetected ? vad.trimmedBuffer : buf, SR);
  return { heard: vad.speechDetected, activeMs: vad.activeSpeechMs, floor: vad.noiseFloorRms, oldReliable: contour.isReliable };
}

const rows: string[] = [];
let bad = 0;
const report = (group: string, name: string, expectHeard: boolean, buf: Float32Array) => {
  const r = judge(buf);
  const ok = r.heard === expectHeard;
  if (!ok) bad++;
  rows.push(`${ok ? 'OK  ' : 'SAI '} ${group.padEnd(26)} ${name.padEnd(34)} nghe=${r.heard} active=${String(r.activeMs).padStart(4)}ms nền=${r.floor.toFixed(4)} | trước đây F0 hợp lệ=${r.oldReliable}`);
  return r;
};

// 1. Chỉ có tiếng nền (mong đợi: KHÔNG nghe thấy giọng đọc)
for (const [n, b] of [
  ['im lặng tuyệt đối', new Float32Array(LEN)],
  ['nhiễu nhỏ 0.003', synthNoise(0.003, 0)],
  ['ù 100Hz nhỏ 0.01', synthNoise(0.002, 0.01)],
  ['ù 100Hz vừa 0.03', synthNoise(0.004, 0.03)],
  ['ù 100Hz lớn 0.10', synthNoise(0.01, 0.1)],
  ['nhiễu lớn 0.05', synthNoise(0.05, 0)],
  ['ù 0.03 + 2 tiếng cạch', synthNoise(0.004, 0.03, 2)],
  ['nhiễu 0.01 + 3 tiếng cạch', synthNoise(0.01, 0, 3)],
] as [string, Float32Array][]) report('tiếng nền tổng hợp', n, false, b);

const bgFiles = walk(path.join(DATA, 'train/round4/_background_noise_'));
let bgHeard = 0, bgOld = 0;
for (const f of bgFiles) {
  const w = readWav(f);
  const x = resample(w.samples, w.sampleRate);
  const buf = new Float32Array(LEN);
  buf.set(x.subarray(0, Math.min(LEN, x.length)));
  const r = judge(buf);
  if (r.heard) { bgHeard++; rows.push(`SAI  tiếng nền thu thật           ${path.basename(f).padEnd(34)} active=${r.activeMs}ms nền=${r.floor.toFixed(4)}`); bad++; }
  if (r.oldReliable) bgOld++;
}
rows.push(`---- tiếng nền thu thật (round 4): ${bgFiles.length} file, bị coi là có giọng đọc: ${bgHeard} (trước đây ra F0 hợp lệ: ${bgOld})`);

// 2. Có giọng đọc: lượt đọc thật đặt giữa 1,9 giây tiếng nền (mong đợi: nghe thấy)
const speech = [...walk(path.join(DATA, 'test/that')), ...walk(path.join(DATA, 'test/tts'))];
for (const [label, mk] of [
  ['đọc + nền im lặng', () => new Float32Array(LEN)],
  ['đọc + nhiễu 0.003', () => synthNoise(0.003, 0)],
  ['đọc + ù 100Hz 0.01', () => synthNoise(0.002, 0.01)],
  // Tiếng ù rất lớn gần lấn át giọng đọc nhỏ: chấp nhận vài lượt bị báo "chưa nghe thấy" (chỉ ghi nhận)
  ['đọc + ù 100Hz 0.03 (ghi nhận)', () => synthNoise(0.004, 0.03)],
] as [string, () => Float32Array][]) {
  const infoOnly = label.includes('ghi nhận');
  let miss = 0, minActive = 1e9;
  for (const f of speech) {
    const w = readWav(f);
    const x = resample(w.samples, w.sampleRate);
    const buf = mk();
    const start = Math.max(0, Math.floor((LEN - x.length) / 2));
    for (let i = 0; i < x.length && start + i < LEN; i++) buf[start + i] += x[i];
    const r = judge(buf);
    minActive = Math.min(minActive, r.activeMs);
    if (!r.heard) { miss++; if (!infoOnly) bad++; rows.push(`${infoOnly ? '(i) ' : 'SAI '} ${label.padEnd(26)} ${path.basename(f).padEnd(34)} active=${r.activeMs}ms nền=${r.floor.toFixed(4)}`); }
  }
  rows.push(`---- ${label}: ${speech.length} lượt đọc, bị báo "chưa nghe thấy": ${miss} (active nhỏ nhất ${minActive}ms)`);
}
console.log(rows.join('\n'));
console.log(bad === 0 ? '\nTất cả đúng như mong đợi.' : `\nCó ${bad} trường hợp sai.`);
