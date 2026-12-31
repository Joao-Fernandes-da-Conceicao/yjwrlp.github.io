import { create } from 'zustand';
import { produce } from 'immer';
import {
  allocId,
  AnnotationKind,
  BoardingMode,
  BufferOrientationDeg,
  CanvasAnnotation,
  createEmptyProject,
  CrossPlatformAlignment,
  EntityId,
  LineEntity,
  LineNodeEntity,
  LineTextColor,
  OrientationDeg,
  PlatformEntity,
  ProjectSettings,
  RailLineProject,
  SoftRefId,
  TrackEdge,
  TrackEdgeKind,
  TrackNode,
  TrackStyle,
  UNBOUND_ID,
} from '../core/schema/types';
import {
  BUFFER_ORIENTATIONS,
  GridVec,
  inferArrowAngle,
  inferBufferAngle,
  normalizeBufferOrientation,
  normalizeOrientation,
  oppositeOrientation,
  RoutingBias,
  snapInt,
  syncAllPlatformPorts,
} from '../core/geometry/grid';
import {
  AutoBindReport,
  autoBindLinesByColorAndConnectivity,
  findChainContainingEdge,
  syncTrackNodeKinds,
} from '../core/topology/analysis';
import {
  appendAdjacentPlatform,
  connectDoubleTrackParallel,
  connectGridPointsOctilinear,
  deleteLine,
  deleteLineNode,
  deletePlatform,
  deleteTrackEdge,
  ensureTrackNodeAtGrid,
  findSplittableEdgeAtGrid,
  findTrackNodeAtGrid,
  groupPlatformsIntoStation,
  insertCrossoverAtGrid,
  insertSidingAtGrid,
  mergeVirtualNode,
  movePlatformsByGridDelta,
  placeStationTemplate,
  pruneEmptyHierarchy,
  rotatePlatform,
  splitTrackEdgeAtGrid,
  StationTemplateKind,
  upgradeIslandToSpanish,
} from '../core/macros/templates';
import {
  ClipboardSnapshot,
  deleteSubgraph,
  extractClipboardSnapshot,
  getClipboardSnapshotCenter,
  moveSubgraphByGridDelta,
  pasteClipboardSnapshot,
  selectSubgraphInGridRect,
  SubgraphSelection,
  ToggleRangeItem,
  toggleSubgraphItem,
  toggleSubgraphSelection,
} from '../core/macros/clipboard';
import { createDemoProject } from '../presets/demoProject';
import {
  deleteLocalSlot,
  generateSlotId,
  loadInitialWorkspaceFromStorage,
  loadProjectFromLocalSlot,
  saveProjectToLocalSlot,
  SaveSlotMeta,
} from '../core/storage/saveSystem';

export type EditorTool =
  | 'select'
  | 'place_station'
  | 'draw_track'
  | 'facility'
  | 'annotation'
  | 'pan';

export type FacilityPreset =
  | 'virtual_node'
  | 'single_backslash'
  | 'single_slash'
  | 'scissors'
  | 'siding'
  | 'portal'
  | 'buffer'
  | 'arrow';

export type SelectionTarget =
  | { kind: 'platform'; id: EntityId }
  | { kind: 'pair'; id: EntityId }
  | { kind: 'edge'; id: EntityId; chainEdgeIds?: EntityId[] }
  | { kind: 'node'; id: EntityId }
  | { kind: 'lineNode'; id: EntityId }
  | { kind: 'station'; id: EntityId }
  | { kind: 'annotation'; id: EntityId }
  | { kind: 'multi_platforms'; ids: EntityId[] }
  | {
      kind: 'marquee';
      platformIds: EntityId[];
      nodeIds: EntityId[];
      edgeIds: EntityId[];
      annotationIds: EntityId[];
    };

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

const MAX_HISTORY = 60;

interface EditorStore {
  project: RailLineProject;
  past: RailLineProject[];
  future: RailLineProject[];

  tool: EditorTool;
  stationPreset: StationTemplateKind;
  placeOrientation: OrientationDeg;
  placeCreateStation: boolean;
  /** Target existing station ID for newly placed platforms (0 = create new station or standalone per placeCreateStation) */
  placeTargetStationId: SoftRefId;

  trackDrawMode: 'single' | 'double';
  routingBias: RoutingBias;
  trackStyleBrush: TrackStyle;
  trackEdgeKindBrush: TrackEdgeKind;
  trackElevationBrush: number;

  facilityPreset: FacilityPreset;
  bufferAngleBrush: BufferOrientationDeg | 'auto';
  arrowAngleBrush: OrientationDeg | 'auto';
  portalAngleBrush: OrientationDeg | 'auto';
  portalSpanBrush: 'single' | 'double';

  annotationKindBrush: AnnotationKind;
  annotationTextBrush: string;
  annotationAngleBrush: OrientationDeg;

  activeLineId: SoftRefId;
  activeColor: string;
  activeTextColor: LineTextColor;
  activeCarCount: number;
  /** Independent free/unbound brush settings (lineId = 0); unaffected by switching registered lines */
  freeBrushColor: string;
  freeBrushTextColor: LineTextColor;
  freeBrushCarCount: number;

  activeLineBId: SoftRefId;
  activeColorB: string;
  activeCarCountB: number;
  freeBrushColorB: string;
  freeBrushCarCountB: number;
  crossAlignmentBrush: CrossPlatformAlignment;
  crossSeparatedBrush: boolean;

  selection: SelectionTarget | null;
  viewport: ViewportState;
  showGrid: boolean;
  showVirtualNodes: boolean;
  showLegend: boolean;
  showDistances: boolean;
  leftSidebarPinned: boolean;
  rightSidebarPinned: boolean;
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  cursorGrid: GridVec | null;

  lastBindReport: AutoBindReport | null;
  toastMessage: string | null;

  // Clipboard for range copy/paste
  clipboard: ClipboardSnapshot | null;
  pasteCount: number;
  lastPasteCenterKey: string | null;

  // Local persistence & multi-slot save system
  activeSlotId: string;
  saveSlots: SaveSlotMeta[];
  lastSavedAt: number | null;
  saveStatus: 'saved' | 'saving' | 'error';
  isSaveModalOpen: boolean;

  // UI state setters
  setTool: (tool: EditorTool) => void;
  setStationPreset: (preset: StationTemplateKind) => void;
  setPlaceOrientation: (angle: OrientationDeg) => void;
  setPlaceCreateStation: (v: boolean) => void;
  setPlaceTargetStationId: (stationId: SoftRefId) => void;
  setTrackDrawMode: (mode: 'single' | 'double') => void;
  setRoutingBias: (bias: RoutingBias) => void;
  cycleRoutingBias: () => void;
  setTrackStyleBrush: (style: TrackStyle) => void;
  setTrackEdgeKindBrush: (kind: TrackEdgeKind) => void;
  setTrackElevationBrush: (elev: number) => void;
  setFacilityPreset: (preset: FacilityPreset) => void;
  setBufferAngleBrush: (angle: BufferOrientationDeg | 'auto') => void;
  setArrowAngleBrush: (angle: OrientationDeg | 'auto') => void;
  setPortalAngleBrush: (angle: OrientationDeg | 'auto') => void;
  setPortalSpanBrush: (span: 'single' | 'double') => void;
  setAnnotationKindBrush: (kind: AnnotationKind) => void;
  setAnnotationTextBrush: (text: string) => void;
  setAnnotationAngleBrush: (angle: OrientationDeg) => void;
  toggleDistances: () => void;
  setActiveLine: (lineId: SoftRefId) => void;
  setActiveColor: (color: string) => void;
  setActiveTextColor: (tc: LineTextColor) => void;
  setActiveCarCount: (cars: number) => void;
  setActiveLineB: (lineId: SoftRefId) => void;
  setActiveColorB: (color: string) => void;
  setActiveCarCountB: (cars: number) => void;
  setCrossAlignmentBrush: (a: CrossPlatformAlignment) => void;
  setCrossSeparatedBrush: (v: boolean) => void;
  setSelection: (sel: SelectionTarget | null) => void;
  selectTrackChain: (edgeId: EntityId) => void;
  setViewport: (vp: Partial<ViewportState>) => void;
  resetViewport: () => void;
  toggleGrid: () => void;
  toggleVirtualNodes: () => void;
  toggleLegend: () => void;
  toggleLeftSidebarPinned: () => void;
  toggleRightSidebarPinned: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  cycleThemeMode: () => void;
  setSystemPrefersDark: (isDark: boolean) => void;
  setCursorGrid: (g: GridVec | null) => void;
  showToast: (msg: string | null) => void;
  clearBindReport: () => void;

  // History
  undo: () => void;
  redo: () => void;
  pushHistorySnapshot: () => void;

  // Project lifecycle & local save slots
  loadProject: (project: RailLineProject, intoNewSlot?: boolean) => void;
  resetToDemo: () => void;
  resetToBlank: () => void;
  updateProjectTitle: (title: string) => void;
  updateProjectSettings: (patch: Partial<ProjectSettings>) => void;
  markDirtyForAutosave: () => void;
  flushAutoSave: () => boolean;
  setSaveModalOpen: (open: boolean) => void;
  switchSaveSlot: (slotId: string) => void;
  createSaveSlot: (kind: 'blank' | 'demo') => void;
  duplicateSaveSlot: (slotId: string) => void;
  removeSaveSlot: (slotId: string) => void;

