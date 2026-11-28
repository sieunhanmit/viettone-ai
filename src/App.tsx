/**
 * VietTone AI - Immersive Learning Experience (Hala Rabbit inspired structure with Bé Lạc centerpiece)
 * Luyện nghe và phát âm 6 thanh điệu tiếng Việt cùng Người bạn đồng hành Bé Lạc
 * 
 * Bố cục Immersive:
 * 1. Minimal Header: Logo, Streak, 5 Popups (Phân tích, Lộ trình, Tiến bộ, Thành tích, Cài đặt), Sound FX
 * 2. Centerpiece Bé Lạc: Bé Lạc ở trung tâm, hiệu ứng sóng âm khi đang nghe, thanh mục tiêu và nút nghe mẫu
 * 3. Khung hội thoại Bé Lạc: Nút Microphone nổi bật, sóng âm âm lượng thực, KẾT QUẢ AI TRỰC TIẾP KHÔNG CẦN POPUP
 * 4. Sáu thẻ thanh điệu: Dưới cùng màn hình (6 cột Desktop, 3x2 Mobile), thứ tự ma, má, mà, mả, mã, mạ
 * 5. Các công cụ phân tích, lộ trình, tiến độ, thành tích và cài đặt được đưa gọn vào popup / modal độc lập
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { F0_KNN_MODEL_URL, PRED_CONFIG } from './config';
import { VIETNAMESE_TONES, getSyllable, withSyllable } from './data/tones';
import {
  ToneItem,
  ToneId,
  F0ContourData,
  ReferenceToneSample,
  F0ScoreResult,
  FeedbackAssessment,
  PracticeAttempt,
  ToneRoadmapStat,
  StreakInfo,
  MilestoneBadge,
  MotivationMessage,
} from './types';
import { speechEngineInstance, RecognitionCallbackPayload } from './services/speechRecognizer';
import { PitchEstimator } from './services/pitchEstimator';
import { ReferenceAudioService } from './services/referenceAudioService';
import { F0ScoringService } from './services/f0Scoring';
import { FeedbackAdvisor } from './services/feedbackAdvisor';
import { ProgressStorage } from './services/progressStorage';
import { MotivationEngine } from './services/motivationEngine';
import { F0KnnModel, loadF0KnnModel } from './services/f0KnnClassifier';
import { evaluateToneFromF0, emptyToneProbabilities } from './services/f0ToneEngine';
import {
  isSoundFxEnabled,
  setSoundFxEnabled,
  playCelebrationChime,
  playPracticeWelcomeAudio,
  playRandomEncourageAudio,
  playRandomPraiseAudio,
  stopAnyVoiceAudio,
  playToneAudio,
  playRecordedVoice,
  playSampleThenMyVoice,
  setActiveSyllable,
  ENCOURAGE_VOICE_MESSAGES,
  PRAISE_VOICE_MESSAGES,
} from './utils/audioSynthesizer';

// Immersive Redesign Components
import { MinimalHeader } from './components/immersive/MinimalHeader';
import { BeLacHeroCenter } from './components/immersive/BeLacHeroCenter';
import { BeLacDialogueBox } from './components/immersive/BeLacDialogueBox';
import { SixToneCardsBottom } from './components/immersive/SixToneCardsBottom';
import { AnalysisModal } from './components/immersive/AnalysisModal';
import { RoadmapModal } from './components/immersive/RoadmapModal';
import { ProgressModal } from './components/immersive/ProgressModal';
import { AchievementsModal } from './components/immersive/AchievementsModal';
import { SettingsModal } from './components/immersive/SettingsModal';

// Existing System Modals & Effects
import { ModelSettingsModal } from './components/ModelSettingsModal';
import { PitchGuideInfo } from './components/PitchGuideInfo';
import { TeacherReferenceModal } from './components/TeacherReferenceModal';
import { ArchitectureModal } from './components/ArchitectureModal';
import { ConfettiEffect } from './components/ConfettiEffect';
import { VietToneHomeEmbedded } from './components/VietToneHomeEmbedded';
import { decodeAudioFileToMono, encodeWav } from './utils/audioFile';
import { JourneyPage } from './components/journey/JourneyPage';
import { findLesson, findStation, JourneyLesson } from './data/journey';
import { JourneyProgress, PASS_STARS, starsFromF0Score } from './services/journeyProgress';
import { getInitialRoute, navigateTo, getQueryParam, AppRoute } from './utils/router';

import { ShieldCheck, Info } from 'lucide-react';

export default function App() {
  // Client-side router state ('/' landing page or '/app' learning studio)
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() => getInitialRoute());

  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(getInitialRoute());
      const toneParam = getQueryParam('tone');
      if (toneParam) {
        const found = VIETNAMESE_TONES.find((t) => t.id === toneParam.toLowerCase());
        if (found) {
          setSelectedTone(found);
          setUserContour(null);
          setF0ScoreResult(null);
          setFeedbackAssessment(null);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleNavigate = (route: AppRoute, toneId?: string) => {
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    const queryParams = toneId ? { tone: toneId } : undefined;
    navigateTo(route, queryParams);
    setCurrentRoute(route);
    if (toneId) {
      const found = VIETNAMESE_TONES.find((t) => t.id === toneId);
      if (found) {
        setSelectedTone(found);
        setUserContour(null);
        setF0ScoreResult(null);
        setFeedbackAssessment(null);
        setMotivationMessage(MotivationEngine.getReadyMessage(found, streakInfo));
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Hành trình: mở bài → màn luyện đọc với đúng chữ và thanh
  const handleStartJourneyLesson = (lesson: JourneyLesson) => {
    if (!lesson.syllableId || !lesson.tone) return;
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    setSyllableId(lesson.syllableId);
    setActiveLessonId(lesson.id);
    setLessonResult(null);
    pendingPoolRef.current = null;
    navigateTo('/app', { tone: lesson.tone, chu: lesson.syllableId, bai: lesson.id });
    setCurrentRoute('/app');
    const found = VIETNAMESE_TONES.find((t) => t.id === lesson.tone);
    if (found) {
      setSelectedTone(found);
      setUserContour(null);
      setF0ScoreResult(null);
      setFeedbackAssessment(null);
    }
    window.scrollTo({ top: 0 });
  };
  const handleOpenJourney = (keepAudio = false) => {
    if (!keepAudio) stopAnyVoiceAudio();
    if (autoSampleTimerRef.current) {
      clearTimeout(autoSampleTimerRef.current);
      autoSampleTimerRef.current = null;
    }
    setActiveLessonId(null);
    setLessonResult(null);
    setUserContour(null);
    setF0ScoreResult(null);
    setFeedbackAssessment(null);
    navigateTo('/hanh-trinh');
    setCurrentRoute('/hanh-trinh');
    window.scrollTo({ top: 0 });
  };

  // State 5 Popup chính của Immersive Redesign
  const [isAnalysisOpen, setIsAnalysisOpen] = useState<boolean>(false);
  const [isRoadmapOpen, setIsRoadmapOpen] = useState<boolean>(false);
  const [isProgressOpen, setIsProgressOpen] = useState<boolean>(false);
  const [isAchievementsOpen, setIsAchievementsOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // State các Modal phụ trợ hệ thống
  const [isModelUrlModalOpen, setIsModelUrlModalOpen] = useState<boolean>(false);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState<boolean>(false);
  const [isArchitectureOpen, setIsArchitectureOpen] = useState<boolean>(false);

  // State bộ mẫu F0 (kNN trên data train)
  const [knnModel, setKnnModel] = useState<F0KnnModel | null>(null);
  const [modelErrorMessage, setModelErrorMessage] = useState<string>('');
  const isModelReady = knnModel !== null;

  // State chọn thanh và microphone (hỗ trợ đọc query param ?tone=)
  const [selectedTone, setSelectedTone] = useState<ToneItem>(() => {
    const toneParam = getQueryParam('tone');
    if (toneParam) {
      const found = VIETNAMESE_TONES.find((t) => t.id === toneParam.toLowerCase());
      if (found) return found;
    }
    return VIETNAMESE_TONES[4]; // Mặc định: mã (thanh ngã)
  });

  const [isListening, setIsListening] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isIntroActive, setIsIntroActive] = useState<boolean>(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [audioVolume, setAudioVolume] = useState<number>(0);

  // Tỉ lệ phiếu 6 thanh của lượt đọc gần nhất
  const [currentProbabilities, setCurrentProbabilities] = useState<Record<string, number>>(
    emptyToneProbabilities
  );
  const [topToneName, setTopToneName] = useState<string | null>(null);
  const [topToneScore, setTopToneScore] = useState<number>(0);

  // State kết quả F0 & Phản hồi của lượt đọc
  const [userContour, setUserContour] = useState<F0ContourData | null>(null);
  const [refSample, setRefSample] = useState<ReferenceToneSample | null>(null);
  const [f0ScoreResult, setF0ScoreResult] = useState<F0ScoreResult | null>(null);
  const [feedbackAssessment, setFeedbackAssessment] = useState<FeedbackAssessment | null>(null);
  const [encourageVoiceText, setEncourageVoiceText] = useState<string | null>(null);
  const [praiseVoiceText, setPraiseVoiceText] = useState<string | null>(null);

  // Tiến trình và lịch sử lưu trữ cục bộ (100% localStorage)
  const [historyAttempts, setHistoryAttempts] = useState<PracticeAttempt[]>([]);
  const [roadmapStats, setRoadmapStats] = useState<ToneRoadmapStat[]>([]);
  const [recent7Days, setRecent7Days] = useState<
    Array<{ dateStr: string; displayDate: string; attemptsCount: number; avgScore: number | null }>
  >([]);
  const [streakInfo, setStreakInfo] = useState<StreakInfo>({
    currentStreak: 0,
    isActiveToday: false,
    lastActiveDate: null,
    totalDaysActive: 0,
  });
  const [milestoneBadges, setMilestoneBadges] = useState<MilestoneBadge[]>([]);

  // Motivation Engine & Gamification States
  const [soundFxEnabled, setSoundFxEnabledState] = useState<boolean>(isSoundFxEnabled());
  const [motivationMessage, setMotivationMessage] = useState<MotivationMessage>(() =>
    MotivationEngine.getReadyMessage(VIETNAMESE_TONES[4], {
      currentStreak: 0,
      isActiveToday: false,
      lastActiveDate: null,
      totalDaysActive: 0,
    })
  );
  const [isConfettiActive, setIsConfettiActive] = useState<boolean>(false);

  const listeningTimerRef = useRef<number | null>(null);
  const speechDetectedRef = useRef<boolean>(false);
  // Có bản thu giọng đọc để người học phát lại, tự so với giọng mẫu
  const [hasMyRecording, setHasMyRecording] = useState<boolean>(false);
  // Hẹn giờ tự phát giọng mẫu khi Bé Lạc chưa chắc (huỷ nếu người học bấm đọc lại)
  const autoSampleTimerRef = useRef<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Phiếu của lần đọc trước khi Bé Lạc còn chưa chắc: lần đọc kế tiếp cùng thanh sẽ được gộp phiếu
  const pendingPoolRef = useRef<{ toneId: string; votes: Record<string, number>; at: number } | null>(null);
  // Kết quả hiện tại dựa trên mấy lần đọc (1 hoặc 2)
  const [pooledCount, setPooledCount] = useState<number>(1);
  // Chữ đang luyện (ma, na, va, me, bo, hoa) và thanh kèm từ của chữ đó
  const [syllableId, setSyllableId] = useState<string>(() => getQueryParam('chu') || 'ma');
  // Bài của Hành trình xuyên Việt đang luyện (nếu mở từ đường học)
  const [activeLessonId, setActiveLessonId] = useState<string | null>(() => getQueryParam('bai'));
  // Kết quả lượt đọc gần nhất của bài hành trình: số sao lượt này, sao cao nhất, đã qua bài chưa
  const [lessonResult, setLessonResult] = useState<{
    stars: number;
    bestStars: number;
    completed: boolean;
    score: number | null;
    note?: string;
    /** Lượt này vừa đưa bài lên 2 sao trở lên lần đầu → báo hoàn thành rồi tự về đường học */
    justCompleted?: boolean;
  } | null>(null);

  // Vừa qua bài: hiện thẻ "Hoàn thành bài" ~3,5 giây (để kịp nghe lời khen) rồi tự về đường học
  useEffect(() => {
    if (!lessonResult?.justCompleted) return;
    const t = window.setTimeout(() => handleOpenJourney(true), 3500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonResult]);
  const practiceTone = withSyllable(selectedTone, syllableId);
  const isVerifiedWord = getSyllable(syllableId).verified;
  useEffect(() => {
    // Mẫu chuẩn phát theo chữ đang luyện; ngoài trang luyện thì về "ma"
    setActiveSyllable(currentRoute === '/app' ? syllableId : 'ma');
  }, [syllableId, currentRoute]);
  const practiceIntroPlayedRef = useRef<boolean>(false);

  // Tự động phát âm thanh chào mừng "Bé Lạc đã sẵn sàng! Nhấn nút micro và đọc to từ" + từ mẫu khi tải trang luyện tập
  useEffect(() => {
    if (currentRoute === '/app') {
      if (!practiceIntroPlayedRef.current) {
        practiceIntroPlayedRef.current = true;
        setIsIntroActive(true);
        const timer = window.setTimeout(() => {
          playPracticeWelcomeAudio(selectedTone.id);
        }, 350);
        return () => window.clearTimeout(timer);
      }
    } else {
      // Khi trở về trang chủ, reset cờ và dừng mọi âm thanh đang phát
      practiceIntroPlayedRef.current = false;
      setIsIntroActive(false);
      stopAnyVoiceAudio();
    }
  }, [currentRoute, selectedTone.id]);

  // Tải dữ liệu lưu trữ từ localStorage
  const refreshStorageData = useCallback(() => {
    const attempts = ProgressStorage.getAllAttempts();
    const stats = ProgressStorage.getToneStats();
    const days = ProgressStorage.getRecent7DaysProgress();
    const streak = ProgressStorage.getStreakInfo();
    const badges = ProgressStorage.getMilestoneBadges();

    setHistoryAttempts(attempts);
    setRoadmapStats(stats);
    setRecent7Days(days);
    setStreakInfo(streak);
    setMilestoneBadges(badges);
  }, []);

  // Cập nhật mẫu tham chiếu khi đổi thanh
  const updateCurrentRefSample = useCallback((toneId: ToneId) => {
    const sample = ReferenceAudioService.getReferenceSample(toneId);
    setRefSample(sample);
  }, []);

  useEffect(() => {
    updateCurrentRefSample(selectedTone.id);
  }, [selectedTone.id, updateCurrentRefSample]);

  // 1. Tải bộ mẫu F0 khi khởi động
  const initModel = useCallback(async () => {
    setModelErrorMessage('');
    try {
      const model = await loadF0KnnModel(F0_KNN_MODEL_URL);
      setKnnModel(model);
      console.log(`[VietTone AI] Đã tải bộ mẫu F0: ${model.samples.length} mẫu (${model.source}), k=${model.k}`);
    } catch (err: unknown) {
      setKnnModel(null);
      setModelErrorMessage(err instanceof Error ? err.message : 'Không tải được bộ mẫu F0');
    }
  }, []);

  useEffect(() => {
    initModel();
    refreshStorageData();

    return () => {
      speechEngineInstance.destroy();
      if (listeningTimerRef.current) {
        clearTimeout(listeningTimerRef.current);
      }
    };
  }, [initModel, refreshStorageData]);

  // Cập nhật thông điệp sẵn sàng khi streak hoặc selectedTone thay đổi (nếu chưa có lượt đọc gần đây)
  useEffect(() => {
    if (!feedbackAssessment) {
      setMotivationMessage(MotivationEngine.getReadyMessage(selectedTone, streakInfo));
    }
  }, [selectedTone, streakInfo, feedbackAssessment]);

  // 2. Cập nhật âm lượng trong lúc thu âm (hiệu ứng sóng âm)
  const handleFrameUpdate = useCallback((payload: RecognitionCallbackPayload) => {
    setAudioVolume(payload.audioVolume);
    if (payload.isSpeech) {
      speechDetectedRef.current = true;
    }
  }, []);

  // 3. Kết thúc một đợt đọc và tổng hợp F0 + Điểm số + Phản hồi + Motivation Engine
  const finalizeRecognition = useCallback(async () => {
    setIsListening(false);
    setIsAnalyzing(true);
    setAudioVolume(0);

    if (listeningTimerRef.current) {
      clearTimeout(listeningTimerRef.current);
      listeningTimerRef.current = null;
    }

    try {
      await speechEngineInstance.stopListening();

      // A. Lấy buffer âm thanh thực tế của lượt đọc
      const recordedAudio = speechEngineInstance.getLastRecordedAudio();
      const vadResult = speechEngineInstance.getLastVadResult();
      let contour: F0ContourData | null = null;

      // Chỉ có tiếng nền (không có đoạn nào vượt hẳn mức nền đủ lâu): không trích F0,
      // vì tiếng ù đều đều (quạt, điện) cho đường F0 đi ngang và sẽ bị nhận nhầm thành thanh ngang.
      const isBackgroundOnly =
        !!recordedAudio && recordedAudio.buffer.length > 0 && !!vadResult && !vadResult.speechDetected;
      setHasMyRecording(!!recordedAudio && recordedAudio.buffer.length > 0 && !isBackgroundOnly);

      if (isBackgroundOnly && recordedAudio) {
        contour = {
          points: [],
          durationMs: Math.round((recordedAudio.buffer.length / recordedAudio.sampleRate) * 1000),
          meanPitchHz: 0,
          minPitchHz: 0,
          maxPitchHz: 0,
          pitchRangeHz: 0,
          pitchSlopeHzPerSec: 0,
          isReliable: false,
          unreliableReason: 'Chưa thu nhận được giọng đọc, mới chỉ có tiếng nền.',
          voicedFramesCount: 0,
          totalFramesCount: 0,
        };
      } else if (recordedAudio && recordedAudio.buffer.length > 0) {
        contour = PitchEstimator.extractF0Contour(
          recordedAudio.buffer,
          recordedAudio.sampleRate
        );
      } else {
        contour = {
          points: [],
          durationMs: 0,
          meanPitchHz: 0,
          minPitchHz: 0,
          maxPitchHz: 0,
          pitchRangeHz: 0,
          pitchSlopeHzPerSec: 0,
          isReliable: false,
          unreliableReason: 'Chưa thu nhận được tín hiệu âm thanh từ microphone.',
          voicedFramesCount: 0,
          totalFramesCount: 0,
        };
      }
      setUserContour(contour);

      // B. Nhận diện thanh chỉ dựa trên F0: so với từng mẫu trong data train,
      //    lấy k mẫu giống nhất, thanh xuất hiện nhiều nhất là kết quả
      const toneRes = evaluateToneFromF0(knnModel, contour);

      // B2. Gộp phiếu với lần đọc trước nếu lần trước Bé Lạc chưa chắc (cùng thanh, trong 2 phút):
      //     thêm căn cứ thay vì đoán. Ngưỡng gộp chọn bằng scripts/calibrate-confidence.ts.
      const curVotes = toneRes.classification?.weightedVotes ?? null;
      const prevPool = pendingPoolRef.current;
      const canPool =
        !!curVotes &&
        contour.isReliable &&
        !!prevPool &&
        prevPool.toneId === `${syllableId}:${selectedTone.id}` &&
        Date.now() - prevPool.at <= PRED_CONFIG.POOL_WINDOW_MS;
      const syllableVerified = getSyllable(syllableId).verified;

      // C. Lấy mẫu tham chiếu chuẩn của thanh mục tiêu (để vẽ biểu đồ và chấm hình dáng)
      const currentRef = ReferenceAudioService.getReferenceSample(selectedTone.id);
      setRefSample(currentRef);

      // D. Tính điểm tương đồng F0 (0–100)
      const f0ScoreRes = F0ScoringService.calculateF0Similarity(contour, currentRef, knnModel, selectedTone.id);
      setF0ScoreResult(f0ScoreRes);

      // E. Phản hồi sư phạm
      const neighborsInfo = toneRes.classification?.neighbors.map((n) => ({
        toneName: n.toneName,
        speaker: n.speaker,
        word: n.word,
        distance: n.distance,
      }));
      const assess = (
        topTone: string | null,
        probabilities: Record<string, number>,
        explanation: string,
        thresholds?: { matchMin?: number; mismatchMin?: number }
      ) =>
        FeedbackAdvisor.generateAssessment({
          targetTone: practiceTone,
          predictedToneName: topTone,
          probabilities,
          userContour: contour,
          refSample: currentRef,
          f0ScoreResult: f0ScoreRes,
          predictionExplanation: explanation,
          snrDb: vadResult?.snrDb,
          // Chữ chưa kiểm chứng: không bao giờ kết luận (ngưỡng không thể đạt) → luôn "chưa chắc", phát mẫu
          thresholds: syllableVerified ? thresholds : { matchMin: 2, mismatchMin: 2 },
          nearestNeighbors: neighborsInfo,
        });

      // Lần đọc này tự đủ chắc thì kết luận luôn; chỉ khi chưa đủ mới gộp với lần trước
      // (tránh trường hợp gộp với lần trước yếu làm kết quả khó đạt hơn đọc một lần).
      let usedTopTone = toneRes.topTone;
      let usedProbabilities = toneRes.probabilities;
      let assessment = assess(toneRes.topTone, toneRes.probabilities, toneRes.explanation);
      let usedPool = false;
      if (!assessment.isAiConfident && syllableVerified && canPool && curVotes && prevPool) {
        const pooled: Record<string, number> = {};
        for (const name of Object.keys(curVotes)) pooled[name] = curVotes[name] + (prevPool.votes[name] ?? 0);
        const total = Object.values(pooled).reduce((a, b) => a + b, 0) || 1;
        const ranked = Object.keys(pooled).sort((a, b) => pooled[b] - pooled[a] || curVotes[b] - curVotes[a]);
        usedTopTone = ranked[0];
        usedProbabilities = Object.fromEntries(Object.keys(pooled).map((n) => [n, pooled[n] / total]));
        // Ngưỡng gộp tính theo tỉ lệ phiếu (14/18, 18/18), vì giọng thật được tính nhiều phiếu hơn
        assessment = assess(
          usedTopTone,
          usedProbabilities,
          `Gộp 2 lần đọc: ${Math.round((100 * pooled[usedTopTone]) / total)}% phiếu là ${usedTopTone.toLowerCase()}. ` +
            `Lần này: ${toneRes.explanation}`,
          {
            matchMin: PRED_CONFIG.POOL_MATCH_MIN_VOTES / 18,
            mismatchMin: PRED_CONFIG.POOL_MISMATCH_MIN_VOTES / 18,
          }
        );
        usedPool = true;
      }
      setPooledCount(usedPool ? 2 : 1);

      setCurrentProbabilities(usedProbabilities);
      setTopToneName(usedTopTone);
      setTopToneScore(usedProbabilities[usedTopTone ?? ''] ?? 0);
      setFeedbackAssessment(assessment);

      // Chưa nghe thấy giọng đọc: chỉ nhắc đọc lại, không tính là một lượt luyện
      // (giữ nguyên phiếu đang chờ gộp, vì lượt này không có giọng đọc)
      if (isBackgroundOnly) {
        setPraiseVoiceText(null);
        setEncourageVoiceText(null);
        playCelebrationChime('encourage');
        return;
      }

      // Lần này vẫn chưa chắc → giữ phiếu của lần này để gộp với lần đọc kế tiếp; đã kết luận → xoá
      pendingPoolRef.current =
        !assessment.isAiConfident && curVotes && contour.isReliable
          ? { toneId: `${syllableId}:${selectedTone.id}`, votes: curVotes, at: Date.now() }
          : null;

      // G. Lưu lượt luyện vào localStorage
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;

      const isMatch =
        usedTopTone?.trim().toLowerCase() === selectedTone.name.trim().toLowerCase();

      let audioQuality: PracticeAttempt['audioQuality'] = 'good';
      if (!contour.isReliable) {
        audioQuality = 'unreliable_pitch';
      }

      const attempt: PracticeAttempt = {
        id: `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: Date.now(),
        dateStr,
        targetToneId: selectedTone.id,
        targetToneName: selectedTone.name,
        targetWord: practiceTone.word,
        predictedToneName: usedTopTone,
        confidence: assessment.confidence,
        top2Margin: assessment.top2Margin,
        isAiConfident: assessment.isAiConfident,
        isMatch,
        hasReliableF0: contour.isReliable,
        f0Score: f0ScoreRes.score,
        meanPitchHz: contour.meanPitchHz || undefined,
        audioQuality,
        adviceSummary: assessment.headline,
        engineMode: 'f0_knn',
      };

      ProgressStorage.saveAttempt(attempt);

      // H. Motivation Engine: Đánh giá và chọn thông điệp động viên
      const allUpdatedAttempts = ProgressStorage.getAllAttempts();
      const updatedStreak = ProgressStorage.getStreakInfo();
      const motMessage = MotivationEngine.evaluateAttempt(attempt, allUpdatedAttempts, updatedStreak);
      setMotivationMessage(motMessage);

      // Kích hoạt hiệu ứng ăn mừng hoặc giọng động viên của Bé Lạc.
      // Chỉ khen "đọc đúng" khi app thật sự kết luận đúng (trùng thanh VÀ đủ chắc chắn),
      // giống điều kiện hiển thị "Bé Lạc nghe được thanh …!". Khi "chưa chắc" thì chỉ động viên thử lại.
      const isConfirmedMatch = isMatch && assessment.isAiConfident;
      // Hành trình: chấm sao theo điểm F0 (0–30: 1 sao, 31–70: 2 sao, trên 70: 3 sao) cho đúng chữ và thanh của bài.
      // Điểm F0 và kNN vẫn tính như cũ; ở đây chỉ đổi điểm thành sao.
      // Riêng khi Bé Lạc đã chắc chắn nghe ra thanh khác thì không tính sao (tránh vừa báo sai vừa cho qua bài).
      const journeyLesson = findLesson(activeLessonId);
      let lessonJustCompleted = false;
      if (journeyLesson && journeyLesson.tone === selectedTone.id && journeyLesson.syllableId === syllableId) {
        const prevBest = JourneyProgress.load().lessons[journeyLesson.id]?.stars ?? 0;
        if (!contour.isReliable || typeof f0ScoreRes.score !== 'number') {
          setLessonResult({ stars: 0, bestStars: prevBest, completed: prevBest >= PASS_STARS, score: null, note: 'Chưa đo được cao độ, đọc lại rõ hơn nhé.' });
        } else if (assessment.isAiConfident && !isMatch) {
          setLessonResult({
            stars: 0,
            bestStars: prevBest,
            completed: prevBest >= PASS_STARS,
            score: f0ScoreRes.score,
            note: `Bé Lạc nghe giống ${usedTopTone?.toLowerCase() ?? 'thanh khác'}, lượt này chưa tính sao.`,
          });
        } else {
          const stars = starsFromF0Score(f0ScoreRes.score);
          const res = JourneyProgress.recordStars(journeyLesson.id, stars);
          lessonJustCompleted = res.completedNow;
          setLessonResult({
            stars,
            bestStars: res.bestStars,
            completed: res.bestStars >= PASS_STARS,
            score: f0ScoreRes.score,
            justCompleted: res.completedNow,
          });
        }
      }
      if (isConfirmedMatch) {
        setEncourageVoiceText(null);
        if (motMessage.celebrate) {
          setIsConfettiActive(true);
          if (motMessage.state === 'ten_attempts' || motMessage.state === 'three_day_streak') {
            playCelebrationChime('milestone');
          } else {
            playCelebrationChime('success');
          }
        } else {
          playCelebrationChime('success');
        }

        // Phát ngẫu nhiên 1 trong 5 file âm thanh MP3 cổ vũ người dùng khi đọc đúng
        window.setTimeout(() => {
          const chosenPraiseIdx = playRandomPraiseAudio();
          if (chosenPraiseIdx > 0 && chosenPraiseIdx <= PRAISE_VOICE_MESSAGES.length) {
            setPraiseVoiceText(PRAISE_VOICE_MESSAGES[chosenPraiseIdx - 1]);
          }
        }, 320);
      } else if (lessonJustCompleted) {
        // Vừa qua bài hành trình (đủ 2 sao theo điểm F0) nhưng Bé Lạc chưa đủ chắc để khen thanh:
        // báo hoàn thành bài bằng chuông, không phát mẫu (màn hình sẽ tự về đường học)
        setPraiseVoiceText(null);
        setEncourageVoiceText(null);
        playCelebrationChime('success');
      } else if (!assessment.isAiConfident) {
        // CHƯA CHẮC: không đưa chỉ dẫn sửa (kể cả lời động viên bằng giọng có ý "tìm điểm khác biệt").
        // Tự phát giọng mẫu để người học tự so, rồi đọc lại.
        setPraiseVoiceText(null);
        setEncourageVoiceText(null);
        playCelebrationChime('encourage');
        const toneId = selectedTone.id;
        autoSampleTimerRef.current = window.setTimeout(() => {
          autoSampleTimerRef.current = null;
          playToneAudio(toneId);
        }, 900);
      } else {
        setPraiseVoiceText(null);
        // Chắc chắn nhưng nghe giống thanh khác: động viên và gợi ý luyện lại
        // Phát âm thanh khích lệ nhẹ nhàng và ngẫu nhiên 1 trong 3 file audio hướng dẫn của Bé Lạc
        playCelebrationChime('encourage');
        window.setTimeout(() => {
          const chosenIdx = playRandomEncourageAudio();
          if (chosenIdx > 0 && chosenIdx <= ENCOURAGE_VOICE_MESSAGES.length) {
            setEncourageVoiceText(ENCOURAGE_VOICE_MESSAGES[chosenIdx - 1]);
          }
        }, 350);
      }

      refreshStorageData();
    } finally {
      setIsAnalyzing(false);
    }
  }, [selectedTone, practiceTone, syllableId, activeLessonId, refreshStorageData, knnModel]);

  // Xoá kết quả lượt trước trước khi chấm lượt mới (micro hoặc file tải lên)
  const resetForNewAttempt = () => {
    if (autoSampleTimerRef.current) {
      clearTimeout(autoSampleTimerRef.current);
      autoSampleTimerRef.current = null;
    }
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    setIsIntroActive(false);
    setIsAnalyzing(false);
    setPermissionError(null);
    setUserContour(null);
    setF0ScoreResult(null);
    setFeedbackAssessment(null);
    setTopToneName(null);
    setTopToneScore(0);
    setIsConfettiActive(false);
    setHasMyRecording(false);
    setUploadError(null);
    speechDetectedRef.current = false;
  };

  // Nghe giọng mẫu của từ đang luyện
  const handlePlayReference = () => {
    if (autoSampleTimerRef.current) {
      clearTimeout(autoSampleTimerRef.current);
      autoSampleTimerRef.current = null;
    }
    playToneAudio(selectedTone.id);
  };

  // Nghe lại giọng mình vừa đọc
  const handlePlayMyVoice = () => {
    if (autoSampleTimerRef.current) {
      clearTimeout(autoSampleTimerRef.current);
      autoSampleTimerRef.current = null;
    }
    const rec = speechEngineInstance.getLastRecordedAudio();
    if (rec) playRecordedVoice(rec.buffer, rec.sampleRate);
  };

  // So liền nhau: giọng mẫu rồi giọng mình
  const handleCompareVoices = () => {
    if (autoSampleTimerRef.current) {
      clearTimeout(autoSampleTimerRef.current);
      autoSampleTimerRef.current = null;
    }
    const rec = speechEngineInstance.getLastRecordedAudio();
    if (rec) playSampleThenMyVoice(selectedTone.id, rec.buffer, rec.sampleRate);
  };

  // Lưu bản thu nguyên gốc vừa đọc (để gửi kiểm tra khi kết quả lạ). Tên file ghi kèm từ, tần số micro và kết quả.
  const handleSaveRecording = () => {
    const raw = speechEngineInstance.getLastRawAudio();
    if (!raw) return;
    const result = feedbackAssessment?.predictedToneName
      ? `${feedbackAssessment.predictedToneName.replace('Thanh ', '')}-${Math.round((feedbackAssessment.confidence ?? 0) * 100)}`
      : 'chua-nghe-ro';
    const name = `ban-thu_${practiceTone.word}_${raw.sampleRate}Hz_${result}_${Date.now()}.wav`;
    const url = URL.createObjectURL(encodeWav(raw.buffer, raw.sampleRate));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // Chấm một file ghi âm có sẵn (để kiểm thử và demo dự phòng khi phòng ồn hoặc micro hỏng)
  const handleUploadAudioFile = async (file: File) => {
    if (isListening || isAnalyzing) return;
    resetForNewAttempt();
    setIsAnalyzing(true);
    try {
      const { buffer, sampleRate } = await decodeAudioFileToMono(file);
      speechEngineInstance.loadExternalAudio(buffer, sampleRate);
    } catch (err) {
      console.error('Không đọc được file âm thanh:', err);
      setIsAnalyzing(false);
      setUploadError('Không đọc được file âm thanh này. Hãy thử file WAV hoặc MP3.');
      return;
    }
    await finalizeRecognition();
  };

  // 4. Bắt đầu lắng nghe
  const handleStartListening = async () => {
    resetForNewAttempt();
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    setIsIntroActive(false);
    setIsAnalyzing(false);
    setPermissionError(null);
    setUserContour(null);
    setF0ScoreResult(null);
    setFeedbackAssessment(null);
    setTopToneName(null);
    setTopToneScore(0);
    setIsConfettiActive(false);
    speechDetectedRef.current = false;

    const started = await speechEngineInstance.startListening(
      handleFrameUpdate,
      (errType, message) => {
        setIsListening(false);
        setIsAnalyzing(false);
        if (errType === 'permission_denied') {
          setPermissionError(message);
        } else {
          setModelErrorMessage(message);
        }
      }
    );

    if (started) {
      setIsListening(true);
      listeningTimerRef.current = window.setTimeout(() => {
        finalizeRecognition();
      }, 1900);
    }
  };

  const handleStopListening = () => {
    finalizeRecognition();
  };

  const handleNextTone = () => {
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    const currentIndex = VIETNAMESE_TONES.findIndex((t) => t.id === selectedTone.id);
    const nextIndex = (currentIndex + 1) % VIETNAMESE_TONES.length;
    const nextTone = VIETNAMESE_TONES[nextIndex];
    setSelectedTone(nextTone);
    setUserContour(null);
    setF0ScoreResult(null);
    setFeedbackAssessment(null);
    setMotivationMessage(MotivationEngine.getReadyMessage(nextTone, streakInfo));
  };

  const handleSelectToneById = (toneId: ToneId) => {
    if (isListening) return;
    stopAnyVoiceAudio();
    setEncourageVoiceText(null);
    setPraiseVoiceText(null);
    const tone = VIETNAMESE_TONES.find((t) => t.id === toneId);
    if (tone) {
      setSelectedTone(tone);
      setUserContour(null);
      setF0ScoreResult(null);
      setFeedbackAssessment(null);
      setMotivationMessage(MotivationEngine.getReadyMessage(tone, streakInfo));
    }
  };

  const handleClearHistory = () => {
    ProgressStorage.clearHistory();
    refreshStorageData();
    setMotivationMessage(
      MotivationEngine.getReadyMessage(selectedTone, {
        currentStreak: 0,
        isActiveToday: false,
        lastActiveDate: null,
        totalDaysActive: 0,
      })
    );
  };

  const handleToggleSoundFx = () => {
    const next = !soundFxEnabled;
    setSoundFxEnabled(next);
    setSoundFxEnabledState(next);
  };

  const nextRecommendation = ProgressStorage.getNextRecommendedTone();
  const todayDateStr = new Date().toISOString().slice(0, 10);
  const todayAttemptsCount = historyAttempts.filter((a) => a.dateStr === todayDateStr).length;

  return (
    <>
      {currentRoute === '/' ? (
        <VietToneHomeEmbedded
          onOpenLearning={(toneId) => handleNavigate('/app', toneId)}
          onOpenArchitecture={() => setIsArchitectureOpen(true)}
        />
      ) : currentRoute === '/hanh-trinh' ? (
        <JourneyPage
          onGoHome={() => handleNavigate('/')}
          onGoPractice={() => {
            setActiveLessonId(null);
            setSyllableId('ma');
            handleNavigate('/app');
          }}
          onStartLesson={handleStartJourneyLesson}
          onOpenGuide={() => setIsGuideOpen(true)}
          soundFxEnabled={soundFxEnabled}
          onToggleSoundFx={handleToggleSoundFx}
        />
      ) : (
        <div className="min-h-screen bg-[url('/assets/practice-bg.jpg')] bg-cover bg-center bg-no-repeat bg-fixed relative flex flex-col font-['Be_Vietnam_Pro',sans-serif] text-white selection:bg-red-500 selection:text-white">
          {/* Lớp phủ gradient nhẹ giúp tăng chiều sâu và độ tương phản */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60 pointer-events-none -z-0" />

          {/* Hiệu ứng pháo hoa hoa giấy ăn mừng nhẹ nhàng */}
          <ConfettiEffect
            active={isConfettiActive}
            onComplete={() => setIsConfettiActive(false)}
          />

          {/* 1. Header Tối Giản */}
          <MinimalHeader
            onGoHome={() => handleNavigate('/')}
            onOpenJourney={() => handleOpenJourney()}
            onOpenAnalysis={() => setIsAnalysisOpen(true)}
            onOpenRoadmap={() => setIsRoadmapOpen(true)}
            onOpenProgress={() => setIsProgressOpen(true)}
            onOpenAchievements={() => setIsAchievementsOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenGuide={() => setIsGuideOpen(true)}
            onOpenArchitecture={() => setIsArchitectureOpen(true)}
            streakInfo={streakInfo}
            soundFxEnabled={soundFxEnabled}
            onToggleSoundFx={handleToggleSoundFx}
            isModelReady={isModelReady}
            hasRecentAttempt={Boolean(feedbackAssessment)}
          />

          {/* 2. Main Immersive Learning Content (Không cuộn dài, Bé Lạc trung tâm) */}
          <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-3.5 sm:px-6 py-3 sm:py-5 flex flex-col justify-between items-center gap-3">
            {/* A. Bé Lạc trung tâm & Thanh mục tiêu */}
            <BeLacHeroCenter
              selectedTone={practiceTone}
              isListening={isListening}
              isAnalyzing={isAnalyzing}
              audioVolume={audioVolume}
              assessment={feedbackAssessment}
              permissionError={permissionError}
              isIntroActive={isIntroActive}
              onIntroComplete={() => setIsIntroActive(false)}
            />

            {/* Bài của Hành trình xuyên Việt (nếu mở từ đường học) */}
            {(() => {
              const lesson = findLesson(activeLessonId);
              if (!lesson) return null;
              const station = findStation(lesson.stationId);
              const matches = lesson.tone === selectedTone.id && lesson.syllableId === syllableId;
              return (
                <div className="w-full max-w-2xl mx-auto mb-3 px-4 py-2.5 rounded-2xl bg-slate-950/55 border border-amber-300/30 backdrop-blur-md flex items-center gap-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold tracking-widest uppercase text-amber-300 truncate">
                      Hành trình · Trạm {station?.index} · {station?.name}
                    </p>
                    {lessonResult ? (
                      <p className="font-bold text-white">
                        <span className="text-yellow-300" aria-label={`${lessonResult.stars} sao`}>
                          {'★'.repeat(lessonResult.stars)}
                          <span className="text-white/35">{'★'.repeat(3 - lessonResult.stars)}</span>
                        </span>{' '}
                        {lessonResult.note
                          ? lessonResult.note
                          : lessonResult.completed
                            ? `Điểm F0 ${Math.round(lessonResult.score ?? 0)} · qua bài!`
                            : `Điểm F0 ${Math.round(lessonResult.score ?? 0)} · cần từ 31 điểm (2 sao) để qua bài`}
                      </p>
                    ) : (
                      <p className="font-bold text-white truncate">
                        {lesson.title}
                        {!matches && <span className="font-normal text-amber-200/90"> · đang luyện chữ khác, quay lại "{lesson.word}" để tính bài</span>}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenJourney()}
                    className="shrink-0 min-h-[44px] px-4 rounded-xl font-bold text-white bg-gradient-to-r from-[#EF233C] to-[#FF9100] shadow-[0_3px_0_#8f1424] cursor-pointer"
                  >
                    Về hành trình
                  </button>
                </div>
              );
            })()}

            {/* Thẻ hoàn thành bài hành trình (tự về đường học sau vài giây) */}
            {lessonResult?.justCompleted && (() => {
              const lesson = findLesson(activeLessonId);
              if (!lesson) return null;
              return (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/55" role="alertdialog" aria-modal="true" aria-labelledby="vt-lesson-done">
                  <div className="vt-card vt-dialog-in w-full max-w-sm p-6 text-center text-white">
                    <div className="flex justify-center gap-1 text-5xl" aria-label={`${lessonResult.bestStars} sao`}>
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          className={i < lessonResult.bestStars ? 'text-yellow-300 vt-star-in' : 'text-white/25'}
                          style={{ animationDelay: `${0.15 + i * 0.25}s` }}
                        >
                          ★
                        </span>
                      ))}
                    </div>
                    <h2 id="vt-lesson-done" className="vt-font-display text-2xl mt-3">Hoàn thành bài!</h2>
                    <p className="text-sm text-white/80 mt-1">
                      {lesson.word ? `Chữ "${lesson.word}"` : lesson.title} · điểm F0 {Math.round(lessonResult.score ?? 0)} · +{lesson.xp} XP
                    </p>
                    <p className="text-xs text-amber-200/90 mt-3">Đã ghi vào hộ chiếu. Đang về đường học…</p>
                    <button type="button" className="vt-btn-primary w-full mt-4" onClick={() => handleOpenJourney(true)} autoFocus>
                      VỀ ĐƯỜNG HỌC NGAY
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* B. Khung hội thoại Bé Lạc (Microphone & KẾT QUẢ AI TRỰC TIẾP) */}
            <BeLacDialogueBox
              selectedTone={practiceTone}
              isListening={isListening}
              audioVolume={audioVolume}
              permissionError={permissionError}
              onStartListening={handleStartListening}
              onStopListening={handleStopListening}
              onRetryPermission={handleStartListening}
              assessment={feedbackAssessment}
              userContour={userContour}
              f0ScoreResult={f0ScoreResult}
              onOpenAnalysis={() => setIsAnalysisOpen(true)}
              onPlayReference={handlePlayReference}
              onPlayMyVoice={handlePlayMyVoice}
              onCompareVoices={handleCompareVoices}
              pooledCount={pooledCount}
              isVerifiedWord={isVerifiedWord}
              neededShare={pooledCount >= 2 ? PRED_CONFIG.POOL_MATCH_MIN_VOTES / 18 : PRED_CONFIG.AI_CONFIDENT_TOP1_MIN}
              hasMyRecording={hasMyRecording}
              onUploadAudioFile={handleUploadAudioFile}
              onSaveRecording={handleSaveRecording}
              uploadError={uploadError}
              isAnalyzing={isAnalyzing}
              encourageVoiceText={encourageVoiceText}
              praiseVoiceText={praiseVoiceText}
            />

            {/* C. Sáu thẻ thanh điệu dưới cùng (ma, má, mà, mả, mã, mạ) */}
            <SixToneCardsBottom
              selectedTone={practiceTone}
              syllableId={syllableId}
              onSelectTone={(tone) => {
                if (isListening) return;
                stopAnyVoiceAudio();
                setEncourageVoiceText(null);
                setPraiseVoiceText(null);
                setSelectedTone(tone);
                setUserContour(null);
                setF0ScoreResult(null);
                setFeedbackAssessment(null);
                setMotivationMessage(MotivationEngine.getReadyMessage(tone, streakInfo));
              }}
              disabled={isListening}
            />

            {/* Thông báo nếu không tải được bộ mẫu F0 */}
            {modelErrorMessage && (
              <div className="w-full p-2.5 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs sm:text-sm flex items-center gap-2 shadow-xs backdrop-blur-md">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="truncate">
                  {modelErrorMessage}. Chưa thể nhận diện thanh điệu.
                </span>
                <button
                  type="button"
                  onClick={() => initModel()}
                  className="ml-auto shrink-0 px-2 py-0.5 rounded-lg bg-amber-400/30 hover:bg-amber-400/50 text-amber-100 font-semibold cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            {/* Footer Quyền riêng tư */}
            <div className="w-full pt-1.5 pb-1 flex items-center justify-center gap-2 text-center text-xs sm:text-sm text-white/75">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Âm thanh được phân tích trực tiếp trên thiết bị của bạn, tuyệt đối bảo mật.
              </span>
            </div>
          </main>
        </div>
      )}

      {/* ================= 5 POPUP / MODAL CHUYÊN BIỆT ================= */}

      {/* POPUP 1 – Phân tích AI & Đường nét F0 */}
      <AnalysisModal
        isOpen={isAnalysisOpen}
        onClose={() => setIsAnalysisOpen(false)}
        selectedTone={practiceTone}
        currentProbabilities={currentProbabilities}
        topToneName={topToneName}
        topToneScore={topToneScore}
        userContour={userContour}
        refSample={refSample}
        f0ScoreResult={f0ScoreResult}
        feedbackAssessment={feedbackAssessment}
        isListening={isListening}
        onRetry={handleStartListening}
        onNextTone={handleNextTone}
        onOpenTeacherModal={() => setIsTeacherModalOpen(true)}
      />

      {/* POPUP 2 – Lộ trình học tập */}
      <RoadmapModal
        isOpen={isRoadmapOpen}
        onClose={() => setIsRoadmapOpen(false)}
        stats={roadmapStats}
        nextRecommended={nextRecommendation}
        streakInfo={streakInfo}
        onSelectToneId={handleSelectToneById}
      />

      {/* POPUP 3 – Tiến bộ của tôi & Lịch sử */}
      <ProgressModal
        isOpen={isProgressOpen}
        onClose={() => setIsProgressOpen(false)}
        attempts={historyAttempts}
        stats={roadmapStats}
        recent7Days={recent7Days}
        streakInfo={streakInfo}
        badges={milestoneBadges}
        onClearHistory={handleClearHistory}
        onSelectAttemptTone={handleSelectToneById}
      />

      {/* POPUP 4 – Thành tích & Streak */}
      <AchievementsModal
        isOpen={isAchievementsOpen}
        onClose={() => setIsAchievementsOpen(false)}
        streakInfo={streakInfo}
        badges={milestoneBadges}
        todayAttemptsCount={todayAttemptsCount}
      />

      {/* POPUP 5 – Cài đặt hệ thống */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        soundFxEnabled={soundFxEnabled}
        onToggleSoundFx={handleToggleSoundFx}
        onOpenTeacherModal={() => setIsTeacherModalOpen(true)}
        onOpenArchitecture={() => setIsArchitectureOpen(true)}
        onOpenModelSettings={() => setIsModelUrlModalOpen(true)}
        onClearHistory={handleClearHistory}
        isModelReady={isModelReady}
        hasModelError={Boolean(modelErrorMessage)}
        modelSummary={
          knnModel
            ? `${knnModel.samples.length} mẫu · ${knnModel.source} · k = ${knnModel.k}`
            : modelErrorMessage || 'Đang tải bộ mẫu F0...'
        }
      />

      {/* Modal thông tin bộ mẫu F0 */}
      <ModelSettingsModal
        isOpen={isModelUrlModalOpen}
        onClose={() => setIsModelUrlModalOpen(false)}
        model={knnModel}
        modelError={modelErrorMessage}
        onReload={() => initModel()}
        onOpenTeacherModal={() => setIsTeacherModalOpen(true)}
        onOpenArchitecture={() => setIsArchitectureOpen(true)}
      />

      {/* Modal Hướng dẫn 6 thanh điệu */}
      <PitchGuideInfo
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />

      {/* Modal Quản lý Mẫu chuẩn Giáo viên */}
      <TeacherReferenceModal
        isOpen={isTeacherModalOpen}
        onClose={() => setIsTeacherModalOpen(false)}
        onSamplesUpdated={() => {
          updateCurrentRefSample(selectedTone.id);
          refreshStorageData();
        }}
      />

      {/* Modal Sơ đồ Kiến trúc & Luồng xử lý */}
      <ArchitectureModal
        isOpen={isArchitectureOpen}
        onClose={() => setIsArchitectureOpen(false)}
      />
    </>
  );
}
