import React, { useRef } from 'react';
import {
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Grid3X3,
  Hand,
  HardDrive,
  Image,
  Link2,
  Loader2,
  Monitor,
  Moon,
  MousePointer2,
  PanelLeft,
  PanelLeftDashed,
  PanelRight,
  PanelRightDashed,
  PlusSquare,
  Redo2,
  RotateCcw,
  Route,
  Ruler,
  Sparkles,
  SquareDot,
  Sun,
  Trash2,
  Type,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { useEditorStore, FacilityPreset } from '../../store/useEditorStore';
import { StationTemplateKind } from '../../core/macros/templates';
import {
  BufferOrientationDeg,
  OrientationDeg,
  UNBOUND_ID,
} from '../../core/schema/types';
import { BUFFER_ORIENTATIONS, ORIENTATIONS } from '../../core/geometry/grid';
import { sortStationsNatural } from '../../core/utils/sort';
import {
  downloadBlob,
  exportPngFile,
  exportSvgFile,
  parseProjectJSON,
  serializeProjectJSON,
} from '../../core/export/exporters';

interface TopToolbarProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
}

const STATION_PRESETS: Array<{ value: StationTemplateKind; label: string }> = [
  { value: 'island', label: '标准岛式' },
  { value: 'separated_island', label: '分离岛式' },
  { value: 'double_side', label: '双侧式' },
  { value: 'single_side', label: '单侧式' },
  { value: 'spanish', label: '西班牙式' },
  { value: 'double_island_3track', label: '双岛三线' },
  { value: 'double_island_4track', label: '双岛四线' },
  { value: 'island_side_3track', label: '岛侧混合' },
  { value: 'cross_platform', label: '同台换乘' },
];

const FACILITY_PRESETS: Array<{ value: FacilityPreset; label: string }> = [
  { value: 'virtual_node', label: '虚拟节点' },
  { value: 'single_backslash', label: '单渡线 (\\)' },
  { value: 'single_slash', label: '单渡线 (/)' },
  { value: 'scissors', label: '交叉渡线 (X)' },
  { value: 'siding', label: '存车折返线' },
  { value: 'portal', label: '地上/地下括号' },
  { value: 'buffer', label: '车挡' },
  { value: 'arrow', label: '方向箭头' },
];

