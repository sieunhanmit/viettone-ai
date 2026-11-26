/**
 * VietTone AI - Chấm điểm tương đồng đường cao độ F0 (0–100)
 *
 * Gồm 3 thành phần:
 *  - Hình dáng (45%): hệ số tương quan Pearson giữa đường F0 của người học và mẫu tham chiếu của thanh mục tiêu
 *    (cả hai đổi sang bán âm so với trung vị và lấy mẫu lại về cùng số điểm).
 *  - Xu hướng (30%): chênh lệch độ dốc đầu–cuối so với mẫu tham chiếu.
 *  - Dữ liệu luyện (25%, thay cho DTW trước đây): so lượt đọc với TỪNG mẫu trong data train (bộ mẫu kNN).
 *    Điểm = khoảng cách trung bình tới 3 mẫu giống nhất (bất kỳ thanh nào)
 *         / khoảng cách trung bình tới 3 mẫu giống nhất CỦA THANH MỤC TIÊU.
 *    Bằng 100 khi các mẫu giống nhất đều thuộc thanh mục tiêu; càng giống thanh khác thì càng thấp.
 */

import { F0ContourData, ReferenceToneSample, F0ScoreResult, ToneId } from '../types';
import { extractRawToneFeatures } from './f0Features';
import { F0KnnModel } from './f0KnnClassifier';

const NEAREST_M = 3;

/**
 * Công thức tính điểm tương đồng F0 (0–100), tách riêng để dễ hiệu chuẩn.
 * Khi không có mẫu tham chiếu (shape/trend = null) thì chỉ dùng điểm dữ liệu luyện, và ngược lại.
 */
export function computeF0ScoreFormula(
  shapeScore: number | null,
  trendScore: number | null,
  knnScore: number | null
): number | null {
  const parts: [number | null, number][] = [
    [shapeScore, 0.45],
    [trendScore, 0.3],
    [knnScore, 0.25],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [v, w] of parts) {
    if (v === null) continue;
    sum += v * w;
    wsum += w;
  }
  if (wsum === 0) return null;
  return Math.round(Math.max(0, Math.min(100, sum / wsum)));
}

