/**
 * VietTone AI - Trích đặc trưng đường cao độ F0 cho bộ phân loại k láng giềng gần nhất (kNN).
 *
 * Module này được dùng chung bởi:
 *  - script dựng bộ mẫu từ data train (scripts/build-f0-knn.ts, chạy bằng Node), và
 *  - ứng dụng trên trình duyệt khi chấm một lượt đọc,
 * nên hai phía luôn tính đặc trưng giống hệt nhau.
 *
 * Làm sạch đường F0 trước khi tính đặc trưng (phiên bản 2):
 *  - đổi sang bán âm so với trung vị; điểm lệch quá xa được "gập" về đúng quãng tám (lỗi nhảy quãng tám
 *    của YIN), điểm vẫn vô lý sau khi gập thì bỏ;
 *  - làm mượt bằng lọc trung vị 5 điểm;
 *  - bỏ EDGE_TRIM ở mỗi mép âm tiết, nơi cao độ thường bị trích sai (phụ âm đầu, tắt tiếng cuối).
 *
 * Vector đặc trưng gồm 4 nhóm, mỗi nhóm có trọng số riêng (FeatureWeights):
 *  1. shape     - CONTOUR_POINTS giá trị bán âm (so với trung vị) lấy mẫu đều theo thời gian.
 *  2. duration  - log(thời lượng phần có tiếng / 300 ms).
 *  3. gap       - tỉ lệ khung mất tiếng KÉO DÀI (≥ 2 khung liền) ở giữa âm tiết: dấu hiệu ngắt thanh quản.
 *  4. dynamics  - độ dốc nửa đầu, độ dốc nửa sau, độ ngóc lên cuối so với điểm thấp nhất, vị trí điểm thấp nhất:
 *                 giúp tách nhóm đi xuống (huyền / hỏi / nặng) và sắc / ngã.
 */

import { F0ContourData, ToneId } from '../types';

export const FEATURE_VERSION = 2;
export const CONTOUR_POINTS = 20;
/** Tỉ lệ thời lượng bỏ ở mỗi mép âm tiết */
export const EDGE_TRIM = 0.1;

export interface FeatureWeights {
  shape: number;
  duration: number;
  gap: number;
  dynamics: number;
}

/** Chỉ dùng khi file bộ mẫu không ghi trọng số; ứng dụng luôn dùng trọng số lưu trong file */
export const DEFAULT_FEATURE_WEIGHTS: FeatureWeights = { shape: 1, duration: 1, gap: 1, dynamics: 1 };

/** Đặc trưng thô (chưa nhân trọng số) của một lượt đọc */
export interface RawToneFeatures {
  /** CONTOUR_POINTS giá trị bán âm so với trung vị */
  contour: number[];
  /** log(thời lượng phần có tiếng / 300 ms) */
  logDuration: number;
  /** Tỉ lệ khung mất tiếng kéo dài (≥ 2 khung liền) giữa khung có tiếng đầu tiên và cuối cùng (0..1) */
  gapRatio: number;
  /** [độ dốc nửa đầu, độ dốc nửa sau, độ ngóc lên cuối, vị trí điểm thấp nhất] (bán âm; vị trí 0..1) */
  dynamics: number[];
  /** Thời lượng phần có tiếng (ms), chỉ để hiển thị / gỡ lỗi */
  voicedSpanMs: number;
}

export const TONE_ID_TO_NAME: Record<ToneId, string> = {
  ngang: 'Thanh ngang',
  sac: 'Thanh sắc',
  huyen: 'Thanh huyền',
  hoi: 'Thanh hỏi',
  nga: 'Thanh ngã',
  nang: 'Thanh nặng',
};

export const TONE_IDS: ToneId[] = ['ngang', 'sac', 'huyen', 'hoi', 'nga', 'nang'];

const MIN_VOICED_POINTS = 5;
/** Lệch quá ngưỡng này (bán âm) so với trung vị thì coi là nhảy quãng tám và gập lại */
const OCTAVE_FOLD_ST = 8;
/** Sau khi gập vẫn lệch quá ngưỡng này thì bỏ điểm */
const MAX_DEVIATION_ST = 9;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Lọc trung vị cửa sổ 5 điểm (giữ nguyên độ dài) */
function median5(v: number[]): number[] {
  return v.map((_, i) => median(v.slice(Math.max(0, i - 2), Math.min(v.length, i + 3))));
}

/**
 * Trích đặc trưng thô từ đường F0. Trả về null nếu đường F0 không đủ tin cậy.
 */
