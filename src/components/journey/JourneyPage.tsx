/**
 * Hành trình xuyên Việt: đường học kiểu Duolingo qua 15 trạm danh lam thắng cảnh.
 * Chỉ là giao diện: mỗi bài mở màn luyện đọc hiện có; chấm điểm vẫn do F0 + kNN đảm nhiệm.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Home, Map, Mic, Stamp, Volume2, VolumeX, X, Zap, Mountain, Landmark, Waves } from 'lucide-react';
import { JOURNEY_LESSONS, JOURNEY_STATIONS, REGIONS, lessonsOfStation, JourneyLesson, RegionId } from '../../data/journey';
import { JourneyProgress, JourneyProgressData } from '../../services/journeyProgress';
import { StationBlock } from './StationBlock';
import type { NodeState } from './PathNode';
import { ConfettiEffect } from '../ConfettiEffect';
import { playToneAudio, setActiveSyllable } from '../../utils/audioSynthesizer';

interface JourneyPageProps {
  onGoHome: () => void;
  onGoPractice: () => void;
  onStartLesson: (lesson: JourneyLesson) => void;
  onOpenGuide: () => void;
  soundFxEnabled: boolean;
  onToggleSoundFx: () => void;
}

const REGION_ICON: Record<RegionId, React.ElementType> = { bac: Mountain, trung: Landmark, nam: Waves };

const BOKEH = Array.from({ length: 14 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: `${Math.round(r(1) * 100)}%`,
    top: `${Math.round(r(2) * 100)}%`,
    size: Math.round(6 + r(3) * 54),
    opacity: 0.1 + r(4) * 0.25,
    dur: `${Math.round(24 + r(5) * 24)}s`,
    dx: `${Math.round((r(6) - 0.5) * 60)}px`,
    dy: `${Math.round(-20 - r(7) * 50)}px`,
  };
});

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  useEffect(() => {
    const on = () => setM(window.innerWidth < 640);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return m;
}

export const JourneyPage: React.FC<JourneyPageProps> = ({
  onGoHome,
  onGoPractice,
  onStartLesson,
  onOpenGuide,
  soundFxEnabled,
  onToggleSoundFx,
}) => {
  const isMobile = useIsMobile();
  const [progress, setProgress] = useState<JourneyProgressData>(() => JourneyProgress.load());
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const [lockedToastId, setLockedToastId] = useState<string | null>(null);
  const [popLessonId, setPopLessonId] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(false);
  const [stationDoneCard, setStationDoneCard] = useState<string | null>(null);
  const [passportOpen, setPassportOpen] = useState(false);
  const [viewStationId, setViewStationId] = useState<string>(JOURNEY_STATIONS[0].id);
  const [bannerStationId, setBannerStationId] = useState<string>(JOURNEY_STATIONS[0].id);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [backBtn, setBackBtn] = useState<'up' | 'down' | null>(null);
  const [greeting, setGreeting] = useState<string | null>(null);

  const stationEls = useRef<Record<string, HTMLElement | null>>({});
  const currentLessonId = JourneyProgress.currentLessonId(progress);
  const currentLesson = JOURNEY_LESSONS.find((l) => l.id === currentLessonId);
  const currentStationId = currentLesson?.stationId ?? JOURNEY_STATIONS[JOURNEY_STATIONS.length - 1].id;
  const doneCount = Object.keys(progress.lessons).length;
  const stamps = JOURNEY_STATIONS.filter((s) => JourneyProgress.isStationDone(progress, s.id));

  const getState = useCallback(
    (l: JourneyLesson): NodeState => {
      if (progress.lessons[l.id]) return 'done';
      if (l.id === currentLessonId) return 'current';
      return JourneyProgress.isUnlocked(progress, l.id) ? 'open' : 'locked';
    },
    [progress, currentLessonId]
  );
  const getStars = useCallback((l: JourneyLesson) => progress.lessons[l.id]?.stars ?? 0, [progress]);

  // Vừa hoàn thành bài ở màn luyện đọc: nảy nút, sao hiện lần lượt, confetti; xong trạm thì chúc mừng
  useEffect(() => {
    const just = JourneyProgress.takeJustCompleted();
    if (just) {
      setPopLessonId(just.lessonId);
      setConfetti(true);
      if (just.stationCompleted) {
        const st = JOURNEY_LESSONS.find((l) => l.id === just.lessonId)?.stationId ?? null;
        window.setTimeout(() => setStationDoneCard(st), 1200);
      }
      window.setTimeout(() => setPopLessonId(null), 1600);
    }
    // Cuộn tới bài đang học khi mở trang
    const target = document.getElementById(`vt-node-${just?.lessonId ?? currentLessonId}`);
    window.setTimeout(() => target?.scrollIntoView({ block: 'center', behavior: 'auto' }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trạm đang xem (để banner dính đổi nội dung)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length) {
          const top = visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
          const id = (top.target as HTMLElement).dataset.stationId;
          if (id) setViewStationId(id);
        }
      },
      { rootMargin: '-90px 0px -65% 0px', threshold: 0 }
    );
    (Object.values(stationEls.current) as (HTMLElement | null)[]).forEach((el) => { if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  // Cross-fade 180ms khi đổi trạm trên banner
  useEffect(() => {
    if (viewStationId === bannerStationId) return;
    setBannerVisible(false);
    const t = window.setTimeout(() => {
      setBannerStationId(viewStationId);
      setBannerVisible(true);
    }, 90);
    return () => window.clearTimeout(t);
  }, [viewStationId, bannerStationId]);

  // Nút "Về bài hiện tại": hiện khi nút đang học ra khỏi màn hình
  useEffect(() => {
    if (!currentLessonId || typeof IntersectionObserver === 'undefined') return;
    let io: IntersectionObserver | null = null;
    const attach = () => {
      const el = document.getElementById(`vt-node-${currentLessonId}`);
      if (!el) return false;
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) setBackBtn(null);
        else setBackBtn(e.boundingClientRect.top < 0 ? 'up' : 'down');
      });
      io.observe(el);
      return true;
    };
    let tries = 0;
    const timer = window.setInterval(() => {
      if (attach() || ++tries > 20) window.clearInterval(timer);
    }, 250);
    return () => {
      window.clearInterval(timer);
      io?.disconnect();
    };
  }, [currentLessonId]);

  // Lời chào của Bé Lạc khi vào trạm mới lần đầu (tự ẩn sau 4 giây)
  useEffect(() => {
    const st = JOURNEY_STATIONS.find((s) => s.id === currentStationId);
    if (!st || progress.seenStations.includes(st.id)) return;
    setGreeting(st.greeting);
    JourneyProgress.markStationSeen(st.id);
    const t = window.setTimeout(() => setGreeting(null), 4000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStationId]);

  // Đóng popover: bấm ra ngoài hoặc Esc
  useEffect(() => {
    if (!openLessonId) return;
    const onDown = (e: PointerEvent) => {
      const root = (e.target as HTMLElement).closest('[data-popover-root]');
      if (!root || root.id !== `vt-node-${openLessonId}`) setOpenLessonId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenLessonId(null);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openLessonId]);

  const handleToggle = (l: JourneyLesson, state: NodeState) => {
    if (state === 'locked') {
      setOpenLessonId(null);
      setLockedToastId(l.id);
      window.setTimeout(() => setLockedToastId((v) => (v === l.id ? null : v)), 1800);
      return;
    }
    setOpenLessonId((v) => (v === l.id ? null : l.id));
  };

  const handleStart = (l: JourneyLesson) => {
    setOpenLessonId(null);
    if (l.kind === 'chest') {
      if (progress.lessons[l.id]) return;
      const res = JourneyProgress.complete(l.id, 3);
      JourneyProgress.takeJustCompleted();
      setProgress(JourneyProgress.load());
      setPopLessonId(l.id);
      setConfetti(true);
      window.setTimeout(() => setPopLessonId(null), 1600);
      if (res.stationCompleted) window.setTimeout(() => setStationDoneCard(l.stationId), 1200);
      return;
    }
    onStartLesson(l);
  };

  const handleListen = (l: JourneyLesson) => {
    if (!l.syllableId || !l.tone) return;
    setActiveSyllable(l.syllableId);
    playToneAudio(l.tone);
  };

  const scrollToCurrent = () => {
    document.getElementById(`vt-node-${currentLessonId}`)?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const bannerStation = JOURNEY_STATIONS.find((s) => s.id === bannerStationId) ?? JOURNEY_STATIONS[0];
  const viewRegion = (JOURNEY_STATIONS.find((s) => s.id === viewStationId) ?? JOURNEY_STATIONS[0]).region;
  const maxOffset = isMobile ? 40 : 70;
  const startIndexOf = useMemo(() => {
    const m: Record<string, number> = {};
    let n = 0;
    for (const s of JOURNEY_STATIONS) {
      m[s.id] = n;
      n += lessonsOfStation(s.id).length;
    }
    return m;
  }, []);
  const cardStation = JOURNEY_STATIONS.find((s) => s.id === stationDoneCard);

  const navItems = [
    { key: 'home', label: 'Trang chủ', icon: Home, onClick: onGoHome, active: false },
    { key: 'journey', label: 'Hành trình', icon: Map, onClick: () => window.scrollTo({ top: 0 }), active: true },
    { key: 'practice', label: 'Luyện tự do', icon: Mic, onClick: onGoPractice, active: false },
    { key: 'passport', label: 'Hộ chiếu', icon: Stamp, onClick: () => setPassportOpen(true), active: false },
  ];

  return (
    <div className="min-h-screen relative text-white font-['Be_Vietnam_Pro',sans-serif] overflow-x-clip">
      {/* Nền theo vùng (đổi bằng opacity 400ms), cột sáng giữa, vignette, bokeh */}
      {(['bac', 'trung', 'nam'] as RegionId[]).map((r) => (
        <div key={r} className={`vt-path-bg region-${r}`} style={{ opacity: viewRegion === r ? 1 : 0 }} aria-hidden="true" />
      ))}
      <div className="vt-path-column" aria-hidden="true" />
      <div className="vt-path-vignette" aria-hidden="true" />
      {BOKEH.map((b, i) => (
        <span
          key={i}
          className="vt-bokeh"
          aria-hidden="true"
          style={{
            left: b.left,
            top: b.top,
            width: b.size,
            height: b.size,
            opacity: b.opacity,
            ['--dur' as string]: b.dur,
            ['--dx' as string]: b.dx,
            ['--dy' as string]: b.dy,
          } as React.CSSProperties}
        />
      ))}

      <ConfettiEffect active={confetti} onComplete={() => setConfetti(false)} />

      {/* Thanh tiến độ hành trình (vàng mảnh ở mép trên) */}
      <div className="fixed top-0 left-0 right-0 h-1.5 bg-black/30 z-40" role="progressbar" aria-label="Tiến độ hành trình" aria-valuemin={0} aria-valuemax={JOURNEY_LESSONS.length} aria-valuenow={doneCount}>
        <div className="h-full bg-gradient-to-r from-amber-300 to-yellow-400 transition-[width] duration-500" style={{ width: `${(100 * doneCount) / JOURNEY_LESSONS.length}%` }} />
      </div>

      {/* Rail điều hướng trái (màn rộng) */}
      <nav className="hidden sm:flex fixed left-0 top-0 bottom-0 w-[76px] z-30 flex-col items-center gap-2 pt-8 pb-5 bg-black/35 border-r border-amber-300/15 backdrop-blur-sm" aria-label="Điều hướng">
        {navItems.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={it.onClick}
            aria-current={it.active ? 'page' : undefined}
            className={`w-14 min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              it.active ? 'border-2 border-orange-400 bg-orange-500/15 text-amber-200' : 'border-2 border-transparent text-amber-200/80 hover:bg-white/10'
            }`}
          >
            <it.icon className="w-6 h-6 stroke-[1.8]" aria-hidden="true" />
            <span className="leading-tight text-center">{it.label}</span>
          </button>
        ))}
        <div className="flex-1" />
        <button
          type="button"
          onClick={onToggleSoundFx}
          className="w-12 h-12 rounded-2xl bg-black/40 border-2 border-amber-300/50 flex items-center justify-center text-amber-200 cursor-pointer hover:bg-black/55"
          aria-label={soundFxEnabled ? 'Tắt giọng đọc của Bé Lạc' : 'Bật giọng đọc của Bé Lạc'}
          title="Giọng đọc"
        >
          {soundFxEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </nav>

      {/* Cột nội dung */}
      <main className="relative z-10 sm:pl-[76px] pb-28 sm:pb-16">
        <div className="max-w-[840px] mx-auto px-4">
          {/* Chỉ số nhanh */}
          <div className="flex items-center justify-end gap-2 pt-4 text-sm font-bold">
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black/35 border border-amber-300/25">
              <Zap className="w-4 h-4 text-yellow-300" aria-hidden="true" /> {progress.xp} XP
            </span>
            <button type="button" onClick={() => setPassportOpen(true)} className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-xl bg-black/35 border border-amber-300/25 cursor-pointer hover:bg-black/50">
              <Stamp className="w-4 h-4 text-amber-300" aria-hidden="true" /> {stamps.length}/{JOURNEY_STATIONS.length} tem
            </button>
          </div>

          {/* Banner dính theo trạm */}
          <div className="sticky top-2 z-20 mt-3">
            <div className={`vt-banner region-${bannerStation.region} flex items-center gap-3 px-4 sm:px-5 ${isMobile ? 'h-16' : 'py-4'}`}>
              <div className="vt-banner-content min-w-0 flex-1" style={{ opacity: bannerVisible ? 1 : 0 }}>
                <p className="text-[11px] sm:text-xs font-bold tracking-[0.18em] uppercase text-white/85 truncate">
                  Trạm {bannerStation.index} · {REGIONS[bannerStation.region].short}
                </p>
                <h1 className="vt-font-display text-lg sm:text-2xl leading-tight truncate">{bannerStation.name}</h1>
              </div>
              <button
                type="button"
                onClick={onOpenGuide}
                className="vt-btn-ghost shrink-0 !px-3 sm:!px-4 text-xs sm:text-sm"
                style={{ background: 'rgba(15,23,42,0.45)' }}
              >
                <BookOpen className="w-4 h-4 text-amber-200" aria-hidden="true" />
                <span className="hidden min-[400px]:inline">HƯỚNG DẪN</span>
              </button>
            </div>
          </div>

          {/* Các trạm */}
          {JOURNEY_STATIONS.map((st, idx) => {
            const prev = JOURNEY_STATIONS[idx - 1];
            const newRegion = !prev || prev.region !== st.region;
            const RIcon = REGION_ICON[st.region];
            return (
              <React.Fragment key={st.id}>
                {newRegion ? (
                  <div className="relative z-[2] flex items-center gap-3 my-6" role="separator" aria-label={REGIONS[st.region].name}>
                    <div className="flex-1 h-px bg-gradient-to-r from-transparent to-amber-300/50" />
                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black/40 border border-amber-300/40 text-amber-200 text-sm font-extrabold tracking-wider">
                      <RIcon className="w-4 h-4" aria-hidden="true" /> {REGIONS[st.region].short}
                    </span>
                    <div className="flex-1 h-px bg-gradient-to-l from-transparent to-amber-300/50" />
                  </div>
                ) : (
                  <div className="relative z-[2] flex items-center justify-center gap-2 my-2 text-xs font-bold text-amber-100/80" role="separator">
                    <span className="h-px w-10 bg-amber-200/30" />
                    <Map className="w-3.5 h-3.5" aria-hidden="true" /> Trạm {st.index}: {st.name}
                    <span className="h-px w-10 bg-amber-200/30" />
                  </div>
                )}
                <StationBlock
                  station={st}
                  lessons={lessonsOfStation(st.id)}
                  startIndex={startIndexOf[st.id]}
                  getState={getState}
                  getStars={getStars}
                  maxOffset={maxOffset}
                  isMobile={isMobile}
                  openLessonId={openLessonId}
                  popLessonId={popLessonId}
                  lockedToastId={lockedToastId}
                  greetingText={st.id === currentStationId ? greeting : null}
                  onToggle={handleToggle}
                  onStart={handleStart}
                  onListen={handleListen}
                  onClose={() => setOpenLessonId(null)}
                  blockRef={(el) => {
                    stationEls.current[st.id] = el;
                  }}
                />
              </React.Fragment>
            );
          })}

          <p className="relative z-[2] text-center text-sm text-amber-100/80 pb-6">
            Mỗi bài mở màn luyện đọc: Bé Lạc chấm bằng đường cao độ F0, chỉ khen khi đủ chắc chắn.
          </p>
        </div>
      </main>

      {/* Về bài hiện tại */}
      {backBtn && (
        <button
          type="button"
          onClick={scrollToCurrent}
          className="fixed z-30 right-4 bottom-24 sm:bottom-8 w-14 h-14 rounded-full vt-card flex items-center justify-center text-amber-200 cursor-pointer"
          style={{ boxShadow: '0 5px 0 rgba(0,0,0,.5), 0 12px 24px rgba(0,0,0,.35)' }}
          aria-label="Về bài hiện tại"
          title="Về bài hiện tại"
        >
          {backBtn === 'up' ? <ChevronUp className="w-7 h-7" /> : <ChevronDown className="w-7 h-7" />}
        </button>
      )}

      {/* Thanh điều hướng dưới (điện thoại) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-30 flex justify-around px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] bg-black/70 border-t border-amber-300/20 backdrop-blur-md" aria-label="Điều hướng">
        {navItems.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={it.onClick}
            aria-current={it.active ? 'page' : undefined}
            className={`min-w-[64px] min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              it.active ? 'text-amber-200 bg-orange-500/20 border border-orange-400/60' : 'text-amber-200/75'
            }`}
          >
            <it.icon className="w-5 h-5" aria-hidden="true" />
            {it.label}
          </button>
        ))}
        <button
          type="button"
          onClick={onToggleSoundFx}
          className="min-w-[48px] min-h-[48px] rounded-xl flex items-center justify-center text-amber-200/80 cursor-pointer"
          aria-label={soundFxEnabled ? 'Tắt giọng đọc của Bé Lạc' : 'Bật giọng đọc của Bé Lạc'}
        >
          {soundFxEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </nav>

      {/* Chúc mừng hoàn thành trạm */}
      {cardStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true" aria-label="Hoàn thành trạm">
          <div className="vt-card w-full max-w-sm p-6 text-center">
            <img src={`/assets/landmarks/${cardStation.landmark}.svg`} alt="" className="w-28 mx-auto vt-node-pop" />
            <h2 className="vt-font-display text-xl mt-3">Bạn đã nhận tem {cardStation.name}!</h2>
            <p className="text-sm text-white/80 mt-1">Hoàn thành trạm {cardStation.index} của hành trình xuyên Việt.</p>
            <div className="flex flex-col gap-2.5 mt-5">
              <button type="button" className="vt-btn-primary w-full" onClick={() => { setStationDoneCard(null); setPassportOpen(true); }}>
                XEM HỘ CHIẾU
              </button>
              <button type="button" className="vt-btn-ghost w-full" onClick={() => setStationDoneCard(null)}>
                Tiếp tục hành trình
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộ chiếu: tem các trạm đã xong */}
      {passportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true" aria-label="Hộ chiếu hành trình" onKeyDown={(e) => e.key === 'Escape' && setPassportOpen(false)}>
          <div className="vt-card w-full max-w-lg p-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="vt-font-display text-xl">Hộ chiếu xuyên Việt</h2>
              <button type="button" onClick={() => setPassportOpen(false)} className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer" aria-label="Đóng">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-white/75 mt-1">{stamps.length}/{JOURNEY_STATIONS.length} tem · {progress.xp} XP</p>
            <div className="grid grid-cols-3 gap-3 mt-4">
              {JOURNEY_STATIONS.map((s) => {
                const got = JourneyProgress.isStationDone(progress, s.id);
                return (
                  <div key={s.id} className={`rounded-2xl p-2 text-center border ${got ? 'border-amber-300/60 bg-amber-400/10' : 'border-white/10 bg-white/5 opacity-55'}`}>
                    <img src={`/assets/landmarks/${s.landmark}.svg`} alt="" className={`w-full h-16 object-contain ${got ? '' : 'grayscale'}`} />
                    <p className="text-[12px] font-bold leading-tight mt-1">{s.name}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default JourneyPage;
