/**
 * Bộ thử "file khó": từ các lượt đọc thật trong data/test (giọng máy giữ riêng + giọng người thật),
 * tự tạo các phiên bản khó (đọc nhỏ, rất nhỏ, có tiếng quạt, có người nói chuyện, đọc nhanh, im lặng)
 * rồi chạy qua ĐÚNG luồng của app: VAD (có SNR) → F0 → kNN → điểm F0 → FeedbackAdvisor.
 *
 * Người học được coi là đang luyện đúng thanh của file (mọi file đều là phát âm đúng), nên:
 *   - 1a "Khen đúng"  : app chắc chắn và nhận đúng thanh
 *   - 1b "BÁO SAI"    : app chắc chắn rằng nghe giống thanh khác  → lỗi cần tránh
 *   - 2  "Chưa chắc"  : app không kết luận, phát giọng mẫu
 *   - 3  "Chưa nghe rõ": app không nghe thấy giọng đọc, không chấm
 *
 * So sánh ngưỡng TRƯỚC (cập nhật 1) và SAU (cập nhật 2).
 * Chạy: npx tsx scripts/test-edge-cases.ts [--test ../data/test] [--snr 12] [--sweep]
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { readWav, NAME_TO_ID, parseName } from './lib/dataset';
import { VadPreprocessor } from '../src/services/vadPreprocessor';
import { toCanonicalRate } from '../src/services/audioResample';
import { PitchEstimator } from '../src/services/pitchEstimator';
import { F0KnnModel, KnnModelFile } from '../src/services/f0KnnClassifier';
import { evaluateToneFromF0 } from '../src/services/f0ToneEngine';
import { F0ScoringService } from '../src/services/f0Scoring';
import { FeedbackAdvisor } from '../src/services/feedbackAdvisor';
import { ReferenceAudioService } from '../src/services/referenceAudioService';
import { VIETNAMESE_TONES } from '../src/data/tones';
import { PRED_CONFIG } from '../src/config';
import type { ToneId } from '../src/types';

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});

const argv = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const TEST_DIR = path.resolve(arg('test', '../data/test'));
const model = new F0KnnModel(JSON.parse(fs.readFileSync('public/models/f0-knn.json', 'utf8')) as KnnModelFile);

// ------------------------------------------------------------------ dữ liệu gốc
interface Clip { file: string; subset: string; tone: ToneId; speaker: string; samples: Float32Array; sr: number }
const clips: Clip[] = [];
for (const subset of ['that', 'tts']) {
  const dir = path.join(TEST_DIR, subset);
  if (!fs.existsSync(dir)) continue;
  for (const cls of fs.readdirSync(dir)) {
    const tone = NAME_TO_ID[cls.normalize('NFC')];
    if (!tone) continue;
    for (const f of fs.readdirSync(path.join(dir, cls))) {
      if (!f.toLowerCase().endsWith('.wav')) continue;
      const w = readWav(path.join(dir, cls, f));
      clips.push({ file: `${subset}/${cls}/${f}`, subset, tone, speaker: parseName(f).speaker, samples: w.samples, sr: w.sampleRate });
    }
  }
}

// ------------------------------------------------------------------ tạo phiên bản khó
let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / Math.max(1, x.length));
function resample(x: Float32Array, factor: number): Float32Array {
  // factor < 1: ngắn lại (đọc nhanh); dùng cho cả đổi tần số lấy mẫu
  const n = Math.max(1, Math.floor(x.length * factor));
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i / factor, a = Math.floor(p), t = p - a;
    y[i] = (x[a] ?? 0) * (1 - t) + (x[Math.min(a + 1, x.length - 1)] ?? 0) * t;
  }
  return y;
}
/** Đặt lượt đọc vào khoảng 1,9 giây như một lần bấm micro (0,4 giây trước khi đọc) */
function inWindow(speech: Float32Array, sr: number): Float32Array {
  const len = Math.max(Math.round(sr * 1.9), speech.length + Math.round(sr * 0.6));
  const out = new Float32Array(len);
  out.set(speech, Math.round(sr * 0.4));
  return out;
}
/** Tiếng quạt/máy lạnh: ù 100 Hz + 200 Hz + nhiễu trắng, ở mức SNR (dB) so với giọng đọc */
function addFan(buf: Float32Array, sr: number, speechRms: number, snrDb: number): Float32Array {
  const target = speechRms / Math.pow(10, snrDb / 20);
  const noise = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++)
    noise[i] = Math.sin((2 * Math.PI * 100 * i) / sr) + 0.5 * Math.sin((2 * Math.PI * 200 * i) / sr) + 0.8 * rnd();
  const g = target / rms(noise);
  return buf.map((v, i) => v + noise[i] * g);
}
/** Người khác nói chuyện phía sau: chồng một lượt đọc của giọng khác, nhỏ hơn snrDb */
function addBabble(buf: Float32Array, sr: number, speechRms: number, other: Clip, snrDb: number): Float32Array {
  const o = resample(other.samples, sr / other.sr);
  const g = speechRms / Math.pow(10, snrDb / 20) / Math.max(1e-6, rms(o));
  const out = new Float32Array(buf);
  const start = Math.round(sr * 0.2);
  for (let i = 0; i < o.length && start + i < out.length; i++) out[start + i] += o[i] * g;
  return out;
}

