/**
 * VietTone AI - Bộ quyết định thanh điệu chỉ dựa trên đường cao độ F0.
 *
 * Đường F0 của lượt đọc → đặc trưng F0 (f0Features.ts) → so với từng mẫu trong data train
 * → k mẫu giống nhất → thanh xuất hiện nhiều nhất là kết quả (f0KnnClassifier.ts).
 *
 * Độ chắc chắn: tỉ lệ phiếu của thanh thắng ≥ AI_CONFIDENT_TOP1_MIN và hơn thanh thứ hai
 * ít nhất AI_CONFIDENT_MARGIN_MIN (cấu hình trong config.ts).
 */

import { F0ContourData } from '../types';
import { PRED_CONFIG } from '../config';
import { extractRawToneFeatures, RawToneFeatures, TONE_IDS, TONE_ID_TO_NAME } from './f0Features';
import { F0KnnModel, KnnClassification, isRealVoiceSpeaker } from './f0KnnClassifier';

export interface F0ToneDecision {
  /** Thanh đoán được, null nếu không trích được F0 tin cậy */
  topTone: string | null;
  /** Tỉ lệ phiếu của thanh đoán được (0..1) */
  topScore: number;
  /** Tỉ lệ phiếu của cả 6 thanh */
  probabilities: Record<string, number>;
  voteMargin: number;
  isAiConfident: boolean;
  features: RawToneFeatures | null;
  classification: KnnClassification | null;
  explanation: string;
}

export function emptyToneProbabilities(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of TONE_IDS) out[TONE_ID_TO_NAME[id]] = 0;
  return out;
}

export function evaluateToneFromF0(model: F0KnnModel | null, contour: F0ContourData | null): F0ToneDecision {
  const features = extractRawToneFeatures(contour);

  if (!model || !features) {
    return {
      topTone: null,
      topScore: 0,
      probabilities: emptyToneProbabilities(),
      voteMargin: 0,
      isAiConfident: false,
      features,
      classification: null,
      explanation: !model
        ? 'Bộ mẫu F0 chưa được tải nên chưa thể so sánh.'
        : contour?.unreliableReason || 'Chưa trích được đường cao độ F0 đủ tin cậy để so sánh.',
    };
  }

  const c = model.classify(features);
  const winnerVotes = c.votes[c.toneName];
  const others = Object.entries(c.votes)
    .filter(([name, v]) => name !== c.toneName && v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => `${name.replace('Thanh ', '')} ${v}`)
    .join(', ');

  return {
    topTone: c.toneName,
    topScore: c.voteShare,
    probabilities: c.probabilities,
    voteMargin: c.voteMargin,
    isAiConfident:
      c.voteShare >= PRED_CONFIG.AI_CONFIDENT_TOP1_MIN && c.voteMargin >= PRED_CONFIG.AI_CONFIDENT_MARGIN_MIN,
    features,
    classification: c,
    explanation:
      `${winnerVotes}/${c.k} mẫu giống nhất trong dữ liệu luyện là ${c.toneName.toLowerCase()}` +
      (others ? ` (còn lại: ${others}).` : '.') +
      (c.neighbors.some((n) => isRealVoiceSpeaker(n.speaker)) ? ' Mẫu giọng người thật được tính 2 phiếu.' : ''),
  };
}
