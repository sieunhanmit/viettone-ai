/**
 * Đưa mọi âm thanh về cùng một tần số lấy mẫu trước khi chấm.
 *
 * Bộ trích cao độ (PitchEstimator) dùng khung cố định theo SỐ MẪU (2048 / 512), và đặc trưng
 * "ngắt tiếng" đếm theo khung. Nên cùng một lượt đọc nhưng thu ở 44,1 kHz và 48 kHz cho ra
 * đặc trưng khác nhau (đo được: 19/32 lượt đổi kết quả). Bộ mẫu được dựng từ dữ liệu 48 kHz,
 * vì vậy app và các script đều phải đưa âm thanh về 48 kHz trước VAD → F0.
 */
export const CANONICAL_SAMPLE_RATE = 48000;

export function toCanonicalRate(
  input: Float32Array,
  sampleRate: number
): { buffer: Float32Array; sampleRate: number } {
  const target = CANONICAL_SAMPLE_RATE;
  if (!input.length || sampleRate === target) return { buffer: input, sampleRate: target };

  let x = input;
  // Giảm tần số (ví dụ 96 kHz → 48 kHz): lọc thấp đơn giản trước để tránh méo răng cưa
  if (sampleRate > target) {
    const width = Math.max(1, Math.round(sampleRate / target));
    if (width > 1) {
      const y = new Float32Array(x.length);
      let acc = 0;
      for (let i = 0; i < x.length; i++) {
        acc += x[i];
        if (i >= width) acc -= x[i - width];
        y[i] = acc / Math.min(i + 1, width);
      }
      x = y;
    }
  }

  // Nội suy tuyến tính sang 48 kHz
  const ratio = sampleRate / target;
  const n = Math.max(1, Math.floor(x.length / ratio));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio;
    const a = Math.floor(p);
    const t = p - a;
    const b = Math.min(a + 1, x.length - 1);
    out[i] = x[a] * (1 - t) + x[b] * t;
  }
  return { buffer: out, sampleRate: target };
}
