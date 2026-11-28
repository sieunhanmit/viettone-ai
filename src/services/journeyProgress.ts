/**
 * Lưu tiến độ Hành trình xuyên Việt trên trình duyệt (khoá riêng, không đụng các khoá có sẵn).
 * Không chấm điểm: chỉ ghi lại kết quả mà màn luyện đọc (F0 + kNN) đã kết luận.
 */
import { JOURNEY_LESSONS, JOURNEY_STATIONS, lessonsOfStation } from '../data/journey';

const KEY = 'viettone_journey_progress_v1';
const JUST_KEY = 'viettone_journey_just_completed';

export interface JourneyProgressData {
  lessons: Record<string, { stars: number; completedAt: number }>;
  xp: number;
  seenStations: string[];
}

function empty(): JourneyProgressData {
  return { lessons: {}, xp: 0, seenStations: [] };
}

export const JourneyProgress = {
  load(): JourneyProgressData {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return empty();
      const d = JSON.parse(raw) as Partial<JourneyProgressData>;
      return { lessons: d.lessons ?? {}, xp: d.xp ?? 0, seenStations: d.seenStations ?? [] };
    } catch {
      return empty();
    }
  },

  save(d: JourneyProgressData) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch {
      // Bộ nhớ trình duyệt bị chặn: bỏ qua
    }
  },

  isDone(d: JourneyProgressData, lessonId: string) {
    return !!d.lessons[lessonId];
  },

  /** Bài đang học = bài đầu tiên chưa xong theo thứ tự hành trình */
  currentLessonId(d: JourneyProgressData): string | null {
    const l = JOURNEY_LESSONS.find((x) => !d.lessons[x.id]);
    return l ? l.id : null;
  },

  isUnlocked(d: JourneyProgressData, lessonId: string) {
    const idx = JOURNEY_LESSONS.findIndex((l) => l.id === lessonId);
    if (idx < 0) return false;
    return JOURNEY_LESSONS.slice(0, idx).every((l) => d.lessons[l.id]);
  },

  isStationDone(d: JourneyProgressData, stationId: string) {
    return lessonsOfStation(stationId).every((l) => d.lessons[l.id]);
  },

  /** Ghi nhận hoàn thành (giữ số sao cao nhất). Trả về { firstTime, stationCompleted }. */
  complete(lessonId: string, stars: number): { firstTime: boolean; stationCompleted: boolean } {
    const d = this.load();
    const lesson = JOURNEY_LESSONS.find((l) => l.id === lessonId);
    if (!lesson) return { firstTime: false, stationCompleted: false };
    const prev = d.lessons[lessonId];
    const firstTime = !prev;
    const stationWasDone = this.isStationDone(d, lesson.stationId);
    d.lessons[lessonId] = { stars: Math.max(stars, prev?.stars ?? 0), completedAt: Date.now() };
    if (firstTime) d.xp += lesson.xp;
    this.save(d);
    const stationCompleted = !stationWasDone && this.isStationDone(d, lesson.stationId);
    try {
      sessionStorage.setItem(JUST_KEY, JSON.stringify({ lessonId, stationCompleted, stars: d.lessons[lessonId].stars }));
    } catch {
      // bỏ qua
    }
    return { firstTime, stationCompleted };
  },

  markStationSeen(stationId: string) {
    const d = this.load();
    if (!d.seenStations.includes(stationId)) {
      d.seenStations.push(stationId);
      this.save(d);
    }
  },

  /** Đọc và xoá thông tin "vừa hoàn thành" để chạy hiệu ứng một lần */
  takeJustCompleted(): { lessonId: string; stationCompleted: boolean; stars: number } | null {
    try {
      const raw = sessionStorage.getItem(JUST_KEY);
      if (!raw) return null;
      sessionStorage.removeItem(JUST_KEY);
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  totalLessons: JOURNEY_LESSONS.length,
  totalStations: JOURNEY_STATIONS.length,
};

/** Số sao từ kết quả màn luyện đọc: đã được Bé Lạc khen = 1 sao, điểm giống đường F0 cao thêm sao */
export function starsFromResult(f0Score: number | null | undefined): number {
  const s = typeof f0Score === 'number' ? f0Score : 0;
  return 1 + (s >= 70 ? 1 : 0) + (s >= 85 ? 1 : 0);
}
