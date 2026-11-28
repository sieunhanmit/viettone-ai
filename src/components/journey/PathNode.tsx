/**
 * Nút bài kiểu Duolingo: đang học / đã xong / chưa mở / bài đặc biệt (ôn tập, rương, thử thách),
 * kèm hàng 3 sao và thẻ nổi (popover) khi bấm.
 */
import React, { useEffect, useRef } from 'react';
import { Check, Gift, Headphones, KeyRound, Lock, LockOpen, Trophy, Volume2 } from 'lucide-react';
import type { JourneyLesson } from '../../data/journey';

export type NodeState = 'current' | 'done' | 'locked' | 'open';

interface PathNodeProps {
  lesson: JourneyLesson;
  state: NodeState;
  stars: number;
  offsetX: number;
  isPopoverOpen: boolean;
  popAnim?: boolean;
  starAnim?: boolean;
  /** Vừa được mở khoá: chạy hiệu ứng chìa khoá mở ổ khoá */
  keyAnim?: boolean;
  onToggle: () => void;
  onStart: () => void;
  onListen: () => void;
  onClose: () => void;
}

function NodeIcon({ lesson, state }: { lesson: JourneyLesson; state: NodeState }) {
  if (state === 'locked') return <Lock className="w-7 h-7" aria-hidden="true" />;
  if (lesson.kind === 'chest') return <Gift className="w-7 h-7" aria-hidden="true" />;
  if (lesson.kind === 'review') return <Headphones className="w-7 h-7" aria-hidden="true" />;
  if (lesson.kind === 'challenge' && !lesson.word) return <Trophy className="w-7 h-7" aria-hidden="true" />;
  const word = (lesson.word ?? '').toUpperCase();
  const multi = word.includes(' ');
  return (
    <span className={`vt-font-display leading-none text-center drop-shadow-sm ${multi ? 'text-[15px]' : 'text-[22px] sm:text-[24px]'}`}>
      {multi ? word.split(' ').map((w) => <span key={w} className="block">{w}</span>) : word}
    </span>
  );
}

export const PathNode: React.FC<PathNodeProps> = ({
  lesson,
  state,
  stars,
  offsetX,
  isPopoverOpen,
  popAnim,
  starAnim,
  keyAnim,
  onToggle,
  onStart,
  onListen,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement>(null);
  const firstBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isPopoverOpen) firstBtnRef.current?.focus();
  }, [isPopoverOpen]);

  const isCurrent = state === 'current';
  const isDone = state === 'done';
  const isLocked = state === 'locked';
  const gold = isDone && stars >= 3;
  const canClaimChest = lesson.kind === 'chest' && (isCurrent || state === 'open');

  const cls = [
    'vt-node',
    isCurrent ? 'vt-node-current' : '',
    isDone ? 'vt-node-done' : '',
    gold ? 'vt-node-gold' : '',
    isLocked ? 'vt-node-locked' : '',
    lesson.kind === 'challenge' && !isLocked ? 'vt-node-challenge' : '',
    popAnim ? 'vt-node-pop' : '',
  ].join(' ');

  const kindLabel =
    lesson.kind === 'chest' ? 'Rương thưởng' : lesson.kind === 'review' ? 'Ôn tập' : lesson.kind === 'challenge' ? 'Thử thách' : 'Bài';
  const aria = `${kindLabel}: ${lesson.title}. ${
    isLocked ? 'Chưa mở, bấm để học trước' : isDone ? `Đã xong, ${stars} sao` : stars > 0 ? `${stars} sao, cần 2 sao để qua bài` : isCurrent ? 'Đang học' : 'Đã mở'
  }`;

  return (
    <div
      className="relative flex flex-col items-center"
      style={{ transform: `translateX(${offsetX}px)` }}
      data-popover-root
      id={`vt-node-${lesson.id}`}
    >
      {isCurrent && !isPopoverOpen && !keyAnim && <span className="vt-bubble-start" aria-hidden="true">BẮT ĐẦU</span>}

      <button
        type="button"
        className={cls}
        aria-label={aria}
        aria-expanded={isLocked ? undefined : isPopoverOpen}
        aria-haspopup="dialog"
        onClick={onToggle}
      >
        {/* Vòng tiến độ đầy khi đã xong */}
        {isDone && (
          <svg className="absolute -inset-[7px] w-[calc(100%+14px)] h-[calc(100%+14px)]" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(0,0,0,.25)" strokeWidth="6" />
            <circle cx="50" cy="50" r="46" fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />
          </svg>
        )}
        <span className={lesson.kind === 'chest' && canClaimChest ? 'vt-chest-shake inline-flex' : 'inline-flex'}>
          <NodeIcon lesson={lesson} state={state} />
        </span>
        {/* Hiệu ứng chìa khoá: ô khoá xám, chìa xoay, ổ khoá bật mở rồi tan để lộ bài */}
        {keyAnim && (
          <>
            <span className="vt-unlock" aria-hidden="true">
              <Lock className="vt-unlock-lock w-7 h-7" />
              <LockOpen className="vt-unlock-lock-open w-7 h-7" />
              <KeyRound className="vt-unlock-key w-7 h-7" />
            </span>
            <span className="vt-unlock-spark" aria-hidden="true" />
          </>
        )}
        {isDone && (
          <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow">
            <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
          </span>
        )}
      </button>

      {/* Hàng 3 sao */}
      <div className="flex gap-0.5 mt-2.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <svg
            key={i}
            viewBox="0 0 24 24"
            className={`w-4 h-4 ${starAnim && i < stars ? 'vt-star-in' : ''}`}
            style={starAnim ? { animationDelay: `${0.25 + i * 0.25}s` } : undefined}
          >
            <path
              d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"
              fill={i < stars ? '#fde047' : 'none'}
              stroke={i < stars ? '#f59e0b' : 'rgba(255,255,255,.45)'}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        ))}
      </div>

      {isPopoverOpen && (
        <div
          ref={popRef}
          className="vt-popover vt-card"
          role="dialog"
          aria-label={lesson.title}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
        >
          <p className="text-[11px] font-bold tracking-widest text-amber-300 uppercase">{kindLabel}</p>
          <h3 className="vt-font-display text-lg text-white mt-0.5">{lesson.title}</h3>
          <p className="text-sm text-white/80 mt-1 leading-snug">{lesson.description}</p>
          <div className="flex flex-col gap-2.5 mt-3.5">
            <button ref={firstBtnRef} type="button" className="vt-btn-primary w-full" onClick={onStart}>
              {lesson.kind === 'chest'
                ? isDone
                  ? 'ĐÃ MỞ RƯƠNG'
                  : `MỞ RƯƠNG +${lesson.xp} XP`
                : isDone
                  ? 'ÔN LẠI'
                  : `BẮT ĐẦU +${lesson.xp} XP`}
            </button>
            {lesson.word && (
              <button type="button" className="vt-btn-ghost w-full" onClick={onListen}>
                <Volume2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
                Nghe mẫu
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