  // High-level editing commands
  placeStationAt: (gx: number, gy: number) => void;
  placeAnnotationAt: (gx: number, gy: number) => void;
  updateAnnotation: (
    id: EntityId,
    patch: Partial<Omit<CanvasAnnotation, 'id'>>,
  ) => void;
  moveAnnotationLive: (id: EntityId, gx: number, gy: number) => void;
  drawTrackBetween: (start: GridVec, end: GridVec) => void;
  applyFacilityAt: (gx: number, gy: number) => void;
  moveSelectedPlatformsLive: (platformIds: EntityId[], dx: number, dy: number) => void;
  moveSubgraphLive: (sel: SubgraphSelection, dx: number, dy: number) => void;
  moveTrackNodeLive: (nodeId: EntityId, gx: number, gy: number) => void;
  selectMarqueeRect: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    additive?: boolean,
  ) => void;
  toggleSelectionInRange: (item: ToggleRangeItem) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;

  // Entity mutations
  createLine: (
    name: string,
    color: string,
    carCount: number,
    trainTypeLabel?: string,
    subName?: string,
    textColor?: LineTextColor,
  ) => EntityId;
  updateLine: (lineId: EntityId, patch: Partial<Omit<LineEntity, 'id'>>) => void;
  removeLine: (lineId: EntityId) => void;

  updatePlatform: (
    platformId: EntityId,
    patch: Partial<
      Pick<
        PlatformEntity,
        | 'x'
        | 'y'
        | 'color'
        | 'textColor'
        | 'carCount'
        | 'overrideCarCount'
        | 'overrideThickness'
        | 'isSeparated'
        | 'opacityMode'
        | 'customOpacity'
        | 'zLayer'
        | 'layerLabel'
        | 'lineNodeId'
      >
    >,
  ) => void;
  rotatePlatformTo: (platformId: EntityId, angle: OrientationDeg) => void;
  updatePlatformSlot: (
    platformId: EntityId,
    slot: 'slotA' | 'slotB',
    patch: {
      platformNo?: string;
      direction?: 'forward' | 'backward' | 'both';
      boardingMode?: BoardingMode;
    },
  ) => void;
  upgradePlatformToSpanish: (platformId: EntityId) => void;
  appendPlatformOnSlot: (
    platformId: EntityId,
    side: 'slotA' | 'slotB',
    kind: 'side' | 'island',
  ) => void;

  updateCrossPlatformPair: (
    pairId: EntityId,
    patch: {
      alignment?: CrossPlatformAlignment;
      isSeparated?: boolean;
      overrideThickness?: number;
      seamStyle?: 'line' | 'none' | 'dashed';
    },
  ) => void;
  unbindCrossPlatformPair: (pairId: EntityId) => void;

  updateTrackEdges: (
    edgeIds: EntityId[],
    patch: Partial<
      Pick<TrackEdge, 'lineId' | 'color' | 'edgeKind' | 'style' | 'elevation' | 'crossingMode'>
    >,
  ) => void;
  updateTrackNode: (
    nodeId: EntityId,
    patch: Partial<
      Pick<
        TrackNode,
        'x' | 'y' | 'kind' | 'portal' | 'bufferAngle' | 'arrowAngle' | 'arrowColor'
      >
    >,
  ) => void;
  flipPortalNode: (nodeId: EntityId) => void;
  mergeSelectedVirtualNode: (nodeId: EntityId) => void;

  updateLineNode: (
    lineNodeId: EntityId,
    patch: Partial<Pick<LineNodeEntity, 'lineId' | 'stationId'>>,
  ) => void;
  createLineNodeForPlatform: (platformId: EntityId, lineId?: SoftRefId, stationId?: SoftRefId) => void;
  removeLineNode: (lineNodeId: EntityId, cascadePlatforms?: boolean) => void;

  updateStation: (
    stationId: EntityId,
    patch: {
      name?: string;
      subName?: string;
      labelOffset?: { x: number; y: number };
      hubFrame?: { enabled: boolean; title?: string; paddingGrids: number };
    },
  ) => void;
  addStationNote: (stationId: EntityId, text: string) => void;
  updateStationNote: (
    stationId: EntityId,
    noteId: EntityId,
    patch: { text?: string; offset?: { x: number; y: number } },
  ) => void;
  moveStationLabelOffsetLive: (stationId: EntityId, dx: number, dy: number) => void;
  moveStationNoteOffsetLive: (
    stationId: EntityId,
    noteId: EntityId,
    dx: number,
    dy: number,
  ) => void;
  removeStationNote: (stationId: EntityId, noteId: EntityId) => void;
  groupSelectionIntoStation: (name?: string) => void;

  runAutoBindLines: () => AutoBindReport;
}

const OCTILINEAR_BIAS_ORDER: RoutingBias[] = [
  'near_source',
  'midpoint',
  'near_target',
];

const ORTHO_BIAS_ORDER: RoutingBias[] = [
  'ortho_hv',
  'ortho_vh',
  'ortho_z',
];

const BIAS_LABELS: Record<RoutingBias, string> = {
  near_source: '45°/135° 出站弯折 (2节点)',
  midpoint: '45°/135° 居中弯折 (2节点)',
  near_target: '45°/135° 进站弯折 (2节点)',
  throat_source: '45°/135° 出站咽喉 (2节点)',
  ortho_hv: '90° 先横后竖',
  ortho_vh: '90° 先竖后横',
  ortho_z: '90° Z形折线 (2节点)',
  direct: '直线',
};

function selectionToSubgraph(
  project: RailLineProject,
  sel: SelectionTarget | null,
): SubgraphSelection | null {
  if (!sel) return null;
  if (sel.kind === 'marquee') {
    return {
      platformIds: sel.platformIds,
      nodeIds: sel.nodeIds,
      edgeIds: sel.edgeIds,
      annotationIds: sel.annotationIds,
    };
  }
  if (sel.kind === 'annotation') {
    return {
      platformIds: [],
      nodeIds: [],
      edgeIds: [],
      annotationIds: [sel.id],
    };
  }
  if (sel.kind === 'platform') {
    return { platformIds: [sel.id], nodeIds: [], edgeIds: [] };
  }
  if (sel.kind === 'multi_platforms') {
    return { platformIds: sel.ids, nodeIds: [], edgeIds: [] };
  }
  if (sel.kind === 'pair') {
    const pair = project.crossPlatformPairs[sel.id];
    if (!pair) return null;
    return {
      platformIds: [pair.platformAId, pair.platformBId],
      nodeIds: [],
      edgeIds: [],
    };
  }
  if (sel.kind === 'lineNode') {
    const pIds = Object.values(project.platforms)
      .filter((p) => p.lineNodeId === sel.id)
      .map((p) => p.id);
    return pIds.length > 0 ? { platformIds: pIds, nodeIds: [], edgeIds: [] } : null;
  }
  if (sel.kind === 'station') {
    const lnIds = new Set(
      Object.values(project.lineNodes)
        .filter((ln) => ln.stationId === sel.id)
        .map((ln) => ln.id),
    );
    const pIds = Object.values(project.platforms)
      .filter((p) => p.lineNodeId !== UNBOUND_ID && lnIds.has(p.lineNodeId))
      .map((p) => p.id);
    return pIds.length > 0 ? { platformIds: pIds, nodeIds: [], edgeIds: [] } : null;
  }
  if (sel.kind === 'edge') {
    const eIds = sel.chainEdgeIds ?? [sel.id];
    const nodeSet = new Set<EntityId>();
    for (const eid of eIds) {
      const e = project.trackEdges[eid];
      if (!e) continue;
      for (const nid of [e.sourceNodeId, e.targetNodeId]) {
        const n = project.trackNodes[nid];
        if (n && n.kind !== 'port') nodeSet.add(nid);
      }
    }
    return {
      platformIds: [],
      nodeIds: Array.from(nodeSet),
      edgeIds: eIds,
    };
  }
  if (sel.kind === 'node') {
    return { platformIds: [], nodeIds: [sel.id], edgeIds: [] };
  }
  return null;
}

function mutateWithHistory(
  set: (fn: (state: EditorStore) => Partial<EditorStore>) => void,
  recipe: (draft: RailLineProject) => void,
) {
  set((state) => {
    const nextProject = produce(state.project, recipe);
    const nextPast = [...state.past.slice(-(MAX_HISTORY - 1)), state.project];
    return {
      project: nextProject,
      past: nextPast,
      future: [],
      saveStatus: 'saving',
    };
  });
}

const UI_PREFS_KEY = 'yjw_rlp_ui_prefs_v1';

interface UiPrefs {
  leftSidebarPinned: boolean;
  rightSidebarPinned: boolean;
  themeMode: ThemeMode;
}

function getSystemPrefersDark(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch {
    // ignore in non-browser test envs
  }
  return false;
}

function resolveTheme(mode: ThemeMode, systemDark: boolean): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemDark ? 'dark' : 'light';
}

