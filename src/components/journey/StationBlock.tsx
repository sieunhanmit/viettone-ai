/**
 * Một trạm của hành trình: các nút bài đi zigzag, địa danh nổi hai bên đường kèm thẻ tên,
 * Bé Lạc cạnh nút đang học, đồi nhấp nhô phía dưới. Chỉ render đầy đủ khi trạm ở gần màn hình.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Flower2, Sailboat, TreePine } from 'lucide-react';
import type { JourneyLesson, JourneyStation, RegionId } from '../../data/journey';
import { PathNode, NodeState } from './PathNode';

const HILL_COLORS: Record<RegionId, [string, string, string]> = {
  bac: ['#d9822b', '#a8480f', '#6e260b'],
  trung: ['#c96a1e', '#93400f', '#5e200b'],
  nam: ['#c2502a', '#8a2a16', '#561611'],
};

const DECOR: Record<RegionId, React.ElementType> = { bac: TreePine, trung: Flower2, nam: Sailboat };

/** Ảnh địa danh: thử .webp → .png → .svg (thay ảnh cùng tên là tự dùng) */
function LandmarkImage({ name, alt, className }: { name: string; alt: string; className?: string }) {
  const exts = ['webp', 'png', 'svg'];
  const [i, setI] = useState(0);
  return (
    <img
      src={`/assets/landmarks/${name}.${exts[i]}`}
      alt={alt}
      className={className}
      loading="lazy"
      draggable={false}
      onError={() => setI((v) => (v < exts.length - 1 ? v + 1 : v))}
    />
  );
}

/**
 * Vị trí Bé Lạc ngay trước khi chuyển sang ô mới (toạ độ màn hình).
 * Đường học gọi `prepareBeLacMove()` trước khi đổi ô; Bé Lạc ở ô mới đọc lại để trượt từ chỗ cũ sang.
 */
