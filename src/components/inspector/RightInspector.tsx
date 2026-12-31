import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  ClipboardPaste,
  Copy,
  GitBranch,
  Layers,
  Merge,
  Pin,
  PinOff,
  Plus,
  Split,
  Trash2,
  Unlink,
} from 'lucide-react';
import {
  AnnotationKind,
  BoardingMode,
  BufferOrientationDeg,
  CrossPlatformAlignment,
  OpacityMode,
  OrientationDeg,
  TrackEdgeKind,
  TrackStyle,
  UNBOUND_ID,
} from '../../core/schema/types';
import {
  BUFFER_ORIENTATIONS,
  findCrossPlatformPairForPlatform,
  getPlatformEffectiveCarCount,
  getPlatformEffectiveColor,
  getPlatformLine,
  inferArrowAngle,
  inferBufferAngle,
  ORIENTATIONS,
} from '../../core/geometry/grid';
import { derivePlatformTopology } from '../../core/topology/analysis';
import { sortLinesNatural, sortStationsNatural } from '../../core/utils/sort';
import { ThemeMode, useEditorStore } from '../../store/useEditorStore';

export const RightInspector: React.FC = () => {
  const [noteText, setNoteText] = useState('');

  const project = useEditorStore((s) => s.project);
  const selection = useEditorStore((s) => s.selection);
  const rightSidebarPinned = useEditorStore((s) => s.rightSidebarPinned);
  const toggleRightSidebarPinned = useEditorStore((s) => s.toggleRightSidebarPinned);
  const themeMode = useEditorStore((s) => s.themeMode);
  const resolvedTheme = useEditorStore((s) => s.resolvedTheme);
  const setThemeMode = useEditorStore((s) => s.setThemeMode);

  const setSelection = useEditorStore((s) => s.setSelection);
  const setTool = useEditorStore((s) => s.setTool);
  const setPlaceTargetStationId = useEditorStore((s) => s.setPlaceTargetStationId);
  const selectTrackChain = useEditorStore((s) => s.selectTrackChain);
  const copySelection = useEditorStore((s) => s.copySelection);
  const duplicateSelection = useEditorStore((s) => s.duplicateSelection);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const updatePlatform = useEditorStore((s) => s.updatePlatform);
  const updateLine = useEditorStore((s) => s.updateLine);
  const rotatePlatformTo = useEditorStore((s) => s.rotatePlatformTo);
  const updatePlatformSlot = useEditorStore((s) => s.updatePlatformSlot);
  const upgradePlatformToSpanish = useEditorStore((s) => s.upgradePlatformToSpanish);
  const appendPlatformOnSlot = useEditorStore((s) => s.appendPlatformOnSlot);
  const updateCrossPlatformPair = useEditorStore((s) => s.updateCrossPlatformPair);
  const unbindCrossPlatformPair = useEditorStore((s) => s.unbindCrossPlatformPair);
  const updateTrackEdges = useEditorStore((s) => s.updateTrackEdges);
  const updateTrackNode = useEditorStore((s) => s.updateTrackNode);
  const flipPortalNode = useEditorStore((s) => s.flipPortalNode);
  const mergeSelectedVirtualNode = useEditorStore((s) => s.mergeSelectedVirtualNode);
  const updateLineNode = useEditorStore((s) => s.updateLineNode);
  const createLineNodeForPlatform = useEditorStore((s) => s.createLineNodeForPlatform);
  const removeLineNode = useEditorStore((s) => s.removeLineNode);
  const updateStation = useEditorStore((s) => s.updateStation);
  const updateAnnotation = useEditorStore((s) => s.updateAnnotation);
  const addStationNote = useEditorStore((s) => s.addStationNote);
  const updateStationNote = useEditorStore((s) => s.updateStationNote);
  const removeStationNote = useEditorStore((s) => s.removeStationNote);
  const groupSelectionIntoStation = useEditorStore((s) => s.groupSelectionIntoStation);
  const updateProjectTitle = useEditorStore((s) => s.updateProjectTitle);
  const updateProjectSettings = useEditorStore((s) => s.updateProjectSettings);

  const lines = sortLinesNatural(Object.values(project.lines));
  const stations = sortStationsNatural(Object.values(project.stations));
  const lineNodes = Object.values(project.lineNodes);

  return (
    <aside className="w-full bg-white border-l border-slate-200 flex flex-col h-full overflow-hidden text-xs">
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 font-semibold text-slate-700 flex items-center justify-between gap-2">
        <span>属性检查器</span>
        <div className="flex items-center gap-2">
          {selection && (
            <button
              onClick={deleteSelection}
              className="flex items-center gap-1 text-rose-600 hover:underline text-[11px] font-medium cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              删除
            </button>
          )}
          <button
            type="button"
            onClick={toggleRightSidebarPinned}
            aria-pressed={rightSidebarPinned}
            className={`p-1 rounded cursor-pointer transition-colors ${
              rightSidebarPinned
                ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200'
            }`}
            title={
              rightSidebarPinned
                ? '右栏已固定（点击切换为自动隐藏）'
                : '右栏未固定/自动隐藏（点击固定常显）'
            }
          >
            {rightSidebarPinned ? (
              <Pin className="w-3.5 h-3.5" />
            ) : (
              <PinOff className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {!selection && (
          <div className="space-y-3">
            <div>
              <label className="block text-slate-500 mb-1 font-medium">
                工程标题
              </label>
              <input
                type="text"
                value={project.title}
                onChange={(e) => updateProjectTitle(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
              />
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">界面外观主题</span>
                <span className="text-[10px] text-slate-500">
                  {themeMode === 'system'
                    ? `跟随系统 (${resolvedTheme === 'dark' ? '深色' : '浅色'})`
                    : themeMode === 'dark'
                      ? '深色'
                      : '浅色'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['system', '跟随系统'],
                    ['light', '浅色'],
                    ['dark', '深色'],
                  ] as Array<[ThemeMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setThemeMode(m)}
                    className={`py-1 rounded border cursor-pointer ${
                      themeMode === m
                        ? 'bg-blue-600 text-white border-blue-600 font-medium'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="font-semibold text-slate-700">全局显示比例与字号</div>
              <div>
                <div className="text-slate-500 mb-1">
                  每节车厢占格数（当前：{project.settings.gridsPerCar} 格/节）
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 1.5, 2, 2.5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateProjectSettings({ gridsPerCar: val })}
                      className={`py-1 rounded border cursor-pointer ${
                        project.settings.gridsPerCar === val
                          ? 'bg-blue-600 text-white border-blue-600 font-medium'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {val}x
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="text-slate-500">默认岛式宽度(格)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.5}
                    max={12}
                    value={project.settings.islandRenderThickness}
                    onChange={(e) =>
                      updateProjectSettings({
                        islandRenderThickness: Number(e.target.value),
                      })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">默认侧式宽度(格)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.3}
                    max={12}
                    value={project.settings.sideRenderThickness}
                    onChange={(e) =>
                      updateProjectSettings({
                        sideRenderThickness: Number(e.target.value),
                      })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                  />
                </label>
              </div>
              <div>
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span>轨道拐角圆角 (px)</span>
                  <span className="text-slate-700 font-medium">
                    {project.settings.cornerRadiusPx}px
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { val: 0, label: '0 尖角' },
                    { val: 6, label: '6' },
                    { val: 9, label: '9' },
                    { val: 14, label: '14' },
                  ].map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() =>
                        updateProjectSettings({ cornerRadiusPx: item.val })
                      }
                      className={`py-1 rounded border cursor-pointer ${
                        project.settings.cornerRadiusPx === item.val
                          ? 'bg-blue-600 text-white border-blue-600 font-medium'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Sizes */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div>
                  <div className="flex items-center justify-between text-slate-500 mb-1">
                    <span>站名 / 注释字号 (px)</span>
                    <input
                      type="number"
                      min={8}
                      max={48}
                      step={1}
                      value={project.settings.stationFontSize ?? 16}
                      onChange={(e) =>
                        updateProjectSettings({
                          stationFontSize: Number(e.target.value),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 border border-slate-200 rounded bg-white text-center text-slate-800 font-medium"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[14, 16, 20, 24].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateProjectSettings({ stationFontSize: sz })
                        }
                        className={`py-1 rounded border cursor-pointer ${
                          (project.settings.stationFontSize ?? 16) === sz
                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-slate-500 mb-1">
                    <span>站台编号 / 箭头字号 (px)</span>
                    <input
                      type="number"
                      min={7}
                      max={32}
                      step={1}
                      value={project.settings.platformFontSize ?? 13}
                      onChange={(e) =>
                        updateProjectSettings({
                          platformFontSize: Number(e.target.value),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 border border-slate-200 rounded bg-white text-center text-slate-800 font-medium"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[11, 13, 16, 19].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateProjectSettings({ platformFontSize: sz })
                        }
                        className={`py-1 rounded border cursor-pointer ${
                          (project.settings.platformFontSize ?? 13) === sz
                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-slate-500 mb-1">
                    <span>站距标注字号 (px)</span>
                    <input
                      type="number"
                      min={6}
                      max={96}
                      step={1}
                      value={project.settings.distanceFontSize ?? 24}
                      onChange={(e) =>
                        updateProjectSettings({
                          distanceFontSize: Number(e.target.value),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 border border-slate-200 rounded bg-white text-center text-slate-800 font-medium"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[16, 20, 24, 32].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          updateProjectSettings({ distanceFontSize: sz })
                        }
                        className={`py-1 rounded border cursor-pointer ${
                          (project.settings.distanceFontSize ?? 24) === sz
                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 space-y-1.5">
              <div className="font-semibold text-slate-700">快捷操作说明</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px]">
                <li>
                  <kbd className="px-1 bg-white border rounded">V</kbd> 选择 ·{' '}
                  <kbd className="px-1 bg-white border rounded">S</kbd> 放站台 ·{' '}
                  <kbd className="px-1 bg-white border rounded">T</kbd> 画轨道 ·{' '}
                  <kbd className="px-1 bg-white border rounded">M</kbd> 设施 ·{' '}
                  <kbd className="px-1 bg-white border rounded">N</kbd> 站距/标注
                </li>
                <li>
                  选择模式下在空白处按住拖动可<strong>框选范围</strong>，按住{' '}
                  <kbd className="px-1 bg-white border rounded">Ctrl</kbd>+左键点选（站台/节点/线段/标注）或框选可<strong>增选或减选拖动范围</strong>
                </li>
                <li>
                  <kbd className="px-1 bg-white border rounded">Ctrl+C</kbd> /{' '}
                  <kbd className="px-1 bg-white border rounded">Ctrl+V</kbd> 复制粘贴 ·{' '}
                  <kbd className="px-1 bg-white border rounded">Ctrl+D</kbd> 快速生成副本
                </li>
                <li>点击站台拖动可按整数格移动（按住 Alt 单独拖动单个站台或查看同台半台）</li>
                <li>Shift + 点击多个站台后可一键组合为地铁站</li>
                <li>双击任意一段轨道可选中整条连续轨道链 (TrackChain)</li>
                <li>选中地上/地下括号按 <kbd className="px-1 bg-white border rounded">F</kbd> 一键翻转方向</li>
                <li>
                  滚轮上下平移 · <kbd className="px-1 bg-white border rounded">Shift</kbd>+滚轮左右平移 ·{' '}
                  <kbd className="px-1 bg-white border rounded">Ctrl</kbd>+滚轮缩放 · 按住{' '}
                  <kbd className="px-1 bg-white border rounded">空格</kbd> 或鼠标中键拖动画布
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* Marquee range selection */}
        {selection?.kind === 'marquee' && (
          <div className="space-y-3">
            <div className="font-semibold text-slate-800">
              范围框选（可直接拖动蓝色框整体移动）
            </div>
            <div className="grid grid-cols-4 gap-1 text-center">
              <div className="p-1.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-sm font-bold text-slate-800">
                  {selection.platformIds.length}
                </div>
                <div className="text-[10px] text-slate-500">站台</div>
              </div>
              <div className="p-1.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-sm font-bold text-slate-800">
                  {selection.nodeIds.length}
                </div>
                <div className="text-[10px] text-slate-500">节点</div>
              </div>
              <div className="p-1.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-sm font-bold text-slate-800">
                  {selection.edgeIds.length}
                </div>
                <div className="text-[10px] text-slate-500">股道</div>
              </div>
              <div className="p-1.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-sm font-bold text-slate-800">
                  {selection.annotationIds.length}
                </div>
                <div className="text-[10px] text-slate-500">标注</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={copySelection}
                className="flex items-center justify-center gap-1 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制 (Ctrl+C)</span>
              </button>
              <button
                onClick={duplicateSelection}
                className="flex items-center justify-center gap-1 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 font-medium cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>副本 (Ctrl+D)</span>
              </button>
            </div>

            {selection.platformIds.length > 0 && (
              <button
                onClick={() => groupSelectionIntoStation()}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>将框选站台组合为同一地铁站</span>
              </button>
            )}

            <button
              onClick={deleteSelection}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除框选全部内容 (Delete)</span>
            </button>
          </div>
        )}

        {/* Canvas Annotation (Distance / Free Text) Inspector */}
        {selection?.kind === 'annotation' && (() => {
          const ann = project.annotations[selection.id];
          if (!ann) return null;
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  {ann.kind === 'distance' ? '站距标注' : '自由文字标注'} #{ann.id}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                  {ann.kind}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['distance', '站距数字'],
                    ['text', '自由备注'],
                  ] as Array<[AnnotationKind, string]>
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => updateAnnotation(ann.id, { kind: k })}
                    className={`py-1 rounded border cursor-pointer ${
                      ann.kind === k
                        ? 'bg-blue-600 text-white border-blue-600 font-medium'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="block">
                <span className="text-slate-500">文字内容（如 1380 或 预留说明）</span>
                <input
                  type="text"
                  value={ann.text}
                  onChange={(e) =>
                    updateAnnotation(ann.id, { text: e.target.value })
                  }
                  className="w-full mt-0.5 px-2 py-1.5 border border-slate-200 rounded bg-white font-medium"
                />
              </label>

              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="text-slate-500">网格 X</span>
                  <input
                    type="number"
                    step={1}
                    value={ann.x}
                    onChange={(e) =>
                      updateAnnotation(ann.id, { x: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">网格 Y</span>
                  <input
                    type="number"
                    step={1}
                    value={ann.y}
                    onChange={(e) =>
                      updateAnnotation(ann.id, { y: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">角度</span>
                  <select
                    value={ann.angle}
                    onChange={(e) =>
                      updateAnnotation(ann.id, {
                        angle: Number(e.target.value) as OrientationDeg,
                      })
                    }
                    className="w-full mt-0.5 px-1 py-1 border border-slate-200 rounded bg-white"
                  >
                    {ORIENTATIONS.map((deg) => (
                      <option key={deg} value={deg}>
                        {deg}°
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-slate-500">软绑定线路色（0 = 使用自身颜色）</span>
                <select
                  value={ann.lineId}
                  onChange={(e) =>
                    updateAnnotation(ann.id, { lineId: Number(e.target.value) })
                  }
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                >
                  <option value={0}>0 — 独立配色</option>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      #{l.id} {l.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-slate-500">自身颜色</span>
                  <input
                    type="color"
                    value={ann.color}
                    onChange={(e) =>
                      updateAnnotation(ann.id, { color: e.target.value })
                    }
                    className="w-full mt-0.5 h-7 border border-slate-200 rounded cursor-pointer"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">单独字号(留空跟全局)</span>
                  <input
                    type="number"
                    min={6}
                    max={96}
                    placeholder={`全局 ${
                      ann.kind === 'distance'
                        ? (project.settings.distanceFontSize ?? 24)
                        : Math.max(10, Math.round((project.settings.stationFontSize ?? 16) * 0.78))
                    }px`}
                    value={ann.fontSizeOverride ?? ''}
                    onChange={(e) =>
                      updateAnnotation(ann.id, {
                        fontSizeOverride:
                          e.target.value === ''
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                  />
                </label>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[
                  { label: '全局', val: undefined as number | undefined },
                  { label: '18', val: 18 },
                  { label: '24', val: 24 },
                  { label: '30', val: 30 },
                  { label: '36', val: 36 },
                ].map((preset) => {
                  const active =
                    preset.val === undefined
                      ? ann.fontSizeOverride === undefined
                      : ann.fontSizeOverride === preset.val;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        updateAnnotation(ann.id, {
                          fontSizeOverride: preset.val,
                        })
                      }
                      className={`py-0.5 rounded border text-[11px] cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 font-medium'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Multi-platform selection */}
        {selection?.kind === 'multi_platforms' && (
          <div className="space-y-3">
            <div className="font-semibold text-slate-800">
              已多选 {selection.ids.length} 个站台
            </div>
            <button
              onClick={() => groupSelectionIntoStation()}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>一键组合为同一个地铁站</span>
            </button>
          </div>
        )}

        {/* CrossPlatformPair Inspector */}
        {selection?.kind === 'pair' && (() => {
          const pair = project.crossPlatformPairs[selection.id];
          if (!pair) return null;
          const pA = project.platforms[pair.platformAId];
          const pB = project.platforms[pair.platformBId];
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  同台换乘岛式站台 #{pair.id}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                  双侧式语法糖
                </span>
              </div>

              <div>
                <div className="text-slate-500 mb-1 font-medium">异长对齐方式</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['align_a', 'A侧对齐'],
                      ['center', '居中对齐'],
                      ['align_b', 'B侧对齐'],
                    ] as Array<[CrossPlatformAlignment, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      onClick={() =>
                        updateCrossPlatformPair(pair.id, { alignment: val })
                      }
                      className={`py-1.5 rounded border cursor-pointer ${
                        pair.alignment === val
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between p-2 rounded border border-slate-200 bg-slate-50 cursor-pointer">
                <span className="font-medium text-slate-700">
                  分离岛式外观 (isSeparated)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(pair.isSeparated)}
                  onChange={(e) =>
                    updateCrossPlatformPair(pair.id, {
                      isSeparated: e.target.checked,
                    })
                  }
                />
              </label>

              <div>
                <div className="text-slate-500 mb-1 font-medium">贴合中缝样式</div>
                <select
                  value={pair.seamStyle}
                  onChange={(e) =>
                    updateCrossPlatformPair(pair.id, {
                      seamStyle: e.target.value as 'line' | 'none' | 'dashed',
                    })
                  }
                  className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
                >
                  <option value="line">实线分隔</option>
                  <option value="dashed">虚线分隔</option>
                  <option value="none">无中缝线</option>
                </select>
              </div>

              <div className="p-2 rounded border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 font-medium">
                    站台总宽度覆写 (格)
                  </span>
                  {pair.overrideThickness !== undefined && (
                    <button
                      type="button"
                      onClick={() =>
                        updateCrossPlatformPair(pair.id, {
                          overrideThickness: undefined,
                        })
                      }
                      className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                    >
                      恢复全局 ({project.settings.islandRenderThickness})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step={0.1}
                  min={0.5}
                  max={12}
                  placeholder={`全局默认 (${project.settings.islandRenderThickness} 格)`}
                  value={pair.overrideThickness ?? ''}
                  onChange={(e) =>
                    updateCrossPlatformPair(pair.id, {
                      overrideThickness:
                        e.target.value === ''
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                  className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
                />
                <div className="grid grid-cols-5 gap-1">
                  {[
                    { label: '默认', val: undefined as number | undefined },
                    { label: '2.5', val: 2.5 },
                    { label: '3.5', val: 3.5 },
                    { label: '5', val: 5 },
                    { label: '6', val: 6 },
                  ].map((preset) => {
                    const active =
                      preset.val === undefined
                        ? pair.overrideThickness === undefined
                        : pair.overrideThickness === preset.val;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          updateCrossPlatformPair(pair.id, {
                            overrideThickness: preset.val,
                          })
                        }
                        className={`py-0.5 rounded border text-[11px] cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[10px] text-slate-400">
                  超宽时外侧股道自动外扩至整数格，不遮挡线路
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-200">
                <div className="text-slate-500 font-medium">分别编辑两个半台</div>
                <div className="space-y-1.5">
                  {(
                    [
                      { label: '半台 A', plat: pA, preferredSlot: 'slotA' as const },
                      { label: '半台 B', plat: pB, preferredSlot: 'slotB' as const },
                    ]
                  ).map(({ label, plat, preferredSlot }) => {
                    if (!plat) return null;
                    const boundLine = getPlatformLine(project, plat);
                    const effColor = getPlatformEffectiveColor(project, plat);
                    const effCars = getPlatformEffectiveCarCount(project, plat);
                    const activeSlot =
                      plat[preferredSlot].trackEdgeId !== UNBOUND_ID
                        ? plat[preferredSlot]
                        : plat.slotA.trackEdgeId !== UNBOUND_ID
                          ? plat.slotA
                          : plat.slotB;
                    const isClosed =
                      activeSlot.boardingMode === 'closed' ||
                      activeSlot.platformNo?.trim().toUpperCase() === 'X';
                    const rawNo = activeSlot.platformNo?.trim() ?? '';
                    const platNoLabel = isClosed
                      ? '停用 (X)'
                      : rawNo
                        ? /^\d+[A-Za-z]?$/.test(rawNo)
                          ? `${rawNo} 站台`
                          : rawNo
                        : activeSlot.direction === 'backward'
                          ? '← 箭头'
                          : activeSlot.direction === 'both'
                            ? '↔ 箭头'
                            : '→ 箭头';

                    return (
                      <button
                        key={plat.id}
                        type="button"
                        onClick={() =>
                          setSelection({ kind: 'platform', id: plat.id })
                        }
                        className="w-full py-2 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-blue-300 text-left cursor-pointer transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0 border border-black/10"
                              style={{ backgroundColor: effColor }}
                            />
                            <span className="font-semibold text-slate-800 shrink-0">
                              {label}
                            </span>
                            <span className="text-slate-600 font-medium truncate">
                              {boundLine ? boundLine.name : '未绑线'}
                            </span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80 text-[10px] font-semibold shrink-0">
                            {platNoLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>
                            #{plat.id} · {effCars}节
                          </span>
                          <span>点击编辑色/节/编号 →</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => unbindCrossPlatformPair(pair.id)}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>拆分为两个独立侧式站台</span>
              </button>
            </div>
          );
        })()}

        {/* Single Platform Inspector */}
        {selection?.kind === 'platform' && (() => {
          const p = project.platforms[selection.id];
          if (!p) return null;
          const topo = derivePlatformTopology(project, p);
          const ln =
            p.lineNodeId !== UNBOUND_ID ? project.lineNodes[p.lineNodeId] : null;
          const pair = findCrossPlatformPairForPlatform(project, p.id);

          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <span className="font-semibold text-slate-800">
                  站台 #{p.id}
                </span>
                <div className="flex gap-1">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-medium">
                    {topo.derivedType === 'island'
                      ? '岛式站台'
                      : topo.derivedType === 'side'
                        ? '侧式站台'
                        : '游离站台'}
                  </span>
                  {topo.hasSharedTrack && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
                      {topo.sharedTrackRole === 'double_island'
                        ? '双岛共享股道'
                        : topo.sharedTrackRole === 'single_track_dual'
                          ? '单线双侧夹轨'
                          : '西班牙式 / 双侧夹轨'}
                    </span>
                  )}
                </div>
              </div>

              {pair && (
                <button
                  onClick={() => setSelection({ kind: 'pair', id: pair.id })}
                  className="w-full py-1 px-2 rounded bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 cursor-pointer text-left"
                >
                  属于同台换乘组 #{pair.id} → 点击调整对齐方式
                </button>
              )}

              {/* Integer Coordinates & Orientation */}
              <div className="grid grid-cols-3 gap-1.5">
                <label className="block">
                  <span className="text-slate-500">网格 X</span>
                  <input
                    type="number"
                    step={1}
                    value={p.x}
                    onChange={(e) =>
                      updatePlatform(p.id, { x: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">网格 Y</span>
                  <input
                    type="number"
                    step={1}
                    value={p.y}
                    onChange={(e) =>
                      updatePlatform(p.id, { y: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">朝向</span>
                  <select
                    value={p.angle}
                    onChange={(e) =>
                      rotatePlatformTo(p.id, Number(e.target.value) as OrientationDeg)
                    }
                    className="w-full mt-0.5 px-1 py-1 border border-slate-200 rounded bg-white"
                  >
                    {ORIENTATIONS.map((deg) => (
                      <option key={deg} value={deg}>
                        {deg}°
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Car Count & Color */}
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-slate-500">
                    {ln && ln.lineId !== UNBOUND_ID ? '覆写节数(留空跟线)' : '站台节数'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    placeholder={`${topo.effectiveCarCount}`}
                    value={
                      ln && ln.lineId !== UNBOUND_ID
                        ? (p.overrideCarCount ?? '')
                        : p.carCount
                    }
                    onChange={(e) => {
                      const val = e.target.value === '' ? undefined : Number(e.target.value);
                      if (ln && ln.lineId !== UNBOUND_ID) {
                        updatePlatform(p.id, { overrideCarCount: val });
                      } else if (val !== undefined) {
                        updatePlatform(p.id, { carCount: val });
                      }
                    }}
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">自身颜色(未绑线)</span>
                  <input
                    type="color"
                    value={p.color}
                    onChange={(e) => updatePlatform(p.id, { color: e.target.value })}
                    className="w-full mt-0.5 h-7 border border-slate-200 rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* Per-platform width/thickness override (falls back to global default) */}
              {!pair && (() => {
                const isIsland = topo.derivedType === 'island';
                const globalDefault = isIsland
                  ? project.settings.islandRenderThickness
                  : project.settings.sideRenderThickness;
                const presets = isIsland
                  ? [
                      { label: '默认', val: undefined as number | undefined },
                      { label: '2.5', val: 2.5 },
                      { label: '3.5', val: 3.5 },
                      { label: '5', val: 5 },
                      { label: '6', val: 6 },
                    ]
                  : [
                      { label: '默认', val: undefined as number | undefined },
                      { label: '1.5', val: 1.5 },
                      { label: '2.5', val: 2.5 },
                      { label: '3.5', val: 3.5 },
                      { label: '5', val: 5 },
                    ];
                return (
                  <div className="p-2 rounded border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 font-medium">
                        站台宽度覆写 (格)
                      </span>
                      {p.overrideThickness !== undefined && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePlatform(p.id, {
                              overrideThickness: undefined,
                            })
                          }
                          className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                        >
                          恢复全局 ({globalDefault})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step={0.1}
                      min={0.3}
                      max={12}
                      placeholder={`全局默认 (${globalDefault} 格)`}
                      value={p.overrideThickness ?? ''}
                      onChange={(e) =>
                        updatePlatform(p.id, {
                          overrideThickness:
                            e.target.value === ''
                              ? undefined
                              : Number(e.target.value),
                        })
                      }
                      className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
                    />
                    <div className="grid grid-cols-5 gap-1">
                      {presets.map((preset) => {
                        const active =
                          preset.val === undefined
                            ? p.overrideThickness === undefined
                            : p.overrideThickness === preset.val;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              updatePlatform(p.id, {
                                overrideThickness: preset.val,
                              })
                            }
                            className={`py-0.5 rounded border text-[11px] cursor-pointer ${
                              active
                                ? 'bg-blue-600 text-white border-blue-600 font-medium'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      留空沿用全局默认值；超宽时附着股道自动外扩至整数格避免遮挡
                    </div>
                  </div>
                );
              })()}

              {/* Interface text/arrow color: strictly white (default) or black */}
              {(() => {
                const boundLine =
                  ln && ln.lineId !== UNBOUND_ID
                    ? project.lines[ln.lineId]
                    : null;
                const currTc = boundLine
                  ? boundLine.textColor
                  : (p.textColor ?? 'white');
                const setTc = (tc: 'white' | 'black') => {
                  if (boundLine) updateLine(boundLine.id, { textColor: tc });
                  else updatePlatform(p.id, { textColor: tc });
                };
                return (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">
                      接口字体颜色{boundLine ? `（同步 ${boundLine.name}）` : ''}
                    </span>
                    <div className="grid grid-cols-2 rounded border border-slate-200 overflow-hidden bg-white shrink-0">
                      <button
                        type="button"
                        onClick={() => setTc('white')}
                        className={`px-2.5 py-1 text-[11px] cursor-pointer ${
                          currTc === 'white'
                            ? 'bg-slate-800 text-white font-medium'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        白色
                      </button>
                      <button
                        type="button"
                        onClick={() => setTc('black')}
                        className={`px-2.5 py-1 text-[11px] cursor-pointer ${
                          currTc === 'black'
                            ? 'bg-slate-800 text-white font-medium'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        黑色
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Separated Island toggle (only relevant for island) */}
              {topo.derivedType === 'island' && (
                <label className="flex items-center justify-between p-2 rounded border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="font-medium text-slate-700">
                    分离岛式外观 (isSeparated)
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(p.isSeparated)}
                    onChange={(e) =>
                      updatePlatform(p.id, { isSeparated: e.target.checked })
                    }
                  />
                </label>
              )}

              {/* Opacity & Stacking zLayer */}
              <div className="space-y-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="font-semibold text-slate-700 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5" />
                  叠落与透明度
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['solid', '实心'],
                      ['translucent', '半透明'],
                      ['transparent', '全透明'],
                    ] as Array<[OpacityMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() => updatePlatform(p.id, { opacityMode: mode })}
                      className={`py-1 rounded border cursor-pointer ${
                        p.opacityMode === mode
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span className="text-slate-500">层高 zLayer（同立交层级）</span>
                    <input
                      type="number"
                      value={p.zLayer}
                      onChange={(e) =>
                        updatePlatform(p.id, { zLayer: Number(e.target.value) })
                      }
                      className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-500">层高角标</span>
                    <input
                      type="text"
                      placeholder="如 -2F / -3F"
                      value={p.layerLabel ?? ''}
                      onChange={(e) =>
                        updatePlatform(p.id, { layerLabel: e.target.value })
                      }
                      className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                    />
                  </label>
                </div>
              </div>

              {/* Slot A & Slot B editors */}
              {(['slotA', 'slotB'] as const).map((slotKey) => {
                const slot = p[slotKey];
                if (slot.trackEdgeId === UNBOUND_ID) return null;
                return (
                  <div
                    key={slotKey}
                    className="p-2 rounded-lg border border-slate-200 space-y-1.5"
                  >
                    <div className="font-semibold text-slate-700">
                      {slotKey === 'slotA' ? 'A侧接口 (上/左)' : 'B侧接口 (下/右)'}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <input
                        type="text"
                        placeholder="编号如1/X"
                        value={slot.platformNo ?? ''}
                        onChange={(e) =>
                          updatePlatformSlot(p.id, slotKey, {
                            platformNo: e.target.value,
                          })
                        }
                        className="px-1.5 py-1 border border-slate-200 rounded"
                      />
                      <select
                        value={slot.direction ?? 'forward'}
                        onChange={(e) =>
                          updatePlatformSlot(p.id, slotKey, {
                            direction: e.target.value as
                              | 'forward'
                              | 'backward'
                              | 'both',
                          })
                        }
                        className="px-1 py-1 border border-slate-200 rounded bg-white"
                      >
                        <option value="forward">顺向 →</option>
                        <option value="backward">逆向 ←</option>
                        <option value="both">双向 ↔</option>
                      </select>
                      <select
                        value={slot.boardingMode ?? 'both'}
                        onChange={(e) =>
                          updatePlatformSlot(p.id, slotKey, {
                            boardingMode: e.target.value as BoardingMode,
                          })
                        }
                        className="px-1 py-1 border border-slate-200 rounded bg-white"
                      >
                        <option value="both">正常上下</option>
                        <option value="board_only">仅上客</option>
                        <option value="alight_only">仅下客(居中)</option>
                        <option value="closed">停用 (X)</option>
                      </select>
                    </div>
                  </div>
                );
              })}

              {/* Atomic incremental extension along free outer side of bound platform track(s) */}
              {(() => {
                const edgeA =
                  p.slotA.trackEdgeId !== UNBOUND_ID
                    ? project.trackEdges[p.slotA.trackEdgeId]
                    : null;
                const edgeB =
                  p.slotB.trackEdgeId !== UNBOUND_ID
                    ? project.trackEdges[p.slotB.trackEdgeId]
                    : null;
                const canExtendA = Boolean(
                  edgeA && edgeA.edgeKind === 'platform' && !edgeA.leftBinding,
                );
                const canExtendB = Boolean(
                  edgeB && edgeB.edgeKind === 'platform' && !edgeB.rightBinding,
                );
                if (!canExtendA && !canExtendB) return null;

                return (
                  <div className="p-2.5 rounded-lg border border-purple-200 bg-purple-50/50 space-y-1.5">
                    <div className="font-semibold text-purple-900 flex items-center gap-1">
                      <Split className="w-3.5 h-3.5" />
                      <span>共享股道外侧追加站台（自由拼接）</span>
                    </div>
                    {canExtendA && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => appendPlatformOnSlot(p.id, 'slotA', 'side')}
                          className="py-1 px-1.5 rounded bg-white border border-purple-200 text-purple-800 hover:bg-purple-100 cursor-pointer"
                          title="在 A 侧股道外侧追加一个侧式站台（共享该股道）"
                        >
                          + A侧追加侧式
                        </button>
                        <button
                          onClick={() => appendPlatformOnSlot(p.id, 'slotA', 'island')}
                          className="py-1 px-1.5 rounded bg-white border border-purple-200 text-purple-800 hover:bg-purple-100 cursor-pointer"
                          title="在 A 侧股道外侧追加一个岛式站台（构成双岛三线 / 三岛四线）"
                        >
                          + A侧追加岛式
                        </button>
                      </div>
                    )}
                    {canExtendB && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => appendPlatformOnSlot(p.id, 'slotB', 'side')}
                          className="py-1 px-1.5 rounded bg-white border border-purple-200 text-purple-800 hover:bg-purple-100 cursor-pointer"
                          title="在 B 侧股道外侧追加一个侧式站台（共享该股道）"
                        >
                          + B侧追加侧式
                        </button>
                        <button
                          onClick={() => appendPlatformOnSlot(p.id, 'slotB', 'island')}
                          className="py-1 px-1.5 rounded bg-white border border-purple-200 text-purple-800 hover:bg-purple-100 cursor-pointer"
                          title="在 B 侧股道外侧追加一个岛式站台（构成双岛三线 / 三岛四线）"
                        >
                          + B侧追加岛式
                        </button>
                      </div>
                    )}
                    {canExtendA && canExtendB && topo.derivedType === 'island' && (
                      <button
                        onClick={() => upgradePlatformToSpanish(p.id)}
                        className="w-full py-1 rounded bg-purple-600 text-white hover:bg-purple-700 font-medium cursor-pointer"
                      >
                        一键两侧加侧式 → 升级西班牙式
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Soft Binding Section (LineNode / Line / Station) */}
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                <div className="font-semibold text-slate-700">
                  软绑定层级归属（0 = 游离未绑定）
                </div>
                <label className="block">
                  <span className="text-slate-500">所属线路节点 (lineNodeId)</span>
                  <select
                    value={p.lineNodeId}
                    onChange={(e) =>
                      updatePlatform(p.id, { lineNodeId: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value={0}>0 — 未绑定 (游离站台)</option>
                    {lineNodes.map((item) => (
                      <option key={item.id} value={item.id}>
                        节点 #{item.id} (line={item.lineId}, station={item.stationId})
                      </option>
                    ))}
                  </select>
                </label>

                {ln ? (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-slate-500">节点线路 (lineId)</span>
                        <select
                          value={ln.lineId}
                          onChange={(e) =>
                            updateLineNode(ln.id, { lineId: Number(e.target.value) })
                          }
                          className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                        >
                          <option value={0}>0 (未绑线)</option>
                          {lines.map((l) => (
                            <option key={l.id} value={l.id}>
                              #{l.id} {l.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-slate-500">所属地铁站</span>
                        <select
                          value={ln.stationId}
                          onChange={(e) =>
                            updateLineNode(ln.id, {
                              stationId: Number(e.target.value),
                            })
                          }
                          className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                        >
                          <option value={0}>0 (未归站)</option>
                          {stations.map((st) => (
                            <option key={st.id} value={st.id}>
                              #{st.id} {st.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => setSelection({ kind: 'lineNode', id: ln.id })}
                        className="py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        查看节点 #{ln.id}
                      </button>
                      <button
                        onClick={() => removeLineNode(ln.id, false)}
                        className="py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="删除该线路节点，下属站台软解绑回 0"
                      >
                        删除节点 #{ln.id}
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    onClick={() => createLineNodeForPlatform(p.id)}
                    className="w-full py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    + 为此站台新建线路节点
                  </button>
                )}

                <button
                  onClick={() => groupSelectionIntoStation()}
                  className="w-full py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                >
                  新建地铁站并归入
                </button>
              </div>
            </div>
          );
        })()}

        {/* TrackEdge / TrackChain Inspector */}
        {selection?.kind === 'edge' && (() => {
          const edge = project.trackEdges[selection.id];
          if (!edge) return null;
          const targetIds = selection.chainEdgeIds ?? [edge.id];
          const isChain = targetIds.length > 1;
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  {isChain
                    ? `轨道链 (${targetIds.length} 段)`
                    : `轨道边 #${edge.id}`}
                </span>
                {!isChain && (
                  <button
                    onClick={() => selectTrackChain(edge.id)}
                    className="text-[11px] text-blue-600 hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    <GitBranch className="w-3 h-3" />
                    选中整条轨道链
                  </button>
                )}
              </div>

              <label className="block">
                <span className="text-slate-500">软绑定线路 (lineId，0 = 游离)</span>
                <select
                  value={edge.lineId}
                  onChange={(e) =>
                    updateTrackEdges(targetIds, { lineId: Number(e.target.value) })
                  }
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                >
                  <option value={0}>0 — 游离未绑线</option>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      #{l.id} {l.name} ({l.carCount}节)
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-slate-500">轨道颜色</span>
                  <input
                    type="color"
                    value={edge.color}
                    onChange={(e) =>
                      updateTrackEdges(targetIds, { color: e.target.value })
                    }
                    className="w-full mt-0.5 h-7 border border-slate-200 rounded cursor-pointer"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">线型样式</span>
                  <select
                    value={edge.style}
                    onChange={(e) =>
                      updateTrackEdges(targetIds, {
                        style: e.target.value as TrackStyle,
                      })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value="solid">实线（运营）</option>
                    <option value="dashed">虚线（在建/规划）</option>
                    <option value="dotted">点线（废弃）</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-slate-500">轨道类型</span>
                  <select
                    value={edge.edgeKind}
                    onChange={(e) =>
                      updateTrackEdges(targetIds, {
                        edgeKind: e.target.value as TrackEdgeKind,
                      })
                    }
                    className="w-full mt-0.5 px-1.5 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value="mainline">区间正线</option>
                    <option value="platform">站台股道</option>
                    <option value="crossover">渡线</option>
                    <option value="siding">存车/折返线</option>
                    <option value="connector">联络线(不并线)</option>
                    <option value="depot">车辆段出入线</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-500">立交层级 (Elevation)</span>
                  <input
                    type="number"
                    value={edge.elevation}
                    onChange={(e) =>
                      updateTrackEdges(targetIds, {
                        elevation: Number(e.target.value),
                      })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() =>
                    updateTrackEdges(targetIds, {
                      crossingMode: 'grade_separated',
                    })
                  }
                  className={`py-1.5 rounded border cursor-pointer ${
                    (edge.crossingMode ?? 'grade_separated') === 'grade_separated'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  立交（上跨白断口）
                </button>
                <button
                  onClick={() =>
                    updateTrackEdges(targetIds, { crossingMode: 'at_grade' })
                  }
                  className={`py-1.5 rounded border cursor-pointer ${
                    edge.crossingMode === 'at_grade'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  平交（实线交叉）
                </button>
              </div>
            </div>
          );
        })()}

        {/* TrackNode Inspector (VirtualNode, Turnout, Portal Bracket, Buffer) */}
        {selection?.kind === 'node' && (() => {
          const node = project.trackNodes[selection.id];
          if (!node) return null;
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  轨道节点 #{node.id}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                  {node.kind}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-slate-500">整数 X</span>
                  <input
                    type="number"
                    step={1}
                    disabled={node.kind === 'port'}
                    value={node.x}
                    onChange={(e) =>
                      updateTrackNode(node.id, { x: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded disabled:bg-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">整数 Y</span>
                  <input
                    type="number"
                    step={1}
                    disabled={node.kind === 'port'}
                    value={node.y}
                    onChange={(e) =>
                      updateTrackNode(node.id, { y: Number(e.target.value) })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded disabled:bg-slate-100"
                  />
                </label>
              </div>

              {node.kind !== 'port' && (
                <label className="block">
                  <span className="text-slate-500">节点类型</span>
                  <select
                    value={node.kind}
                    onChange={(e) =>
                      updateTrackNode(node.id, {
                        kind: e.target.value as typeof node.kind,
                      })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value="virtual">虚拟节点 (virtual)</option>
                    <option value="turnout">道岔 (turnout)</option>
                    <option value="portal">地上/地下分界括号 (portal)</option>
                    <option value="buffer">车挡 (buffer)</option>
                    <option value="arrow">方向箭头 (arrow)</option>
                    <option value="endpoint">普通端点 (endpoint)</option>
                  </select>
                </label>
              )}

              {node.kind === 'portal' && node.portal && (
                <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2">
                  <div className="font-semibold text-blue-900">
                    地上/地下分界括号（括号内=地上段）
                  </div>
                  <button
                    onClick={() => flipPortalNode(node.id)}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>翻转地上/地下方向 (快捷键 F)</span>
                  </button>
                  <div>
                    <div className="text-[11px] text-slate-600 mb-1">
                      开口朝向（地上段方向）
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {ORIENTATIONS.map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            updateTrackNode(node.id, {
                              portal: { ...node.portal!, aboveGroundAngle: deg },
                            })
                          }
                          className={`py-1 rounded border text-[11px] cursor-pointer ${
                            node.portal!.aboveGroundAngle === deg
                              ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() =>
                        updateTrackNode(node.id, {
                          portal: { ...node.portal!, span: 'single' },
                        })
                      }
                      className={`py-1 rounded border cursor-pointer ${
                        node.portal.span === 'single'
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      单轨括号
                    </button>
                    <button
                      onClick={() =>
                        updateTrackNode(node.id, {
                          portal: { ...node.portal!, span: 'double' },
                        })
                      }
                      className={`py-1 rounded border cursor-pointer ${
                        node.portal.span === 'double'
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      跨双线宽括号
                    </button>
                  </div>
                </div>
              )}

              {node.kind === 'buffer' && (() => {
                const effAngle = inferBufferAngle(project, node);
                const bufferLabels: Record<BufferOrientationDeg, string> = {
                  0: '0° (|)',
                  45: '45° (/)',
                  90: '90° (—)',
                  135: '135° (\\)',
                };
                return (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        车挡方向类型
                      </span>
                      <span className="text-[10px] text-slate-500">
                        快捷键 F 切换
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {BUFFER_ORIENTATIONS.map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            updateTrackNode(node.id, { bufferAngle: deg })
                          }
                          className={`py-1.5 rounded border text-[11px] cursor-pointer transition-colors ${
                            effAngle === deg
                              ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                          title={`设置车挡方向为 ${deg}°`}
                        >
                          {bufferLabels[deg]}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {node.kind === 'arrow' && (() => {
                const effAngle = inferArrowAngle(project, node);
                const hasEdge = Object.values(project.trackEdges).some(
                  (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
                );
                const arrowLabels: Record<OrientationDeg, string> = {
                  0: '0° →',
                  45: '45° ↘',
                  90: '90° ↓',
                  135: '135° ↙',
                  180: '180° ←',
                  225: '225° ↖',
                  270: '270° ↑',
                  315: '315° ↗',
                };
                return (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        无尾方向箭头（8向）
                      </span>
                      <span className="text-[10px] text-slate-500">
                        快捷键 F 反向
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => flipPortalNode(node.id)}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>180° 反向翻转 (快捷键 F)</span>
                    </button>
                    <div className="grid grid-cols-4 gap-1">
                      {ORIENTATIONS.map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            updateTrackNode(node.id, { arrowAngle: deg })
                          }
                          className={`py-1.5 rounded border text-[11px] cursor-pointer transition-colors ${
                            effAngle === deg
                              ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                          title={`设置箭头方向为 ${deg}°`}
                        >
                          {arrowLabels[deg]}
                        </button>
                      ))}
                    </div>
                    {!hasEdge && (
                      <label className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-slate-500">独立箭头颜色</span>
                        <input
                          type="color"
                          value={node.arrowColor ?? '#0f172a'}
                          onChange={(e) =>
                            updateTrackNode(node.id, {
                              arrowColor: e.target.value,
                            })
                          }
                          className="w-16 h-6 border border-slate-200 rounded cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                );
              })()}

              {(node.kind === 'virtual' ||
                node.kind === 'portal' ||
                node.kind === 'arrow') &&
                Object.values(project.trackEdges).filter(
                  (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
                ).length === 2 && (
                  <button
                    onClick={() => mergeSelectedVirtualNode(node.id)}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Merge className="w-3.5 h-3.5" />
                    <span>合并消除此中间节点</span>
                  </button>
                )}
            </div>
          );
        })()}

        {/* LineNode Inspector */}
        {selection?.kind === 'lineNode' && (() => {
          const ln = project.lineNodes[selection.id];
          if (!ln) return null;
          const memberPlatforms = Object.values(project.platforms).filter(
            (p) => p.lineNodeId === ln.id,
          );
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  线路节点 #{ln.id}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                  {memberPlatforms.length} 个站台
                </span>
              </div>

              <label className="block">
                <span className="text-slate-500">归属线路 (lineId，0 = 未绑线)</span>
                <select
                  value={ln.lineId}
                  onChange={(e) =>
                    updateLineNode(ln.id, { lineId: Number(e.target.value) })
                  }
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                >
                  <option value={0}>0 — 未绑线</option>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      #{l.id} {l.name} ({l.carCount}节)
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-500">归属地铁站 (stationId，0 = 未归站)</span>
                <select
                  value={ln.stationId}
                  onChange={(e) =>
                    updateLineNode(ln.id, { stationId: Number(e.target.value) })
                  }
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded bg-white"
                >
                  <option value={0}>0 — 未归站</option>
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      #{st.id} {st.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <div className="text-slate-500 font-medium">包含站台</div>
                {memberPlatforms.length === 0 ? (
                  <div className="text-slate-400 italic">（空节点，无绑定站台）</div>
                ) : (
                  <div className="space-y-1">
                    {memberPlatforms.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setSelection({ kind: 'platform', id: p.id })}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer text-left"
                      >
                        <span className="font-medium text-slate-700">
                          站台 #{p.id} ({p.x}, {p.y})
                        </span>
                        <span className="text-[10px] text-blue-600">查看 →</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <button
                  onClick={() => removeLineNode(ln.id, false)}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>仅删除线路节点（站台软解绑回 0）</span>
                </button>
                {memberPlatforms.length > 0 && (
                  <button
                    onClick={() => removeLineNode(ln.id, true)}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-rose-600 text-white hover:bg-rose-700 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>删除节点及下属全部 {memberPlatforms.length} 个站台</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Station Inspector */}
        {selection?.kind === 'station' && (() => {
          const st = project.stations[selection.id];
          if (!st) return null;
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  地铁站 #{st.id}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPlaceTargetStationId(st.id);
                    setTool('place_station');
                  }}
                  className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-[11px] font-medium cursor-pointer"
                  title="切换到放站台工具，新放置的站台将默认挂靠至本站（同线路自动复用站内线路节点）"
                >
                  + 放站台到此站
                </button>
              </div>
              <div className="text-[11px] px-2 py-1 rounded bg-blue-50/70 border border-blue-200/80 text-blue-800">
                已选定本站：切换到「放站台 (S)」时新站台将默认挂靠本站（可在顶部栏切换）。
              </div>
              <label className="block">
                <span className="text-slate-500">站名</span>
                <input
                  type="text"
                  value={st.name}
                  onChange={(e) => updateStation(st.id, { name: e.target.value })}
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">英文/副标题（可选）</span>
                <input
                  type="text"
                  value={st.subName ?? ''}
                  onChange={(e) =>
                    updateStation(st.id, { subName: e.target.value })
                  }
                  className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                />
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="text-slate-500">站名偏移 X</span>
                  <input
                    type="number"
                    value={st.labelOffset.x}
                    onChange={(e) =>
                      updateStation(st.id, {
                        labelOffset: {
                          ...st.labelOffset,
                          x: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500">站名偏移 Y</span>
                  <input
                    type="number"
                    value={st.labelOffset.y}
                    onChange={(e) =>
                      updateStation(st.id, {
                        labelOffset: {
                          ...st.labelOffset,
                          y: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                  />
                </label>
              </div>

              <label className="flex items-center justify-between p-2 rounded border border-slate-200 bg-slate-50 cursor-pointer">
                <span className="font-medium text-slate-700">枢纽虚线包围框</span>
                <input
                  type="checkbox"
                  checked={Boolean(st.hubFrame?.enabled)}
                  onChange={(e) =>
                    updateStation(st.id, {
                      hubFrame: {
                        enabled: e.target.checked,
                        paddingGrids: st.hubFrame?.paddingGrids ?? 2,
                      },
                    })
                  }
                />
              </label>

              {/* Descriptive notes (for stacked stations etc.) */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="font-semibold text-slate-700">
                  站台叠落 / 换乘文字说明
                </div>
                {st.notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-2 rounded bg-slate-50 border border-slate-200 space-y-1.5"
                  >
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={n.text}
                        onChange={(e) =>
                          updateStationNote(st.id, n.id, { text: e.target.value })
                        }
                        className="flex-1 px-1.5 py-0.5 text-[11px] text-slate-800 bg-white border border-slate-200 rounded min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => removeStationNote(st.id, n.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        title="删除此说明"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">说明偏移 X</span>
                        <input
                          type="number"
                          step={0.5}
                          value={n.offset.x}
                          onChange={(e) =>
                            updateStationNote(st.id, n.id, {
                              offset: {
                                ...n.offset,
                                x: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full mt-0.5 px-1.5 py-0.5 text-[11px] bg-white border border-slate-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">说明偏移 Y</span>
                        <input
                          type="number"
                          step={0.5}
                          value={n.offset.y}
                          onChange={(e) =>
                            updateStationNote(st.id, n.id, {
                              offset: {
                                ...n.offset,
                                y: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full mt-0.5 px-1.5 py-0.5 text-[11px] bg-white border border-slate-200 rounded"
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <div className="flex gap-1">
                  <input
                    type="text"
                    placeholder="如 -2F 1号线 / -3F 2号线"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && noteText.trim()) {
                        e.preventDefault();
                        addStationNote(st.id, noteText);
                        setNoteText('');
                      }
                    }}
                    className="flex-1 px-2 py-1 border border-slate-200 rounded min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      addStationNote(st.id, noteText);
                      setNoteText('');
                    }}
                    className="px-2 py-1 rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </aside>
  );
};
