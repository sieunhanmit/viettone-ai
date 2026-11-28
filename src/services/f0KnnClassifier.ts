/**
 * VietTone AI - Bộ phân loại thanh điệu bằng k láng giềng gần nhất (kNN) trên đường cao độ F0.
 *
 * Cách hoạt động:
 *  1. Bộ mẫu được dựng sẵn từ data train (scripts/build-f0-knn.ts) và lưu ở public/models/f0-knn.json:
 *     mỗi mẫu gồm nhãn thanh, tên giọng, từ và đặc trưng F0 thô (xem f0Features.ts).
 *  2. Khi chấm một lượt đọc, đặc trưng F0 của người học được so với TỪNG mẫu trong bộ mẫu
 *     (khoảng cách Euclid trên vector đặc trưng đã nhân trọng số).
 *  3. Lấy k mẫu giống nhất (khoảng cách nhỏ nhất). Thanh xuất hiện nhiều nhất trong k mẫu đó là kết quả.
 *     Nếu hoà phiếu, chọn thanh có tổng khoảng cách nhỏ hơn.
 *  4. Tỉ lệ phiếu của mỗi thanh (số mẫu / k) được dùng làm "xác suất" hiển thị và để đánh giá độ chắc chắn.
 */

import { ToneId } from '../types';
import {
  RawToneFeatures,
  FeatureWeights,
  TONE_IDS,
  TONE_ID_TO_NAME,
  FEATURE_VERSION,
  toWeightedVector,
  euclidean,
} from './f0Features';
import { PRED_CONFIG } from '../config';

/** Giọng máy (VieNeu-TTS) đặt tên theo vùng: "Bac-…", "Trung-…", "Nam-…"; còn lại là giọng người thật */
export function isRealVoiceSpeaker(speaker: string): boolean {
  return !/^(Bac|Trung|Nam)-/.test(speaker);
}

export interface KnnTrainSample {
  tone: ToneId;
  speaker: string;
  word: string;
  file: string;
  features: RawToneFeatures;
}

export interface KnnModelFile {
  version: 1;
  /** Phiên bản cách tính đặc trưng (FEATURE_VERSION trong f0Features.ts) lúc dựng bộ mẫu */
  featureVersion?: number;
  createdAt: string;
  source: string;
  k: number;
  weights: FeatureWeights;
  /** Kết quả kiểm chứng ghi lại lúc dựng bộ mẫu (để hiển thị / tra cứu) */
  validation?: Record<string, unknown>;
  samples: KnnTrainSample[];
}

export interface KnnNeighbor {
  tone: ToneId;
  toneName: string;
  speaker: string;
  word: string;
  distance: number;
}

export interface KnnClassification {
  toneId: ToneId;
  toneName: string;
  /** Số mẫu của từng thanh trong k mẫu gần nhất (theo tên thanh, ví dụ 'Thanh sắc') */
  votes: Record<string, number>;
  /** Phiếu có trọng số (giọng người thật tính REAL_VOICE_VOTE_WEIGHT phiếu) - dùng để quyết định */
  weightedVotes: Record<string, number>;
  /** Tỉ lệ phiếu của từng thanh (tổng = 1) */
  probabilities: Record<string, number>;
  /** Tỉ lệ phiếu của thanh thắng */
  voteShare: number;
  /** Chênh lệch tỉ lệ phiếu giữa thanh thắng và thanh đứng thứ hai */
  voteMargin: number;
  k: number;
  neighbors: KnnNeighbor[];
}

export class F0KnnModel {
  readonly k: number;
  readonly weights: FeatureWeights;
  readonly samples: KnnTrainSample[];
  readonly source: string;
  readonly createdAt?: string;
  readonly validation?: Record<string, unknown>;
  private readonly vectors: number[][];

  constructor(file: Pick<KnnModelFile, 'k' | 'weights' | 'samples' | 'source'> & Partial<KnnModelFile>) {
    this.k = file.k;
    this.weights = file.weights;
    this.samples = file.samples;
    this.source = file.source;
    this.createdAt = file.createdAt;
    this.validation = file.validation;
    this.vectors = file.samples.map((s) => toWeightedVector(s.features, file.weights));
  }