export class F0ScoringService {
  /**
   * Tính điểm tương đồng F0 của lượt đọc so với thanh mục tiêu
   */
  public static calculateF0Similarity(
    userContour: F0ContourData | null,
    refSample: ReferenceToneSample | null,
    knnModel: F0KnnModel | null,
    targetToneId: ToneId
  ): F0ScoreResult {
    const educationalNote =
      'Điểm phản ánh mức tương đồng đường cao độ với mẫu tham chiếu và với dữ liệu luyện, không phải đánh giá toàn diện phát âm.';

    // 1. Kiểm tra tính hợp lệ của giọng người học
    if (!userContour || !userContour.isReliable) {
      return {
        score: null,
        isCalculable: false,
        reason:
          userContour?.unreliableReason ||
          'Âm thanh thu được chưa đủ nguyên âm hoặc quá ngắn để trích xuất đường F0.',
        educationalNote,
      };
    }

    const userPitches = userContour.points.filter((p) => p.isVoiced && p.pitchHz > 0).map((p) => p.pitchHz);
    if (userPitches.length < 5) {
      return {
        score: null,
        isCalculable: false,
        reason: 'Số lượng khung âm thanh có cao độ quá ít để so sánh chính xác.',
        educationalNote,
      };
    }

    // 2. Hình dáng & xu hướng so với mẫu tham chiếu của thanh mục tiêu (nếu có)
    let shapeSimilarity: number | null = null;
    let trendSimilarity: number | null = null;
    const refPitches = (refSample?.contour ?? []).filter((p) => p.isVoiced && p.pitchHz > 0).map((p) => p.pitchHz);
    if (refPitches.length >= 5) {
      // Bán âm so với trung vị: loại bỏ khác biệt giọng trầm/cao
      const userMedian = this.calculateMedian(userPitches);
      const refMedian = this.calculateMedian(refPitches);
      const K = 35;
      const normUser = this.resampleArray(userPitches.map((f) => 12 * Math.log2(f / userMedian)), K);
      const normRef = this.resampleArray(refPitches.map((f) => 12 * Math.log2(f / refMedian)), K);

      shapeSimilarity = this.calculatePearsonCorrelation(normUser, normRef);
      const slopeDiff = Math.abs(normUser[K - 1] - normUser[0] - (normRef[K - 1] - normRef[0]));
      // Lệch độ dốc trong khoảng 3 bán âm thì điểm vẫn cao
      trendSimilarity = Math.max(0, Math.min(100, Math.round(100 - slopeDiff * 14)));
    }

    // 3. So với từng mẫu trong data train (thay cho DTW)
    let knnSimilarity: number | null = null;
    const features = extractRawToneFeatures(userContour);
    if (knnModel && features) {
      const dTarget = knnModel.meanDistanceToNearest(features, targetToneId, NEAREST_M);
      const dAny = knnModel.meanDistanceToNearest(features, null, NEAREST_M);
      if (dTarget !== null && dAny !== null) {
        knnSimilarity = dTarget <= 1e-9 ? 100 : Math.round(Math.max(0, Math.min(100, (dAny / dTarget) * 100)));
      }
    }

    const finalScore = computeF0ScoreFormula(shapeSimilarity, trendSimilarity, knnSimilarity);
    if (finalScore === null) {
      return {
        score: null,
        isCalculable: false,
        reason: 'Chưa có mẫu tham chiếu hoặc bộ mẫu F0 để đối chiếu.',
        educationalNote,
      };
    }

    return {
      score: finalScore,
      isCalculable: true,
      breakdown: {
        shapeSimilarity,
        trendSimilarity,
        knnSimilarity,
      },
      educationalNote,
    };
  }

  /**
   * Tính trung vị (Median) của mảng số
   */
  private static calculateMedian(values: number[]): number {
    if (values.length === 0) return 220;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /**
   * Nội suy mảng về độ dài cố định bằng nội suy tuyến tính
   */
  private static resampleArray(source: number[], targetLength: number): number[] {
    if (source.length === 0) return new Array(targetLength).fill(0);
    if (source.length === 1) return new Array(targetLength).fill(source[0]);

    const result: number[] = [];
    for (let i = 0; i < targetLength; i++) {
      const position = (i / (targetLength - 1)) * (source.length - 1);
      const lowIndex = Math.floor(position);
      const highIndex = Math.ceil(position);
      const fraction = position - lowIndex;
      result.push(source[lowIndex] * (1 - fraction) + source[highIndex] * fraction);
    }
    return result;
  }

  /**
   * Hệ số tương quan Pearson giữa 2 chuỗi, quy đổi sang thang 0-100
   */
  private static calculatePearsonCorrelation(x: number[], y: number[]): number {
    const n = x.length;
    if (n === 0) return 50;

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
      sumX += x[i];
      sumY += y[i];
    }
    const meanX = sumX / n;
    const meanY = sumY / n;

    let numerator = 0;
    let denomX = 0;
    let denomY = 0;
    for (let i = 0; i < n; i++) {
      const dx = x[i] - meanX;
      const dy = y[i] - meanY;
      numerator += dx * dy;
      denomX += dx * dx;
      denomY += dy * dy;
    }

    const denominator = Math.sqrt(denomX * denomY);
    if (denominator === 0) {
      // Cả 2 chuỗi đều là đường nằm ngang phẳng tuyệt đối (như thanh ngang chuẩn)
      return Math.abs(meanX - meanY) < 1.0 ? 95 : 70;
    }

    const r = numerator / denominator; // [-1, 1]
    return Math.max(0, Math.min(100, Math.round(((r + 1) / 2) * 100)));
  }
}
