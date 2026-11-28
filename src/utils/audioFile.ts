/**
 * Đọc file âm thanh người dùng tải lên (WAV, MP3, M4A… tuỳ trình duyệt hỗ trợ)
 * thành mảng mẫu PCM một kênh để chạy đúng luồng xử lý như bản thu từ micro.
 */

/** Đọc tần số lấy mẫu trong header WAV (nếu là WAV), để giải mã đúng tần số gốc như công cụ chấm */
function readWavSampleRate(bytes: ArrayBuffer): number | null {
  if (bytes.byteLength < 28) return null;
  const view = new DataView(bytes);
  const tag = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (tag !== 'RIFF' || wave !== 'WAVE') return null;
  const rate = view.getUint32(24, true);
  return rate >= 8000 && rate <= 96000 ? rate : null;
}

/** Đóng gói mẫu PCM thành file WAV 16-bit một kênh */
export function encodeWav(buffer: Float32Array, sampleRate: number): Blob {
  const n = buffer.length;
  const bytes = new ArrayBuffer(44 + n * 2);
  const v = new DataView(bytes);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, buffer[i])) * 32767), true);
  return new Blob([bytes], { type: 'audio/wav' });
}

export async function decodeAudioFileToMono(file: File): Promise<{ buffer: Float32Array; sampleRate: number }> {
  const bytes = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const wavRate = readWavSampleRate(bytes);
  let ctx: AudioContext;
  try {
    ctx = wavRate ? new AudioCtx({ sampleRate: wavRate }) : new AudioCtx();
  } catch {
    ctx = new AudioCtx();
  }
  try {
    const audio = await ctx.decodeAudioData(bytes.slice(0));
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < audio.length; i++) mono[i] += data[i] / audio.numberOfChannels;
    }
    return { buffer: mono, sampleRate: audio.sampleRate };
  } finally {
    void ctx.close();
  }
}
