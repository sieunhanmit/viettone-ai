/**
 * Đánh giá bộ mẫu F0 (kNN) mà ứng dụng đang dùng trên data test - KHÔNG dựng lại bộ mẫu.
 *
 * Chạy (từ thư mục Viettone-AI-main):
 *   npm run eval:f0-knn
 *   npx tsx scripts/evaluate-f0-knn.ts [--model public/models/f0-knn.json] [--test ../data/test] [--out reports]
 *
 * Mỗi file test đi qua đúng luồng của ứng dụng:
 *   VAD → YIN F0 → đặc trưng F0 → evaluateToneFromF0 (k mẫu giống nhất, bỏ phiếu)
 *   → F0ScoringService (điểm 0–100) → FeedbackAdvisor (kết luận hiển thị cho người học)
 * Nhãn đúng lấy từ tên thư mục ("Thanh ..."). Kết quả từng file ghi ra CSV.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadDir, wilson95, DatasetItem } from './lib/dataset';
import { F0KnnModel, KnnModelFile } from '../src/services/f0KnnClassifier';
import { evaluateToneFromF0 } from '../src/services/f0ToneEngine';
import { F0ScoringService } from '../src/services/f0Scoring';
import { FeedbackAdvisor } from '../src/services/feedbackAdvisor';
import { ReferenceAudioService } from '../src/services/referenceAudioService';
import { TONE_IDS, TONE_ID_TO_NAME } from '../src/services/f0Features';
import { VIETNAMESE_TONES } from '../src/data/tones';

const argv = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const MODEL_FILE = path.resolve(arg('model', 'public/models/f0-knn.json'));
const TEST_DIR = path.resolve(arg('test', '../data/test'));
const OUT_DIR = path.resolve(arg('out', 'reports'));

// Baseline Teachable Machine (VietToneAI_Baseline_TM.pptx, 4 mô hình đã chấm)
const TM_BASELINE: Record<string, string> = { tts: '19–31%', that: '8–21%' };
const SUBSET_LABELS: Record<string, string> = {
  tts: 'Giọng máy giữ riêng',
  that: 'Giọng người thật',
  moi: 'Chữ giữ riêng ngoài tập học (đã làm sạch)',
  moi_goc: 'Chữ giữ riêng ngoài tập học (giữ nguyên tiếng ồn)',
};
// --subsets moi,moi_goc để chấm bộ khác (mặc định: tts, that)
const SUBSETS: Record<string, string> = Object.fromEntries(
  arg('subsets', 'tts,that').split(',').map((s) => [s.trim(), SUBSET_LABELS[s.trim()] ?? s.trim()])
);

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const toneNames = TONE_IDS.map((id) => TONE_ID_TO_NAME[id]);
const short = (n: string) => n.replace('Thanh ', '');

// Node không có localStorage của trình duyệt: dùng kho rỗng, nên ReferenceAudioService trả về
// mẫu tham chiếu chuẩn (giống ứng dụng khi giáo viên chưa ghi mẫu riêng).
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});

const modelFile = JSON.parse(fs.readFileSync(MODEL_FILE, 'utf8')) as KnnModelFile;
const model = new F0KnnModel(modelFile);
const trainSpeakers = new Set(model.samples.map((s) => s.speaker));
console.log(`Bộ mẫu: ${path.relative(process.cwd(), MODEL_FILE)} - ${model.samples.length} mẫu từ ${model.source}, k=${model.k}, trọng số ${JSON.stringify(model.weights)}`);
console.log(`Data test: ${TEST_DIR}\n`);

interface Row {
  subset: string;
  file: string;
  speaker: string;
  word: string;
  truth: string;
  predicted: string;
  correct: boolean;
  votes: string;
  voteShare: number;
  confident: boolean;
  f0Score: number | null;
  badge: string;
  f0Reliable: boolean;
}

const rows: Row[] = [];
const summary: Record<string, unknown> = {};

for (const sub of Object.keys(SUBSETS)) {
  const dir = path.join(TEST_DIR, sub);
  if (!fs.existsSync(dir)) {
    console.log(`(bỏ qua ${sub}: không có thư mục ${dir})`);
    continue;
  }
  const items: DatasetItem[] = loadDir(dir);
  const leak = items.filter((x) => trainSpeakers.has(x.speaker));

  for (const x of items) {
    const truthName = TONE_ID_TO_NAME[x.tone];
    const targetTone = VIETNAMESE_TONES.find((t) => t.id === x.tone)!;
    // Giả lập người học đang luyện đúng thanh của file (thanh mục tiêu = nhãn thật)
    const res = evaluateToneFromF0(model, x.contour);
    const ref = ReferenceAudioService.getReferenceSample(x.tone);
    const score = F0ScoringService.calculateF0Similarity(x.contour, ref, model, x.tone);
    const assessment = FeedbackAdvisor.generateAssessment({
      targetTone,
      predictedToneName: res.topTone,
      probabilities: res.probabilities,
      userContour: x.contour,
      refSample: ref,
      f0ScoreResult: score,
      predictionExplanation: res.explanation,
      snrDb: x.snrDb,
    });
    rows.push({
      subset: sub,
      file: x.file,
      speaker: x.speaker,
      word: x.word,
      truth: truthName,
      predicted: res.topTone ?? '(không có F0)',
      correct: res.topTone === truthName,
      votes: res.classification
        ? toneNames.filter((n) => res.classification!.votes[n] > 0).map((n) => `${short(n)}:${res.classification!.votes[n]}`).join(' ')
        : '',
      voteShare: res.topScore,
      confident: res.isAiConfident,
      f0Score: score.score,
      badge: assessment.statusBadge.label,
      f0Reliable: x.contour.isReliable,
    });
  }

  const R = rows.filter((r) => r.subset === sub);
  const n = R.length;
  const ok = R.filter((r) => r.correct).length;
  const [lo, hi] = wilson95(ok, n);
  const conf = R.filter((r) => r.confident);
  const confOk = conf.filter((r) => r.correct).length;
  const noF0 = R.filter((r) => !r.f0Reliable).length;

  console.log(`=== ${SUBSETS[sub]} (${sub}): ${n} lượt, ${new Set(R.map((r) => r.speaker)).size} giọng, trùng giọng với train: ${leak.length}, không có F0: ${noF0}`);
  console.log(`Độ chính xác: ${ok}/${n} = ${pct(ok / n)}  (KTC 95%: ${pct(lo)}–${pct(hi)})  | baseline TM: ${TM_BASELINE[sub] ?? '—'} | đoán bừa: 16.7%`);
  console.log(`Lượt "AI chắc chắn": ${conf.length}/${n} (${pct(conf.length / n)}), trong đó đúng ${confOk}${conf.length ? ` = ${pct(confOk / conf.length)}` : ''}`);
  const notConf = R.filter((r) => !r.confident);
  if (notConf.length) {
    console.log(`Lượt không chắc chắn: ${notConf.length}, trong đó đúng ${notConf.filter((r) => r.correct).length} = ${pct(notConf.filter((r) => r.correct).length / notConf.length)}`);
  }

  // Độ chính xác theo thanh
  console.log('\nTheo thanh:');
  for (const t of toneNames) {
    const T = R.filter((r) => r.truth === t);
    if (!T.length) continue;
    const k = T.filter((r) => r.correct).length;
    console.log(`  ${t.padEnd(12)} ${String(k).padStart(2)}/${String(T.length).padEnd(2)} = ${pct(k / T.length).padStart(6)}`);
  }

  // Ma trận nhầm lẫn (hàng = thật, cột = đoán)
  const cols = [...toneNames, '(không có F0)'].filter((c) => c !== '(không có F0)' || noF0 > 0);
  console.log('\nMa trận nhầm lẫn (hàng: thanh thật, cột: thanh app đoán):');
  console.log('  ' + ''.padEnd(8) + cols.map((c) => short(c).slice(0, 6).padStart(7)).join(''));
  for (const t of toneNames) {
    const T = R.filter((r) => r.truth === t);
    if (!T.length) continue;
    console.log('  ' + short(t).padEnd(8) + cols.map((c) => String(T.filter((r) => r.predicted === c).length || '.').padStart(7)).join(''));
  }

  // Theo giọng
  console.log('\nTheo giọng:');
  for (const sp of [...new Set(R.map((r) => r.speaker))].sort()) {
    const S = R.filter((r) => r.speaker === sp);
    const k = S.filter((r) => r.correct).length;
    console.log(`  ${sp.padEnd(18)} ${k}/${S.length} = ${pct(k / S.length)}`);
  }

  // Kết luận app hiển thị khi người học đọc ĐÚNG thanh mục tiêu
  console.log('\nKết luận app hiển thị (người học luyện đúng thanh của file):');
  const badges = new Map<string, number>();
  for (const r of R) badges.set(r.badge, (badges.get(r.badge) ?? 0) + 1);
  for (const [b, c] of [...badges.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${b.padEnd(22)} ${c} (${pct(c / n)})`);

  const scores = R.map((r) => r.f0Score).filter((s): s is number => s !== null).sort((a, b) => a - b);
  if (scores.length) {
    const med = scores[Math.floor(scores.length / 2)];
    const okScores = R.filter((r) => r.correct && r.f0Score !== null).map((r) => r.f0Score!);
    const badScores = R.filter((r) => !r.correct && r.f0Score !== null).map((r) => r.f0Score!);
    const mean = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-');
    console.log(`Điểm F0 (so với thanh đúng): trung vị ${med}, TB khi đoán đúng ${mean(okScores)}, TB khi đoán sai ${mean(badScores)}`);
  }
  console.log('');

  summary[sub] = {
    total: n,
    correct: ok,
    accuracy: +(ok / n).toFixed(3),
    ci95: [+lo.toFixed(3), +hi.toFixed(3)],
    confident: conf.length,
    confidentCorrect: confOk,
    noF0,
    tmBaseline: TM_BASELINE[sub],
  };
}

// Ghi CSV từng lượt và tóm tắt JSON
fs.mkdirSync(OUT_DIR, { recursive: true });
const csvEsc = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const header = ['subset', 'file', 'speaker', 'word', 'truth', 'predicted', 'correct', 'votes', 'voteShare', 'confident', 'f0Score', 'badge'];
const csv = [header.join(','), ...rows.map((r) => header.map((h) => csvEsc((r as unknown as Record<string, unknown>)[h])).join(','))].join('\n');
const csvPath = path.join(OUT_DIR, 'f0-knn-test-results.csv');
fs.writeFileSync(csvPath, '﻿' + csv, 'utf8'); // BOM để Excel đọc đúng tiếng Việt
const jsonPath = path.join(OUT_DIR, 'f0-knn-test-summary.json');
fs.writeFileSync(
  jsonPath,
  JSON.stringify({ evaluatedAt: new Date().toISOString(), model: { source: model.source, k: model.k, weights: model.weights, samples: model.samples.length }, results: summary }, null, 2)
);
console.log(`Đã ghi ${path.relative(process.cwd(), csvPath)} (${rows.length} dòng) và ${path.relative(process.cwd(), jsonPath)}`);