  /** Số mẫu của từng thanh trong bộ mẫu */
  countByTone(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const id of TONE_IDS) out[TONE_ID_TO_NAME[id]] = 0;
    for (const s of this.samples) out[TONE_ID_TO_NAME[s.tone]]++;
    return out;
  }

  /**
   * Phân loại một lượt đọc.
   * @param excludeSpeaker bỏ qua mẫu của giọng này (dùng khi kiểm chứng bỏ-một-giọng)
   */
  classify(features: RawToneFeatures, excludeSpeaker?: string, kOverride?: number): KnnClassification {
    const k = kOverride ?? this.k;
    const q = toWeightedVector(features, this.weights);

    const scored: { idx: number; d: number }[] = [];
    for (let i = 0; i < this.samples.length; i++) {
      if (excludeSpeaker && this.samples[i].speaker === excludeSpeaker) continue;
      scored.push({ idx: i, d: euclidean(q, this.vectors[i]) });
    }
    scored.sort((a, b) => a.d - b.d);
    const nearest = scored.slice(0, k);

    const votes: Record<string, number> = {};
    const weightedVotes: Record<string, number> = {};
    const distSum: Record<string, number> = {};
    for (const id of TONE_IDS) {
      votes[TONE_ID_TO_NAME[id]] = 0;
      weightedVotes[TONE_ID_TO_NAME[id]] = 0;
      distSum[TONE_ID_TO_NAME[id]] = 0;
    }
    const realW = PRED_CONFIG.REAL_VOICE_VOTE_WEIGHT ?? 1;
    let totalWeight = 0;
    for (const n of nearest) {
      const name = TONE_ID_TO_NAME[this.samples[n.idx].tone];
      const w = isRealVoiceSpeaker(this.samples[n.idx].speaker) ? realW : 1;
      votes[name]++;
      weightedVotes[name] += w;
      totalWeight += w;
      distSum[name] += n.d;
    }

    const ranked = Object.keys(votes).sort(
      (a, b) => weightedVotes[b] - weightedVotes[a] || distSum[a] - distSum[b]
    );
    const winnerName = ranked[0];
    const winnerId = TONE_IDS.find((id) => TONE_ID_TO_NAME[id] === winnerName) as ToneId;
    const total = totalWeight || 1;
    const probabilities: Record<string, number> = {};
    for (const name of Object.keys(votes)) probabilities[name] = weightedVotes[name] / total;

    return {
      toneId: winnerId,
      toneName: winnerName,
      votes,
      weightedVotes,
      probabilities,
      voteShare: weightedVotes[winnerName] / total,
      voteMargin: (weightedVotes[winnerName] - weightedVotes[ranked[1]]) / total,
      k: nearest.length,
      neighbors: nearest.map((n) => ({
        tone: this.samples[n.idx].tone,
        toneName: TONE_ID_TO_NAME[this.samples[n.idx].tone],
        speaker: this.samples[n.idx].speaker,
        word: this.samples[n.idx].word,
        distance: Math.round(n.d * 1000) / 1000,
      })),
    };
  }

  /**
   * Khoảng cách trung bình tới m mẫu gần nhất (của một thanh, hoặc của mọi thanh khi tone = null).
   * Dùng cho điểm tương đồng 0–100.
   */
  meanDistanceToNearest(features: RawToneFeatures, tone: ToneId | null, m = 3): number | null {
    const q = toWeightedVector(features, this.weights);
    const ds: number[] = [];
    for (let i = 0; i < this.samples.length; i++) {
      if (tone === null || this.samples[i].tone === tone) ds.push(euclidean(q, this.vectors[i]));
    }
    if (ds.length === 0) return null;
    ds.sort((a, b) => a - b);
    const top = ds.slice(0, m);
    return top.reduce((a, b) => a + b, 0) / top.length;
  }
}

let cachedModel: Promise<F0KnnModel> | null = null;

/** Tải bộ mẫu kNN (một lần, dùng chung trong ứng dụng) */
export function loadF0KnnModel(url: string): Promise<F0KnnModel> {
  if (!cachedModel) {
    cachedModel = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Không tải được bộ mẫu F0 (HTTP ${res.status})`);
        return res.json() as Promise<KnnModelFile>;
      })
      .then((file) => {
        if (file.version !== 1 || !Array.isArray(file.samples) || file.samples.length === 0) {
          throw new Error('File bộ mẫu F0 không hợp lệ');
        }
        if ((file.featureVersion ?? 1) !== FEATURE_VERSION) {
          throw new Error(
            `Bộ mẫu F0 được dựng với cách tính đặc trưng cũ (v${file.featureVersion ?? 1}, cần v${FEATURE_VERSION}) - hãy chạy npm run build:f0-knn`
          );
        }
        return new F0KnnModel(file);
      })
      .catch((err) => {
        cachedModel = null; // cho phép thử lại
        throw err;
      });
  }
  return cachedModel;
}
