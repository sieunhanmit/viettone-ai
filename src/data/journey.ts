/**
 * Hành trình xuyên Việt: 15 trạm danh lam thắng cảnh, Bắc → Trung → Nam.
 *
 * Mỗi bài luyện chỉ chọn CHỮ + THANH rồi mở màn luyện đọc hiện có; việc chấm vẫn do
 * bộ nhận diện F0 + kNN đảm nhiệm (không có logic chấm riêng ở đây).
 * Chỉ dùng các chữ đã kiểm chứng (PRACTICE_SYLLABLES có verified = true).
 */
import type { ToneId } from '../types';
import { PRACTICE_SYLLABLES } from './tones';

export type RegionId = 'bac' | 'trung' | 'nam';

export const REGIONS: Record<RegionId, { name: string; short: string }> = {
  bac: { name: 'Miền Bắc', short: 'MIỀN BẮC' },
  trung: { name: 'Miền Trung', short: 'MIỀN TRUNG' },
  nam: { name: 'Miền Nam', short: 'MIỀN NAM' },
};

export interface JourneyStation {
  id: string;
  index: number; // 1..15
  name: string;
  region: RegionId;
  /** Tên file ảnh trong public/assets/landmarks/ (thử .webp, .png rồi .svg) */
  landmark: string;
  /** Lời Bé Lạc khi vào trạm lần đầu */
  greeting: string;
}

export type LessonKind = 'word' | 'review' | 'chest' | 'challenge';

export interface JourneyLesson {
  id: string;
  stationId: string;
  kind: LessonKind;
  title: string;
  description: string;
  /** Chữ và thanh để luyện (không có với rương) */
  syllableId?: string;
  tone?: ToneId;
  word?: string;
  xp: number;
}

const STATION_LIST: Omit<JourneyStation, 'index'>[] = [
  { id: 'ho-guom', name: 'Hồ Gươm – Tháp Rùa', region: 'bac', landmark: 'ho-guom', greeting: 'Đến Hồ Gươm nào!' },
  { id: 'van-mieu', name: 'Văn Miếu', region: 'bac', landmark: 'van-mieu', greeting: 'Cùng ghé Văn Miếu học chữ nhé!' },
  { id: 'chua-mot-cot', name: 'Chùa Một Cột', region: 'bac', landmark: 'chua-mot-cot', greeting: 'Chùa Một Cột đẹp quá!' },
  { id: 'ha-long', name: 'Vịnh Hạ Long', region: 'bac', landmark: 'ha-long', greeting: 'Ra Vịnh Hạ Long thôi!' },
  { id: 'sa-pa', name: 'Ruộng bậc thang Sa Pa', region: 'bac', landmark: 'sa-pa', greeting: 'Lên Sa Pa ngắm ruộng bậc thang!' },
  { id: 'phong-nha', name: 'Động Phong Nha', region: 'trung', landmark: 'phong-nha', greeting: 'Vào Động Phong Nha nào!' },
  { id: 'hue', name: 'Cố đô Huế', region: 'trung', landmark: 'hue', greeting: 'Chào Cố đô Huế!' },
  { id: 'cau-rong', name: 'Cầu Rồng Đà Nẵng', region: 'trung', landmark: 'cau-rong', greeting: 'Cầu Rồng sắp phun lửa kìa!' },
  { id: 'hoi-an', name: 'Phố cổ Hội An', region: 'trung', landmark: 'hoi-an', greeting: 'Hội An lung linh đèn lồng!' },
  { id: 'nha-trang', name: 'Tháp Bà Nha Trang', region: 'trung', landmark: 'nha-trang', greeting: 'Đến Nha Trang rồi!' },
  { id: 'da-lat', name: 'Hồ Xuân Hương Đà Lạt', region: 'nam', landmark: 'da-lat', greeting: 'Đà Lạt mát lạnh nè!' },
  { id: 'duc-ba', name: 'Nhà thờ Đức Bà', region: 'nam', landmark: 'duc-ba', greeting: 'Sài Gòn đây rồi!' },
  { id: 'cai-rang', name: 'Chợ nổi Cái Răng', region: 'nam', landmark: 'cai-rang', greeting: 'Đi chợ nổi Cái Răng nào!' },
  { id: 'phu-quoc', name: 'Đảo Phú Quốc', region: 'nam', landmark: 'phu-quoc', greeting: 'Ra đảo Phú Quốc thôi!' },
  { id: 'ca-mau', name: 'Mũi Cà Mau', region: 'nam', landmark: 'ca-mau', greeting: 'Về tới Mũi Cà Mau rồi!' },
];