let beLacFrom: { x: number; y: number } | null = null;
export function prepareBeLacMove() {
  const el = document.querySelector<HTMLElement>('[data-belac]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  beLacFrom = { x: r.left, y: r.top };
}

/** Bé Lạc: khi vừa đổi ô thì trượt (FLIP) từ vị trí cũ tới vị trí mới */
function BeLac({ isMobile, greetingText }: { isMobile: boolean; greetingText: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const from = beLacFrom;
    beLacFrom = null;
    if (!el || !from) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const dx = from.x - r.left;
    const dy = from.y - r.top;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    void el.offsetWidth;
    el.style.transition = 'transform 900ms cubic-bezier(0.45, 0, 0.25, 1)';
    el.style.transform = 'translate(0, 0)';
    const done = () => {
      el.style.transition = '';
      el.style.transform = '';
    };
    el.addEventListener('transitionend', done, { once: true });
    const t = window.setTimeout(done, 1100);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div ref={ref} data-belac className="vt-belac-move">
      <div className="relative vt-landmark-float">
        {greetingText && <span className="vt-speech">{greetingText}</span>}
        <img
          src="/assets/be-lac.png"
          alt="Bé Lạc"
          className={`${isMobile ? 'w-14' : 'w-[72px]'} max-w-none h-auto drop-shadow-[0_8px_10px_rgba(0,0,0,0.45)]`}
          draggable={false}
        />
      </div>
    </div>
  );
}

/** Dịch chuyển parallax nhẹ (tối đa 12px) theo vị trí cuộn */
function useParallax(depth: number, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled || !ref.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const el = ref.current;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const mid = r.top + r.height / 2 - window.innerHeight / 2;
      const ratio = Math.max(-1, Math.min(1, mid / window.innerHeight));
      el.style.transform = `translate3d(0, ${(-ratio * 12 * depth).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [depth, enabled]);
  return ref;
}

interface StationBlockProps {
  station: JourneyStation;
  lessons: JourneyLesson[];
  /** Vị trí bắt đầu của trạm trong toàn hành trình (để đường zigzag liền mạch) */
  startIndex: number;
  getState: (l: JourneyLesson) => NodeState;
  getStars: (l: JourneyLesson) => number;
  maxOffset: number;
  isMobile: boolean;
  openLessonId: string | null;
  popLessonId: string | null;
  keyAnimLessonId: string | null;
  /** Ô Bé Lạc đang đứng */
  beLacLessonId: string | null;
  greetingText: string | null;
  onToggle: (l: JourneyLesson, state: NodeState) => void;
  onStart: (l: JourneyLesson) => void;
  onListen: (l: JourneyLesson) => void;
  onClose: () => void;
  blockRef: (el: HTMLElement | null) => void;
  /** Vẽ ngay từ đầu (trạm đang học / trạm có bài vừa xong) để cuộn tới và chạy hiệu ứng được */
  eager?: boolean;
}

export const StationBlock: React.FC<StationBlockProps> = ({
  station,
  lessons,
  startIndex,
  getState,
  getStars,
  maxOffset,
  isMobile,
  openLessonId,
  popLessonId,
  keyAnimLessonId,
  beLacLessonId,
  greetingText,
  onToggle,
  onStart,
  onListen,
  onClose,
  blockRef,
  eager = false,
}) => {
  const outerRef = useRef<HTMLElement | null>(null);
  const [near, setNear] = useState(eager);
  const landmarkLeft = station.index % 2 === 1;
  const landRef = useParallax(1, near);
  const decorRef = useParallax(0.6, near && !isMobile);

  // Chỉ render đầy đủ khi trạm ở gần màn hình (giữ chiều cao tạm trước đó)
  useEffect(() => {
    const el = outerRef.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '900px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const offsetOf = (i: number) => Math.round(Math.sin((startIndex + i) * 0.85) * maxOffset);
  const placeholderHeight = lessons.length * 136 + 240;
  const [far, mid, nearC] = HILL_COLORS[station.region];
  const Decor = DECOR[station.region];

  return (
    <section
      ref={(el) => {
        outerRef.current = el;
        blockRef(el);
      }}
      data-station-id={station.id}
      className="relative pt-10 pb-44"
      style={!near ? { minHeight: placeholderHeight } : undefined}
      aria-label={`Trạm ${station.index}: ${station.name}`}
    >
      {near && (
        <>
          {/* Đồi nhấp nhô 3 lớp (xa nhạt và mờ hơn gần) */}
          <svg className="vt-hills" viewBox="0 0 1400 160" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 90 C180 40 330 70 470 60 C640 46 760 20 930 50 C1100 78 1250 40 1400 60 V160 H0z" fill={far} opacity=".35" />
            <path d="M0 115 C160 80 320 110 520 92 C700 76 820 104 1000 92 C1180 80 1290 98 1400 90 V160 H0z" fill={mid} opacity=".55" />
            <path d="M0 140 C220 118 420 136 640 126 C860 116 1040 138 1220 128 C1310 124 1360 130 1400 128 V160 H0z" fill={nearC} opacity=".85" />
          </svg>

          {/* Địa danh chính của trạm */}
          <div
            className={`absolute z-[1] pointer-events-none ${landmarkLeft ? 'left-1 sm:left-[calc(50%-330px)]' : 'right-1 sm:right-[calc(50%-330px)]'}`}
            style={{ top: isMobile ? '34%' : '22%' }}
          >
            <div ref={landRef} className="flex flex-col items-center will-change-transform">
              <div className="vt-landmark-float">
                <LandmarkImage
                  name={station.landmark}
                  alt={station.name}
                  className={`${isMobile ? 'w-[96px]' : 'w-[170px]'} h-auto drop-shadow-[0_10px_14px_rgba(0,0,0,0.35)]`}
                />
              </div>
              <span className="vt-landmark-chip">{station.name}</span>
            </div>
          </div>

          {/* Đồ vật trang trí phía bên kia (chỉ trên màn rộng) */}
          {!isMobile && (
            <div
              className={`absolute z-[1] pointer-events-none ${landmarkLeft ? 'right-[calc(50%-300px)]' : 'left-[calc(50%-300px)]'}`}
              style={{ top: '62%' }}
              aria-hidden="true"
            >
              <div ref={decorRef} className="will-change-transform">
                <div className="vt-landmark-float w-14 h-14 rounded-full bg-amber-400/15 border border-amber-300/30 flex items-center justify-center" style={{ animationDelay: '1.4s' }}>
                  <Decor className="w-7 h-7 text-amber-300/80" />
                </div>
              </div>
            </div>
          )}

          {/* Các nút bài zigzag */}
          <ol className="relative z-[2] flex flex-col items-center gap-[56px] list-none m-0 p-0">
            {lessons.map((l, i) => {
              const state = getState(l);
              const isBeLacNode = l.id === beLacLessonId;
              const off = offsetOf(i);
              return (
                <li key={l.id} className="relative">
                  {/* Bé Lạc đứng cạnh nút đang học, phía đối diện hướng lệch của nút */}
                  {isBeLacNode && (
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 z-[3] pointer-events-none ${isMobile ? 'w-14' : 'w-[72px]'}`}
                      style={off >= 0 ? { right: `calc(50% - ${off}px + 70px)` } : { left: `calc(50% + ${off}px + 70px)` }}
                    >
                      <BeLac isMobile={isMobile} greetingText={greetingText} />
                    </div>
                  )}
                  <PathNode
                    lesson={l}
                    state={state}
                    stars={getStars(l)}
                    offsetX={off}
                    isPopoverOpen={openLessonId === l.id}
                    popAnim={popLessonId === l.id}
                    starAnim={popLessonId === l.id}
                    keyAnim={keyAnimLessonId === l.id}
                    onToggle={() => onToggle(l, state)}
                    onStart={() => onStart(l)}
                    onListen={() => onListen(l)}
                    onClose={onClose}
                  />
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
};