export function extractRawToneFeatures(contour: F0ContourData | null): RawToneFeatures | null {
  if (!contour || !contour.isReliable) return null;

  const pts = contour.points;
  const isV = (i: number) => pts[i].isVoiced && pts[i].pitchHz > 0;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < pts.length; i++) {
    if (isV(i)) {
      if (firstIdx < 0) firstIdx = i;
      lastIdx = i;
    }
  }
  if (firstIdx < 0 || lastIdx <= firstIdx) return null;

  // Tỉ lệ mất tiếng kéo dài: chỉ đếm các đoạn mất tiếng từ 2 khung liền trở lên
  const spanLen = lastIdx - firstIdx + 1;
  let gapFrames = 0;
  let run = 0;
  for (let i = firstIdx; i <= lastIdx + 1; i++) {
    if (i <= lastIdx && !isV(i)) {
      run++;
    } else {
      if (run >= 2) gapFrames += run;
      run = 0;
    }
  }
  const gapRatio = gapFrames / spanLen;

  // 1. Bán âm so với trung vị + gập quãng tám + bỏ điểm vô lý
  let voiced = pts.slice(firstIdx, lastIdx + 1).filter((p) => p.isVoiced && p.pitchHz > 0);
  if (voiced.length < MIN_VOICED_POINTS) return null;
  const med0 = median(voiced.map((p) => p.pitchHz));
  let times: number[] = [];
  let semis: number[] = [];
  for (const p of voiced) {
    let s = 12 * Math.log2(p.pitchHz / med0);
    if (Math.abs(s) > OCTAVE_FOLD_ST) s -= 12 * Math.round(s / 12);
    if (Math.abs(s) > MAX_DEVIATION_ST) continue;
    times.push(p.timeMs);
    semis.push(s);
  }
  if (semis.length < MIN_VOICED_POINTS) return null;

  // Thời lượng tính trên toàn bộ phần có tiếng (trước khi bỏ mép)
  const voicedSpanMs = Math.max(1, times[times.length - 1] - times[0]);

  // 2. Làm mượt
  semis = median5(semis);

  // 3. Bỏ mép âm tiết (giữ lại ít nhất MIN_VOICED_POINTS điểm)
  const tStart = times[0] + EDGE_TRIM * voicedSpanMs;
  const tEnd = times[times.length - 1] - EDGE_TRIM * voicedSpanMs;
  const keep = times.map((t) => t >= tStart && t <= tEnd);
  if (keep.filter(Boolean).length >= MIN_VOICED_POINTS) {
    times = times.filter((_, i) => keep[i]);
    semis = semis.filter((_, i) => keep[i]);
  }

  // Căn lại theo trung vị sau khi làm sạch
  const med = median(semis);
  semis = semis.map((s) => s - med);

  // 4. Lấy mẫu lại theo thời gian (nội suy tuyến tính, bỏ qua khoảng mất tiếng)
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const out: number[] = [];
  let j = 0;
  for (let i = 0; i < CONTOUR_POINTS; i++) {
    const t = t0 + ((t1 - t0) * i) / (CONTOUR_POINTS - 1);
    while (j < times.length - 2 && times[j + 1] < t) j++;
    const ta = times[j];
    const tb = times[j + 1] ?? ta;
    const frac = tb > ta ? Math.min(1, Math.max(0, (t - ta) / (tb - ta))) : 0;
    out.push(semis[j] * (1 - frac) + (semis[j + 1] ?? semis[j]) * frac);
  }

  // 5. Đặc trưng động học từ đường đã lấy mẫu lại
  const mid = Math.floor(CONTOUR_POINTS / 2);
  const minVal = Math.min(...out);
  const minPos = out.indexOf(minVal) / (CONTOUR_POINTS - 1);
  const dynamics = [
    out[mid] - out[0], // độ dốc nửa đầu
    out[CONTOUR_POINTS - 1] - out[mid], // độ dốc nửa sau
    out[CONTOUR_POINTS - 1] - minVal, // độ ngóc lên cuối so với điểm thấp nhất
    minPos * 4, // vị trí điểm thấp nhất (nhân 4 để cùng cỡ bán âm)
  ];

  return {
    contour: out,
    logDuration: Math.log(voicedSpanMs / 300),
    gapRatio,
    dynamics,
    voicedSpanMs,
  };
}

/** Ghép đặc trưng thô thành vector đã nhân trọng số */
export function toWeightedVector(f: RawToneFeatures, w: FeatureWeights = DEFAULT_FEATURE_WEIGHTS): number[] {
  // Chia cho căn số phần tử để đóng góp của mỗi nhóm không phụ thuộc số phần tử
  const shapeScale = w.shape / Math.sqrt(CONTOUR_POINTS);
  const dyn = f.dynamics ?? [];
  const dynScale = dyn.length ? (w.dynamics ?? 0) / Math.sqrt(dyn.length) : 0;
  return [
    ...f.contour.map((v) => v * shapeScale),
    f.logDuration * w.duration,
    f.gapRatio * w.gap,
    ...dyn.map((v) => v * dynScale),
  ];
}

export function euclidean(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}
