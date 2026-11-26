/**
 * VietTone AI - Cấu hình nhận diện thanh điệu dựa trên đường cao độ F0
 */

/** Bộ mẫu F0 dựng từ data train (scripts/build-f0-knn.ts) */
export const F0_KNN_MODEL_URL = '/models/f0-knn.json';

export const PRED_CONFIG = {
  // Ngưỡng năng lượng âm thanh để coi là đang có giọng nói (dùng cho hiệu ứng sóng âm khi ghi)
  AUDIO_VOLUME_THRESHOLD: 0.035,

  // ================= Ngưỡng "AI chắc chắn" cho bộ phân loại kNN =================
  // Tỉ lệ phiếu của thanh thắng trong k mẫu giống nhất >= 0.70 (với k = 7: ít nhất 5 phiếu)
  // và hơn thanh đứng thứ hai >= 0.25 (với k = 7: hơn ít nhất 2 phiếu).
  // Chọn từ kiểm chứng bỏ-một-giọng trên data train round4: >= 5/7 phiếu đúng ~66% (151/416 lượt),
  // 4/7 phiếu chỉ đúng ~53%.
  AI_CONFIDENT_TOP1_MIN: 0.7,
  AI_CONFIDENT_MARGIN_MIN: 0.25,

  // Giới hạn cao độ giọng nói người Việt (80Hz nam trầm đến 600Hz nữ/trẻ em)
  F0_MIN_HZ: 80,
  F0_MAX_HZ: 600,
  // Số khung có tiếng nói (voiced) tối thiểu để F0 được coi là đáng tin cậy
  F0_MIN_VOICED_FRAMES: 7,
  // Độ rõ pitch tối thiểu (clarity / periodicity threshold)
  F0_CLARITY_THRESHOLD: 0.42,
  // Ngưỡng năng lượng RMS tối thiểu của một frame có tiếng nói
  F0_RMS_VOICED_THRESHOLD: 0.015,

  // Số lượt hợp lệ tối thiểu cho một thanh để đưa ra nhận xét sơ bộ
  MIN_VALID_ATTEMPTS_FOR_DIAGNOSIS: 3,
};
