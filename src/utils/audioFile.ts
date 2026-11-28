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