export const TopToolbar: React.FC<TopToolbarProps> = ({ svgRef }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const project = useEditorStore((s) => s.project);
  const tool = useEditorStore((s) => s.tool);
  const stationPreset = useEditorStore((s) => s.stationPreset);
  const placeOrientation = useEditorStore((s) => s.placeOrientation);
  const placeCreateStation = useEditorStore((s) => s.placeCreateStation);
  const placeTargetStationId = useEditorStore((s) => s.placeTargetStationId);
  const trackDrawMode = useEditorStore((s) => s.trackDrawMode);
  const routingBias = useEditorStore((s) => s.routingBias);
  const trackStyleBrush = useEditorStore((s) => s.trackStyleBrush);
  const trackElevationBrush = useEditorStore((s) => s.trackElevationBrush);
  const facilityPreset = useEditorStore((s) => s.facilityPreset);
  const bufferAngleBrush = useEditorStore((s) => s.bufferAngleBrush);
  const arrowAngleBrush = useEditorStore((s) => s.arrowAngleBrush);
  const portalAngleBrush = useEditorStore((s) => s.portalAngleBrush);
  const portalSpanBrush = useEditorStore((s) => s.portalSpanBrush);
  const annotationKindBrush = useEditorStore((s) => s.annotationKindBrush);
  const annotationTextBrush = useEditorStore((s) => s.annotationTextBrush);
  const annotationAngleBrush = useEditorStore((s) => s.annotationAngleBrush);
  const pastLen = useEditorStore((s) => s.past.length);
  const futureLen = useEditorStore((s) => s.future.length);
  const selection = useEditorStore((s) => s.selection);
  const hasClipboard = useEditorStore((s) => s.clipboard !== null);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showVirtualNodes = useEditorStore((s) => s.showVirtualNodes);
  const showLegend = useEditorStore((s) => s.showLegend);
  const showDistances = useEditorStore((s) => s.showDistances);
  const leftSidebarPinned = useEditorStore((s) => s.leftSidebarPinned);
  const rightSidebarPinned = useEditorStore((s) => s.rightSidebarPinned);
  const themeMode = useEditorStore((s) => s.themeMode);
  const resolvedTheme = useEditorStore((s) => s.resolvedTheme);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const saveSlotsCount = useEditorStore((s) => s.saveSlots.length);

  const setTool = useEditorStore((s) => s.setTool);
  const setStationPreset = useEditorStore((s) => s.setStationPreset);
  const setPlaceOrientation = useEditorStore((s) => s.setPlaceOrientation);
  const setPlaceCreateStation = useEditorStore((s) => s.setPlaceCreateStation);
  const setPlaceTargetStationId = useEditorStore((s) => s.setPlaceTargetStationId);
  const setTrackDrawMode = useEditorStore((s) => s.setTrackDrawMode);
  const setRoutingBias = useEditorStore((s) => s.setRoutingBias);
  const cycleRoutingBias = useEditorStore((s) => s.cycleRoutingBias);
  const setTrackStyleBrush = useEditorStore((s) => s.setTrackStyleBrush);
  const setTrackElevationBrush = useEditorStore((s) => s.setTrackElevationBrush);
  const setFacilityPreset = useEditorStore((s) => s.setFacilityPreset);
  const setBufferAngleBrush = useEditorStore((s) => s.setBufferAngleBrush);
  const setArrowAngleBrush = useEditorStore((s) => s.setArrowAngleBrush);
  const setPortalAngleBrush = useEditorStore((s) => s.setPortalAngleBrush);
  const setPortalSpanBrush = useEditorStore((s) => s.setPortalSpanBrush);
  const setAnnotationKindBrush = useEditorStore((s) => s.setAnnotationKindBrush);
  const setAnnotationTextBrush = useEditorStore((s) => s.setAnnotationTextBrush);
  const setAnnotationAngleBrush = useEditorStore((s) => s.setAnnotationAngleBrush);
  const updateProjectSettings = useEditorStore((s) => s.updateProjectSettings);
  const toggleDistances = useEditorStore((s) => s.toggleDistances);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const copySelection = useEditorStore((s) => s.copySelection);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const deleteSelection = useEditorStore((s) => s.deleteSelection);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const toggleVirtualNodes = useEditorStore((s) => s.toggleVirtualNodes);
  const toggleLegend = useEditorStore((s) => s.toggleLegend);
  const toggleLeftSidebarPinned = useEditorStore((s) => s.toggleLeftSidebarPinned);
  const toggleRightSidebarPinned = useEditorStore((s) => s.toggleRightSidebarPinned);
  const cycleThemeMode = useEditorStore((s) => s.cycleThemeMode);
  const runAutoBindLines = useEditorStore((s) => s.runAutoBindLines);
  const loadProject = useEditorStore((s) => s.loadProject);
  const setSaveModalOpen = useEditorStore((s) => s.setSaveModalOpen);
  const flushAutoSave = useEditorStore((s) => s.flushAutoSave);
  const resetToDemo = useEditorStore((s) => s.resetToDemo);
  const resetToBlank = useEditorStore((s) => s.resetToBlank);
  const showToast = useEditorStore((s) => s.showToast);

  const handleSaveJson = () => {
    flushAutoSave();
    const json = serializeProjectJSON(project);
    downloadBlob(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${project.title || 'rail-map'}.json`,
    );
    showToast('已同步本地存档并导出 JSON 文件');
  };

  const handleLoadJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseProjectJSON(String(reader.result ?? ''), file.name);
        loadProject(parsed, false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导入失败');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    exportSvgFile(svgRef.current, `${project.title || 'rail-map'}.svg`, project);
    showToast('已导出无损矢量 SVG（内嵌工程元数据，可拖回继续编辑）');
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    try {
      await exportPngFile(svgRef.current, `${project.title || 'rail-map'}.png`, 2);
      showToast('已导出 2x 高清 PNG');
    } catch {
      showToast('PNG 导出失败');
    }
  };

  const toolBtn = (active: boolean) =>
    `flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
      active
        ? 'bg-blue-600 text-white shadow-xs'
        : 'text-slate-700 hover:bg-slate-100'
    }`;

  return (
    <header className="bg-white border-b border-slate-200 select-none z-20">
      {/* Row 1: Primary Tools & File Actions */}
      <div className="flex items-center justify-between px-3 py-1.5 gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded bg-blue-600 text-white font-bold text-xs">
              R
            </span>
            <span className="font-bold text-sm text-slate-800 tracking-tight">
              YJWRailLinePainter
            </span>
          </div>

          <button
            className={toolBtn(tool === 'select')}
            onClick={() => setTool('select')}
            title="选择与拖拽 (V)"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            <span>选择</span>
          </button>
          <button
            className={toolBtn(tool === 'place_station')}
            onClick={() => setTool('place_station')}
            title="放置站台模板 (S)"
          >
            <PlusSquare className="w-3.5 h-3.5" />
            <span>放站台</span>
          </button>
          <button
            className={toolBtn(tool === 'draw_track')}
            onClick={() => setTool('draw_track')}
            title="绘制轨道与自动虚拟节点 (T)"
          >
            <Route className="w-3.5 h-3.5" />
            <span>画轨道</span>
          </button>
          <button
            className={toolBtn(tool === 'facility')}
            onClick={() => setTool('facility')}
            title="插入渡线/存车线/虚拟节点/地上地下括号 (M)"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>配线设施</span>
          </button>
          <button
            className={toolBtn(tool === 'annotation')}
            onClick={() => setTool('annotation')}
            title="放置站距数字或自由备注文字 (N)"
          >
            <Type className="w-3.5 h-3.5" />
            <span>标注/站距</span>
          </button>
          <button
            className={toolBtn(tool === 'pan')}
            onClick={() => setTool('pan')}
            title="拖动画布 (H 或按住空格)"
          >
            <Hand className="w-3.5 h-3.5" />
            <span>平移</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-1" />

          <button
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            disabled={pastLen === 0}
            onClick={undo}
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            disabled={futureLen === 0}
            onClick={redo}
            title="重做 (Ctrl+Y)"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            disabled={!selection}
            onClick={copySelection}
            title="复制选中/框选范围 (Ctrl+C)"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            disabled={!hasClipboard}
            onClick={pasteClipboard}
            title="粘贴剪贴板内容 (Ctrl+V)"
          >
            <ClipboardPaste className="w-4 h-4" />
          </button>
          <button
            className="p-1.5 rounded text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
            disabled={!selection}
            onClick={deleteSelection}
            title="删除选中项 (Delete)"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Right actions: One-Click Bind, View toggles, Export */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => runAutoBindLines()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
            title="按相同颜色与轨道连通关系，一键将未绑定(0)图元归组并绑定到线路"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>一键按色绑线</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          <button
            onClick={toggleGrid}
            className={`p-1.5 rounded cursor-pointer ${showGrid ? 'bg-slate-100 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title="显示/隐藏整数网格"
          >
            <Grid3X3 className="w-4 h-4" />
          </button>
          <button
            onClick={toggleVirtualNodes}
            className={`p-1.5 rounded cursor-pointer ${showVirtualNodes ? 'bg-slate-100 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title="显示/隐藏编辑态虚拟节点与道岔锚点"
          >
            <SquareDot className="w-4 h-4" />
          </button>
          <button
            onClick={toggleDistances}
            className={`p-1.5 rounded cursor-pointer ${showDistances ? 'bg-slate-100 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title={showDistances ? '隐藏全部站距标注' : '显示全部站距标注'}
          >
            <Ruler className="w-4 h-4" />
          </button>
          <button
            onClick={toggleLegend}
            className={`p-1.5 rounded cursor-pointer ${showLegend ? 'bg-slate-100 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title={showLegend ? '图例已固定常显（点击切回自动隐藏）' : '图例当前自动隐藏（点击固定常显）'}
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={toggleLeftSidebarPinned}
            aria-pressed={leftSidebarPinned}
            className={`p-1.5 rounded cursor-pointer transition-colors ${leftSidebarPinned ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-200' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`}
            title={leftSidebarPinned ? '左栏已固定常显（点击切为自动隐藏）' : '左栏当前自动隐藏（点击固定常显）'}
          >
            {leftSidebarPinned ? (
              <PanelLeft className="w-4 h-4" />
            ) : (
              <PanelLeftDashed className="w-4 h-4" />
            )}
          </button>
          <button
            onClick={toggleRightSidebarPinned}
            aria-pressed={rightSidebarPinned}
            className={`p-1.5 rounded cursor-pointer transition-colors ${rightSidebarPinned ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-200' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'}`}
            title={rightSidebarPinned ? '右栏属性已固定常显（点击切为自动隐藏）' : '右栏属性当前自动隐藏（点击固定常显）'}
          >
            {rightSidebarPinned ? (
              <PanelRight className="w-4 h-4" />
            ) : (
              <PanelRightDashed className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={cycleThemeMode}
            className={`p-1.5 rounded cursor-pointer transition-colors ${
              themeMode === 'dark'
                ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-200'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
            }`}
            title={
              themeMode === 'system'
                ? `外观主题：跟随系统（当前${resolvedTheme === 'dark' ? '深色' : '浅色'}，点击切换为浅色）`
                : themeMode === 'light'
                  ? '外观主题：浅色模式（点击切换为深色）'
                  : '外观主题：深色模式（点击切回跟随系统）'
            }
          >
            {themeMode === 'system' ? (
              <Monitor className="w-4 h-4" />
            ) : themeMode === 'light' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          {/* Local Save Manager & Live Auto-Save Status */}
          <button
            onClick={() => setSaveModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 cursor-pointer"
            title={
              lastSavedAt
                ? `上次自动保存：${new Date(lastSavedAt).toLocaleTimeString()}（点击管理全部本地存档）`
                : '管理本地 localStorage 存档'
            }
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
            ) : saveStatus === 'error' ? (
              <HardDrive className="w-3.5 h-3.5 text-rose-600" />
            ) : (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>存档 ({saveSlotsCount})</span>
          </button>

          <button
            onClick={handleSaveJson}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="导出可分享/备份的工程 JSON 文件"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>导出JSON</span>
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="导入 .json 存档或内嵌工程数据的 .svg 文件"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>导入</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.svg"
            className="hidden"
            onChange={handleLoadJson}
          />
          <button
            onClick={handleExportSvg}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="导出无损矢量 SVG"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SVG</span>
          </button>
          <button
            onClick={handleExportPng}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="导出 2x 高清 PNG"
          >
            <Image className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          <button
            onClick={resetToDemo}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="载入大湾区配线示范图"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>示范图</span>
          </button>
          <button
            onClick={resetToBlank}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="新建空白画布"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {/* Row 2: Contextual Sub-Toolbar for active tool */}
      {(tool === 'place_station' ||
        tool === 'draw_track' ||
        tool === 'facility' ||
        tool === 'annotation') && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-xs flex-wrap">
          {tool === 'place_station' && (
            <>
              <span className="text-slate-500 font-medium">站台模板：</span>
              {STATION_PRESETS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setStationPreset(p.value)}
                  className={`px-2 py-1 rounded border cursor-pointer ${
                    stationPreset === p.value
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <div className="h-4 w-px bg-slate-300 mx-1" />
              <label className="flex items-center gap-1 text-slate-600">
                <span>朝向</span>
                <select
                  value={placeOrientation}
                  onChange={(e) =>
                    setPlaceOrientation(Number(e.target.value) as OrientationDeg)
                  }
                  className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs"
                >
                  {ORIENTATIONS.map((deg) => (
                    <option key={deg} value={deg}>
                      {deg}°
                    </option>
                  ))}
                </select>
              </label>
              {(() => {
                const sortedStations = sortStationsNatural(
                  Object.values(project.stations),
                );
                const activeTargetStation =
                  placeTargetStationId !== UNBOUND_ID
                    ? project.stations[placeTargetStationId]
                    : null;
                const selectVal = activeTargetStation
                  ? String(activeTargetStation.id)
                  : placeCreateStation
                    ? '__new__'
                    : '__none__';
                return (
                  <div className="flex items-center gap-1 ml-1">
                    <span className="text-slate-600">归属车站</span>
                    <select
                      value={selectVal}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === '__new__') {
                          setPlaceCreateStation(true);
                        } else if (v === '__none__') {
                          setPlaceCreateStation(false);
                        } else {
                          setPlaceTargetStationId(Number(v));
                        }
                      }}
                      className={`border rounded px-1.5 py-0.5 text-xs max-w-[180px] ${
                        activeTargetStation
                          ? 'bg-blue-50 border-blue-400 text-blue-800 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                      title="选中任意地铁站后自动默认挂靠该站；同站且同指定线路时优先复用已有线路节点"
                    >
                      <option value="__new__">新建地铁站</option>
                      <option value="__none__">不归站（游离 id=0）</option>
                      {sortedStations.length > 0 && (
                        <optgroup label="挂靠到已有地铁站">
                          {sortedStations.map((st) => (
                            <option key={st.id} value={String(st.id)}>
                              #{st.id} {st.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    {activeTargetStation && (
                      <button
                        type="button"
                        onClick={() => setPlaceCreateStation(true)}
                        className="p-0.5 rounded text-blue-600 hover:bg-blue-100 cursor-pointer"
                        title="取消挂靠，改为新建地铁站"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {tool === 'draw_track' && (
            <>
              <span className="text-slate-500 font-medium">画线模式：</span>
              <button
                onClick={() => setTrackDrawMode('single')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  trackDrawMode === 'single'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                自由单轨（推荐）
              </button>
              <button
                onClick={() => setTrackDrawMode('double')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  trackDrawMode === 'double'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                双线并行画笔 (±1格)
              </button>
              <div className="h-4 w-px bg-slate-300 mx-1" />
              <span className="text-slate-500 font-medium">线段类型：</span>
              <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      routingBias !== 'near_source' &&
                      routingBias !== 'midpoint' &&
                      routingBias !== 'near_target' &&
                      routingBias !== 'throat_source'
                    ) {
                      setRoutingBias('near_source');
                    }
                  }}
                  className={`px-2 py-1 cursor-pointer transition-colors ${
                    routingBias === 'near_source' ||
                    routingBias === 'midpoint' ||
                    routingBias === 'near_target' ||
                    routingBias === 'throat_source'
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  title="45°/135° 八向斜角弯折（自动落2个可拖动虚拟节点）"
                >
                  45°/135°
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      routingBias !== 'ortho_hv' &&
                      routingBias !== 'ortho_vh' &&
                      routingBias !== 'ortho_z'
                    ) {
                      setRoutingBias('ortho_hv');
                    }
                  }}
                  className={`px-2 py-1 border-l border-slate-200 cursor-pointer transition-colors ${
                    routingBias === 'ortho_hv' ||
                    routingBias === 'ortho_vh' ||
                    routingBias === 'ortho_z'
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  title="90° 正交直角线段（支持先横后竖 / 先竖后横 / Z形折线）"
                >
                  90° 直角
                </button>
                <button
                  type="button"
                  onClick={() => setRoutingBias('direct')}
                  className={`px-2 py-1 border-l border-slate-200 cursor-pointer transition-colors ${
                    routingBias === 'direct'
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  title="起止两点直连，不插入中间弯折节点"
                >
                  直线
                </button>
              </div>
              {routingBias !== 'direct' && (
                <button
                  type="button"
                  onClick={cycleRoutingBias}
                  className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="快捷键 R 在当前线段类型内切换拐向（拖拽拉线途中也可按 R 实时翻转）"
                >
                  拐向 (R)：
                  <span className="font-semibold text-blue-600">
                    {routingBias === 'near_source' || routingBias === 'throat_source'
                      ? '出站弯折 (2节点)'
                      : routingBias === 'midpoint'
                        ? '居中弯折 (2节点)'
                        : routingBias === 'near_target'
                          ? '进站弯折 (2节点)'
                          : routingBias === 'ortho_hv'
                            ? '先横后竖'
                            : routingBias === 'ortho_vh'
                              ? '先竖后横'
                              : 'Z形折线 (2节点)'}
                  </span>
                </button>
              )}
              <select
                value={trackStyleBrush}
                onChange={(e) =>
                  setTrackStyleBrush(e.target.value as 'solid' | 'dashed' | 'dotted')
                }
                className="bg-white border border-slate-200 rounded px-1.5 py-1 text-xs"
              >
                <option value="solid">实线（运营）</option>
                <option value="dashed">虚线（在建/规划）</option>
                <option value="dotted">点线（废弃/拆除）</option>
              </select>
              <label className="flex items-center gap-1 text-slate-600">
                <span>立交层级</span>
                <input
                  type="number"
                  value={trackElevationBrush}
                  onChange={(e) => setTrackElevationBrush(Number(e.target.value))}
                  className="w-12 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-center"
                />
              </label>
              <span className="text-slate-400">拖拽起止格点拉线；拖到已有轨道自动插入虚拟节点</span>
            </>
          )}

          {tool === 'facility' && (
            <>
              <span className="text-slate-500 font-medium">设施类型：</span>
              {FACILITY_PRESETS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFacilityPreset(f.value)}
                  className={`px-2 py-1 rounded border cursor-pointer ${
                    facilityPreset === f.value
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              {facilityPreset === 'portal' && (
                <>
                  <div className="h-4 w-px bg-slate-300 mx-0.5" />
                  <label className="flex items-center gap-1 text-slate-600">
                    <span>开口朝向</span>
                    <select
                      value={portalAngleBrush}
                      onChange={(e) =>
                        setPortalAngleBrush(
                          e.target.value === 'auto'
                            ? 'auto'
                            : (Number(e.target.value) as OrientationDeg),
                        )
                      }
                      className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs"
                    >
                      <option value="auto">自动/0°</option>
                      {ORIENTATIONS.map((deg) => (
                        <option key={deg} value={deg}>
                          {deg}°
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setPortalSpanBrush('single')}
                      className={`px-2 py-1 cursor-pointer ${
                        portalSpanBrush === 'single'
                          ? 'bg-blue-600 text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      单轨
                    </button>
                    <button
                      type="button"
                      onClick={() => setPortalSpanBrush('double')}
                      className={`px-2 py-1 border-l border-slate-200 cursor-pointer ${
                        portalSpanBrush === 'double'
                          ? 'bg-blue-600 text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      跨双线
                    </button>
                  </div>
                </>
              )}
              {facilityPreset === 'buffer' && (
                <>
                  <div className="h-4 w-px bg-slate-300 mx-0.5" />
                  <span className="text-slate-500 font-medium">车挡角度：</span>
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                    {(
                      ['auto', ...BUFFER_ORIENTATIONS] as Array<
                        BufferOrientationDeg | 'auto'
                      >
                    ).map((opt, idx) => (
                      <button
                        key={String(opt)}
                        type="button"
                        onClick={() => setBufferAngleBrush(opt)}
                        className={`px-2 py-1 cursor-pointer transition-colors ${
                          idx > 0 ? 'border-l border-slate-200' : ''
                        } ${
                          bufferAngleBrush === opt
                            ? 'bg-blue-600 text-white font-medium'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {opt === 'auto' ? '自动' : `${opt}°`}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {facilityPreset === 'arrow' && (
                <>
                  <div className="h-4 w-px bg-slate-300 mx-0.5" />
                  <span className="text-slate-500 font-medium">箭头方向：</span>
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                    {(
                      ['auto', ...ORIENTATIONS] as Array<OrientationDeg | 'auto'>
                    ).map((opt, idx) => (
                      <button
                        key={String(opt)}
                        type="button"
                        onClick={() => setArrowAngleBrush(opt)}
                        className={`px-1.5 py-1 cursor-pointer transition-colors ${
                          idx > 0 ? 'border-l border-slate-200' : ''
                        } ${
                          arrowAngleBrush === opt
                            ? 'bg-blue-600 text-white font-medium'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {opt === 'auto' ? '自动' : `${opt}°`}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <span className="text-slate-400 ml-1">
                {facilityPreset === 'portal' ||
                facilityPreset === 'buffer' ||
                facilityPreset === 'arrow'
                  ? '可点在线路上连接，也可点击空白整数格点独立放置'
                  : '点击轨道或双线中央整数格点即可插入'}
              </span>
            </>
          )}

          {tool === 'annotation' && (
            <>
              <span className="text-slate-500 font-medium">标注类型：</span>
              <button
                onClick={() => setAnnotationKindBrush('distance')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  annotationKindBrush === 'distance'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                站距数字 (可一键显隐)
              </button>
              <button
                onClick={() => setAnnotationKindBrush('text')}
                className={`px-2 py-1 rounded border cursor-pointer ${
                  annotationKindBrush === 'text'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                自由备注文字
              </button>
              <div className="h-4 w-px bg-slate-300 mx-1" />
              <label className="flex items-center gap-1 text-slate-600">
                <span>默认内容</span>
                <input
                  type="text"
                  value={annotationTextBrush}
                  onChange={(e) => setAnnotationTextBrush(e.target.value)}
                  className="w-28 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs"
                />
              </label>
              <label className="flex items-center gap-1 text-slate-600">
                <span>角度</span>
                <select
                  value={annotationAngleBrush}
                  onChange={(e) =>
                    setAnnotationAngleBrush(
                      Number(e.target.value) as OrientationDeg,
                    )
                  }
                  className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs"
                >
                  {ORIENTATIONS.map((deg) => (
                    <option key={deg} value={deg}>
                      {deg}°
                    </option>
                  ))}
                </select>
              </label>
              {annotationKindBrush === 'distance' && (
                <label className="flex items-center gap-1 text-slate-600">
                  <span>全局字号</span>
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
                    className="w-14 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs text-center"
                  />
                  <span className="text-slate-400">px</span>
                </label>
              )}
              <span className="text-slate-400">
                点击画布任意整数格点放置，放置后可在右侧面板修改文字与样式
              </span>
            </>
          )}
        </div>
      )}
    </header>
  );
};
