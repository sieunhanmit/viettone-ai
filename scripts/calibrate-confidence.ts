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
    const share = r.votes / K;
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
  [7 / 9, 7 / 9, false], // hiện tại: 0.7 → 7/9 cho cả hai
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