type Variant = { key: string; label: string; make: (c: Clip, i: number) => Float32Array };
const variants: Variant[] = [
  { key: 'ro', label: 'Đọc rõ', make: (c) => inWindow(c.samples, c.sr) },
  { key: 'nho', label: 'Đọc nhỏ (×0,2)', make: (c) => inWindow(c.samples.map((v) => v * 0.2), c.sr) },
  { key: 'ratnho', label: 'Rất nhỏ, xa micro (×0,03 + nhiễu)', make: (c) => addFan(inWindow(c.samples.map((v) => v * 0.03), c.sr), c.sr, rms(c.samples) * 0.03, 6) },
  { key: 'quat20', label: 'Tiếng quạt nhẹ (SNR 20 dB)', make: (c) => addFan(inWindow(c.samples, c.sr), c.sr, rms(c.samples), 20) },
  { key: 'quat10', label: 'Tiếng quạt vừa (SNR 10 dB)', make: (c) => addFan(inWindow(c.samples, c.sr), c.sr, rms(c.samples), 10) },
  { key: 'quat5', label: 'Tiếng quạt to (SNR 5 dB)', make: (c) => addFan(inWindow(c.samples, c.sr), c.sr, rms(c.samples), 5) },
  { key: 'noichuyen', label: 'Người nói chuyện phía sau (−10 dB)', make: (c, i) => {
      const other = clips.find((o, j) => j > i && o.speaker !== c.speaker) ?? clips.find((o) => o.speaker !== c.speaker)!;
      return addBabble(inWindow(c.samples, c.sr), c.sr, rms(c.samples), other, 10);
    } },
  { key: 'nhanh', label: 'Đọc nhanh (×0,7 thời lượng)', make: (c) => inWindow(resample(c.samples, 0.7), c.sr) },
  { key: 'imlang', label: 'Không nói gì (nhiễu nền nhỏ)', make: (c) => {
      const b = new Float32Array(Math.round(c.sr * 1.9));
      for (let i = 0; i < b.length; i++) b[i] = rnd() * 0.002;
      return b;
    } },
];

// ------------------------------------------------------------------ chạy luồng của app
type State = '1a' | '1b' | '2' | '3';
function judge(rawBuf: Float32Array, rawSr: number, tone: ToneId, thresholds: { mismatchMin: number; snrMinDb: number }) {
  const { buffer: buf, sampleRate: sr } = toCanonicalRate(rawBuf, rawSr);
  const vad = VadPreprocessor.processAudio(buf, sr);
  if (!vad.speechDetected) return { state: '3' as State, snr: vad.snrDb };
  const contour = PitchEstimator.extractF0Contour(vad.trimmedBuffer, sr);
  const res = evaluateToneFromF0(model, contour);
  const target = VIETNAMESE_TONES.find((t) => t.id === tone)!;
  const ref = ReferenceAudioService.getReferenceSample(tone);
  const score = F0ScoringService.calculateF0Similarity(contour, ref, model, tone);
  const a = FeedbackAdvisor.generateAssessment({
    targetTone: target,
    predictedToneName: res.topTone,
    probabilities: res.probabilities,
    userContour: contour,
    refSample: ref,
    f0ScoreResult: score,
    snrDb: vad.snrDb,
    thresholds,
  });
  if (!a.isAiConfident) return { state: '2' as State, snr: vad.snrDb };
  return { state: (res.topTone === target.name ? '1a' : '1b') as State, snr: vad.snrDb };
}

const BEFORE = { mismatchMin: PRED_CONFIG.AI_CONFIDENT_TOP1_MIN, snrMinDb: -Infinity };
const AFTER = { mismatchMin: PRED_CONFIG.AI_MISMATCH_TOP1_MIN, snrMinDb: Number(arg('snr', String(PRED_CONFIG.SNR_MIN_DB))) };

