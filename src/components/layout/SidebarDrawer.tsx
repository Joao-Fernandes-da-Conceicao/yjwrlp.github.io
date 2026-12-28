import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SidebarDrawerProps {
  side: 'left' | 'right';
  pinned: boolean;
  onTogglePin: () => void;
  handleLabel: string;
  widthClass: string;
  children: React.ReactNode;
}

/**
 * Wraps a left or right sidebar panel so it can be either:
 * - Pinned (normal docked flex column)
 * - Auto-hide (collapses to a sleek edge handle; opens as an overlay on hover and hides on mouse leave,
 *   while staying open whenever an input/select inside it holds focus)
 */
export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  side,
  pinned,
  onTogglePin,
  handleLabel,
  widthClass,
  children,
}) => {
  const [hovered, setHovered] = useState(false);
  const [focusedInside, setFocusedInside] = useState(false);
  const leaveTimerRef = useRef<number | null>(null);

  const clearLeaveTimer = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLeaveTimer();
  }, []);

  // Reset hover state when switching back to pinned
  useEffect(() => {
    if (pinned) {
      clearLeaveTimer();
      setHovered(false);
      setFocusedInside(false);
    }
  }, [pinned]);

  if (pinned) {
    return <div className={`${widthClass} shrink-0 h-full`}>{children}</div>;
  }

  const isOpen = hovered || focusedInside;

  const handleMouseEnter = () => {
    clearLeaveTimer();
    setHovered(true);
  };

  const handleMouseLeave = () => {
    clearLeaveTimer();
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
      leaveTimerRef.current = null;
    }, 220);
  };

  const handleFocusCapture = () => {
    clearLeaveTimer();
    setFocusedInside(true);
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (!e.currentTarget.contains(nextFocused)) {
      setFocusedInside(false);
    }
  };

  const posClass = side === 'left' ? 'left-0' : 'right-0';

  return (
    <div
      className={`absolute top-0 bottom-0 ${posClass} z-20 pointer-events-none flex items-center`}
    >
      {isOpen ? (
        <div
          className={`${widthClass} h-full pointer-events-auto shadow-xl ${
            side === 'left'
              ? 'border-r border-slate-300'
              : 'border-l border-slate-300'
          }`}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onFocusCapture={handleFocusCapture}
          onBlurCapture={handleBlurCapture}
        >
          {children}
        </div>
      ) : (
        /* Collapsed edge trigger zone + sleek vertical handle pill */
        <div
          className={`h-full w-4 pointer-events-auto flex items-center ${
            side === 'left' ? 'justify-start' : 'justify-end'
          }`}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <button
            type="button"
            onClick={onTogglePin}
            className={`flex flex-col items-center gap-1 py-3 px-1 bg-white/95 backdrop-blur border border-slate-200 shadow-sm text-[11px] font-medium text-slate-600 hover:text-blue-600 hover:border-blue-300 cursor-pointer transition-colors ${
              side === 'left'
                ? 'rounded-r-lg border-l-0'
                : 'rounded-l-lg border-r-0'
            }`}
            title={`悬停自动展开${handleLabel}，点击固定常显`}
          >
            {side === 'left' ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
            <span style={{ writingMode: 'vertical-rl' }}>{handleLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
};
