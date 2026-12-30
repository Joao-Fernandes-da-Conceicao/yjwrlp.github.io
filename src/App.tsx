import React, { useEffect, useRef, useState } from 'react';
import { TopToolbar } from './components/toolbar/TopToolbar';
import { LeftSidebar } from './components/sidebar/LeftSidebar';
import { RightInspector } from './components/inspector/RightInspector';
import { RailCanvas } from './components/canvas/RailCanvas';
import { SaveManagerModal } from './components/dialogs/SaveManagerModal';
import { SidebarDrawer } from './components/layout/SidebarDrawer';
import { useEditorStore } from './store/useEditorStore';
import { UNBOUND_ID } from './core/schema/types';
import { parseProjectFromFileContent } from './core/storage/saveSystem';

export const App: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const cursorGrid = useEditorStore((s) => s.cursorGrid);
  const viewport = useEditorStore((s) => s.viewport);
  const activeLineId = useEditorStore((s) => s.activeLineId);
  const activeColor = useEditorStore((s) => s.activeColor);
  const activeCarCount = useEditorStore((s) => s.activeCarCount);
  const project = useEditorStore((s) => s.project);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const toastMessage = useEditorStore((s) => s.toastMessage);
  const leftSidebarPinned = useEditorStore((s) => s.leftSidebarPinned);
  const rightSidebarPinned = useEditorStore((s) => s.rightSidebarPinned);
  const toggleLeftSidebarPinned = useEditorStore((s) => s.toggleLeftSidebarPinned);
  const toggleRightSidebarPinned = useEditorStore((s) => s.toggleRightSidebarPinned);
  const resolvedTheme = useEditorStore((s) => s.resolvedTheme);
  const setSystemPrefersDark = useEditorStore((s) => s.setSystemPrefersDark);

  const setTool = useEditorStore((s) => s.setTool);
  const cycleRoutingBias = useEditorStore((s) => s.cycleRoutingBias);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const copySelection = useEditorStore((s) => s.copySelection);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const duplicateSelection = useEditorStore((s) => s.duplicateSelection);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const flipPortalNode = useEditorStore((s) => s.flipPortalNode);
  const resetViewport = useEditorStore((s) => s.resetViewport);
  const showToast = useEditorStore((s) => s.showToast);
  const flushAutoSave = useEditorStore((s) => s.flushAutoSave);
  const loadProject = useEditorStore((s) => s.loadProject);

  // Sync resolved theme to <html class="dark"> and listen to OS color scheme changes
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [setSystemPrefersDark]);

  // Debounced auto-save to localStorage whenever project changes
  useEffect(() => {
    if (saveStatus !== 'saving') return;
    const timer = window.setTimeout(() => {
      flushAutoSave();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [project, saveStatus, flushAutoSave]);

  // Synchronous flush on page unload / tab hide so refreshing never loses recent edits
  useEffect(() => {
    const flushNow = () => {
      if (useEditorStore.getState().saveStatus === 'saving') {
        useEditorStore.getState().flushAutoSave();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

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

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (flushAutoSave()) showToast('已立即保存至浏览器本地存档');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelection();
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
      else if (key === 'n') setTool('annotation');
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
  }, [
    setTool,
    cycleRoutingBias,
    undo,
    redo,
    copySelection,
    pasteClipboard,
    duplicateSelection,
    deleteSelection,
    flipPortalNode,
    flushAutoSave,
    showToast,
  ]);

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = parseProjectFromFileContent(
          String(reader.result ?? ''),
          file.name,
        );
        loadProject(res.project, true);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '拖入文件解析失败');
      }
    };
    reader.readAsText(file);
  };

  const activeLine =
    activeLineId !== UNBOUND_ID ? project.lines[activeLineId] : null;

  return (
    <div
      className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TopToolbar svgRef={svgRef} />

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        <SidebarDrawer
          side="left"
          pinned={leftSidebarPinned}
          onTogglePin={toggleLeftSidebarPinned}
          handleLabel="线路/大纲"
          widthClass="w-72"
        >
          <LeftSidebar />
        </SidebarDrawer>

        <RailCanvas svgRef={svgRef} />

        <SidebarDrawer
          side="right"
          pinned={rightSidebarPinned}
          onTogglePin={toggleRightSidebarPinned}
          handleLabel="属性检查器"
          widthClass="w-76"
        >
          <RightInspector />
        </SidebarDrawer>

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-slate-900/92 text-white text-xs shadow-lg pointer-events-none">
            {toastMessage}
          </div>
        )}

        {/* Drag-and-Drop Overlay */}
        {isDraggingFile && (
          <div className="absolute inset-0 z-40 bg-blue-600/15 backdrop-blur-[1px] border-2 border-dashed border-blue-500 flex items-center justify-center pointer-events-none">
            <div className="bg-white px-5 py-3 rounded-xl shadow-lg text-sm font-semibold text-blue-700">
              松开鼠标导入 .json 存档或内嵌工程的 .svg 文件（新建存档槽）
            </div>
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
          <span className="text-slate-500">
            {saveStatus === 'saving'
              ? '自动保存中...'
              : saveStatus === 'error'
                ? '本地保存失败'
                : lastSavedAt
                  ? `已自动保存 ${new Date(lastSavedAt).toLocaleTimeString()}`
                  : '本地已就绪'}
          </span>
          <span className="text-slate-300">|</span>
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

      <SaveManagerModal />
    </div>
  );
};
export default App;
