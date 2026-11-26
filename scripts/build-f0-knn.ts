/**
 * Dựng bộ mẫu F0 cho bộ phân loại kNN từ data train, kiểm chứng và ghi ra public/models/f0-knn.json.
 *
 * Chạy (từ thư mục Viettone-AI-main):
 *   npx tsx scripts/build-f0-knn.ts [--train ../data/train/round4] [--test ../data/test] [--out public/models/f0-knn.json]
 *
 * Các bước:
 *  1. Đọc mọi file .wav trong từng thư mục "Thanh ..." của tập train (bỏ _background_noise_).
 *  2. Xử lý y như ứng dụng: VadPreprocessor (cắt khoảng lặng, chuẩn hoá) → PitchEstimator (YIN) →
 *     extractRawToneFeatures. File nào không trích được F0 tin cậy sẽ bị bỏ khỏi bộ mẫu.
 *  3. Chọn k và trọng số đặc trưng bằng kiểm chứng chéo BỎ-MỘT-GIỌNG trên tập train
 *     (mỗi mẫu chỉ được so với mẫu của các giọng khác) - không dùng data test để chọn tham số.
 *     Mặc định (--select robust) điểm chọn là trung bình độ chính xác bỏ-một-giọng trên mẫu gốc và trên
 *     3 biến thể của mẫu bị giữ lại: đọc nhanh hơn (thời lượng ×0,7), đọc chậm hơn (×1,5) và không có ngắt
 *     tiếng. Mục đích: ưu tiên cấu hình không phụ thuộc vào thời lượng tuyệt đối hay dấu hiệu ngắt tiếng
 *     của riêng các giọng trong train. (--select plain: chỉ dùng mẫu gốc như phiên bản 1.)
 *  4. Chấm một lần trên data test (tts: giọng máy giữ riêng, that: giọng người thật) để báo cáo.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadDir, wilson95 } from './lib/dataset';
import { FeatureWeights, RawToneFeatures, TONE_ID_TO_NAME, FEATURE_VERSION } from '../src/services/f0Features';
import { F0KnnModel, KnnModelFile, KnnTrainSample } from '../src/services/f0KnnClassifier';
import { PRED_CONFIG } from '../src/config';

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
function arg(name: string, def: string): string {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const TRAIN_DIR = path.resolve(arg('train', '../data/train/round4'));
const TEST_DIR = path.resolve(arg('test', '../data/test'));
const OUT_FILE = path.resolve(arg('out', 'public/models/f0-knn.json'));
const SELECT = arg('select', 'robust') as 'robust' | 'plain';

function round(v: number, d = 4) {
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

// ---------------------------------------------------------------- main
console.log(`Train: ${TRAIN_DIR}`);
const t0 = Date.now();
const train = loadDir(TRAIN_DIR);
const usable = train.filter((x) => x.features);
console.log(`  ${train.length} file, dùng được ${usable.length}, bỏ ${train.length - usable.length} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
for (const x of train.filter((x) => !x.features)) console.log(`    bỏ: ${x.file} - ${x.reason}`);

const samples: KnnTrainSample[] = usable.map((x) => ({
  tone: x.tone,
  speaker: x.speaker,
  word: x.word,
  file: x.file,
  features: {
    contour: x.features!.contour.map((v) => round(v)),
    logDuration: round(x.features!.logDuration),
    gapRatio: round(x.features!.gapRatio),
    dynamics: x.features!.dynamics.map((v) => round(v)),
    voicedSpanMs: Math.round(x.features!.voicedSpanMs),
  },
}));
const speakers = [...new Set(samples.map((s) => s.speaker))];
console.log(`  ${speakers.length} giọng`);

// Biến thể của mẫu bị giữ lại khi kiểm chứng (chỉ dùng cho --select robust)
const VARIANTS: { name: string; apply: (f: RawToneFeatures) => RawToneFeatures }[] = [
  { name: 'gốc', apply: (f) => f },
  { name: 'nhanh ×0,7', apply: (f) => ({ ...f, logDuration: f.logDuration + Math.log(0.7) }) },
  { name: 'chậm ×1,5', apply: (f) => ({ ...f, logDuration: f.logDuration + Math.log(1.5) }) },
  { name: 'không ngắt tiếng', apply: (f) => ({ ...f, gapRatio: 0 }) },
];

// Kiểm chứng chéo bỏ-một-giọng: độ chính xác trên từng biến thể
function losoAccuracies(weights: FeatureWeights, k: number): number[] {
  const model = new F0KnnModel({ k, weights, samples, source: '' });
  const ok = VARIANTS.map(() => 0);
  for (const s of samples) {
    VARIANTS.forEach((v, i) => {
      if (model.classify(v.apply(s.features), s.speaker).toneId === s.tone) ok[i]++;
    });
  }
  return ok.map((x) => x / samples.length);
}

interface GridRow { k: number; weights: FeatureWeights; plain: number; robust: number; byVariant: number[] }
const grid: GridRow[] = [];
const tg = Date.now();
for (const k of [3, 5, 7, 9]) {
  for (const duration of [0, 0.5, 1, 2]) {
    for (const gap of [0, 1, 2, 4, 8]) {
      for (const dynamics of [0, 0.5, 1, 2, 4]) {
        const weights = { shape: 1, duration, gap, dynamics };
        const byVariant = losoAccuracies(weights, k);
        grid.push({ k, weights, plain: byVariant[0], robust: byVariant.reduce((a, b) => a + b, 0) / byVariant.length, byVariant });
      }
    }
  }
}
const key = (g: GridRow) => (SELECT === 'robust' ? g.robust : g.plain);
grid.sort((a, b) => key(b) - key(a) || Math.abs(a.k - 7) - Math.abs(b.k - 7));
const w2s = (w: FeatureWeights) => `shape=${w.shape} duration=${w.duration} gap=${w.gap} dynamics=${w.dynamics}`;
const p1 = (x: number) => `${(x * 100).toFixed(1)}%`;
console.log(`\nKiểm chứng bỏ-một-giọng trên train, ${grid.length} cấu hình (${((Date.now() - tg) / 1000).toFixed(0)} s), chọn theo: ${SELECT}`);
console.log(`  cột: ${VARIANTS.map((v) => v.name).join(' | ')}`);
for (const g of grid.slice(0, 5)) {
  console.log(`  k=${g.k} ${w2s(g.weights)} -> robust ${p1(g.robust)} | ${g.byVariant.map(p1).join(' | ')}`);
}
const bestPlain = [...grid].sort((a, b) => b.plain - a.plain)[0];
console.log(`  (tốt nhất theo mẫu gốc: k=${bestPlain.k} ${w2s(bestPlain.weights)} -> ${p1(bestPlain.plain)}, robust ${p1(bestPlain.robust)})`);
const best = grid[0];

// Chấm trên data test (một lần, với cấu hình đã chọn)
const model = new F0KnnModel({ k: best.k, weights: best.weights, samples, source: '' });
const testReport: Record<string, unknown> = {};
for (const sub of ['tts', 'that']) {
  const dir = path.join(TEST_DIR, sub);
  if (!fs.existsSync(dir)) continue;
  const items = loadDir(dir);
  const leak = items.filter((x) => speakers.includes(x.speaker)).length;
  let ok = 0, noF0 = 0, confident = 0, confidentOk = 0;
  const confusion: Record<string, Record<string, number>> = {};
  for (const x of items) {
    const truth = TONE_ID_TO_NAME[x.tone];
    confusion[truth] ??= {};
    if (!x.features) {
      noF0++;
      confusion[truth]['(không có F0)'] = (confusion[truth]['(không có F0)'] ?? 0) + 1;
      continue;
    }
    const r = model.classify(x.features);
    if (r.toneId === x.tone) ok++;
    // Cùng tiêu chí "AI chắc chắn" như ứng dụng (f0ToneEngine.ts)
    if (r.voteShare >= PRED_CONFIG.AI_CONFIDENT_TOP1_MIN && r.voteMargin >= PRED_CONFIG.AI_CONFIDENT_MARGIN_MIN) {
      confident++;
      if (r.toneId === x.tone) confidentOk++;
    }
    confusion[truth][r.toneName] = (confusion[truth][r.toneName] ?? 0) + 1;
  }
  const acc = ok / items.length;
  // khoảng tin cậy Wilson 95%
  const n = items.length;
  const [lo, hi] = wilson95(ok, n);
  console.log(`\nTest ${sub}: ${ok}/${n} đúng = ${(acc * 100).toFixed(1)}% (KTC 95%: ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%), không có F0: ${noF0}, trùng giọng với train: ${leak}`);
  console.log(`  lượt "AI chắc chắn": ${confident}/${n}, trong đó đúng ${confidentOk}${confident ? ` (${((confidentOk / confident) * 100).toFixed(0)}%)` : ''}`);
  for (const [truth, row] of Object.entries(confusion)) {
    console.log(`  ${truth.padEnd(12)} -> ${Object.entries(row).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
  }
  testReport[sub] = {
    correct: ok,
    total: n,
    accuracy: round(acc, 3),
    ci95: [round(lo, 3), round(hi, 3)],
    noF0,
    confident,
    confidentCorrect: confidentOk,
    confusion,
  };
}

const out: KnnModelFile = {
  version: 1,
  featureVersion: FEATURE_VERSION,
  createdAt: new Date().toISOString(),
  source: path.relative(path.resolve('..'), TRAIN_DIR).replace(/\\/g, '/'),
  k: best.k,
  weights: best.weights,
  validation: {
    method:
      SELECT === 'robust'
        ? 'leave-one-speaker-out trên train (trung bình mẫu gốc + 3 biến thể: thời lượng ×0,7, ×1,5, không ngắt tiếng) để chọn k và trọng số; test chỉ chấm một lần'
        : 'leave-one-speaker-out trên train để chọn k và trọng số; test chỉ chấm một lần',
    trainFiles: train.length,
    usableSamples: samples.length,
    speakers: speakers.length,
    losoAccuracy: round(best.plain, 3),
    losoRobustAccuracy: round(best.robust, 3),
    test: testReport,
  },
  samples,
};
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(out));
console.log(`\nĐã ghi ${OUT_FILE} (${(fs.statSync(OUT_FILE).size / 1024).toFixed(0)} KB, ${samples.length} mẫu, k=${best.k})`);
