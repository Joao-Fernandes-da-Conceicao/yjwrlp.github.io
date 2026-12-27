import React, { useRef } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import {
  loadProjectFromLocalSlot,
  parseProjectFromFileContent,
  serializeSaveEnvelope,
} from '../../core/storage/saveSystem';
import { downloadBlob } from '../../core/export/exporters';

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const SaveManagerModal: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = useEditorStore((s) => s.isSaveModalOpen);
  const activeSlotId = useEditorStore((s) => s.activeSlotId);
  const saveSlots = useEditorStore((s) => s.saveSlots);

  const setSaveModalOpen = useEditorStore((s) => s.setSaveModalOpen);
  const switchSaveSlot = useEditorStore((s) => s.switchSaveSlot);
  const createSaveSlot = useEditorStore((s) => s.createSaveSlot);
  const duplicateSaveSlot = useEditorStore((s) => s.duplicateSaveSlot);
  const removeSaveSlot = useEditorStore((s) => s.removeSaveSlot);
  const loadProject = useEditorStore((s) => s.loadProject);
  const flushAutoSave = useEditorStore((s) => s.flushAutoSave);
  const showToast = useEditorStore((s) => s.showToast);

  if (!isOpen) return null;

  const handleExportSlot = (slotId: string) => {
    if (slotId === activeSlotId) flushAutoSave();
    const loaded = loadProjectFromLocalSlot(slotId);
    if (!loaded) {
      showToast('导出该存档失败');
      return;
    }
    const json = serializeSaveEnvelope(loaded.project);
    downloadBlob(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${loaded.project.title || 'rail-map'}.json`,
    );
    showToast(`已导出存档 JSON：${loaded.project.title}`);
  };

  const handleImportNewSlot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = parseProjectFromFileContent(String(reader.result ?? ''), file.name);
        loadProject(res.project, true);
        setSaveModalOpen(false);
        if (res.warnings.length > 0) {
          showToast(`已导入新存档（${res.warnings[0]}）`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导入存档失败');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={() => setSaveModalOpen(false)}
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-blue-600" />
            <div>
              <div className="font-bold text-sm text-slate-800">
                本地存档管理器（localStorage 自动保存）
              </div>
              <div className="text-[11px] text-slate-500">
                所有编辑自动实时保存至浏览器本地；刷新页面默认自动恢复当前活跃存档
              </div>
            </div>
          </div>
          <button
            onClick={() => setSaveModalOpen(false)}
            className="p-1.5 rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-center gap-2 flex-wrap bg-white">
          <button
            onClick={() => createSaveSlot('blank')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>新建空白存档</span>
          </button>
          <button
            onClick={() => createSaveSlot('demo')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium hover:bg-amber-100 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>新建大湾区示范存档</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-medium hover:bg-slate-200 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>导入 .json / 可编辑 .svg 为新存档</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.svg"
            className="hidden"
            onChange={handleImportNewSlot}
          />
        </div>

        {/* Slots List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {saveSlots.map((slot) => {
            const isActive = slot.id === activeSlotId;
            return (
              <div
                key={slot.id}
                className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-800 truncate">
                      {slot.title}
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-medium shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        当前编辑中
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
                    <span>更新：{formatTime(slot.updatedAt)}</span>
                    <span>
                      {slot.lineCount} 条线 · {slot.stationCount} 站 ·{' '}
                      {slot.platformCount} 站台 · {slot.edgeCount} 股道
                    </span>
                    <span className="font-mono text-slate-400">
                      {formatBytes(slot.sizeBytes)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!isActive && (
                    <button
                      onClick={() => switchSaveSlot(slot.id)}
                      className="px-2.5 py-1.5 rounded bg-slate-800 text-white hover:bg-slate-700 font-medium cursor-pointer"
                    >
                      切换打开
                    </button>
                  )}
                  <button
                    onClick={() => duplicateSaveSlot(slot.id)}
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                    title="复制一份快照副本"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleExportSlot(slot.id)}
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                    title="导出为 .json 文件备份"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => removeSaveSlot(slot.id)}
                    className="p-1.5 rounded border border-slate-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="删除该本地存档"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer tip */}
        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-500 flex items-center justify-between">
          <span>
            提示：也可以直接把导出的 <code className="font-mono">.json</code> 或{' '}
            <code className="font-mono">.svg</code> 文件拖拽到画布窗口打开
          </span>
          <span>共 {saveSlots.length} 份本地存档</span>
        </div>
      </div>
    </div>
  );
};
