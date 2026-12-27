import React, { useEffect, useRef } from 'react';
import { TopToolbar } from './components/toolbar/TopToolbar';
import { LeftSidebar } from './components/sidebar/LeftSidebar';
import { RightInspector } from './components/inspector/RightInspector';
import { RailCanvas } from './components/canvas/RailCanvas';
import { useEditorStore } from './store/useEditorStore';
import { UNBOUND_ID } from './core/schema/types';

export const App: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const cursorGrid = useEditorStore((s) => s.cursorGrid);
  const viewport = useEditorStore((s) => s.viewport);
  const activeLineId = useEditorStore((s) => s.activeLineId);
  const activeColor = useEditorStore((s) => s.activeColor);
  const activeCarCount = useEditorStore((s) => s.activeCarCount);
  const project = useEditorStore((s) => s.project);
  const toastMessage = useEditorStore((s) => s.toastMessage);

  const setTool = useEditorStore((s) => s.setTool);
  const cycleRoutingBias = useEditorStore((s) => s.cycleRoutingBias);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const flipPortalNode = useEditorStore((s) => s.flipPortalNode);
  const resetViewport = useEditorStore((s) => s.resetViewport);
  const showToast = useEditorStore((s) => s.showToast);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => showToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toastMessage, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') setTool('select');
      else if (key === 's') setTool('place_station');
      else if (key === 't') setTool('draw_track');
      else if (key === 'm') setTool('facility');
      else if (key === 'h') setTool('pan');
      else if (key === 'r') cycleRoutingBias();
      else if (key === 'f') {
        const sel = useEditorStore.getState().selection;
        if (sel?.kind === 'node') flipPortalNode(sel.id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setTool, cycleRoutingBias, undo, redo, deleteSelection, flipPortalNode]);

  const activeLine =
    activeLineId !== UNBOUND_ID ? project.lines[activeLineId] : null;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100">
      <TopToolbar svgRef={svgRef} />

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        <LeftSidebar />
        <RailCanvas svgRef={svgRef} />
        <RightInspector />

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-slate-900/92 text-white text-xs shadow-lg pointer-events-none">
            {toastMessage}
          </div>
        )}
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-7 px-3 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600 select-none shrink-0">
        <div className="flex items-center gap-4">
          <span>
            网格坐标：
            <strong className="font-mono text-slate-800">
              {cursorGrid ? `(${cursorGrid.x}, ${cursorGrid.y})` : '(--, --)'}
            </strong>
          </span>
          <span className="flex items-center gap-1.5">
            <span>当前画笔：</span>
            <span
              className="inline-block w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: activeColor }}
            />
            <strong className="text-slate-800">
              {activeLine
                ? `#${activeLine.id} ${activeLine.name} (${activeLine.carCount}节)`
                : `游离画笔 lineId=0 (${activeCarCount}节)`}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span>
            站台 {Object.keys(project.platforms).length} · 股道{' '}
            {Object.keys(project.trackEdges).length} · 线路{' '}
            {Object.keys(project.lines).length}
          </span>
          <button
            onClick={resetViewport}
            className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono cursor-pointer"
            title="点击重置视图缩放"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>
        </div>
      </footer>
    </div>
  );
};
export default App;
