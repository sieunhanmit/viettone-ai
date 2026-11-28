/**
 * VietTone AI - Bộ thu âm microphone cho một lượt đọc.
 *
 * Chỉ làm nhiệm vụ thu âm: báo âm lượng theo thời gian thực (cho hiệu ứng sóng âm) và gom toàn bộ
 * mẫu PCM của lượt đọc. Khi dừng, âm thanh được cắt khoảng lặng và chuẩn hoá (VadPreprocessor)
 * để trích đường cao độ F0. Việc nhận diện thanh điệu do f0ToneEngine.ts đảm nhận (chỉ dựa trên F0).
 */

import { PRED_CONFIG } from '../config';
import { VadPreprocessor, VadProcessResult } from './vadPreprocessor';
import { toCanonicalRate } from './audioResample';

export interface RecognitionCallbackPayload {
  /** Âm lượng hiện tại (0..1) */
  audioVolume: number;
  /** Âm lượng đủ lớn để coi là đang nói */
  isSpeech: boolean;
}

export class VietToneSpeechEngine {
  private isListeningState = false;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private volumeInterval: number | null = null;
  private recordedChunks: Float32Array[] = [];
  private lastRecordedAudio: { buffer: Float32Array; sampleRate: number } | null = null;
  private lastVadResult: VadProcessResult | null = null;
  // Bản thu nguyên gốc (chưa cắt, chưa đổi tần số) để người dùng lưu lại khi cần kiểm tra
  private lastRawAudio: { buffer: Float32Array; sampleRate: number } | null = null;

  public getLastRawAudio(): { buffer: Float32Array; sampleRate: number } | null {
    return this.lastRawAudio;
  }

  public getLastRecordedAudio(): { buffer: Float32Array; sampleRate: number } | null {
    return this.lastRecordedAudio;
  }

  public getLastVadResult(): VadProcessResult | null {
    return this.lastVadResult;
  }

  public getIsListening(): boolean {
    return this.isListeningState;
  }

  /**
   * Bắt đầu thu âm từ microphone
   */
  public async startListening(
    onFrameUpdate: (payload: RecognitionCallbackPayload) => void,
    onError: (errorType: 'permission_denied' | 'engine_error', message: string) => void
  ): Promise<boolean> {
    if (this.isListeningState) return true;

    this.lastRecordedAudio = null;
    this.lastRawAudio = null;
    this.lastVadResult = null;

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
    } catch (permErr: unknown) {
      console.error('Không có quyền truy cập microphone:', permErr);
      onError('permission_denied', 'Bạn đã từ chối hoặc trình duyệt chặn quyền truy cập Microphone.');
      return false;
    }

    this.recordedChunks = [];
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 1024;
      source.connect(this.analyser);

      // Gom mẫu PCM liên tục để trích F0 sau khi kết thúc lượt đọc
      this.scriptProcessor = this.audioContext.createScriptProcessor(2048, 1, 1);
      const muteGain = this.audioContext.createGain();
      muteGain.gain.setValueAtTime(0, this.audioContext.currentTime);
      this.scriptProcessor.onaudioprocess = (e) => {
        if (!this.isListeningState) return;
        this.recordedChunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      source.connect(this.scriptProcessor);
      this.scriptProcessor.connect(muteGain);
      muteGain.connect(this.audioContext.destination);
    } catch (audioCtxErr) {
      console.error('Không thể khởi tạo Web Audio:', audioCtxErr);
      await this.releaseResources();
      onError('engine_error', 'Trình duyệt không hỗ trợ thu âm Web Audio.');
      return false;
    }

    this.isListeningState = true;

    // Báo âm lượng ~ mỗi 100 ms để vẽ sóng âm
    this.volumeInterval = window.setInterval(() => {
      if (!this.isListeningState) return;
      const volume = this.getAudioVolume();
      onFrameUpdate({ audioVolume: volume, isSpeech: volume >= PRED_CONFIG.AUDIO_VOLUME_THRESHOLD });
    }, 100);

    return true;
  }

  /**
   * Âm lượng hiện tại (RMS khuếch đại nhẹ) từ AnalyserNode
   */
  private getAudioVolume(): number {
    if (!this.analyser) return 0;
    const dataArray = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(dataArray);
    let sumSquares = 0;
    for (let i = 0; i < dataArray.length; i++) {
      const normalized = (dataArray[i] - 128) / 128;
      sumSquares += normalized * normalized;
    }
    return Math.min(1, Math.sqrt(sumSquares / dataArray.length) * 4);
  }

  /**
   * Nạp một đoạn âm thanh có sẵn (file người dùng tải lên) và xử lý y như bản thu từ micro:
   * cắt khoảng lặng, chuẩn hoá biên độ. Sau đó dùng getLastRecordedAudio()/getLastVadResult() như bình thường.
   */
  public loadExternalAudio(rawBuffer: Float32Array, rawSampleRate: number): void {
    // Đưa về 48 kHz như dữ liệu dựng bộ mẫu (xem audioResample.ts)
    this.lastRawAudio = { buffer: rawBuffer, sampleRate: rawSampleRate };
    const { buffer, sampleRate } = toCanonicalRate(rawBuffer, rawSampleRate);
    const vadResult = VadPreprocessor.processAudio(buffer, sampleRate);
    this.lastVadResult = vadResult;
    this.lastRecordedAudio = {
      buffer: vadResult.speechDetected ? vadResult.trimmedBuffer : buffer,
      sampleRate,
    };
  }

  /**
   * Dừng thu âm, gộp buffer và áp dụng VAD
   */
  public async stopListening(): Promise<void> {
    this.isListeningState = false;

    if (this.volumeInterval !== null) {
      clearInterval(this.volumeInterval);
      this.volumeInterval = null;
    }

    if (this.recordedChunks.length > 0 && this.audioContext) {
      const sampleRate = this.audioContext.sampleRate;
      const totalLength = this.recordedChunks.reduce((acc, c) => acc + c.length, 0);
      if (totalLength > 0) {
        const merged = new Float32Array(totalLength);
        let offset = 0;
        for (const chunk of this.recordedChunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        // Cắt khoảng lặng ở 2 đầu và chuẩn hoá biên độ
        // Micro có thể chạy 44,1 kHz hoặc 48 kHz… → đưa về 48 kHz như dữ liệu dựng bộ mẫu
        this.lastRawAudio = { buffer: merged, sampleRate };
        const canon = toCanonicalRate(merged, sampleRate);
        const vadResult = VadPreprocessor.processAudio(canon.buffer, canon.sampleRate);
        this.lastVadResult = vadResult;
        this.lastRecordedAudio = {
          buffer: vadResult.speechDetected ? vadResult.trimmedBuffer : canon.buffer,
          sampleRate: canon.sampleRate,
        };
      }
    }
    this.recordedChunks = [];

    await this.releaseResources();
  }

  private async releaseResources(): Promise<void> {
    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch (e) {
        console.warn('Lỗi ngắt kết nối scriptProcessor:', e);
      }
      this.scriptProcessor = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        await this.audioContext.close();
      } catch (closeErr) {
        console.warn('Lỗi khi đóng AudioContext:', closeErr);
      }
    }
    this.audioContext = null;
    this.analyser = null;
  }

  /**
   * Huỷ hoàn toàn engine
   */
  public async destroy(): Promise<void> {
    await this.stopListening();
  }
}

// Singleton dùng chung trong ứng dụng
export const speechEngineInstance = new VietToneSpeechEngine();