function readUiPrefs(): UiPrefs {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const raw = globalThis.localStorage.getItem(UI_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UiPrefs>;
        const mode: ThemeMode =
          parsed.themeMode === 'light' ||
          parsed.themeMode === 'dark' ||
          parsed.themeMode === 'system'
            ? parsed.themeMode
            : 'system';
        return {
          leftSidebarPinned: parsed.leftSidebarPinned ?? true,
          rightSidebarPinned: parsed.rightSidebarPinned ?? true,
          themeMode: mode,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { leftSidebarPinned: true, rightSidebarPinned: true, themeMode: 'system' };
}

function writeUiPrefs(prefs: UiPrefs) {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      globalThis.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // ignore storage errors
  }
}

export const useEditorStore = create<EditorStore>((set, get) => {
  const initial = loadInitialWorkspaceFromStorage();
  const uiPrefs = readUiPrefs();
  const initialSystemDark = getSystemPrefersDark();
  const demo = initial.project;
  const lineKeys = Object.keys(demo.lines);
  const firstLineId = Number(lineKeys[0] ?? UNBOUND_ID);
  const secondLineId = Number(lineKeys[3] ?? lineKeys[1] ?? UNBOUND_ID);

  return {
    project: demo,
    past: [],
    future: [],

    activeSlotId: initial.slotId,
    saveSlots: initial.slots,
    lastSavedAt: initial.savedAt,
    saveStatus: 'saved',
    isSaveModalOpen: false,

    tool: 'select',
    stationPreset: 'island',
    placeOrientation: 0,
    placeCreateStation: true,
    placeTargetStationId: UNBOUND_ID,

    trackDrawMode: 'single',
    routingBias: 'near_source',
    trackStyleBrush: 'solid',
    trackEdgeKindBrush: 'mainline',
    trackElevationBrush: -2,

    facilityPreset: 'single_backslash',
    bufferAngleBrush: 'auto',
    arrowAngleBrush: 'auto',
    portalAngleBrush: 'auto',
    portalSpanBrush: 'single',

    annotationKindBrush: 'distance',
    annotationTextBrush: '1200',
    annotationAngleBrush: 0,

    activeLineId: firstLineId,
    activeColor: demo.lines[firstLineId]?.color ?? '#64748b',
    activeTextColor: demo.lines[firstLineId]?.textColor ?? 'white',
    activeCarCount: demo.lines[firstLineId]?.carCount ?? 6,
    freeBrushColor: '#64748b',
    freeBrushTextColor: 'white',
    freeBrushCarCount: 6,

    activeLineBId: secondLineId,
    activeColorB: demo.lines[secondLineId]?.color ?? '#ea580c',
    activeCarCountB: demo.lines[secondLineId]?.carCount ?? 7,
    freeBrushColorB: '#ea580c',
    freeBrushCarCountB: 7,
    crossAlignmentBrush: 'center',
    crossSeparatedBrush: false,

    selection: null,
    viewport: { panX: 30, panY: 56, zoom: 0.62 },
    showGrid: true,
    showVirtualNodes: true,
    showLegend: false,
    showDistances: true,
    leftSidebarPinned: uiPrefs.leftSidebarPinned,
    rightSidebarPinned: uiPrefs.rightSidebarPinned,
    themeMode: uiPrefs.themeMode,
    resolvedTheme: resolveTheme(uiPrefs.themeMode, initialSystemDark),
    cursorGrid: null,

    lastBindReport: null,
    toastMessage: null,

    clipboard: null,
    pasteCount: 0,
    lastPasteCenterKey: null,

    setTool: (tool) => set({ tool }),
    setStationPreset: (stationPreset) => set({ stationPreset, tool: 'place_station' }),
    setPlaceOrientation: (placeOrientation) => set({ placeOrientation }),
    setPlaceCreateStation: (placeCreateStation) =>
      set({ placeCreateStation, placeTargetStationId: UNBOUND_ID }),
    setPlaceTargetStationId: (placeTargetStationId) =>
      set((s) => ({
        placeTargetStationId:
          placeTargetStationId !== UNBOUND_ID &&
          s.project.stations[placeTargetStationId]
            ? placeTargetStationId
            : UNBOUND_ID,
      })),
    setTrackDrawMode: (trackDrawMode) => set({ trackDrawMode }),
    setRoutingBias: (routingBias) =>
      set({
        routingBias,
        toastMessage: `线段路由已切换：${BIAS_LABELS[routingBias]}`,
      }),
    cycleRoutingBias: () =>
      set((s) => {
        if (ORTHO_BIAS_ORDER.includes(s.routingBias)) {
          const idx = ORTHO_BIAS_ORDER.indexOf(s.routingBias);
          const next = ORTHO_BIAS_ORDER[(idx + 1) % ORTHO_BIAS_ORDER.length];
          return {
            routingBias: next,
            toastMessage: `90° 拐向已切换：${BIAS_LABELS[next]}`,
          };
        }
        if (OCTILINEAR_BIAS_ORDER.includes(s.routingBias) || s.routingBias === 'throat_source') {
          const idx = OCTILINEAR_BIAS_ORDER.indexOf(s.routingBias);
          const next =
            OCTILINEAR_BIAS_ORDER[(idx + 1) % OCTILINEAR_BIAS_ORDER.length];
          return {
            routingBias: next,
            toastMessage: `45°/135° 拐向已切换：${BIAS_LABELS[next]}`,
          };
        }
        return {
          routingBias: 'near_source',
          toastMessage: `线段路由已切换：${BIAS_LABELS.near_source}`,
        };
      }),
    setTrackStyleBrush: (trackStyleBrush) => set({ trackStyleBrush }),
    setTrackEdgeKindBrush: (trackEdgeKindBrush) => set({ trackEdgeKindBrush }),
    setTrackElevationBrush: (trackElevationBrush) => set({ trackElevationBrush }),
    setFacilityPreset: (facilityPreset) => set({ facilityPreset, tool: 'facility' }),
    setBufferAngleBrush: (bufferAngleBrush) => set({ bufferAngleBrush }),
    setArrowAngleBrush: (arrowAngleBrush) => set({ arrowAngleBrush }),
    setPortalAngleBrush: (portalAngleBrush) => set({ portalAngleBrush }),
    setPortalSpanBrush: (portalSpanBrush) => set({ portalSpanBrush }),
    setAnnotationKindBrush: (annotationKindBrush) =>
      set({
        annotationKindBrush,
        annotationTextBrush: annotationKindBrush === 'distance' ? '1200' : '备注文字',
        tool: 'annotation',
      }),
    setAnnotationTextBrush: (annotationTextBrush) => set({ annotationTextBrush }),
    setAnnotationAngleBrush: (annotationAngleBrush) => set({ annotationAngleBrush }),
    toggleDistances: () => set((s) => ({ showDistances: !s.showDistances })),
    setActiveLine: (lineId) =>
      set((s) => {
        if (lineId === UNBOUND_ID) {
          return {
            activeLineId: UNBOUND_ID,
            activeColor: s.freeBrushColor,
            activeTextColor: s.freeBrushTextColor,
            activeCarCount: s.freeBrushCarCount,
          };
        }
        const line = s.project.lines[lineId];
        if (!line) {
          return {
            activeLineId: UNBOUND_ID,
            activeColor: s.freeBrushColor,
            activeTextColor: s.freeBrushTextColor,
            activeCarCount: s.freeBrushCarCount,
          };
        }
        return {
          activeLineId: lineId,
          activeColor: line.color,
          activeTextColor: line.textColor,
          activeCarCount: line.carCount,
        };
      }),
    setActiveColor: (color) =>
      set((s) => ({
        freeBrushColor: color,
        activeColor: s.activeLineId === UNBOUND_ID ? color : s.activeColor,
      })),
    setActiveTextColor: (tc) =>
      set((s) => ({
        freeBrushTextColor: tc,
        activeTextColor: s.activeLineId === UNBOUND_ID ? tc : s.activeTextColor,
      })),
    setActiveCarCount: (cars) =>
      set((s) => {
        const clamped = Math.max(1, Math.min(24, Math.round(cars)));
        return {
          freeBrushCarCount: clamped,
          activeCarCount:
            s.activeLineId === UNBOUND_ID ? clamped : s.activeCarCount,
        };
      }),
    setActiveLineB: (lineId) =>
      set((s) => {
        if (lineId === UNBOUND_ID) {
          return {
            activeLineBId: UNBOUND_ID,
            activeColorB: s.freeBrushColorB,
            activeCarCountB: s.freeBrushCarCountB,
          };
        }
        const line = s.project.lines[lineId];
        if (!line) {
          return {
            activeLineBId: UNBOUND_ID,
            activeColorB: s.freeBrushColorB,
            activeCarCountB: s.freeBrushCarCountB,
          };
        }
        return {
          activeLineBId: lineId,
          activeColorB: line.color,
          activeCarCountB: line.carCount,
        };
      }),
    setActiveColorB: (color) =>
      set((s) => ({
        freeBrushColorB: color,
        activeColorB: s.activeLineBId === UNBOUND_ID ? color : s.activeColorB,
      })),
    setActiveCarCountB: (cars) =>
      set((s) => {
        const clamped = Math.max(1, Math.min(24, Math.round(cars)));
        return {
          freeBrushCarCountB: clamped,
          activeCarCountB:
            s.activeLineBId === UNBOUND_ID ? clamped : s.activeCarCountB,
        };
      }),
    setCrossAlignmentBrush: (crossAlignmentBrush) => set({ crossAlignmentBrush }),
    setCrossSeparatedBrush: (crossSeparatedBrush) => set({ crossSeparatedBrush }),
    setSelection: (selection) =>
      set((s) => {
        if (selection?.kind === 'station' && s.project.stations[selection.id]) {
          return { selection, placeTargetStationId: selection.id };
        }
        if (selection === null) {
          return { selection: null, placeTargetStationId: UNBOUND_ID };
        }
        return { selection };
      }),
    selectTrackChain: (edgeId) => {
      const chain = findChainContainingEdge(get().project, edgeId);
      set({
        selection: {
          kind: 'edge',
          id: edgeId,
          chainEdgeIds: chain ? chain.edgeIds : [edgeId],
        },
      });
    },
    setViewport: (vp) =>
      set((s) => ({ viewport: { ...s.viewport, ...vp } })),
    resetViewport: () => set({ viewport: { panX: 30, panY: 56, zoom: 0.62 } }),
    toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
    toggleVirtualNodes: () => set((s) => ({ showVirtualNodes: !s.showVirtualNodes })),
    toggleLegend: () => set((s) => ({ showLegend: !s.showLegend })),
    toggleLeftSidebarPinned: () =>
      set((s) => {
        const next = !s.leftSidebarPinned;
        writeUiPrefs({
          leftSidebarPinned: next,
          rightSidebarPinned: s.rightSidebarPinned,
          themeMode: s.themeMode,
        });
        return {
          leftSidebarPinned: next,
          toastMessage: next ? '左栏已固定常显' : '左栏已切换为自动隐藏（鼠标移至左边缘展开）',
        };
      }),
    toggleRightSidebarPinned: () =>
      set((s) => {
        const next = !s.rightSidebarPinned;
        writeUiPrefs({
          leftSidebarPinned: s.leftSidebarPinned,
          rightSidebarPinned: next,
          themeMode: s.themeMode,
        });
        return {
          rightSidebarPinned: next,
          toastMessage: next ? '右栏属性面板已固定常显' : '右栏属性面板已切换为自动隐藏（鼠标移至右边缘展开）',
        };
      }),
    setThemeMode: (mode) =>
      set((s) => {
        const sysDark = getSystemPrefersDark();
        const resolved = resolveTheme(mode, sysDark);
        writeUiPrefs({
          leftSidebarPinned: s.leftSidebarPinned,
          rightSidebarPinned: s.rightSidebarPinned,
          themeMode: mode,
        });
        const label =
          mode === 'system'
            ? `跟随系统（当前${resolved === 'dark' ? '深色' : '浅色'}）`
            : mode === 'dark'
              ? '深色模式'
              : '浅色模式';
        return {
          themeMode: mode,
          resolvedTheme: resolved,
          toastMessage: `外观主题已切换：${label}`,
        };
      }),
    cycleThemeMode: () => {
      const order: ThemeMode[] = ['system', 'light', 'dark'];
      const curr = get().themeMode;
      const next = order[(order.indexOf(curr) + 1) % order.length];
      get().setThemeMode(next);
    },
    setSystemPrefersDark: (isDark) =>
      set((s) => ({
        resolvedTheme: resolveTheme(s.themeMode, isDark),
      })),
    setCursorGrid: (cursorGrid) => set({ cursorGrid }),
    showToast: (toastMessage) => set({ toastMessage }),
    clearBindReport: () => set({ lastBindReport: null }),

    undo: () =>
      set((s) => {
        if (s.past.length === 0) return s;
        const previous = s.past[s.past.length - 1];
        return {
          project: previous,
          past: s.past.slice(0, -1),
          future: [s.project, ...s.future].slice(0, MAX_HISTORY),
          selection: null,
          saveStatus: 'saving',
          toastMessage: '已撤销',
        };
      }),

    redo: () =>
      set((s) => {
        if (s.future.length === 0) return s;
        const next = s.future[0];
        return {
          project: next,
          past: [...s.past, s.project].slice(-MAX_HISTORY),
          future: s.future.slice(1),
          selection: null,
          saveStatus: 'saving',
          toastMessage: '已重做',
        };
      }),

    pushHistorySnapshot: () =>
      set((s) => ({
        past: [...s.past.slice(-(MAX_HISTORY - 1)), s.project],
        future: [],
        saveStatus: 'saving',
      })),

    markDirtyForAutosave: () => set({ saveStatus: 'saving' }),

    flushAutoSave: () => {
      const s = get();
      const res = saveProjectToLocalSlot(s.activeSlotId, s.project, true);
      if (res.ok) {
        set({
          saveStatus: 'saved',
          lastSavedAt: res.savedAt,
          saveSlots: res.slots,
        });
        return true;
      }
      set({
        saveStatus: 'error',
        toastMessage: res.error ?? '本地自动保存失败',
      });
      return false;
    },

    setSaveModalOpen: (isSaveModalOpen) => set({ isSaveModalOpen }),

    loadProject: (project, intoNewSlot = false) => {
      const slotId = intoNewSlot ? generateSlotId() : get().activeSlotId;
      const res = saveProjectToLocalSlot(slotId, project, true);
      const firstId = Number(Object.keys(project.lines)[0] ?? UNBOUND_ID);
      set({
        project,
        activeSlotId: slotId,
        saveSlots: res.slots,
        lastSavedAt: res.ok ? res.savedAt : get().lastSavedAt,
        saveStatus: res.ok ? 'saved' : 'error',
        past: [],
        future: [],
        selection: null,
        placeTargetStationId: UNBOUND_ID,
        activeLineId: firstId,
        activeColor: project.lines[firstId]?.color ?? get().freeBrushColor,
        activeTextColor:
          project.lines[firstId]?.textColor ?? get().freeBrushTextColor,
        activeCarCount:
          project.lines[firstId]?.carCount ?? get().freeBrushCarCount,
        lastBindReport: null,
        toastMessage: `已加载并保存工程：${project.title}`,
      });
    },

    switchSaveSlot: (slotId) => {
      // Flush current edits before switching slots
      get().flushAutoSave();
      const loaded = loadProjectFromLocalSlot(slotId);
      if (!loaded) {
        set({ toastMessage: '读取该本地存档失败' });
        return;
      }
      const firstId = Number(Object.keys(loaded.project.lines)[0] ?? UNBOUND_ID);
      set({
        project: loaded.project,
        activeSlotId: slotId,
        past: [],
        future: [],
        selection: null,
        placeTargetStationId: UNBOUND_ID,
        activeLineId: firstId,
        activeColor:
          loaded.project.lines[firstId]?.color ?? get().freeBrushColor,
        activeTextColor:
          loaded.project.lines[firstId]?.textColor ?? get().freeBrushTextColor,
        activeCarCount:
          loaded.project.lines[firstId]?.carCount ?? get().freeBrushCarCount,
        saveStatus: 'saved',
        isSaveModalOpen: false,
        toastMessage: `已切换至存档：${loaded.project.title}`,
      });
    },

    createSaveSlot: (kind) => {
      get().flushAutoSave();
      const nextProj =
        kind === 'demo'
          ? createDemoProject()
          : createEmptyProject(`新建配线图 ${get().saveSlots.length + 1}`);
      const slotId = generateSlotId();
      const res = saveProjectToLocalSlot(slotId, nextProj, true);
      const firstId = Number(Object.keys(nextProj.lines)[0] ?? UNBOUND_ID);
      set({
        project: nextProj,
        activeSlotId: slotId,
        saveSlots: res.slots,
        lastSavedAt: res.ok ? res.savedAt : null,
        saveStatus: res.ok ? 'saved' : 'error',
        past: [],
        future: [],
        selection: null,
        placeTargetStationId: UNBOUND_ID,
        activeLineId: firstId,
        activeColor: nextProj.lines[firstId]?.color ?? get().freeBrushColor,
        activeTextColor:
          nextProj.lines[firstId]?.textColor ?? get().freeBrushTextColor,
        activeCarCount:
          nextProj.lines[firstId]?.carCount ?? get().freeBrushCarCount,
        viewport:
          kind === 'demo'
            ? { panX: 30, panY: 56, zoom: 0.62 }
            : { panX: 180, panY: 160, zoom: 1 },
        isSaveModalOpen: false,
        toastMessage: `已新建本地存档：${nextProj.title}`,
      });
    },

    duplicateSaveSlot: (slotId) => {
      if (slotId === get().activeSlotId) get().flushAutoSave();
      const loaded = loadProjectFromLocalSlot(slotId);
      if (!loaded) return;
      const copy = loaded.project;
      copy.title = `${copy.title} (副本)`;
      const newSlotId = generateSlotId();
      const res = saveProjectToLocalSlot(newSlotId, copy, false);
      set({
        saveSlots: res.slots,
        toastMessage: `已复制存档快照：${copy.title}`,
      });
    },

    removeSaveSlot: (slotId) => {
      const s = get();
      const del = deleteLocalSlot(slotId);
      if (slotId !== s.activeSlotId) {
        set({ saveSlots: del.slots, toastMessage: '已删除该本地存档' });
        return;
      }
      if (del.nextActiveSlotId) {
        const loaded = loadProjectFromLocalSlot(del.nextActiveSlotId);
        if (loaded) {
          const firstId = Number(Object.keys(loaded.project.lines)[0] ?? UNBOUND_ID);
          set({
            project: loaded.project,
            activeSlotId: del.nextActiveSlotId,
            saveSlots: del.slots,
            past: [],
            future: [],
            selection: null,
            activeLineId: firstId,
            activeColor: loaded.project.lines[firstId]?.color ?? '#1d6fd6',
            toastMessage: `已删除当前存档并切换至：${loaded.project.title}`,
          });
          return;
        }
      }
      // Deleted the very last slot -> create a fresh blank slot automatically
      const fresh = createEmptyProject('新建配线图');
      const freshId = generateSlotId();
      const res = saveProjectToLocalSlot(freshId, fresh, true);
      set({
        project: fresh,
        activeSlotId: freshId,
        saveSlots: res.slots,
        past: [],
        future: [],
        selection: null,
        activeLineId: UNBOUND_ID,
        toastMessage: '已清空最后一个存档并创建空白工程',
      });
    },

    resetToDemo: () => {
      const fresh = createDemoProject();
      const firstId = Number(Object.keys(fresh.lines)[0] ?? UNBOUND_ID);
      const res = saveProjectToLocalSlot(get().activeSlotId, fresh, true);
      set({
        project: fresh,
        saveSlots: res.slots,
        lastSavedAt: res.ok ? res.savedAt : null,
        saveStatus: res.ok ? 'saved' : 'error',
        past: [],
        future: [],
        selection: null,
        placeTargetStationId: UNBOUND_ID,
        activeLineId: firstId,
        activeColor: fresh.lines[firstId]?.color ?? get().freeBrushColor,
        activeTextColor:
          fresh.lines[firstId]?.textColor ?? get().freeBrushTextColor,
        activeCarCount:
          fresh.lines[firstId]?.carCount ?? get().freeBrushCarCount,
        viewport: { panX: 30, panY: 56, zoom: 0.62 },
        toastMessage: '已重置当前存档为大湾区示范图',
      });
    },

    resetToBlank: () => {
      const blank = createEmptyProject('新建配线图');
      const res = saveProjectToLocalSlot(get().activeSlotId, blank, true);
      set({
        project: blank,
        saveSlots: res.slots,
        lastSavedAt: res.ok ? res.savedAt : null,
        saveStatus: res.ok ? 'saved' : 'error',
        past: [],
        future: [],
        selection: null,
        placeTargetStationId: UNBOUND_ID,
        activeLineId: UNBOUND_ID,
        activeColor: get().freeBrushColor,
        activeTextColor: get().freeBrushTextColor,
        activeCarCount: get().freeBrushCarCount,
        viewport: { panX: 180, panY: 160, zoom: 1 },
        toastMessage: '已清空当前存档为空白画布（游离画笔 lineId = 0）',
      });
    },

    updateProjectTitle: (title) =>
      mutateWithHistory(set, (draft) => {
        draft.title = title;
      }),

    updateProjectSettings: (patch) =>
      mutateWithHistory(set, (draft) => {
        Object.assign(draft.settings, patch);
        if (patch.gridsPerCar !== undefined) {
          draft.settings.gridsPerCar = Math.max(
            0.5,
            Math.min(4, Number(patch.gridsPerCar) || 1.5),
          );
        }
        if (patch.islandRenderThickness !== undefined) {
          draft.settings.islandRenderThickness = Math.max(
            0.5,
            Math.min(12, Number(patch.islandRenderThickness) || 1.85),
          );
        }
        if (patch.sideRenderThickness !== undefined) {
          draft.settings.sideRenderThickness = Math.max(
            0.3,
            Math.min(12, Number(patch.sideRenderThickness) || 0.95),
          );
        }
        if (patch.stationFontSize !== undefined) {
          draft.settings.stationFontSize = Math.max(
            8,
            Math.min(48, Number(patch.stationFontSize) || 16),
          );
        }
        if (patch.platformFontSize !== undefined) {
          draft.settings.platformFontSize = Math.max(
            7,
            Math.min(32, Number(patch.platformFontSize) || 13),
          );
        }
        if (patch.distanceFontSize !== undefined) {
          draft.settings.distanceFontSize = Math.max(
            6,
            Math.min(96, Number(patch.distanceFontSize) || 24),
          );
        }
        syncAllPlatformPorts(draft);
      }),

    placeStationAt: (gx, gy) => {
      const s = get();
      let placedSel: SelectionTarget | null = null;
      let toast: string | null = null;
      const targetStId =
        s.placeTargetStationId !== UNBOUND_ID &&
        s.project.stations[s.placeTargetStationId]
          ? s.placeTargetStationId
          : UNBOUND_ID;
      mutateWithHistory(set, (draft) => {
        const res = placeStationTemplate(draft, {
          preset: s.stationPreset,
          x: gx,
          y: gy,
          angle: s.placeOrientation,
          lineId: s.activeLineId,
          color: s.activeColor,
          textColor: s.activeTextColor,
          carCount: s.activeCarCount,
          stationId: targetStId,
          createStation: s.placeCreateStation,
          zLayer: s.trackElevationBrush,
          lineBId: s.activeLineBId,
          colorB: s.activeColorB,
          carCountB: s.activeCarCountB,
          alignment: s.crossAlignmentBrush,
          isSeparated: s.crossSeparatedBrush,
        });
        if (targetStId !== UNBOUND_ID) {
          const stName = draft.stations[targetStId]?.name ?? `#${targetStId}`;
          if (res.reusedLineNodeIds.length > 0) {
            toast = `已挂靠至「${stName}」（复用已有线路节点 #${res.reusedLineNodeIds.join(', #')}）`;
          } else {
            toast = `已挂靠至「${stName}」（新建站内线路节点）`;
          }
        }
        if (res.crossPlatformPairId) {
          placedSel = { kind: 'pair', id: res.crossPlatformPairId };
        } else if (res.platformIds.length > 0) {
          placedSel = { kind: 'platform', id: res.platformIds[0] };
        }
      });
      set((curr) => ({
        selection: placedSel,
        placeTargetStationId:
          curr.placeTargetStationId !== UNBOUND_ID &&
          curr.project.stations[curr.placeTargetStationId]
            ? curr.placeTargetStationId
            : UNBOUND_ID,
        ...(toast ? { toastMessage: toast } : {}),
      }));
    },

    placeAnnotationAt: (gx, gy) => {
      const s = get();
      let newId: EntityId = 0;
      mutateWithHistory(set, (draft) => {
        newId = allocId(draft);
        const isDist = s.annotationKindBrush === 'distance';
        const activeLine =
          s.activeLineId !== UNBOUND_ID ? draft.lines[s.activeLineId] : null;
        draft.annotations[newId] = {
          id: newId,
          kind: s.annotationKindBrush,
          text: s.annotationTextBrush.trim() || (isDist ? '1200' : '备注'),
          x: snapInt(gx),
          y: snapInt(gy),
          angle: s.annotationAngleBrush,
          lineId: isDist ? s.activeLineId : UNBOUND_ID,
          color: isDist
            ? (activeLine ? activeLine.color : s.activeColor)
            : '#334155',
        };
      });
      set({
        selection: { kind: 'annotation', id: newId },
        showDistances: s.annotationKindBrush === 'distance' ? true : s.showDistances,
      });
    },

    updateAnnotation: (id, patch) => {
      mutateWithHistory(set, (draft) => {
        const ann = draft.annotations[id];
        if (!ann) return;
        if (patch.x !== undefined) ann.x = snapInt(patch.x);
        if (patch.y !== undefined) ann.y = snapInt(patch.y);
        if (patch.text !== undefined) ann.text = patch.text;
        if (patch.kind !== undefined) ann.kind = patch.kind;
        if (patch.angle !== undefined) ann.angle = patch.angle;
        if (patch.lineId !== undefined) ann.lineId = Math.max(0, Math.round(patch.lineId));
        if (patch.color !== undefined) ann.color = patch.color;
        if ('fontSizeOverride' in patch) {
          ann.fontSizeOverride =
            patch.fontSizeOverride !== undefined &&
            Number.isFinite(patch.fontSizeOverride) &&
            patch.fontSizeOverride >= 1
              ? Math.min(96, Math.round(patch.fontSizeOverride))
              : undefined;
        }
      });
    },

    moveAnnotationLive: (id, gx, gy) => {
      set((state) => ({
        project: produce(state.project, (draft) => {
          const ann = draft.annotations[id];
          if (!ann) return;
          ann.x = snapInt(gx);
          ann.y = snapInt(gy);
        }),
        saveStatus: 'saving',
      }));
    },

    drawTrackBetween: (start, end) => {
      const s = get();
      if (snapInt(start.x) === snapInt(end.x) && snapInt(start.y) === snapInt(end.y)) {
        return;
      }
      let lastEdgeId: EntityId | null = null;
      mutateWithHistory(set, (draft) => {
        const opts = {
          lineId: s.activeLineId,
          color: s.activeColor,
          style: s.trackStyleBrush,
          elevation: s.trackElevationBrush,
          edgeKind: s.trackEdgeKindBrush,
          bias: s.routingBias,
        };
        const ids =
          s.trackDrawMode === 'double'
            ? connectDoubleTrackParallel(draft, start, end, opts)
            : connectGridPointsOctilinear(draft, start, end, opts);
        if (ids.length > 0) lastEdgeId = ids[ids.length - 1];
      });
      if (lastEdgeId !== null) {
        set({ selection: { kind: 'edge', id: lastEdgeId } });
      }
    },

    applyFacilityAt: (gx, gy) => {
      const s = get();
      const ix = snapInt(gx);
      const iy = snapInt(gy);

      if (s.facilityPreset === 'virtual_node') {
        let createdNodeId: EntityId | null = null;
        mutateWithHistory(set, (draft) => {
          const edge = findSplittableEdgeAtGrid(draft, ix, iy);
          if (edge) {
            const node = splitTrackEdgeAtGrid(draft, edge.id, ix, iy, 'virtual');
            if (node) createdNodeId = node.id;
          } else {
            const node = ensureTrackNodeAtGrid(draft, ix, iy);
            node.kind = 'virtual';
            createdNodeId = node.id;
          }
        });
        if (createdNodeId !== null) {
          set({
            selection: { kind: 'node', id: createdNodeId },
            toastMessage: `已在 (${ix}, ${iy}) 插入虚拟节点`,
          });
        }
        return;
      }

      if (s.facilityPreset === 'portal') {
        let portalNodeId: EntityId | null = null;
        mutateWithHistory(set, (draft) => {
          const resolveAngle = (node: TrackNode, fallback: OrientationDeg = 0): OrientationDeg => {
            if (s.portalAngleBrush !== 'auto') return s.portalAngleBrush;
            const inc = Object.values(draft.trackEdges).find(
              (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
            );
            if (inc) {
              const otherId =
                inc.sourceNodeId === node.id ? inc.targetNodeId : inc.sourceNodeId;
              const other = draft.trackNodes[otherId];
              if (other) {
                return normalizeOrientation(
                  (Math.atan2(other.y - node.y, other.x - node.x) * 180) / Math.PI,
                );
              }
            }
            return fallback;
          };

          const existing = findTrackNodeAtGrid(draft, ix, iy);
          if (existing && existing.kind !== 'port') {
            existing.kind = 'portal';
            existing.portal = {
              aboveGroundAngle:
                existing.portal?.aboveGroundAngle ?? resolveAngle(existing, 0),
              span: existing.portal?.span ?? s.portalSpanBrush,
            };
            portalNodeId = existing.id;
            return;
          }
          const edge = findSplittableEdgeAtGrid(draft, ix, iy);
          if (edge) {
            const node = splitTrackEdgeAtGrid(draft, edge.id, ix, iy, 'portal');
            if (node) {
              node.portal = {
                aboveGroundAngle:
                  s.portalAngleBrush !== 'auto'
                    ? s.portalAngleBrush
                    : (node.portal?.aboveGroundAngle ?? 0),
                span: s.portalSpanBrush,
              };
              portalNodeId = node.id;
            }
            return;
          }
          // Standalone placement on any empty integer grid point (just like buffer stops!)
          const standalone = ensureTrackNodeAtGrid(draft, ix, iy);
          if (standalone.kind !== 'port') {
            standalone.kind = 'portal';
            standalone.portal = {
              aboveGroundAngle:
                s.portalAngleBrush !== 'auto' ? s.portalAngleBrush : 0,
              span: s.portalSpanBrush,
            };
            portalNodeId = standalone.id;
          }
        });
        if (portalNodeId !== null) {
          set({
            selection: { kind: 'node', id: portalNodeId },
            toastMessage: '已放置地上/地下分界括号（括号内=地上段，按 F 可翻转方向）',
          });
        }
        return;
      }

      if (s.facilityPreset === 'buffer') {
        let bufId: EntityId | null = null;
        let resolvedAngle: BufferOrientationDeg = 0;
        mutateWithHistory(set, (draft) => {
          const node = ensureTrackNodeAtGrid(draft, ix, iy);
          if (node.kind !== 'port') {
            node.kind = 'buffer';
            if (s.bufferAngleBrush === 'auto') {
              node.bufferAngle = undefined;
              resolvedAngle = inferBufferAngle(draft, node);
              node.bufferAngle = resolvedAngle;
            } else {
              resolvedAngle = s.bufferAngleBrush;
              node.bufferAngle = resolvedAngle;
            }
            bufId = node.id;
          }
        });
        if (bufId !== null) {
          set({
            selection: { kind: 'node', id: bufId },
            toastMessage: `已放置车挡（${resolvedAngle}°，按 F 可循环切换 0°/45°/90°/135°）`,
          });
        }
        return;
      }

      if (s.facilityPreset === 'arrow') {
        let arrowId: EntityId | null = null;
        let resolvedAngle: OrientationDeg = 0;
        mutateWithHistory(set, (draft) => {
          const existing = findTrackNodeAtGrid(draft, ix, iy);
          if (existing && existing.kind !== 'port') {
            existing.kind = 'arrow';
            if (s.arrowAngleBrush === 'auto') {
              existing.arrowAngle = undefined;
              resolvedAngle = inferArrowAngle(draft, existing);
              existing.arrowAngle = resolvedAngle;
            } else {
              resolvedAngle = s.arrowAngleBrush;
              existing.arrowAngle = resolvedAngle;
            }
            existing.arrowColor = existing.arrowColor ?? s.activeColor;
            arrowId = existing.id;
            return;
          }
          const edge = findSplittableEdgeAtGrid(draft, ix, iy);
          if (edge) {
            const node = splitTrackEdgeAtGrid(draft, edge.id, ix, iy, 'arrow');
            if (node) {
              resolvedAngle =
                s.arrowAngleBrush !== 'auto'
                  ? s.arrowAngleBrush
                  : (node.arrowAngle ?? 0);
              node.arrowAngle = resolvedAngle;
              node.arrowColor = s.activeColor;
              arrowId = node.id;
            }
            return;
          }
          // Standalone placement on any empty integer grid point
          const standalone = ensureTrackNodeAtGrid(draft, ix, iy);
          if (standalone.kind !== 'port') {
            standalone.kind = 'arrow';
            resolvedAngle = s.arrowAngleBrush !== 'auto' ? s.arrowAngleBrush : 0;
            standalone.arrowAngle = resolvedAngle;
            standalone.arrowColor = s.activeColor;
            arrowId = standalone.id;
          }
        });
        if (arrowId !== null) {
          set({
            selection: { kind: 'node', id: arrowId },
            toastMessage: `已放置方向箭头（${resolvedAngle}°，按 F 可 180° 反向）`,
          });
        }
        return;
      }

      if (
        s.facilityPreset === 'single_backslash' ||
        s.facilityPreset === 'single_slash' ||
        s.facilityPreset === 'scissors'
      ) {
        const mode = s.facilityPreset;
        mutateWithHistory(set, (draft) => {
          insertCrossoverAtGrid(draft, ix, iy, mode, s.activeColor, s.activeLineId);
        });
        set({
          toastMessage:
            mode === 'scissors' ? '已插入交叉渡线' : '已插入单渡线',
        });
        return;
      }

      if (s.facilityPreset === 'siding') {
        mutateWithHistory(set, (draft) => {
          insertSidingAtGrid(draft, ix, iy, 1, 4, s.activeColor, s.activeLineId);
        });
        set({ toastMessage: '已插入存车/折返线及车挡' });
      }
    },

    moveSelectedPlatformsLive: (platformIds, dx, dy) => {
      set((state) => ({
        project: produce(state.project, (draft) => {
          movePlatformsByGridDelta(draft, platformIds, dx, dy);
        }),
        saveStatus: 'saving',
      }));
    },

    moveSubgraphLive: (sel, dx, dy) => {
      set((state) => ({
        project: produce(state.project, (draft) => {
          moveSubgraphByGridDelta(draft, sel, dx, dy);
        }),
        saveStatus: 'saving',
      }));
    },

    moveTrackNodeLive: (nodeId, gx, gy) => {
      set((state) => ({
        project: produce(state.project, (draft) => {
          const node = draft.trackNodes[nodeId];
          if (!node || node.kind === 'port') return;
          node.x = snapInt(gx);
          node.y = snapInt(gy);
        }),
        saveStatus: 'saving',
      }));
    },

    selectMarqueeRect: (x1, y1, x2, y2, additive = false) => {
      const s = get();
      const rectSub = selectSubgraphInGridRect(s.project, x1, y1, x2, y2);
      const rectTotal =
        rectSub.platformIds.length +
        rectSub.nodeIds.length +
        rectSub.edgeIds.length +
        (rectSub.annotationIds?.length ?? 0);

      // Ctrl+marquee over empty space leaves the existing selection intact
      if (additive && rectTotal === 0) {
        return;
      }

      const sub = additive
        ? toggleSubgraphSelection(
            s.project,
            selectionToSubgraph(s.project, s.selection),
            rectSub,
          )
        : rectSub;
      const annIds = sub.annotationIds ?? [];
      const total =
        sub.platformIds.length +
        sub.nodeIds.length +
        sub.edgeIds.length +
        annIds.length;
      if (total === 0) {
        set((curr) => ({
          selection: null,
          placeTargetStationId:
            curr.placeTargetStationId !== UNBOUND_ID &&
            curr.project.stations[curr.placeTargetStationId]
              ? curr.placeTargetStationId
              : UNBOUND_ID,
        }));
        return;
      }
      set({
        selection: {
          kind: 'marquee',
          platformIds: sub.platformIds,
          nodeIds: sub.nodeIds,
          edgeIds: sub.edgeIds,
          annotationIds: annIds,
        },
        toastMessage: `${additive ? '已调整选区' : '已框选'} ${sub.platformIds.length} 站台 · ${sub.nodeIds.length} 节点 · ${sub.edgeIds.length} 股道${annIds.length > 0 ? ` · ${annIds.length} 标注` : ''}`,
      });
    },

    toggleSelectionInRange: (item) => {
      const s = get();
      const base = selectionToSubgraph(s.project, s.selection);
      const next = toggleSubgraphItem(s.project, base, item);
      const annIds = next.annotationIds ?? [];
      const total =
        next.platformIds.length +
        next.nodeIds.length +
        next.edgeIds.length +
        annIds.length;
      if (total === 0) {
        set({ selection: null });
        return;
      }
      set({
        selection: {
          kind: 'marquee',
          platformIds: next.platformIds,
          nodeIds: next.nodeIds,
          edgeIds: next.edgeIds,
          annotationIds: annIds,
        },
      });
    },

    copySelection: () => {
      const s = get();
      const sub = selectionToSubgraph(s.project, s.selection);
      if (!sub) {
        set({ toastMessage: '请先选中或框选要复制的站台/轨道' });
        return;
      }
      const snap = extractClipboardSnapshot(s.project, sub);
      if (!snap) {
        set({ toastMessage: '当前选区没有可复制的图元' });
        return;
      }
      set({
        clipboard: snap,
        pasteCount: 0,
        lastPasteCenterKey: null,
        toastMessage: `已复制 ${snap.platforms.length} 个站台、${snap.trackEdges.length} 段轨道（按 Ctrl+V 粘贴到当前视野中央）`,
      });
    },

    pasteClipboard: () => {
      const s = get();
      if (!s.clipboard) {
        set({ toastMessage: '剪贴板为空，请先按 Ctrl+C 复制选区' });
        return;
      }

      // Compute visible canvas center in world grid coordinates
      let canvasW = 900;
      let canvasH = 600;
      if (typeof document !== 'undefined') {
        const svgEl = document.querySelector('svg[data-rail-canvas="true"]');
        if (svgEl) {
          const rect = svgEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            canvasW = rect.width;
            canvasH = rect.height;
          }
        } else if (typeof window !== 'undefined') {
          const deductedW =
            (s.leftSidebarPinned ? 288 : 0) + (s.rightSidebarPinned ? 304 : 0);
          canvasW = Math.max(400, window.innerWidth - deductedW);
          canvasH = Math.max(300, window.innerHeight - 100);
        }
      }

      const cellPx = s.project.settings.gridCellPx || 18;
      const vpCenterGridX =
        (canvasW / 2 - s.viewport.panX) / s.viewport.zoom / cellPx;
      const vpCenterGridY =
        (canvasH / 2 - s.viewport.panY) / s.viewport.zoom / cellPx;
      const centerKey = `${snapInt(vpCenterGridX)},${snapInt(vpCenterGridY)}`;

      const isRepeatAtSameView = s.lastPasteCenterKey === centerKey;
      const nextStep = isRepeatAtSameView ? s.pasteCount + 1 : 0;

      const snapCenter = getClipboardSnapshotCenter(s.clipboard);
      let dx = snapCenter ? snapInt(vpCenterGridX - snapCenter.x) : 0;
      let dy = snapCenter ? snapInt(vpCenterGridY - snapCenter.y) : 0;

      if (nextStep > 0) {
        dx += nextStep * 2;
        dy += nextStep * 2;
      } else if (dx === 0 && dy === 0) {
        // Original is already dead-center in viewport: nudge slightly so the pasted copy is visibly distinct
        dx = 2;
        dy = 2;
      }

      let pasted: SubgraphSelection = {
        platformIds: [],
        nodeIds: [],
        edgeIds: [],
        annotationIds: [],
      };
      mutateWithHistory(set, (draft) => {
        pasted = pasteClipboardSnapshot(draft, s.clipboard!, dx, dy);
      });
      set({
        pasteCount: nextStep,
        lastPasteCenterKey: centerKey,
        selection: {
          kind: 'marquee',
          platformIds: pasted.platformIds,
          nodeIds: pasted.nodeIds,
          edgeIds: pasted.edgeIds,
          annotationIds: pasted.annotationIds ?? [],
        },
        toastMessage: `已粘贴至当前视野中央（${pasted.platformIds.length} 个站台 / ${pasted.edgeIds.length} 段轨道）`,
      });
    },

    duplicateSelection: () => {
      const s = get();
      const sub = selectionToSubgraph(s.project, s.selection);
      if (!sub) return;
      const snap = extractClipboardSnapshot(s.project, sub);
      if (!snap) return;
      let pasted: SubgraphSelection = {
        platformIds: [],
        nodeIds: [],
        edgeIds: [],
        annotationIds: [],
      };
      mutateWithHistory(set, (draft) => {
        pasted = pasteClipboardSnapshot(draft, snap, 4, 4);
      });
      set({
        clipboard: snap,
        pasteCount: 1,
        selection: {
          kind: 'marquee',
          platformIds: pasted.platformIds,
          nodeIds: pasted.nodeIds,
          edgeIds: pasted.edgeIds,
          annotationIds: pasted.annotationIds ?? [],
        },
        toastMessage: `已快速复制副本（${pasted.platformIds.length} 站台 / ${pasted.edgeIds.length} 股道）`,
      });
    },

    deleteSelection: () => {
      const sel = get().selection;
      if (!sel) return;
      mutateWithHistory(set, (draft) => {
        if (sel.kind === 'marquee') {
          deleteSubgraph(draft, {
            platformIds: sel.platformIds,
            nodeIds: sel.nodeIds,
            edgeIds: sel.edgeIds,
            annotationIds: sel.annotationIds,
          });
        } else if (sel.kind === 'annotation') {
          delete draft.annotations[sel.id];
        } else if (sel.kind === 'platform') {
          deletePlatform(draft, sel.id);
        } else if (sel.kind === 'multi_platforms') {
          for (const pid of sel.ids) deletePlatform(draft, pid);
        } else if (sel.kind === 'pair') {
          const pair = draft.crossPlatformPairs[sel.id];
          if (pair) {
            deletePlatform(draft, pair.platformAId);
            deletePlatform(draft, pair.platformBId);
          }
        } else if (sel.kind === 'edge') {
          const ids = sel.chainEdgeIds ?? [sel.id];
          for (const eid of ids) deleteTrackEdge(draft, eid);
        } else if (sel.kind === 'node') {
          if (!mergeVirtualNode(draft, sel.id)) {
            const incident = Object.values(draft.trackEdges).filter(
              (e) => e.sourceNodeId === sel.id || e.targetNodeId === sel.id,
            );
            for (const e of incident) deleteTrackEdge(draft, e.id);
            delete draft.trackNodes[sel.id];
          }
        } else if (sel.kind === 'lineNode') {
          deleteLineNode(draft, sel.id, false);
        } else if (sel.kind === 'station') {
          // Soft-unbind all LineNodes from this station, then remove Station wrapper
          for (const ln of Object.values(draft.lineNodes)) {
            if (ln.stationId === sel.id) ln.stationId = UNBOUND_ID;
          }
          delete draft.stations[sel.id];
        }
      });
      set((curr) => ({
        selection: null,
        placeTargetStationId:
          curr.placeTargetStationId !== UNBOUND_ID &&
          curr.project.stations[curr.placeTargetStationId]
            ? curr.placeTargetStationId
            : UNBOUND_ID,
      }));
    },

    createLine: (name, color, carCount, trainTypeLabel, subName, textColor = 'white') => {
      let newId: EntityId = 0;
      mutateWithHistory(set, (draft) => {
        newId = allocId(draft);
        draft.lines[newId] = {
          id: newId,
          name: name.trim() || `线路 ${newId}`,
          subName: subName?.trim() || undefined,
          color,
          textColor,
          carCount: Math.max(1, Math.min(24, Math.round(carCount))),
          defaultStyle: 'solid',
          meta: { trainTypeLabel, category: 'metro' },
        };
      });
      set({
        activeLineId: newId,
        activeColor: color,
        activeTextColor: textColor,
        activeCarCount: carCount,
      });
      return newId;
    },

    updateLine: (lineId, patch) => {
      mutateWithHistory(set, (draft) => {
        const line = draft.lines[lineId];
        if (!line) return;
        Object.assign(line, patch);
        if (patch.carCount !== undefined) {
          line.carCount = Math.max(1, Math.min(24, Math.round(patch.carCount)));
        }
        syncAllPlatformPorts(draft);
      });
      // Sync active brush if editing active line
      const s = get();
      if (s.activeLineId === lineId) {
        const updated = s.project.lines[lineId];
        if (updated) {
          set({
            activeColor: updated.color,
            activeTextColor: updated.textColor,
            activeCarCount: updated.carCount,
          });
        }
      }
    },

    removeLine: (lineId) => {
      mutateWithHistory(set, (draft) => {
        deleteLine(draft, lineId);
        syncAllPlatformPorts(draft);
      });
      const s = get();
      if (s.activeLineId === lineId) {
        set({
          activeLineId: UNBOUND_ID,
          activeColor: s.freeBrushColor,
          activeTextColor: s.freeBrushTextColor,
          activeCarCount: s.freeBrushCarCount,
        });
      }
    },

    updatePlatform: (platformId, patch) => {
      mutateWithHistory(set, (draft) => {
        const p = draft.platforms[platformId];
        if (!p) return;
        if (patch.x !== undefined) p.x = snapInt(patch.x);
        if (patch.y !== undefined) p.y = snapInt(patch.y);
        if (patch.color !== undefined) p.color = patch.color;
        if (patch.textColor !== undefined) p.textColor = patch.textColor;
        if (patch.carCount !== undefined) {
          p.carCount = Math.max(1, Math.min(24, Math.round(patch.carCount)));
        }
        if ('overrideCarCount' in patch) {
          p.overrideCarCount =
            patch.overrideCarCount && patch.overrideCarCount >= 1
              ? Math.round(patch.overrideCarCount)
              : undefined;
        }
        if ('overrideThickness' in patch) {
          const v = patch.overrideThickness;
          p.overrideThickness =
            v !== undefined && Number.isFinite(v) && v > 0
              ? Math.round(Math.max(0.3, Math.min(12, v)) * 100) / 100
              : undefined;
        }
        if (patch.isSeparated !== undefined) p.isSeparated = patch.isSeparated;
        if (patch.opacityMode !== undefined) p.opacityMode = patch.opacityMode;
        if (patch.customOpacity !== undefined) p.customOpacity = patch.customOpacity;
        if (patch.zLayer !== undefined) {
          const newZ = Math.round(patch.zLayer);
          p.zLayer = newZ;
          // Keep attached platform tracks synced on the same elevation level
          const syncPlatTrackElev = (plat: PlatformEntity) => {
            for (const eid of [plat.slotA.trackEdgeId, plat.slotB.trackEdgeId]) {
              if (eid === UNBOUND_ID) continue;
              const edge = draft.trackEdges[eid];
              if (edge && edge.edgeKind === 'platform') {
                edge.elevation = newZ;
              }
            }
          };
          syncPlatTrackElev(p);
          // Also keep CrossPlatformPair partner half on the same physical zLayer
          for (const pair of Object.values(draft.crossPlatformPairs)) {
            if (pair.platformAId === p.id || pair.platformBId === p.id) {
              const otherId =
                pair.platformAId === p.id ? pair.platformBId : pair.platformAId;
              const other = draft.platforms[otherId];
              if (other) {
                other.zLayer = newZ;
                syncPlatTrackElev(other);
              }
            }
          }
        }
        if (patch.layerLabel !== undefined) p.layerLabel = patch.layerLabel;
        if (patch.lineNodeId !== undefined) {
          const oldLineNodeId = p.lineNodeId;
          const nextLineNodeId = Math.max(0, Math.round(patch.lineNodeId));
          p.lineNodeId = nextLineNodeId;
          if (oldLineNodeId !== nextLineNodeId) {
            pruneEmptyHierarchy(draft, [oldLineNodeId, nextLineNodeId], []);
          }
        }
        syncAllPlatformPorts(draft);
      });
    },

    rotatePlatformTo: (platformId, angle) => {
      mutateWithHistory(set, (draft) => {
        rotatePlatform(draft, platformId, angle);
      });
    },

    updatePlatformSlot: (platformId, slot, patch) => {
      mutateWithHistory(set, (draft) => {
        const p = draft.platforms[platformId];
        if (!p) return;
        Object.assign(p[slot], patch);
      });
    },

    upgradePlatformToSpanish: (platformId) => {
      let addedCount = 0;
      mutateWithHistory(set, (draft) => {
        const ids = upgradeIslandToSpanish(draft, platformId);
        addedCount = ids.length;
      });
      set({
        toastMessage:
          addedCount > 0
            ? `已添加 ${addedCount} 个外侧下客侧式站台（升级为西班牙式）`
            : '该站台两侧股道已贴满外侧站台或非岛式站台',
      });
    },

    appendPlatformOnSlot: (platformId, side, kind) => {
      let createdId: EntityId | null = null;
      mutateWithHistory(set, (draft) => {
        createdId = appendAdjacentPlatform(draft, platformId, side, kind);
      });
      if (createdId !== null) {
        set({
          selection: { kind: 'platform', id: createdId },
          toastMessage:
            kind === 'island'
              ? `已沿 ${side === 'slotA' ? 'A' : 'B'} 侧共享股道追加新岛式站台 #${createdId}`
              : `已沿 ${side === 'slotA' ? 'A' : 'B'} 侧共享股道追加新侧式站台 #${createdId}`,
        });
      } else {
        set({ toastMessage: '该侧股道外侧已被占用或未绑定站台股道' });
      }
    },

    updateCrossPlatformPair: (pairId, patch) => {
      mutateWithHistory(set, (draft) => {
        const pair = draft.crossPlatformPairs[pairId];
        if (!pair) return;
        if (patch.alignment !== undefined) pair.alignment = patch.alignment;
        if (patch.isSeparated !== undefined) pair.isSeparated = patch.isSeparated;
        if (patch.seamStyle !== undefined) pair.seamStyle = patch.seamStyle;
        if ('overrideThickness' in patch) {
          const v = patch.overrideThickness;
          pair.overrideThickness =
            v !== undefined && Number.isFinite(v) && v > 0
              ? Math.round(Math.max(0.5, Math.min(12, v)) * 100) / 100
              : undefined;
        }
        syncAllPlatformPorts(draft);
      });
    },

    unbindCrossPlatformPair: (pairId) => {
      mutateWithHistory(set, (draft) => {
        const pair = draft.crossPlatformPairs[pairId];
        if (!pair) return;
        const pA = draft.platforms[pair.platformAId];
        const pB = draft.platforms[pair.platformBId];
        if (pA) {
          if (pA.slotA.bondedToPlatformId === pair.platformBId) pA.slotA.bondedToPlatformId = UNBOUND_ID;
          if (pA.slotB.bondedToPlatformId === pair.platformBId) pA.slotB.bondedToPlatformId = UNBOUND_ID;
        }
        if (pB) {
          if (pB.slotA.bondedToPlatformId === pair.platformAId) pB.slotA.bondedToPlatformId = UNBOUND_ID;
          if (pB.slotB.bondedToPlatformId === pair.platformAId) pB.slotB.bondedToPlatformId = UNBOUND_ID;
        }
        delete draft.crossPlatformPairs[pairId];
        syncAllPlatformPorts(draft);
      });
      set({ selection: null, toastMessage: '已拆分为两个独立侧式站台' });
    },

    updateTrackEdges: (edgeIds, patch) => {
      mutateWithHistory(set, (draft) => {
        for (const eid of edgeIds) {
          const e = draft.trackEdges[eid];
          if (!e) continue;
          Object.assign(e, patch);
          if (patch.lineId !== undefined && patch.lineId !== UNBOUND_ID) {
            const line = draft.lines[patch.lineId];
            if (line) e.color = line.color;
          }
        }
      });
    },

    updateTrackNode: (nodeId, patch) => {
      mutateWithHistory(set, (draft) => {
        const n = draft.trackNodes[nodeId];
        if (!n) return;
        if (patch.x !== undefined && n.kind !== 'port') n.x = snapInt(patch.x);
        if (patch.y !== undefined && n.kind !== 'port') n.y = snapInt(patch.y);
        if (patch.kind !== undefined && n.kind !== 'port') {
          n.kind = patch.kind;
          if (patch.kind === 'portal' && !n.portal) {
            n.portal = { aboveGroundAngle: 0, span: 'single' };
          }
          if (patch.kind === 'buffer' && n.bufferAngle === undefined) {
            n.bufferAngle = inferBufferAngle(draft, n);
          }
          if (patch.kind === 'arrow' && n.arrowAngle === undefined) {
            n.arrowAngle = inferArrowAngle(draft, n);
          }
        }
        if (patch.portal !== undefined) n.portal = patch.portal;
        if ('bufferAngle' in patch) {
          n.bufferAngle =
            patch.bufferAngle !== undefined
              ? normalizeBufferOrientation(patch.bufferAngle)
              : undefined;
        }
        if ('arrowAngle' in patch) {
          n.arrowAngle =
            patch.arrowAngle !== undefined
              ? normalizeOrientation(patch.arrowAngle)
              : undefined;
        }
        if (patch.arrowColor !== undefined) {
          n.arrowColor = patch.arrowColor;
        }
        syncTrackNodeKinds(draft);
      });
    },

    flipPortalNode: (nodeId) => {
      mutateWithHistory(set, (draft) => {
        const n = draft.trackNodes[nodeId];
        if (!n) return;
        if (n.kind === 'portal' && n.portal) {
          n.portal.aboveGroundAngle = oppositeOrientation(n.portal.aboveGroundAngle);
        } else if (n.kind === 'buffer') {
          const curr = inferBufferAngle(draft, n);
          const idx = BUFFER_ORIENTATIONS.indexOf(curr);
          n.bufferAngle =
            BUFFER_ORIENTATIONS[(idx + 1) % BUFFER_ORIENTATIONS.length];
        } else if (n.kind === 'arrow') {
          const curr = inferArrowAngle(draft, n);
          n.arrowAngle = oppositeOrientation(curr);
        }
      });
    },

    mergeSelectedVirtualNode: (nodeId) => {
      let ok = false;
      mutateWithHistory(set, (draft) => {
        ok = mergeVirtualNode(draft, nodeId);
      });
      if (ok) set({ selection: null, toastMessage: '已合并虚拟节点并简化轨道' });
    },

    updateLineNode: (lineNodeId, patch) => {
      mutateWithHistory(set, (draft) => {
        const ln = draft.lineNodes[lineNodeId];
        if (!ln) return;
        const oldStationId = ln.stationId;
        if (patch.lineId !== undefined) ln.lineId = Math.max(0, Math.round(patch.lineId));
        if (patch.stationId !== undefined) ln.stationId = Math.max(0, Math.round(patch.stationId));
        if (patch.stationId !== undefined && oldStationId !== ln.stationId) {
          pruneEmptyHierarchy(draft, [lineNodeId], [oldStationId, ln.stationId]);
        }
        syncAllPlatformPorts(draft);
      });
      // Clear selection if this LineNode itself got pruned (empty)
      const sel = get().selection;
      if (sel?.kind === 'lineNode' && !get().project.lineNodes[sel.id]) {
        set((curr) => ({
        selection: null,
        placeTargetStationId:
          curr.placeTargetStationId !== UNBOUND_ID &&
          curr.project.stations[curr.placeTargetStationId]
            ? curr.placeTargetStationId
            : UNBOUND_ID,
      }));
      }
    },

    createLineNodeForPlatform: (platformId, lineId = UNBOUND_ID, stationId = UNBOUND_ID) => {
      mutateWithHistory(set, (draft) => {
        const p = draft.platforms[platformId];
        if (!p) return;
        const oldLineNodeId = p.lineNodeId;
        const lnId = allocId(draft);
        draft.lineNodes[lnId] = { id: lnId, lineId, stationId };
        p.lineNodeId = lnId;
        if (oldLineNodeId !== UNBOUND_ID) {
          pruneEmptyHierarchy(draft, [oldLineNodeId], [stationId]);
        }
        syncAllPlatformPorts(draft);
      });
    },

    removeLineNode: (lineNodeId, cascadePlatforms = false) => {
      mutateWithHistory(set, (draft) => {
        deleteLineNode(draft, lineNodeId, cascadePlatforms);
      });
      const sel = get().selection;
      if (sel?.kind === 'lineNode' && sel.id === lineNodeId) {
        set((curr) => ({
        selection: null,
        placeTargetStationId:
          curr.placeTargetStationId !== UNBOUND_ID &&
          curr.project.stations[curr.placeTargetStationId]
            ? curr.placeTargetStationId
            : UNBOUND_ID,
      }));
      }
      set({
        toastMessage: cascadePlatforms
          ? `已删除线路节点 #${lineNodeId} 及其下属站台`
          : `已删除线路节点 #${lineNodeId}（下属站台已软解绑为 lineNodeId=0）`,
      });
    },

    updateStation: (stationId, patch) => {
      mutateWithHistory(set, (draft) => {
        const st = draft.stations[stationId];
        if (!st) return;
        if (patch.name !== undefined) st.name = patch.name;
        if (patch.subName !== undefined) st.subName = patch.subName;
        if (patch.labelOffset !== undefined) st.labelOffset = patch.labelOffset;
        if (patch.hubFrame !== undefined) st.hubFrame = patch.hubFrame;
      });
    },

    addStationNote: (stationId, text) => {
      if (!text.trim()) return;
      mutateWithHistory(set, (draft) => {
        const st = draft.stations[stationId];
        if (!st) return;
        st.notes.push({
          id: allocId(draft),
          text: text.trim(),
          offset: { x: 0, y: 5 + st.notes.length * 2 },
        });
      });
    },

    updateStationNote: (stationId, noteId, patch) => {
      mutateWithHistory(set, (draft) => {
        const st = draft.stations[stationId];
        if (!st) return;
        const note = st.notes.find((n) => n.id === noteId);
        if (!note) return;
        if (patch.text !== undefined) note.text = patch.text;
        if (patch.offset !== undefined) {
          note.offset = {
            x: Number.isFinite(patch.offset.x) ? patch.offset.x : note.offset.x,
            y: Number.isFinite(patch.offset.y) ? patch.offset.y : note.offset.y,
          };
        }
      });
    },

    moveStationLabelOffsetLive: (stationId, dx, dy) => {
      if (dx === 0 && dy === 0) return;
      set((state) => ({
        project: produce(state.project, (draft) => {
          const st = draft.stations[stationId];
          if (!st) return;
          st.labelOffset = {
            x: st.labelOffset.x + dx,
            y: st.labelOffset.y + dy,
          };
        }),
        saveStatus: 'saving',
      }));
    },

    moveStationNoteOffsetLive: (stationId, noteId, dx, dy) => {
      if (dx === 0 && dy === 0) return;
      set((state) => ({
        project: produce(state.project, (draft) => {
          const st = draft.stations[stationId];
          if (!st) return;
          const note = st.notes.find((n) => n.id === noteId);
          if (!note) return;
          note.offset = {
            x: note.offset.x + dx,
            y: note.offset.y + dy,
          };
        }),
        saveStatus: 'saving',
      }));
    },

    removeStationNote: (stationId, noteId) => {
      mutateWithHistory(set, (draft) => {
        const st = draft.stations[stationId];
        if (!st) return;
        st.notes = st.notes.filter((n) => n.id !== noteId);
      });
    },

    groupSelectionIntoStation: (name) => {
      const sel = get().selection;
      if (!sel) return;
      let ids: EntityId[] = [];
      if (sel.kind === 'platform') ids = [sel.id];
      else if (sel.kind === 'multi_platforms') ids = sel.ids;
      else if (sel.kind === 'marquee') ids = sel.platformIds;
      else if (sel.kind === 'pair') {
        const pair = get().project.crossPlatformPairs[sel.id];
        if (pair) ids = [pair.platformAId, pair.platformBId];
      }
      if (ids.length === 0) return;

      let createdStationId: EntityId | null = null;
      mutateWithHistory(set, (draft) => {
        createdStationId = groupPlatformsIntoStation(draft, ids, name);
      });
      if (createdStationId !== null) {
        set({
          selection: { kind: 'station', id: createdStationId },
          toastMessage: `已组合为地铁站 #${createdStationId}`,
        });
      }
    },

    runAutoBindLines: () => {
      let report: AutoBindReport = {
        createdLineIds: [],
        boundEdgeCount: 0,
        boundPlatformCount: 0,
        createdLineNodeCount: 0,
        conflicts: [],
      };
      mutateWithHistory(set, (draft) => {
        report = autoBindLinesByColorAndConnectivity(draft);
      });
      const summary =
        report.conflicts.length > 0
          ? `完成绑定（新建 ${report.createdLineIds.length} 条线，绑定 ${report.boundPlatformCount} 站台 / ${report.boundEdgeCount} 股道），发现 ${report.conflicts.length} 处多线冲突未覆盖`
          : `一键绑定完成：新建 ${report.createdLineIds.length} 条线，绑定 ${report.boundPlatformCount} 个站台与 ${report.boundEdgeCount} 段轨道`;
      set({ lastBindReport: report, toastMessage: summary });
      return report;
    },
  };
});
