import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Layers,
  Link2,
  LocateFixed,
  Pin,
  PinOff,
  Plus,
  Route,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { LineTextColor, UNBOUND_ID } from '../../core/schema/types';
import { useEditorStore } from '../../store/useEditorStore';
import { METRO_COLOR_PRESETS } from '../../presets/palettes';
import {
  compareZhNatural,
  sortLinesNatural,
  sortStationsNatural,
} from '../../core/utils/sort';
import { getStationGridBounds } from '../../core/topology/analysis';
import { LineLengthCalcModal } from '../dialogs/LineLengthCalcModal';

export const LeftSidebar: React.FC = () => {
  const [tab, setTab] = useState<'lines' | 'hierarchy'>('lines');
  const [calcOpen, setCalcOpen] = useState(false);
  const [lineQuery, setLineQuery] = useState('');
  const [hierarchyQuery, setHierarchyQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newColor, setNewColor] = useState('#15803d');
  const [newTextColor, setNewTextColor] = useState<LineTextColor>('white');
  const [newCars, setNewCars] = useState(6);
  const [newLabel, setNewLabel] = useState('');

  const project = useEditorStore((s) => s.project);
  const activeLineId = useEditorStore((s) => s.activeLineId);
  const freeBrushColor = useEditorStore((s) => s.freeBrushColor);
  const freeBrushTextColor = useEditorStore((s) => s.freeBrushTextColor);
  const freeBrushCarCount = useEditorStore((s) => s.freeBrushCarCount);
  const activeLineBId = useEditorStore((s) => s.activeLineBId);
  const activeColorB = useEditorStore((s) => s.activeColorB);
  const activeCarCountB = useEditorStore((s) => s.activeCarCountB);
  const placeTargetStationId = useEditorStore((s) => s.placeTargetStationId);
  const crossAlignmentBrush = useEditorStore((s) => s.crossAlignmentBrush);
  const crossSeparatedBrush = useEditorStore((s) => s.crossSeparatedBrush);
  const stationPreset = useEditorStore((s) => s.stationPreset);
  const tool = useEditorStore((s) => s.tool);
  const lastBindReport = useEditorStore((s) => s.lastBindReport);

  const setActiveLine = useEditorStore((s) => s.setActiveLine);
  const setActiveColor = useEditorStore((s) => s.setActiveColor);
  const setActiveTextColor = useEditorStore((s) => s.setActiveTextColor);
  const setActiveCarCount = useEditorStore((s) => s.setActiveCarCount);
  const setActiveLineB = useEditorStore((s) => s.setActiveLineB);
  const setActiveColorB = useEditorStore((s) => s.setActiveColorB);
  const setActiveCarCountB = useEditorStore((s) => s.setActiveCarCountB);
  const setCrossAlignmentBrush = useEditorStore((s) => s.setCrossAlignmentBrush);
  const setCrossSeparatedBrush = useEditorStore((s) => s.setCrossSeparatedBrush);
  const createLine = useEditorStore((s) => s.createLine);
  const updateLine = useEditorStore((s) => s.updateLine);
  const removeLine = useEditorStore((s) => s.removeLine);
  const removeLineNode = useEditorStore((s) => s.removeLineNode);
  const selection = useEditorStore((s) => s.selection);
  const setSelection = useEditorStore((s) => s.setSelection);
  const leftSidebarPinned = useEditorStore((s) => s.leftSidebarPinned);
  const rightSidebarPinned = useEditorStore((s) => s.rightSidebarPinned);
  const toggleLeftSidebarPinned = useEditorStore((s) => s.toggleLeftSidebarPinned);
  const viewport = useEditorStore((s) => s.viewport);
  const setViewport = useEditorStore((s) => s.setViewport);
  const runAutoBindLines = useEditorStore((s) => s.runAutoBindLines);
  const clearBindReport = useEditorStore((s) => s.clearBindReport);

  const lines = useMemo(
    () => sortLinesNatural(Object.values(project.lines)),
    [project.lines],
  );
  const stations = useMemo(
    () => sortStationsNatural(Object.values(project.stations)),
    [project.stations],
  );
  const lineNodes = Object.values(project.lineNodes);
  const platforms = Object.values(project.platforms);

  const normalizedLineQ = lineQuery.trim().toLowerCase();
  const filteredLines = useMemo(() => {
    if (!normalizedLineQ) return lines;
    return lines.filter((ln) => {
      const hay = [
        ln.name,
        ln.subName ?? '',
        `#${ln.id}`,
        `${ln.carCount}节`,
        ln.meta?.trainTypeLabel ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedLineQ);
    });
  }, [lines, normalizedLineQ]);

  const normalizedHierQ = hierarchyQuery.trim().toLowerCase();

  const filteredStations = useMemo(() => {
    if (!normalizedHierQ) return stations;
    return stations.filter((st) => {
      const stHay = [
        st.name,
        st.subName ?? '',
        `#${st.id}`,
        st.hubFrame?.title ?? '',
        ...st.notes.map((n) => n.text),
      ]
        .join(' ')
        .toLowerCase();
      if (stHay.includes(normalizedHierQ)) return true;

      const stLNs = lineNodes.filter((ln) => ln.stationId === st.id);
      for (const ln of stLNs) {
        const line = ln.lineId !== UNBOUND_ID ? project.lines[ln.lineId] : null;
        const lnHay = `#${ln.id} ${line?.name ?? ''} ${line?.subName ?? ''}`.toLowerCase();
        if (lnHay.includes(normalizedHierQ)) return true;

        const lnPlats = platforms.filter((p) => p.lineNodeId === ln.id);
        for (const p of lnPlats) {
          const pHay = `#${p.id} ${p.x},${p.y} ${p.layerLabel ?? ''}`.toLowerCase();
          if (pHay.includes(normalizedHierQ)) return true;
        }
      }
      return false;
    });
  }, [stations, lineNodes, platforms, project.lines, normalizedHierQ]);

  const unboundPlatforms = useMemo(() => {
    const base = platforms.filter((p) => p.lineNodeId === UNBOUND_ID);
    if (!normalizedHierQ) return base;
    return base.filter((p) =>
      `#${p.id} ${p.x},${p.y} ${p.layerLabel ?? ''} 游离`.toLowerCase().includes(normalizedHierQ),
    );
  }, [platforms, normalizedHierQ]);

  const unboundLineNodes = useMemo(() => {
    const base = lineNodes.filter((ln) => ln.stationId === UNBOUND_ID);
    if (!normalizedHierQ) return base;
    return base.filter((ln) => {
      const line = ln.lineId !== UNBOUND_ID ? project.lines[ln.lineId] : null;
      const lnHay = `#${ln.id} ${line?.name ?? ''} ${line?.subName ?? ''} 未归站`.toLowerCase();
      if (lnHay.includes(normalizedHierQ)) return true;
      return platforms
        .filter((p) => p.lineNodeId === ln.id)
        .some((p) =>
          `#${p.id} ${p.x},${p.y} ${p.layerLabel ?? ''}`.toLowerCase().includes(normalizedHierQ),
        );
    });
  }, [lineNodes, platforms, project.lines, normalizedHierQ]);

  const focusGridPoint = (gx: number, gy: number) => {
    const px = gx * project.settings.gridCellPx;
    const py = gy * project.settings.gridCellPx;
    const deductedW =
      (leftSidebarPinned ? 288 : 0) + (rightSidebarPinned ? 304 : 0);
    const canvasW = Math.max(400, window.innerWidth - deductedW);
    const canvasH = Math.max(300, window.innerHeight - 100);
    setViewport({
      panX: canvasW / 2 - px * viewport.zoom,
      panY: canvasH / 2 - py * viewport.zoom,
    });
  };

  const handleAddLine = (e: React.FormEvent) => {
    e.preventDefault();
    createLine(
      newName || `新线路`,
      newColor,
      newCars,
      newLabel || undefined,
      newSubName || undefined,
      newTextColor,
    );
    setNewName('');
    setNewSubName('');
    setNewLabel('');
    setNewTextColor('white');
  };

  return (
    <aside className="w-full bg-white border-r border-slate-200 flex flex-col h-full overflow-hidden text-xs">
      {/* Tabs + Pin/Auto-Hide Toggle */}
      <div className="flex items-stretch border-b border-slate-200 bg-slate-50">
        <div className="grid grid-cols-2 flex-1">
          <button
            onClick={() => setTab('lines')}
            className={`flex items-center justify-center gap-1.5 py-2 font-medium cursor-pointer border-b-2 ${
              tab === 'lines'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>线路与画笔</span>
          </button>
          <button
            onClick={() => setTab('hierarchy')}
            className={`flex items-center justify-center gap-1.5 py-2 font-medium cursor-pointer border-b-2 ${
              tab === 'hierarchy'
                ? 'border-blue-600 text-blue-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>四层大纲</span>
          </button>
        </div>
        <button
          type="button"
          onClick={toggleLeftSidebarPinned}
          aria-pressed={leftSidebarPinned}
          className={`px-2 flex items-center justify-center border-l border-slate-200 cursor-pointer transition-colors ${
            leftSidebarPinned
              ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
              : 'text-slate-400 bg-slate-50 hover:text-slate-700 hover:bg-slate-200/70'
          }`}
          title={leftSidebarPinned ? '左栏已固定（点击切换为自动隐藏）' : '左栏未固定/自动隐藏（点击固定常显）'}
        >
          {leftSidebarPinned ? (
            <Pin className="w-3.5 h-3.5" />
          ) : (
            <PinOff className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {tab === 'lines' ? (
          <>
            {/* Unbound Free Brush (lineId = 0) */}
            <div
              onClick={() => setActiveLine(UNBOUND_ID)}
              className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                activeLineId === UNBOUND_ID
                  ? 'border-blue-500 bg-blue-50/60'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <Unlink className="w-3.5 h-3.5 text-slate-500" />
                  <span>游离画笔（lineId = 0）</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600">
                  未绑线
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={freeBrushColor}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    setActiveColor(e.target.value);
                    setActiveLine(UNBOUND_ID);
                  }}
                  className="w-7 h-6 rounded border border-slate-300 cursor-pointer"
                  title="游离线路独立配色（不受切换指定线路影响）"
                />
                <label
                  className="flex items-center gap-1 text-slate-600"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>节数</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={freeBrushCarCount}
                    onChange={(e) => {
                      setActiveCarCount(Number(e.target.value));
                      setActiveLine(UNBOUND_ID);
                    }}
                    className="w-12 px-1.5 py-0.5 border border-slate-200 rounded bg-white text-center"
                  />
                </label>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTextColor(freeBrushTextColor === 'white' ? 'black' : 'white');
                    setActiveLine(UNBOUND_ID);
                  }}
                  className="px-1.5 py-0.5 rounded border border-slate-300 text-[10px] font-bold cursor-pointer"
                  style={{
                    backgroundColor: freeBrushColor,
                    color: freeBrushTextColor === 'black' ? '#000000' : '#ffffff',
                  }}
                  title="切换游离站台接口字体颜色（白色 / 黑色）"
                >
                  {freeBrushTextColor === 'black' ? '黑字' : '白字'}
                </button>
                <span className="text-[11px] text-slate-400">
                  → {freeBrushCarCount * project.settings.gridsPerCar}格
                </span>
              </div>
            </div>

            {/* Cross-platform second line selector when placing CrossPlatform */}
            {tool === 'place_station' && stationPreset === 'cross_platform' && (
              <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70 space-y-2">
                <div className="font-semibold text-amber-900">
                  同台换乘 · 第二侧（B侧）配置
                </div>
                <select
                  value={activeLineBId}
                  onChange={(e) => setActiveLineB(Number(e.target.value))}
                  className="w-full bg-white border border-amber-200 rounded px-2 py-1"
                >
                  <option value={0}>0 — 游离未绑线（自选色/节数）</option>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      #{l.id} {l.name} ({l.carCount}节)
                    </option>
                  ))}
                </select>
                {activeLineBId === UNBOUND_ID && (
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={activeColorB}
                      onChange={(e) => setActiveColorB(e.target.value)}
                      className="w-7 h-6 rounded border border-slate-300"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={activeCarCountB}
                      onChange={(e) => setActiveCarCountB(Number(e.target.value))}
                      className="w-12 px-1.5 py-0.5 border border-slate-200 rounded bg-white text-center"
                    />
                    <span className="text-slate-500">节</span>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1">
                  {(['align_a', 'center', 'align_b'] as const).map((al) => (
                    <button
                      key={al}
                      onClick={() => setCrossAlignmentBrush(al)}
                      className={`py-1 rounded border text-[11px] cursor-pointer ${
                        crossAlignmentBrush === al
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-amber-200'
                      }`}
                    >
                      {al === 'align_a'
                        ? 'A侧对齐'
                        : al === 'center'
                          ? '居中对齐'
                          : 'B侧对齐'}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={crossSeparatedBrush}
                    onChange={(e) => setCrossSeparatedBrush(e.target.checked)}
                  />
                  <span>分离岛式同台外观 (isSeparated)</span>
                </label>
              </div>
            )}

            {/* Existing Lines List (Natural Chinese Pinyin + Numeric Order + Search) */}
            <div>
              <div className="flex items-center justify-between mb-1.5 gap-1">
                <span className="font-semibold text-slate-700">
                  已注册线路 ({normalizedLineQ ? `${filteredLines.length}/${lines.length}` : lines.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCalcOpen(true)}
                    className="flex items-center gap-0.5 text-[11px] text-blue-600 hover:underline cursor-pointer"
                    title="辅助计算各线路绑定数字的总长度（米）"
                  >
                    <Calculator className="w-3 h-3" />
                    <span>里程计算</span>
                  </button>
                  <button
                    onClick={() => runAutoBindLines()}
                    className="flex items-center gap-0.5 text-[11px] text-emerald-700 hover:underline cursor-pointer"
                  >
                    <Link2 className="w-3 h-3" />
                    <span>按色绑线</span>
                  </button>
                </div>
              </div>
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="搜索线路名 / 英文名 / 节数 / #ID"
                  value={lineQuery}
                  onChange={(e) => setLineQuery(e.target.value)}
                  className="w-full pl-7 pr-6 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-400 focus:outline-none text-xs"
                />
                {lineQuery && (
                  <button
                    type="button"
                    onClick={() => setLineQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {filteredLines.length === 0 ? (
                  <div className="text-center py-3 text-slate-400">
                    无匹配的线路
                  </div>
                ) : (
                filteredLines.map((ln) => {
                  const isActive = activeLineId === ln.id;
                  return (
                    <div
                      key={ln.id}
                      onClick={() => setActiveLine(ln.id)}
                      className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                        isActive
                          ? 'border-blue-500 bg-blue-50/50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-1.5">
                        {/* Row 1: Color, Name, ID, TextColor, Delete */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <input
                              type="color"
                              value={ln.color}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateLine(ln.id, { color: e.target.value })
                              }
                              className="w-5 h-5 rounded border border-slate-200 cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={ln.name}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateLine(ln.id, { name: e.target.value })
                              }
                              className="font-semibold text-slate-800 bg-transparent border-b border-transparent focus:border-blue-400 focus:outline-none w-full truncate"
                            />
                            <span className="text-[10px] text-slate-400 shrink-0">
                              #{ln.id}
                            </span>
                          </div>
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updateLine(ln.id, {
                                  textColor:
                                    ln.textColor === 'black' ? 'white' : 'black',
                                })
                              }
                              className="px-1.5 py-0.5 rounded border border-slate-300/80 text-[10px] font-bold cursor-pointer"
                              style={{
                                backgroundColor: ln.color,
                                color: ln.textColor === 'black' ? '#000000' : '#ffffff',
                              }}
                              title="点击切换线路接口字体颜色（白字 / 黑字，适配浅色线路）"
                            >
                              {ln.textColor === 'black' ? '黑' : '白'}
                            </button>
                            <button
                              onClick={() => removeLine(ln.id)}
                              className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="删除线路（已绑定图元软解绑回 0）"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Row 2: English subName + CarCount + TrainType */}
                        <div
                          className="flex items-center justify-between gap-1.5 pl-6"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            placeholder="英文名 (如 Line 1)"
                            value={ln.subName ?? ''}
                            onChange={(e) =>
                              updateLine(ln.id, {
                                subName: e.target.value || undefined,
                              })
                            }
                            className="text-[10px] text-slate-500 placeholder:text-slate-300 bg-transparent border-b border-transparent focus:border-blue-400 focus:outline-none min-w-0 flex-1 truncate"
                          />
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={ln.carCount}
                              onChange={(e) =>
                                updateLine(ln.id, {
                                  carCount: Number(e.target.value),
                                })
                              }
                              className="w-10 px-1 py-0.5 border border-slate-200 rounded bg-white text-center text-[11px] font-medium"
                              title="修改节数实时联动该线路所有站台长度"
                            />
                            <span className="text-[10px] text-slate-500">节</span>
                            <input
                              type="text"
                              list="train-type-presets"
                              placeholder="车型"
                              value={ln.meta?.trainTypeLabel ?? ''}
                              onChange={(e) =>
                                updateLine(ln.id, {
                                  meta: {
                                    ...ln.meta,
                                    trainTypeLabel: e.target.value || undefined,
                                  },
                                })
                              }
                              className="w-12 px-1 py-0.5 border border-slate-200 rounded bg-white text-center text-[11px] text-slate-700 placeholder:text-slate-300"
                              title="车型标签（如 6A / 6B / 4L / 7As / 8D，仅用于图例与检索，不影响站台长度）"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
                )}
              </div>
            </div>

            {/* Bind conflict report */}
            {lastBindReport && lastBindReport.conflicts.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 space-y-1">
                <div className="flex items-center justify-between font-semibold">
                  <span className="flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    发现 {lastBindReport.conflicts.length} 处多线连通冲突
                  </span>
                  <button
                    onClick={clearBindReport}
                    className="text-[10px] underline cursor-pointer"
                  >
                    关闭
                  </button>
                </div>
                {lastBindReport.conflicts.map((c, idx) => (
                  <div key={idx} className="text-[11px]">
                    同色分量同时连接了线路{' '}
                    {c.conflictingLineIds.map((id) => `#${id}`).join('、')}，已跳过覆盖。
                  </div>
                ))}
              </div>
            )}

            {/* Create new Line form */}
            <form
              onSubmit={handleAddLine}
              className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
            >
              <div className="font-semibold text-slate-700">新建线路</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="w-7 h-7 rounded border border-slate-300 cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  placeholder="线路名 (如 18号线)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="flex-1 px-2 py-1 border border-slate-200 rounded bg-white min-w-0"
                />
              </div>
              <input
                type="text"
                placeholder="英文名 / 副标题 (可选，如 Line 18)"
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
              />
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-slate-600">
                  <span>节数</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={newCars}
                    onChange={(e) => setNewCars(Number(e.target.value))}
                    className="w-11 px-1 py-1 border border-slate-200 rounded bg-white text-center"
                  />
                </label>
                <div className="flex items-center rounded border border-slate-200 overflow-hidden bg-white shrink-0">
                  <button
                    type="button"
                    onClick={() => setNewTextColor('white')}
                    className={`px-2 py-1 text-[11px] cursor-pointer ${
                      newTextColor === 'white'
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                    title="默认白色字体"
                  >
                    白字
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTextColor('black')}
                    className={`px-2 py-1 text-[11px] cursor-pointer ${
                      newTextColor === 'black'
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                    title="黑色字体（适合浅色线路）"
                  >
                    黑字
                  </button>
                </div>
                <input
                  type="text"
                  list="train-type-presets"
                  placeholder="车型(如7As)"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="flex-1 px-1.5 py-1 border border-slate-200 rounded bg-white min-w-0"
                />
                <datalist id="train-type-presets">
                  <option value="2节" />
                  <option value="3A" />
                  <option value="4A" />
                  <option value="4B" />
                  <option value="4L" />
                  <option value="6A" />
                  <option value="6B" />
                  <option value="6L" />
                  <option value="7As" />
                  <option value="7C" />
                  <option value="8A" />
                  <option value="8C" />
                  <option value="8D" />
                  <option value="9卡" />
                </datalist>
              </div>
              <div className="flex flex-wrap gap-1">
                {METRO_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setNewColor(preset.color);
                      setNewTextColor(preset.textColor);
                      setNewCars(preset.defaultCars);
                      if (!newName) setNewName(preset.name.split(' / ')[0]);
                      if (!newSubName) setNewSubName(preset.subName);
                      setNewLabel(preset.trainTypeLabel ?? '');
                    }}
                    className="w-4 h-4 rounded-full border border-white shadow-xs cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: preset.color }}
                    title={`${preset.name} (${preset.defaultCars}节)`}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 text-white font-medium hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>添加线路</span>
              </button>
            </form>
          </>
        ) : (
          /* Hierarchy Tab: Station -> LineNode -> Platform + Unbound (0) items (Sorted + Searchable) */
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="搜索站名 / 线路 / 层高 / #ID / 坐标"
                value={hierarchyQuery}
                onChange={(e) => setHierarchyQuery(e.target.value)}
                className="w-full pl-7 pr-6 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-400 focus:outline-none text-xs"
              />
              {hierarchyQuery && (
                <button
                  type="button"
                  onClick={() => setHierarchyQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div>
              <div className="font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                <span>
                  地铁站 ({normalizedHierQ ? `${filteredStations.length}/${stations.length}` : stations.length})
                </span>
                <span className="text-[10px] font-normal text-slate-400">
                  拼音+数字排序
                </span>
              </div>
              <div className="space-y-1.5">
                {filteredStations.length === 0 ? (
                  <div className="text-center py-3 text-slate-400">
                    无匹配的地铁站
                  </div>
                ) : (
                filteredStations.map((st) => {
                  const stLNs = lineNodes
                    .filter((ln) => ln.stationId === st.id)
                    .sort((a, b) => {
                      const nameA =
                        a.lineId !== UNBOUND_ID
                          ? (project.lines[a.lineId]?.name ?? '')
                          : '\uffff';
                      const nameB =
                        b.lineId !== UNBOUND_ID
                          ? (project.lines[b.lineId]?.name ?? '')
                          : '\uffff';
                      return compareZhNatural(nameA, nameB) || a.id - b.id;
                    });
                  const isTargetSt = placeTargetStationId === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`rounded-lg border p-2 space-y-1 transition-colors ${
                        isTargetSt
                          ? 'border-blue-500 bg-blue-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          onClick={() => setSelection({ kind: 'station', id: st.id })}
                          className="min-w-0 flex-1 text-left font-semibold text-slate-800 hover:text-blue-600 cursor-pointer flex items-center justify-between gap-1"
                        >
                          <span className="truncate">{st.name}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            {isTargetSt && (
                              <span className="text-[9px] px-1 py-0.25 rounded bg-blue-600 text-white font-medium">
                                挂靠中
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              #{st.id}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelection({ kind: 'station', id: st.id });
                            const bounds = getStationGridBounds(project, st.id);
                            if (bounds) focusGridPoint(bounds.cx, bounds.cy);
                          }}
                          className="p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer shrink-0"
                          title="在画布居中定位到此站"
                        >
                          <LocateFixed className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="pl-2 space-y-1 border-l border-slate-200">
                        {stLNs.map((ln) => {
                          const line =
                            ln.lineId !== UNBOUND_ID
                              ? project.lines[ln.lineId]
                              : null;
                          const lnPlats = platforms.filter(
                            (p) => p.lineNodeId === ln.id,
                          );
                          const isLnSel =
                            selection?.kind === 'lineNode' && selection.id === ln.id;
                          return (
                            <div key={ln.id} className="space-y-0.5">
                              <div
                                className={`flex items-center justify-between gap-1 rounded px-1 py-0.5 ${
                                  isLnSel
                                    ? 'bg-blue-100/80 text-blue-800 font-semibold'
                                    : 'text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <button
                                  onClick={() =>
                                    setSelection({ kind: 'lineNode', id: ln.id })
                                  }
                                  className="flex items-center gap-1 text-[11px] min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: line?.color ?? '#94a3b8',
                                    }}
                                  />
                                  <span className="truncate">
                                    节点 #{ln.id} ({line ? line.name : '未绑线 0'})
                                  </span>
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeLineNode(ln.id, false);
                                  }}
                                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                  title="删除此线路节点（下属站台解绑为 0，可撤销）"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="pl-3 space-y-0.5">
                                {lnPlats.map((p) => (
                                  <div
                                    key={p.id}
                                    className="flex items-center justify-between gap-1"
                                  >
                                    <button
                                      onClick={() =>
                                        setSelection({ kind: 'platform', id: p.id })
                                      }
                                      className="flex-1 text-left text-[11px] text-slate-500 hover:text-blue-600 cursor-pointer truncate"
                                    >
                                      站台 #{p.id} ({p.x},{p.y})
                                      {p.layerLabel ? ` [${p.layerLabel}]` : ''}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelection({ kind: 'platform', id: p.id });
                                        focusGridPoint(p.x, p.y);
                                      }}
                                      className="p-0.5 text-slate-300 hover:text-blue-600 cursor-pointer shrink-0"
                                      title="定位到此站台"
                                    >
                                      <LocateFixed className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
                )}
              </div>
            </div>

            {/* Unbound items (id = 0) */}
            {(unboundPlatforms.length > 0 || unboundLineNodes.length > 0) && (
              <div className="rounded-lg border border-dashed border-slate-300 p-2.5 bg-slate-50 space-y-1.5">
                <div className="font-semibold text-slate-600">
                  游离未归组图元（外键 = 0）
                </div>
                {unboundLineNodes.map((ln) => {
                  const lnPlats = platforms.filter((p) => p.lineNodeId === ln.id);
                  const isLnSel =
                    selection?.kind === 'lineNode' && selection.id === ln.id;
                  return (
                    <div key={ln.id} className="text-[11px] text-slate-600 space-y-0.5">
                      <div
                        className={`flex items-center justify-between gap-1 rounded px-1 py-0.5 ${
                          isLnSel
                            ? 'bg-blue-100/80 text-blue-800 font-semibold'
                            : 'hover:bg-slate-200/60'
                        }`}
                      >
                        <button
                          onClick={() => setSelection({ kind: 'lineNode', id: ln.id })}
                          className="text-left truncate flex-1 cursor-pointer"
                        >
                          未归站节点 #{ln.id} (lineId={ln.lineId})
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeLineNode(ln.id, false);
                          }}
                          className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          title="删除此线路节点（下属站台解绑为 0，可撤销）"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="pl-2">
                        {lnPlats.map((p) => (
                          <button
                            key={p.id}
                            onClick={() =>
                              setSelection({ kind: 'platform', id: p.id })
                            }
                            className="block text-left text-blue-600 hover:underline cursor-pointer"
                          >
                            站台 #{p.id} ({p.x},{p.y})
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {unboundPlatforms.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelection({ kind: 'platform', id: p.id })}
                    className="flex items-center justify-between w-full text-left text-[11px] text-slate-600 hover:text-blue-600 cursor-pointer"
                  >
                    <span className="flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      游离站台 #{p.id} ({p.x},{p.y})
                    </span>
                    <span className="text-slate-400">lineNodeId=0</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <LineLengthCalcModal
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
        onLocatePoint={focusGridPoint}
      />
    </aside>
  );
};
