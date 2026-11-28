/**
 * Lưu tiến độ Hành trình xuyên Việt trên trình duyệt (khoá riêng, không đụng các khoá có sẵn).
 * Không chấm điểm: chỉ ghi lại số sao suy ra từ điểm F0 mà màn luyện đọc đã tính.
 *
 * Quy tắc:
 *  - Mỗi lượt đọc hợp lệ cho 1–3 sao (theo điểm F0); bài giữ số sao cao nhất.
 *  - Bài "hoàn thành" khi đạt từ 2 sao → vào hộ chiếu, mở khoá bài kế tiếp, Bé Lạc đi tới bài đó.
 *  - Người học có thể tự mở khoá một bài bất kỳ để học trước.
 */
import { JOURNEY_LESSONS, JOURNEY_STATIONS, lessonsOfStation } from '../data/journey';

const KEY = 'viettone_journey_progress_v1';
const JUST_KEY = 'viettone_journey_just_completed';

/** Số sao tối thiểu để tính là hoàn thành bài */
export const PASS_STARS = 2;

export interface JourneyProgressData {
  lessons: Record<string, { stars: number; completedAt: number }>;
  xp: number;
  seenStations: string[];
  /** Các bài người học tự mở khoá để học trước */
  unlocked: string[];
  /** Bài hoàn thành gần nhất (để Bé Lạc đi tiếp từ đó) */
  lastCompleted: string | null;
}

export interface JustCompleted {
  lessonId: string;
  stars: number;
  stationCompleted: boolean;
  /** Bài kế tiếp vừa được mở khoá (để chạy hiệu ứng chìa khoá) */
  unlockedLessonId: string | null;
}

function empty(): JourneyProgressData {
  return { lessons: {}, xp: 0, seenStations: [], unlocked: [], lastCompleted: null };
}

const indexOf = (id: string | null | undefined) => JOURNEY_LESSONS.findIndex((l) => l.id === id);

export const JourneyProgress = {
  load(): JourneyProgressData {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return empty();
      const d = JSON.parse(raw) as Partial<JourneyProgressData>;
      return {
        lessons: d.lessons ?? {},
        xp: d.xp ?? 0,
        seenStations: d.seenStations ?? [],
        unlocked: d.unlocked ?? [],
        lastCompleted: d.lastCompleted ?? null,
      };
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

  stars(d: JourneyProgressData, lessonId: string) {
    return d.lessons[lessonId]?.stars ?? 0;
  },

  isDone(d: JourneyProgressData, lessonId: string) {
    return this.stars(d, lessonId) >= PASS_STARS;
  },

  isUnlocked(d: JourneyProgressData, lessonId: string) {
    const idx = indexOf(lessonId);
    if (idx < 0) return false;
    if (idx === 0 || this.isDone(d, lessonId) || d.unlocked.includes(lessonId)) return true;
    return this.isDone(d, JOURNEY_LESSONS[idx - 1].id);
  },

  /**
   * Bài đang học (chỗ Bé Lạc đứng): bài mở khoá, chưa xong, đầu tiên tính từ bài vừa hoàn thành;
   * nếu không có thì bài mở khoá chưa xong đầu tiên của cả hành trình.
   */
  currentLessonId(d: JourneyProgressData): string | null {
    const open = (l: (typeof JOURNEY_LESSONS)[number]) => !this.isDone(d, l.id) && this.isUnlocked(d, l.id);
    const from = indexOf(d.lastCompleted);
    const after = from >= 0 ? JOURNEY_LESSONS.slice(from + 1).find(open) : undefined;
    const l = after ?? JOURNEY_LESSONS.find(open);
    return l ? l.id : null;
  },

  isStationDone(d: JourneyProgressData, stationId: string) {
    return lessonsOfStation(stationId).every((l) => this.isDone(d, l.id));
  },

  /** Người học chọn "Có" ở bảng hỏi: mở khoá bài để học trước */
  unlock(lessonId: string) {
    const d = this.load();
    if (indexOf(lessonId) < 0 || d.unlocked.includes(lessonId)) return;
    d.unlocked.push(lessonId);
    this.save(d);
  },

  /**
   * Ghi số sao của một lượt đọc (giữ số sao cao nhất).
   * Đạt từ 2 sao lần đầu → hoàn thành: cộng XP, mở bài kế tiếp, đánh dấu để đường học chạy hiệu ứng.
   */
  recordStars(lessonId: string, stars: number): { bestStars: number; completedNow: boolean; stationCompleted: boolean } {
    const d = this.load();
    const idx = indexOf(lessonId);
    if (idx < 0) return { bestStars: 0, completedNow: false, stationCompleted: false };
    const lesson = JOURNEY_LESSONS[idx];
    const wasDone = this.isDone(d, lessonId);
    const stationWasDone = this.isStationDone(d, lesson.stationId);
    const next = JOURNEY_LESSONS[idx + 1];
    const nextWasLocked = !!next && !this.isUnlocked(d, next.id);
    const prev = d.lessons[lessonId];
    const bestStars = Math.max(stars, prev?.stars ?? 0);
    d.lessons[lessonId] = { stars: bestStars, completedAt: Date.now() };
    const completedNow = !wasDone && bestStars >= PASS_STARS;
    if (completedNow) {
      d.xp += lesson.xp;
      d.lastCompleted = lessonId;
    }
    this.save(d);
    const stationCompleted = !stationWasDone && this.isStationDone(d, lesson.stationId);
    if (bestStars >= PASS_STARS && (completedNow || stars > (prev?.stars ?? 0))) {
      const just: JustCompleted = {
        lessonId,
        stars: bestStars,
        stationCompleted,
        unlockedLessonId: completedNow && nextWasLocked ? next.id : null,
      };
      try {
        sessionStorage.setItem(JUST_KEY, JSON.stringify(just));
      } catch {
        // bỏ qua
      }
    }
    return { bestStars, completedNow, stationCompleted };
  },

  markStationSeen(stationId: string) {
    const d = this.load();
    if (!d.seenStations.includes(stationId)) {
      d.seenStations.push(stationId);
      this.save(d);
    }
  },

  /** Xem (không xoá) thông tin "vừa hoàn thành" */
  peekJustCompleted(): JustCompleted | null {
    try {
      const raw = sessionStorage.getItem(JUST_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /** Đọc và xoá thông tin "vừa hoàn thành" để chạy hiệu ứng một lần */
  takeJustCompleted(): JustCompleted | null {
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

/** Số sao theo điểm giống đường cao độ F0 (0–100): 0–30 → 1 sao, 31–70 → 2 sao, trên 70 → 3 sao */
export function starsFromF0Score(f0Score: number | null | undefined): number {
  const s = typeof f0Score === 'number' ? Math.round(f0Score) : 0;
  if (s <= 30) return 1;
  if (s <= 70) return 2;
  return 3;
}
