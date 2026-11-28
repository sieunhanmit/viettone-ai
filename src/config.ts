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
  // Cập nhật: hạ ngưỡng KHEN xuống 0.6 (với k = 9: ít nhất 6/9 phiếu). Đo bằng bỏ-một-giọng (round 5):
  //   7/9 → khi đọc đúng được khen 19% (giọng thật 31%), khi đọc sai bị khen nhầm 1,6%;
  //   6/9 → được khen 26% (giọng thật 40%), bị khen nhầm 3,0%;  5/9 → 34%, khen nhầm 5,2% (không chọn).
  // Ngưỡng báo "nghe giống thanh khác" (AI_MISMATCH_TOP1_MIN) giữ nguyên, nên báo sai không đổi.
  AI_CONFIDENT_TOP1_MIN: 0.6,
  AI_CONFIDENT_MARGIN_MIN: 0.25,

  // Mỗi mẫu giọng người thật trong bộ mẫu được tính bằng chừng này phiếu (giọng máy: 1 phiếu).
  // Giọng thật ít hơn nhiều so với giọng máy; tính 2 phiếu giúp đoán đúng hơn (chữ giữ riêng 53% → 59%,
  // giọng máy giữ riêng 44% → 47%) mà không làm tăng báo sai hay khen nhầm.
  REAL_VOICE_VOTE_WEIGHT: 2,

  // Ngưỡng RIÊNG để khẳng định "nghe giống thanh khác" (tức là báo người học đọc sai).
  // Báo sai một phát âm đúng là lỗi gây hại nhất, nên phải chắc hơn khi khen đúng.
  // Chọn bằng scripts/calibrate-confidence.ts (bỏ-một-giọng, mọi mẫu đều đọc đúng):
  //   round 4 (416 mẫu): 7/9 → báo sai 32 lượt (8%); 8/9 → 13 (3%); 9/9 → 1 (0,2%).
  //   round 5 (463 mẫu, thêm giọng thật): 7/9 → 36 (8%); 8/9 → 15 (3%); 9/9 → 4 (1%).
  // Dưới ngưỡng này app trả lời "chưa chắc" và phát giọng mẫu thay vì chỉ cách sửa.
  AI_MISMATCH_TOP1_MIN: 1.0,

  // Tỉ lệ tín hiệu/nhiễu tối thiểu (dB) để được kết luận: giọng đọc phải to hơn hẳn tiếng nền.
  // Thấp hơn → "chưa chắc" (không kết luận, nhắc đọc ở nơi yên tĩnh hơn).
  // Chọn bằng scripts/test-edge-cases.ts (thêm tiếng ồn vào lượt đọc thật ở nhiều mức).
  SNR_MIN_DB: 15,

  // ================= Gộp phiếu 2 lần đọc liên tiếp (khi lần trước Bé Lạc chưa chắc) =================
  // Đọc lại cùng thanh trong POOL_WINDOW_MS → cộng phiếu 2 lần (9 + 9 = 18 phiếu) để có thêm căn cứ.
  // Chọn bằng scripts/calibrate-confidence.ts (cặp 2 lượt cùng giọng, cùng thanh, khác chữ):
  //   round 5 (611 cặp): ≥ 14/18 phiếu → thanh đoán đúng ~92% (một lượt 7/9 chỉ ~60%);
  //   cho thanh khác: 17/18 → 1 lần báo sai, 18/18 → 0 lần.
  POOL_WINDOW_MS: 120_000,
  POOL_MATCH_MIN_VOTES: 14,
  POOL_MISMATCH_MIN_VOTES: 18,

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