export const JOURNEY_STATIONS: JourneyStation[] = STATION_LIST.map((s, i) => ({ ...s, index: i + 1 }));

const TONE_ORDER: ToneId[] = ['ngang', 'sac', 'huyen', 'hoi', 'nga', 'nang'];
const TONE_LABEL: Record<ToneId, string> = {
  ngang: 'thanh ngang',
  sac: 'thanh sắc',
  huyen: 'thanh huyền',
  hoi: 'thanh hỏi',
  nga: 'thanh ngã',
  nang: 'thanh nặng',
};

const VERIFIED = PRACTICE_SYLLABLES.filter((s) => s.verified);

function wordLesson(station: JourneyStation, n: number, syllableId: string, tone: ToneId, kind: LessonKind = 'word'): JourneyLesson {
  const syl = VERIFIED.find((s) => s.id === syllableId) ?? VERIFIED[0];
  const word = syl.words[tone];
  const base = { id: `${station.id}-${n}`, stationId: station.id, syllableId: syl.id, tone, word };
  if (kind === 'review') {
    return { ...base, kind, title: 'Ôn tập', description: `Ôn lại chữ "${word}" (${TONE_LABEL[tone]}) đã học ở trạm này.`, xp: 10 };
  }
  if (kind === 'challenge') {
    return { ...base, kind, title: 'Thử thách cuối trạm', description: `Đọc chuẩn chữ "${word}" (${TONE_LABEL[tone]}) để nhận tem ${station.name}.`, xp: 20 };
  }
  return { ...base, kind, title: `Chữ "${word}"`, description: `Luyện ${TONE_LABEL[tone]} với chữ "${word}".`, xp: 10 };
}

/**
 * Mỗi trạm 7 bài: 2 chữ → rương → 2 chữ → ôn tập → thử thách.
 * Chữ của trạm luân phiên ma, na, va, me; thanh xoay vòng để trạm nào cũng gặp đủ các thanh.
 */
function buildLessons(): JourneyLesson[] {
  const out: JourneyLesson[] = [];
  JOURNEY_STATIONS.forEach((st, i) => {
    const syl = VERIFIED[i % VERIFIED.length].id;
    const t = (k: number) => TONE_ORDER[(i * 2 + k) % TONE_ORDER.length];
    out.push(wordLesson(st, 1, syl, t(0)));
    out.push(wordLesson(st, 2, syl, t(1)));
    out.push({ id: `${st.id}-3`, stationId: st.id, kind: 'chest', title: 'Rương thưởng', description: 'Mở rương để nhận thêm điểm kinh nghiệm.', xp: 20 });
    out.push(wordLesson(st, 4, syl, t(2)));
    out.push(wordLesson(st, 5, syl, t(3)));
    out.push(wordLesson(st, 6, syl, t(0), 'review'));
    // Thử thách: thanh khó (hỏi hoặc ngã)
    out.push(wordLesson(st, 7, syl, i % 2 === 0 ? 'nga' : 'hoi', 'challenge'));
  });
  return out;
}

export const JOURNEY_LESSONS: JourneyLesson[] = buildLessons();

export function lessonsOfStation(stationId: string): JourneyLesson[] {
  return JOURNEY_LESSONS.filter((l) => l.stationId === stationId);
}

export function findLesson(id: string | null | undefined): JourneyLesson | undefined {
  return id ? JOURNEY_LESSONS.find((l) => l.id === id) : undefined;
}

export function findStation(id: string): JourneyStation | undefined {
  return JOURNEY_STATIONS.find((s) => s.id === id);
}
