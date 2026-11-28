/**
 * Đọc dữ liệu âm thanh theo thư mục "Thanh ..." và chạy đúng luồng xử lý của ứng dụng
 * (VadPreprocessor → PitchEstimator → extractRawToneFeatures). Dùng chung cho các script Node.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { VadPreprocessor } from '../../src/services/vadPreprocessor';
import { toCanonicalRate } from '../../src/services/audioResample';
import { PitchEstimator } from '../../src/services/pitchEstimator';
import { extractRawToneFeatures, RawToneFeatures, TONE_IDS, TONE_ID_TO_NAME } from '../../src/services/f0Features';
import type { F0ContourData, ToneId } from '../../src/types';

export function readWav(file: string): { samples: Float32Array; sampleRate: number } {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`Không phải file WAV: ${file}`);
  }
  let pos = 12;
  let channels = 1, sampleRate = 0, bits = 0, fmtTag = 0;
  let dataStart = -1, dataLen = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      fmtTag = buf.readUInt16LE(pos + 8);
      channels = buf.readUInt16LE(pos + 10);
      sampleRate = buf.readUInt32LE(pos + 12);
      bits = buf.readUInt16LE(pos + 22);
    } else if (id === 'data') {
      dataStart = pos + 8;
      dataLen = Math.min(size, buf.length - dataStart);
      break;
    }
    pos += 8 + size + (size % 2);
  }
  if (dataStart < 0 || fmtTag !== 1 || bits !== 16) {
    throw new Error(`Chỉ hỗ trợ WAV PCM 16-bit: ${file} (fmt=${fmtTag}, bits=${bits})`);
  }
  const frames = Math.floor(dataLen / (2 * channels));
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += buf.readInt16LE(dataStart + (i * channels + c) * 2);
    out[i] = s / channels / 32768;
  }
  return { samples: out, sampleRate };
}

export const NAME_TO_ID: Record<string, ToneId> = Object.fromEntries(
  TONE_IDS.map((id) => [TONE_ID_TO_NAME[id].normalize('NFC'), id])
) as Record<string, ToneId>;

/** Tên file có 2 dạng: "từ__Giọng__hậu-tố.wav" (round1-4, test) hoặc "Giọng__từ.wav" (addition) */
export function parseName(file: string): { word: string; speaker: string } {
  const parts = path.basename(file, path.extname(file)).normalize('NFC').split('__');
  if (parts.length >= 2 && /^[A-Za-z]+-/.test(parts[0])) return { speaker: parts[0], word: parts[1] };
  return { word: parts[0], speaker: parts[1] ?? 'unknown' };
}

export interface DatasetItem {
  file: string;
  tone: ToneId;
  word: string;
  speaker: string;
  contour: F0ContourData;
  features: RawToneFeatures | null;
  /** Tỉ lệ tín hiệu/nhiễu của bản thu (dB), giống app dùng để quyết định có kết luận hay không */
  snrDb: number;
  reason?: string;
}

/** Đọc mọi file .wav trong các thư mục "Thanh ..." của dir (bỏ _background_noise_) */
export function loadDir(dir: string): DatasetItem[] {
  const items: DatasetItem[] = [];
  for (const cls of fs.readdirSync(dir).sort()) {
    const tone = NAME_TO_ID[cls.normalize('NFC')];
    if (!tone) continue;
    const clsDir = path.join(dir, cls);
    for (const f of fs.readdirSync(clsDir).sort()) {
      if (!f.toLowerCase().endsWith('.wav')) continue;
      const full = path.join(clsDir, f);
      const raw = readWav(full);
      // Đưa về 48 kHz giống app (audioResample.ts)
      const { buffer: samples, sampleRate } = toCanonicalRate(raw.samples, raw.sampleRate);
      const vad = VadPreprocessor.processAudio(samples, sampleRate);
      const audio = vad.speechDetected ? vad.trimmedBuffer : samples;
      const contour = PitchEstimator.extractF0Contour(audio, sampleRate);
      const features = extractRawToneFeatures(contour);
      items.push({
        file: path.relative(dir, full).replace(/\\/g, '/').normalize('NFC'),
        tone,
        ...parseName(f),
        contour,
        features,
        snrDb: vad.snrDb,
        reason: features ? undefined : contour.unreliableReason || 'Không trích được đặc trưng F0',
      });
    }
  }
  return items;
}

/** Khoảng tin cậy Wilson 95% cho tỉ lệ k/n */
export function wilson95(k: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  const z = 1.96, p = k / n;
  const c = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