// Tạo trước mọi phiên bản (để quét nhiều mức SNR mà không tạo lại)
const cases: { v: Variant; c: Clip; buf: Float32Array }[] = [];
variants.forEach((v) => clips.forEach((c, i) => cases.push({ v, c, buf: v.make(c, i) })));

function runAll(th: { mismatchMin: number; snrMinDb: number }) {
  return cases.map((x) => ({ ...x, ...judge(x.buf, x.c.sr, x.c.tone, th) }));
}

if (argv.includes('--sweep')) {
  console.log('Quét ngưỡng SNR (ngưỡng "sai" = 9/9). Mục tiêu: báo sai ≈ 0 mà không làm "Đọc rõ" thành chưa chắc.');
  console.log('SNR min | Báo sai (mọi loại) | Khen đúng (Đọc rõ) | Chưa chắc (Đọc rõ)');
  for (const snr of [0, 6, 8, 10, 12, 15, 18, 20, 25]) {
    const r = runAll({ mismatchMin: PRED_CONFIG.AI_MISMATCH_TOP1_MIN, snrMinDb: snr });
    const clear = r.filter((x) => x.v.key === 'ro');
    console.log(`${String(snr).padStart(5)} dB | ${String(r.filter((x) => x.state === '1b').length).padStart(18)} | ${String(clear.filter((x) => x.state === '1a').length).padStart(18)} | ${String(clear.filter((x) => x.state === '2').length).padStart(17)}`);
  }
  process.exit(0);
}

const before = runAll(BEFORE);
const after = runAll(AFTER);
console.log(`${clips.length} lượt đọc gốc × ${variants.length} loại = ${cases.length} lượt thử`);
console.log(`Trước: báo "sai" khi ≥ ${Math.round(BEFORE.mismatchMin * 9)}/9 phiếu, không xét tiếng ồn`);
console.log(`Sau  : báo "sai" khi ≥ ${Math.round(AFTER.mismatchMin * 9)}/9 phiếu, cần SNR ≥ ${AFTER.snrMinDb} dB\n`);

const lines: string[] = [];
lines.push('| Loại file khó | Số lượt | SNR trung vị | Khen đúng (1a) | **Báo sai (1b)** | Chưa chắc (2) | Chưa nghe rõ (3) |');
lines.push('|---|---|---|---|---|---|---|');
const fmt = (R: { state: State }[], s: State) => R.filter((x) => x.state === s).length;
for (const v of variants) {
  const B = before.filter((x) => x.v.key === v.key);
  const A = after.filter((x) => x.v.key === v.key);
  const snrs = A.map((x) => x.snr).sort((a, b) => a - b);
  const med = snrs[Math.floor(snrs.length / 2)];
  const cell = (s: State) => `${fmt(B, s)} → ${fmt(A, s)}`;
  lines.push(`| ${v.label} | ${A.length} | ${med.toFixed(0)} dB | ${cell('1a')} | **${cell('1b')}** | ${cell('2')} | ${cell('3')} |`);
}
const tot = (R: { state: State }[], s: State) => R.filter((x) => x.state === s).length;
lines.push(`| **Tổng** | ${after.length} | | ${tot(before, '1a')} → ${tot(after, '1a')} | **${tot(before, '1b')} → ${tot(after, '1b')}** | ${tot(before, '2')} → ${tot(after, '2')} | ${tot(before, '3')} → ${tot(after, '3')} |`);
console.log('Mỗi ô: trước → sau\n');
console.log(lines.join('\n'));

const out = path.resolve('reports/edge-cases.md');
fs.writeFileSync(out, [
  '# Kiểm thử file khó (tự tạo từ lượt đọc thật)', '',
  `${clips.length} lượt đọc trong data/test (giọng máy giữ riêng + giọng người thật), mỗi lượt tạo ${variants.length} phiên bản, chạy đúng luồng của app.`,
  'Mọi file đều là phát âm đúng thanh mục tiêu, nên "Báo sai" là lỗi cần tránh.', '',
  `Trước: báo "sai" khi ≥ ${Math.round(BEFORE.mismatchMin * 9)}/9 phiếu, không xét tiếng ồn. Sau: báo "sai" khi ≥ ${Math.round(AFTER.mismatchMin * 9)}/9 phiếu, cần SNR ≥ ${AFTER.snrMinDb} dB.`, '',
  'Mỗi ô: trước → sau.', '', ...lines, '',
].join('\n'), 'utf8');
console.log(`\nĐã ghi ${path.relative(process.cwd(), out)}`);
