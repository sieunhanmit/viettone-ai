/**
 * Bảng hiệu chỉnh độ tin cậy: số phiếu của thanh dẫn đầu → tỉ lệ đúng.
 *
 * Dữ liệu chọn ngưỡng: kiểm chứng bỏ-một-giọng trên chính bộ mẫu (data train round 4):
 * mỗi mẫu được chấm khi đã giấu toàn bộ mẫu cùng giọng. Mọi mẫu đều là "đọc đúng thanh",
 * nên khi app chắc chắn mà đoán khác thanh => đó là một lần BÁO SAI một phát âm đúng.
 * Bộ kiểm tra riêng (data/test) KHÔNG dùng để chọn ngưỡng, chỉ để báo kết quả cuối.
 *
 * Chạy: npx tsx scripts/calibrate-confidence.ts [--model public/models/f0-knn.json]
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { F0KnnModel, KnnModelFile } from '../src/services/f0KnnClassifier';
import { TONE_ID_TO_NAME } from '../src/services/f0Features';
import { PRED_CONFIG } from '../src/config';

const argv = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const MODEL_FILE = path.resolve(arg('model', 'public/models/f0-knn.json'));
const file = JSON.parse(fs.readFileSync(MODEL_FILE, 'utf8')) as KnnModelFile;
const model = new F0KnnModel(file);
const K = model.k;
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : '—');

interface R {
  truth: string;
  pred: string;
  votes: number;
  share: number;
  margin: number;
  stable: boolean;
}
const rows: R[] = model.samples.map((s) => {
  const c = model.classify(s.features, s.speaker);
  const c7 = model.classify(s.features, s.speaker, 7);
  const c11 = model.classify(s.features, s.speaker, 11);
  return {
    truth: TONE_ID_TO_NAME[s.tone],
    pred: c.toneName,
    votes: c.votes[c.toneName],
    share: c.voteShare,
    margin: c.voteMargin,
    stable: c7.toneName === c.toneName && c11.toneName === c.toneName,
  };
});
const N = rows.length;
console.log(`Kiểm chứng bỏ-một-giọng: ${N} mẫu, ${new Set(model.samples.map((s) => s.speaker)).size} giọng, k=${K}\n`);

console.log('1) Theo số phiếu của thanh dẫn đầu (tất cả lượt)');
console.log('   Phiếu | Số lượt | Đoán đúng | Tỉ lệ đúng | Ổn định 7/9/11 | Đúng khi ổn định');
for (let v = K; v >= 1; v--) {
  const R = rows.filter((r) => r.votes === v);
  if (!R.length) continue;
  const S = R.filter((r) => r.stable);
  console.log(
    `   ${String(v).padStart(2)}/${K}  | ${String(R.length).padStart(7)} | ${String(R.filter((r) => r.pred === r.truth).length).padStart(9)} | ${pct(R.filter((r) => r.pred === r.truth).length, R.length).padStart(10)} | ${String(S.length).padStart(14)} | ${pct(S.filter((r) => r.pred === r.truth).length, S.length).padStart(5)}`
  );
}

// Mô phỏng: người học luyện đúng thanh của mẫu (thanh mục tiêu = nhãn thật)
function simulate(matchMin: number, mismatchMin: number, needStable: boolean, marginMin = 0.25) {
  let saidCorrect = 0, saidCorrectRight = 0, falseCorrection = 0, unsure = 0;
  for (const r of rows) {
    const share = r.share;
    const base = r.margin >= marginMin && (!needStable || r.stable);
    if (r.pred === r.truth && base && share >= matchMin) {
      saidCorrect++;
      saidCorrectRight++;
    } else if (r.pred !== r.truth && base && share >= mismatchMin) {
      falseCorrection++; // app khẳng định "nghe giống thanh khác" với một phát âm đúng
    } else unsure++;
  }
  return { saidCorrect, saidCorrectRight, falseCorrection, unsure };
}

console.log('\n2) Mô phỏng các bộ ngưỡng (người học đọc đúng thanh mục tiêu)');
console.log('   Ngưỡng "đúng" | Ngưỡng "sai" | Ổn định | Khen đúng | Báo sai phát âm đúng | Chưa chắc');
const configs: [number, number, boolean][] = [
  [7 / 9, 7 / 9, false], // ban đầu: 7/9 cho cả hai
  [7 / 9, 7 / 9, true],
  [7 / 9, 8 / 9, true],
  [7 / 9, 9 / 9, true],
  [6 / 9, 9 / 9, true],
  [8 / 9, 9 / 9, true],
];
for (const [m, mm, st] of configs) {
  const s = simulate(m - 1e-9, mm - 1e-9, st);
  console.log(
    `   ≥ ${Math.round(m * K)}/${K}          | ≥ ${Math.round(mm * K)}/${K}        | ${st ? 'có  ' : 'không'}   | ${String(s.saidCorrect).padStart(4)} (${pct(s.saidCorrect, N)}) | ${String(s.falseCorrection).padStart(5)} (${pct(s.falseCorrection, N)})        | ${String(s.unsure).padStart(4)} (${pct(s.unsure, N)})`
  );
}

// ------------------------------------------------------------------ gộp 2 lần đọc
// Mô phỏng người học đọc lại sau khi Bé Lạc chưa chắc: ghép 2 mẫu cùng giọng, cùng thanh, khác chữ
// (gần với 2 lần đọc thật), cộng phiếu 2 lần (18 phiếu).
const cls = model.samples.map((s) => ({ s, c: model.classify(s.features, s.speaker) }));
const pairs: { truth: string; votes: Record<string, number>; wv: Record<string, number> }[] = [];
for (let i = 0; i < cls.length; i++)
  for (let j = i + 1; j < cls.length; j++) {
    const a = cls[i], b = cls[j];
    if (a.s.speaker !== b.s.speaker || a.s.tone !== b.s.tone || a.s.word === b.s.word) continue;
    const votes: Record<string, number> = {};
    for (const n of Object.keys(a.c.votes)) votes[n] = a.c.votes[n] + b.c.votes[n];
    const wv: Record<string, number> = {};
    for (const n of Object.keys(a.c.weightedVotes)) wv[n] = a.c.weightedVotes[n] + b.c.weightedVotes[n];
    pairs.push({ truth: TONE_ID_TO_NAME[a.s.tone], votes, wv });
  }
console.log(`\n3) Gộp 2 lần đọc (${pairs.length} cặp cùng giọng, cùng thanh, khác chữ)`);
console.log('   Phiếu gộp | Số cặp | Tỉ lệ đúng');
const byV: Record<number, [number, number]> = {};
for (const p of pairs) {
  const top = Object.entries(p.votes).sort((x, y) => y[1] - x[1])[0];
  byV[top[1]] ??= [0, 0];
  byV[top[1]][0]++;
  if (top[0] === p.truth) byV[top[1]][1]++;
}
for (let v = 2 * K; v >= 6; v--) if (byV[v]) console.log(`   ${String(v).padStart(2)}/${2 * K}     | ${String(byV[v][0]).padStart(6)} | ${pct(byV[v][1], byV[v][0]).padStart(5)}`);
{
  let praise = 0, praiseRight = 0, wrong = 0;
  for (const p of pairs) {
    const tw = Object.values(p.wv).reduce((a, b) => a + b, 0);
    const top = Object.entries(p.wv).sort((x, y) => y[1] - x[1])[0];
    const sh = top[1] / tw;
    if (top[0] === p.truth && sh >= PRED_CONFIG.POOL_MATCH_MIN_VOTES / 18 - 1e-9) { praise++; praiseRight++; }
    else if (top[0] !== p.truth && sh >= PRED_CONFIG.POOL_MISMATCH_MIN_VOTES / 18 - 1e-9) wrong++;
  }
  const precisionAt = (min: number) => {
    let n = 0, ok = 0;
    for (const p of pairs) {
      const top = Object.entries(p.votes).sort((x, y) => y[1] - x[1])[0];
      if (top[1] >= min) { n++; if (top[0] === p.truth) ok++; }
    }
    return pct(ok, n);
  };
  console.log(`   Ngưỡng đang dùng: khen ≥ ${PRED_CONFIG.POOL_MATCH_MIN_VOTES}/18 (khi đạt ngưỡng, thanh đoán đúng ${precisionAt(PRED_CONFIG.POOL_MATCH_MIN_VOTES)}),`);
  console.log(`   báo "nghe giống thanh khác" ≥ ${PRED_CONFIG.POOL_MISMATCH_MIN_VOTES}/18 (thanh đoán đúng ${precisionAt(PRED_CONFIG.POOL_MISMATCH_MIN_VOTES)}).`);
  console.log(`   Kết quả: khen ${praise} (${pct(praise, pairs.length)}), báo sai phát âm đúng ${wrong} (${pct(wrong, pairs.length)}), chưa chắc ${pairs.length - praise - wrong} (${pct(pairs.length - praise - wrong, pairs.length)}).`);
}
