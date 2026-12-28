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

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable
  );
}

/**
 * Wraps a left or right sidebar panel so it can be either:
 * - Pinned (normal docked flex column)
 * - Auto-hide (collapses to a sleek edge handle; opens as an overlay on hover and hides on mouse leave,
 *   while staying open whenever an input/select/textarea inside it holds focus)
 *
 * Keeps children mounted in a stable slot so toggling pin/auto-hide preserves active tabs,
 * search queries, and scroll state, and allows immediate visual feedback when clicking the pin button.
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
  const pointerInsideRef = useRef(false);
  const prevPinnedRef = useRef(pinned);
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

  useEffect(() => {
    const wasPinned = prevPinnedRef.current;
    prevPinnedRef.current = pinned;
    if (pinned) {
      clearLeaveTimer();
      setHovered(false);
      setFocusedInside(false);
    } else if (wasPinned && pointerInsideRef.current) {
      // User clicked the sidebar's own Pin button to unpin: keep it open while cursor
      // remains over the sidebar so they immediately see the Pin -> PinOff visual change,
      // then auto-hide once the cursor leaves.
      clearLeaveTimer();
      setHovered(true);
    }
  }, [pinned]);

  const isOpen = pinned || hovered || focusedInside;

  const handlePanelEnter = () => {
    pointerInsideRef.current = true;
    clearLeaveTimer();
    if (!pinned) {
      setHovered(true);
    }
  };

  const handlePanelLeave = () => {
    pointerInsideRef.current = false;
    if (pinned) return;
    clearLeaveTimer();
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
      leaveTimerRef.current = null;
    }, 220);
  };

  const handleFocusCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!pinned && isEditableTarget(e.target)) {
      clearLeaveTimer();
      setFocusedInside(true);
    }
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (
      !nextFocused ||
      !e.currentTarget.contains(nextFocused) ||
      !isEditableTarget(nextFocused)
    ) {
      setFocusedInside(false);
    }
  };

  const posClass = side === 'left' ? 'left-0' : 'right-0';

  return (
    <div
      className={
        pinned
          ? `${widthClass} shrink-0 h-full relative`
          : `absolute top-0 bottom-0 ${posClass} z-20 pointer-events-none flex items-center`
      }
    >
      {/* Keep sidebar content mounted so tabs/filters/scroll persist across pin & collapse */}
      <div
        className={
          pinned
            ? 'w-full h-full'
            : isOpen
              ? `${widthClass} h-full pointer-events-auto shadow-xl ${
                  side === 'left'
                    ? 'border-r border-slate-300'
                    : 'border-l border-slate-300'
                }`
              : 'hidden'
        }
        onMouseEnter={handlePanelEnter}
        onMouseLeave={handlePanelLeave}
        onFocusCapture={handleFocusCapture}
        onBlurCapture={handleBlurCapture}
      >
        {children}
      </div>

      {/* Collapsed edge trigger zone + sleek vertical handle pill (only when unpinned & closed) */}
      {!isOpen && (
        <div
          className={`h-full w-4 pointer-events-auto flex items-center ${
            side === 'left' ? 'justify-start' : 'justify-end'
          }`}
          onMouseEnter={handlePanelEnter}
          onMouseLeave={handlePanelLeave}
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
