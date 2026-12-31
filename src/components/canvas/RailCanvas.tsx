import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, Pin, PinOff } from 'lucide-react';
import {
  EntityId,
  UNBOUND_ID,
} from '../../core/schema/types';
import {
  buildRoundedPolylinePath,
  computeOctilinearGridPoints,
  computeParallelTrackWaypoints,
  GridVec,
  pixelToGrid,
  Point2D,
  trimPolylineEnds,
} from '../../core/geometry/grid';
import {
  buildUnifiedElevationRenderOrder,
  getStationGridBounds,
} from '../../core/topology/analysis';
import { sortLinesNatural } from '../../core/utils/sort';
import { useEditorStore } from '../../store/useEditorStore';
import { SubgraphSelection } from '../../core/macros/clipboard';
import { CrossPlatformSvg, StandalonePlatformSvg } from './PlatformRenderer';
import { BufferStopSvg, DirectionArrowSvg, PortalBracketSvg } from './TrackSymbols';

interface RailCanvasProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
}

type DragState =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      origPanX: number;
      origPanY: number;
    }
  | {
      kind: 'marquee';
      startWorld: Point2D;
      currWorld: Point2D;
      additive: boolean;
    }
  | {
      kind: 'subgraph';
      sel: SubgraphSelection;
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'platforms';
      platformIds: EntityId[];
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'node';
      nodeId: EntityId;
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'annotation';
      annotationId: EntityId;
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'station_label';
      stationId: EntityId;
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'station_note';
      stationId: EntityId;
      noteId: EntityId;
      lastGrid: GridVec;
      moved: boolean;
    }
  | {
      kind: 'draw_track';
      startGrid: GridVec;
      currGrid: GridVec;
    };

function dashForStyle(style: string): string | undefined {
  if (style === 'dashed') return '7 4';
  if (style === 'dotted') return '2.5 3.5';
  return undefined;
}

export const RailCanvas: React.FC<RailCanvasProps> = ({ svgRef }) => {
  const project = useEditorStore((s) => s.project);
  const tool = useEditorStore((s) => s.tool);
  const stationPreset = useEditorStore((s) => s.stationPreset);
  const placeOrientation = useEditorStore((s) => s.placeOrientation);
  const trackDrawMode = useEditorStore((s) => s.trackDrawMode);
  const routingBias = useEditorStore((s) => s.routingBias);
  const activeColor = useEditorStore((s) => s.activeColor);
  const activeCarCount = useEditorStore((s) => s.activeCarCount);
  const selection = useEditorStore((s) => s.selection);
  const viewport = useEditorStore((s) => s.viewport);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showVirtualNodes = useEditorStore((s) => s.showVirtualNodes);
  const showLegend = useEditorStore((s) => s.showLegend);
  const showDistances = useEditorStore((s) => s.showDistances);
  const resolvedTheme = useEditorStore((s) => s.resolvedTheme);
  const isDark = resolvedTheme === 'dark';
  const canvasBg = isDark ? '#0f172a' : '#ffffff';
  const toggleLegend = useEditorStore((s) => s.toggleLegend);
  const cursorGrid = useEditorStore((s) => s.cursorGrid);

  const setSelection = useEditorStore((s) => s.setSelection);
  const selectTrackChain = useEditorStore((s) => s.selectTrackChain);
  const setViewport = useEditorStore((s) => s.setViewport);
  const setCursorGrid = useEditorStore((s) => s.setCursorGrid);
  const placeStationAt = useEditorStore((s) => s.placeStationAt);
  const placeAnnotationAt = useEditorStore((s) => s.placeAnnotationAt);
  const drawTrackBetween = useEditorStore((s) => s.drawTrackBetween);
  const applyFacilityAt = useEditorStore((s) => s.applyFacilityAt);
  const pushHistorySnapshot = useEditorStore((s) => s.pushHistorySnapshot);
  const moveSelectedPlatformsLive = useEditorStore((s) => s.moveSelectedPlatformsLive);
  const moveSubgraphLive = useEditorStore((s) => s.moveSubgraphLive);
  const selectMarqueeRect = useEditorStore((s) => s.selectMarqueeRect);
  const toggleSelectionInRange = useEditorStore((s) => s.toggleSelectionInRange);
  const moveTrackNodeLive = useEditorStore((s) => s.moveTrackNodeLive);
  const moveAnnotationLive = useEditorStore((s) => s.moveAnnotationLive);
  const moveStationLabelOffsetLive = useEditorStore((s) => s.moveStationLabelOffsetLive);
  const moveStationNoteOffsetLive = useEditorStore((s) => s.moveStationNoteOffsetLive);

  const [drag, setDrag] = useState<DragState | null>(null);
  const [legendHovered, setLegendHovered] = useState(false);
  const legendTimerRef = useRef<number | null>(null);
  const spaceDownRef = useRef(false);

  const handleLegendEnter = () => {
    if (legendTimerRef.current !== null) {
      window.clearTimeout(legendTimerRef.current);
      legendTimerRef.current = null;
    }
    setLegendHovered(true);
  };

  const handleLegendLeave = () => {
    legendTimerRef.current = window.setTimeout(() => {
      setLegendHovered(false);
      legendTimerRef.current = null;
    }, 180);
  };

  React.useEffect(() => {
    return () => {
      if (legendTimerRef.current !== null) {
        window.clearTimeout(legendTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const { gridCellPx, cornerRadiusPx } = project.settings;
  const stationFontSize = project.settings.stationFontSize ?? 16;
  const distanceFontSize = project.settings.distanceFontSize ?? 24;
  const subNameFontSize = Math.max(9, Math.round(stationFontSize * 0.72 * 10) / 10);
  const noteFontSize = Math.max(10, Math.round(stationFontSize * 0.78 * 10) / 10);

  const clientToWorld = (clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewport.panX) / viewport.zoom,
      y: (clientY - rect.top - viewport.panY) / viewport.zoom,
    };
  };

  const clientToGrid = (clientX: number, clientY: number): GridVec => {
    const w = clientToWorld(clientX, clientY);
    return pixelToGrid(w.x, w.y, gridCellPx);
  };

  // Unified depth-sorted render list across tracks (elevation) and platforms (zLayer)
  const unifiedRenderItems = useMemo(
    () => buildUnifiedElevationRenderOrder(project),
    [project],
  );

  // TrackNode incident edge count so white Halos trim cleanly back from shared/connected endpoints
  const trackNodeDegree = useMemo(() => {
    const deg = new Map<EntityId, number>();
    for (const edge of Object.values(project.trackEdges)) {
      deg.set(edge.sourceNodeId, (deg.get(edge.sourceNodeId) ?? 0) + 1);
      deg.set(edge.targetNodeId, (deg.get(edge.targetNodeId) ?? 0) + 1);
    }
    return deg;
  }, [project.trackEdges]);

  const selectedEdgeIdSet = useMemo(() => {
    const s = new Set<EntityId>();
    if (selection?.kind === 'edge') {
      if (selection.chainEdgeIds) {
        selection.chainEdgeIds.forEach((id) => s.add(id));
      } else {
        s.add(selection.id);
      }
    } else if (selection?.kind === 'marquee') {
      selection.edgeIds.forEach((id) => s.add(id));
    }
    return s;
  }, [selection]);

  const marqueeBoundsPx = useMemo(() => {
    if (selection?.kind !== 'marquee') return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const pid of selection.platformIds) {
      const p = project.platforms[pid];
      if (!p) continue;
      minX = Math.min(minX, (p.x - 4) * gridCellPx);
      maxX = Math.max(maxX, (p.x + 4) * gridCellPx);
      minY = Math.min(minY, (p.y - 2) * gridCellPx);
      maxY = Math.max(maxY, (p.y + 2) * gridCellPx);
    }
    for (const nid of selection.nodeIds) {
      const n = project.trackNodes[nid];
      if (!n) continue;
      minX = Math.min(minX, n.x * gridCellPx - 10);
      maxX = Math.max(maxX, n.x * gridCellPx + 10);
      minY = Math.min(minY, n.y * gridCellPx - 10);
      maxY = Math.max(maxY, n.y * gridCellPx + 10);
    }
    for (const eid of selection.edgeIds) {
      const e = project.trackEdges[eid];
      if (!e) continue;
      for (const nid of [e.sourceNodeId, e.targetNodeId]) {
        const n = project.trackNodes[nid];
        if (!n) continue;
        minX = Math.min(minX, n.x * gridCellPx - 8);
        maxX = Math.max(maxX, n.x * gridCellPx + 8);
        minY = Math.min(minY, n.y * gridCellPx - 8);
        maxY = Math.max(maxY, n.y * gridCellPx + 8);
      }
    }
    for (const aid of selection.annotationIds) {
      const ann = project.annotations[aid];
      if (!ann) continue;
      minX = Math.min(minX, ann.x * gridCellPx - 16);
      maxX = Math.max(maxX, ann.x * gridCellPx + 16);
      minY = Math.min(minY, ann.y * gridCellPx - 10);
      maxY = Math.max(maxY, ann.y * gridCellPx + 10);
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX - 6, y: minY - 6, w: maxX - minX + 12, h: maxY - minY + 12 };
  }, [selection, project, gridCellPx]);

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  // PDF-reader-style wheel navigation (non-passive so browser page scroll/zoom is prevented cleanly):
  // - Wheel: pan vertically (plus native horizontal deltaX if present)
  // - Shift + Wheel: pan horizontally (handles browsers that swap deltaY -> deltaX when Shift is held)
  // - Ctrl/Cmd + Wheel (and trackpad pinch): zoom around cursor
  React.useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const vp = viewportRef.current;

      // Normalize deltaMode (0 = px, 1 = line, 2 = page)
      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * scale;
      const dy = e.deltaY * scale;

      if (e.ctrlKey || e.metaKey) {
        if (dy === 0) return;
        const rect = svg.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const factor = dy < 0 ? 1.12 : 1 / 1.12;
        const nextZoom = Math.max(0.04, Math.min(4, vp.zoom * factor));
        const ratio = nextZoom / vp.zoom;
        setViewport({
          zoom: nextZoom,
          panX: mx - (mx - vp.panX) * ratio,
          panY: my - (my - vp.panY) * ratio,
        });
        return;
      }

      if (e.shiftKey) {
        const horizDelta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
        if (horizDelta !== 0) {
          setViewport({ panX: vp.panX - horizDelta });
        }
        return;
      }

      if (dx !== 0 || dy !== 0) {
        setViewport({
          panX: vp.panX - dx,
          panY: vp.panY - dy,
        });
      }
    };
    svg.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onNativeWheel);
  }, [svgRef, setViewport]);

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Middle button, Space+Click, or Pan tool
    if (e.button === 1 || tool === 'pan' || spaceDownRef.current) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: viewport.panX,
        origPanY: viewport.panY,
      });
      return;
    }

    if (e.button !== 0) return;

    const g = clientToGrid(e.clientX, e.clientY);

    if (tool === 'place_station') {
      placeStationAt(g.x, g.y);
      return;
    }

    if (tool === 'facility') {
      applyFacilityAt(g.x, g.y);
      return;
    }

    if (tool === 'annotation') {
      placeAnnotationAt(g.x, g.y);
      return;
    }

    if (tool === 'draw_track') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw_track', startGrid: g, currGrid: g });
      return;
    }

    // Select tool on blank background: start marquee box drag-selection (Ctrl/Cmd = additive)
    const w = clientToWorld(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      kind: 'marquee',
      startWorld: w,
      currWorld: w,
      additive: e.ctrlKey || e.metaKey,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = clientToGrid(e.clientX, e.clientY);
    if (!cursorGrid || cursorGrid.x !== g.x || cursorGrid.y !== g.y) {
      setCursorGrid(g);
    }

    if (!drag) return;

    if (drag.kind === 'pan') {
      setViewport({
        panX: drag.origPanX + (e.clientX - drag.startClientX),
        panY: drag.origPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    if (drag.kind === 'marquee') {
      const w = clientToWorld(e.clientX, e.clientY);
      setDrag({ ...drag, currWorld: w });
      return;
    }

    if (drag.kind === 'draw_track') {
      if (drag.currGrid.x !== g.x || drag.currGrid.y !== g.y) {
        setDrag({ ...drag, currGrid: g });
      }
      return;
    }

    if (drag.kind === 'subgraph') {
      const dx = g.x - drag.lastGrid.x;
      const dy = g.y - drag.lastGrid.y;
      if (dx !== 0 || dy !== 0) {
        if (!drag.moved) pushHistorySnapshot();
        moveSubgraphLive(drag.sel, dx, dy);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
      return;
    }

    if (drag.kind === 'platforms') {
      const dx = g.x - drag.lastGrid.x;
      const dy = g.y - drag.lastGrid.y;
      if (dx !== 0 || dy !== 0) {
        if (!drag.moved) pushHistorySnapshot();
        moveSelectedPlatformsLive(drag.platformIds, dx, dy);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
      return;
    }

    if (drag.kind === 'node') {
      if (g.x !== drag.lastGrid.x || g.y !== drag.lastGrid.y) {
        if (!drag.moved) pushHistorySnapshot();
        moveTrackNodeLive(drag.nodeId, g.x, g.y);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
      return;
    }

    if (drag.kind === 'annotation') {
      if (g.x !== drag.lastGrid.x || g.y !== drag.lastGrid.y) {
        if (!drag.moved) pushHistorySnapshot();
        moveAnnotationLive(drag.annotationId, g.x, g.y);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
      return;
    }

    if (drag.kind === 'station_label') {
      const dx = g.x - drag.lastGrid.x;
      const dy = g.y - drag.lastGrid.y;
      if (dx !== 0 || dy !== 0) {
        if (!drag.moved) pushHistorySnapshot();
        moveStationLabelOffsetLive(drag.stationId, dx, dy);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
      return;
    }

    if (drag.kind === 'station_note') {
      const dx = g.x - drag.lastGrid.x;
      const dy = g.y - drag.lastGrid.y;
      if (dx !== 0 || dy !== 0) {
        if (!drag.moved) pushHistorySnapshot();
        moveStationNoteOffsetLive(drag.stationId, drag.noteId, dx, dy);
        setDrag({ ...drag, lastGrid: g, moved: true });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (drag.kind === 'draw_track') {
      drawTrackBetween(drag.startGrid, drag.currGrid);
    } else if (drag.kind === 'marquee') {
      const dist = Math.hypot(
        drag.currWorld.x - drag.startWorld.x,
        drag.currWorld.y - drag.startWorld.y,
      );
      if (dist < 5) {
        if (!drag.additive) setSelection(null);
      } else {
        const g1 = pixelToGrid(drag.startWorld.x, drag.startWorld.y, gridCellPx);
        const g2 = pixelToGrid(drag.currWorld.x, drag.currWorld.y, gridCellPx);
        selectMarqueeRect(g1.x, g1.y, g2.x, g2.y, drag.additive);
      }
    }
    setDrag(null);
  };

  const handlePlatformPointerDown = (
    e: React.PointerEvent,
    platformId: EntityId,
  ) => {
    if (tool !== 'select' || e.button !== 0 || spaceDownRef.current) return;
    e.stopPropagation();

    const p = project.platforms[platformId];
    if (!p) return;

    // Ctrl/Cmd-click toggles this platform into/out of the unified draggable range selection
    if (e.ctrlKey || e.metaKey) {
      toggleSelectionInRange({ kind: 'platform', id: platformId });
      return;
    }

    // If platform is already inside an active marquee range selection, drag the ENTIRE range together!
    if (
      !e.shiftKey &&
      !e.altKey &&
      selection?.kind === 'marquee' &&
      selection.platformIds.includes(platformId)
    ) {
      const g = clientToGrid(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'subgraph',
        sel: {
          platformIds: selection.platformIds,
          nodeIds: selection.nodeIds,
          edgeIds: selection.edgeIds,
          annotationIds: selection.annotationIds,
        },
        lastGrid: g,
        moved: false,
      });
      return;
    }

    // Shift-click toggles multi-platform selection (for grouping into a Station)
    if (e.shiftKey) {
      const currIds =
        selection?.kind === 'multi_platforms'
          ? selection.ids
          : selection?.kind === 'platform'
            ? [selection.id]
            : [];
      const next = currIds.includes(platformId)
        ? currIds.filter((id) => id !== platformId)
        : [...currIds, platformId];
      setSelection(
        next.length > 1
          ? { kind: 'multi_platforms', ids: next }
          : next.length === 1
            ? { kind: 'platform', id: next[0] }
            : null,
      );
      return;
    }

    setSelection({ kind: 'platform', id: platformId });

    // If platform belongs to a non-zero LineNode, move all platforms of that LineNode together (e.g. Spanish 3-platform or Double-Side 2-platform) unless Alt is held!
    let moveIds: EntityId[] = [platformId];
    if (!e.altKey && p.lineNodeId !== UNBOUND_ID) {
      moveIds = Object.values(project.platforms)
        .filter((other) => other.lineNodeId === p.lineNodeId)
        .map((other) => other.id);
    }

    const g = clientToGrid(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'platforms', platformIds: moveIds, lastGrid: g, moved: false });
  };

  const handlePairPointerDown = (
    e: React.PointerEvent,
    pairId: EntityId,
    platformId: EntityId,
  ) => {
    if (tool !== 'select' || e.button !== 0 || spaceDownRef.current) return;
    e.stopPropagation();

    const pair = project.crossPlatformPairs[pairId];
    if (!pair) return;

    // Ctrl/Cmd-click toggles this CrossPlatformPair into/out of the unified draggable range selection
    if (e.ctrlKey || e.metaKey) {
      toggleSelectionInRange({ kind: 'pair', id: pairId });
      return;
    }

    // If pair is inside an active marquee range selection, drag the whole range together!
    if (
      !e.altKey &&
      selection?.kind === 'marquee' &&
      (selection.platformIds.includes(pair.platformAId) ||
        selection.platformIds.includes(pair.platformBId))
    ) {
      const g = clientToGrid(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'subgraph',
        sel: {
          platformIds: selection.platformIds,
          nodeIds: selection.nodeIds,
          edgeIds: selection.edgeIds,
          annotationIds: selection.annotationIds,
        },
        lastGrid: g,
        moved: false,
      });
      return;
    }

    // Alt-click inspects the individual half platform; normal click selects the CrossPlatformPair
    if (e.altKey) {
      setSelection({ kind: 'platform', id: platformId });
    } else {
      setSelection({ kind: 'pair', id: pairId });
    }

    const g = clientToGrid(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({
      kind: 'platforms',
      platformIds: [pair.platformAId, pair.platformBId],
      lastGrid: g,
      moved: false,
    });
  };

  const handleNodePointerDown = (e: React.PointerEvent, nodeId: EntityId) => {
    if (e.button !== 0 || spaceDownRef.current) return;
    if (tool === 'draw_track' || tool === 'facility') return; // let canvas handle drawing/facility click
    e.stopPropagation();

    // Ctrl/Cmd-click toggles this track node into/out of the unified draggable range selection
    if (e.ctrlKey || e.metaKey) {
      toggleSelectionInRange({ kind: 'node', id: nodeId });
      return;
    }

    // If node is inside active marquee selection, drag entire range together
    if (
      selection?.kind === 'marquee' &&
      selection.nodeIds.includes(nodeId)
    ) {
      const g = clientToGrid(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'subgraph',
        sel: {
          platformIds: selection.platformIds,
          nodeIds: selection.nodeIds,
          edgeIds: selection.edgeIds,
          annotationIds: selection.annotationIds,
        },
        lastGrid: g,
        moved: false,
      });
      return;
    }

    setSelection({ kind: 'node', id: nodeId });
    const node = project.trackNodes[nodeId];
    if (!node || node.kind === 'port') return;
    const g = clientToGrid(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'node', nodeId, lastGrid: g, moved: false });
  };

  const handleAnnotationPointerDown = (
    e: React.PointerEvent,
    annotationId: EntityId,
  ) => {
    if (tool !== 'select' || e.button !== 0 || spaceDownRef.current) return;
    e.stopPropagation();

    // Ctrl/Cmd-click toggles this annotation into/out of the unified draggable range selection
    if (e.ctrlKey || e.metaKey) {
      toggleSelectionInRange({ kind: 'annotation', id: annotationId });
      return;
    }

    if (
      selection?.kind === 'marquee' &&
      selection.annotationIds.includes(annotationId)
    ) {
      const g = clientToGrid(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDrag({
        kind: 'subgraph',
        sel: {
          platformIds: selection.platformIds,
          nodeIds: selection.nodeIds,
          edgeIds: selection.edgeIds,
          annotationIds: selection.annotationIds,
        },
        lastGrid: g,
        moved: false,
      });
      return;
    }

    setSelection({ kind: 'annotation', id: annotationId });
    const g = clientToGrid(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'annotation', annotationId, lastGrid: g, moved: false });
  };

  // Compute live preview paths for track drawing
  const previewTrackPaths = useMemo(() => {
    if (drag?.kind !== 'draw_track') return [];
    const { startGrid, currGrid } = drag;
    if (startGrid.x === currGrid.x && startGrid.y === currGrid.y) return [];

    const toPreview = (pts: GridVec[]) => {
      const pxPts: Point2D[] = pts.map((p) => ({
        x: p.x * gridCellPx,
        y: p.y * gridCellPx,
      }));
      return {
        d: buildRoundedPolylinePath(pxPts, cornerRadiusPx),
        pts,
      };
    };

    if (trackDrawMode === 'single') {
      return [toPreview(computeOctilinearGridPoints(startGrid, currGrid, routingBias))];
    }

    return computeParallelTrackWaypoints(startGrid, currGrid, routingBias).map(
      toPreview,
    );
  }, [drag, routingBias, trackDrawMode, gridCellPx, cornerRadiusPx]);

  const portalNodes = useMemo(
    () => Object.values(project.trackNodes).filter((n) => n.kind === 'portal'),
    [project.trackNodes],
  );
  const bufferNodes = useMemo(
    () => Object.values(project.trackNodes).filter((n) => n.kind === 'buffer'),
    [project.trackNodes],
  );
  const arrowNodes = useMemo(
    () => Object.values(project.trackNodes).filter((n) => n.kind === 'arrow'),
    [project.trackNodes],
  );
  const editorHandleNodes = useMemo(
    () =>
      Object.values(project.trackNodes).filter(
        (n) =>
          n.kind === 'virtual' ||
          n.kind === 'turnout' ||
          n.kind === 'endpoint' ||
          (tool === 'draw_track' && n.kind === 'port'),
      ),
    [project.trackNodes, tool],
  );

  const cursorStyle =
    tool === 'pan' || drag?.kind === 'pan'
      ? 'grab'
      : tool === 'draw_track' ||
          tool === 'place_station' ||
          tool === 'facility' ||
          tool === 'annotation'
        ? 'crosshair'
        : 'default';

  const linesList = useMemo(
    () => sortLinesNatural(Object.values(project.lines)),
    [project.lines],
  );

  // Screen-space infinite integer grid parameters (always crisp 1px at arbitrary coordinates & zoom levels)
  const cellScreenPx = gridCellPx * viewport.zoom;
  let minorGridInterval = 1;
  while (minorGridInterval * cellScreenPx < 6 && minorGridInterval < 625) {
    minorGridInterval *= 5;
  }
  const majorGridInterval = minorGridInterval * 5;
  const minorStepPx = minorGridInterval * cellScreenPx;
  const majorStepPx = majorGridInterval * cellScreenPx;
  const modPos = (v: number, m: number) => (m > 0 ? ((v % m) + m) % m : 0);
  const minorGridOpacity = Math.min(1, Math.max(0.45, (minorStepPx - 6) / 10));

  return (
    <div
      className="relative flex-1 h-full overflow-hidden canvas-grid-cursor"
      style={{ backgroundColor: canvasBg }}
    >
      <svg
        ref={svgRef}
        data-rail-canvas="true"
        data-canvas-bg={canvasBg}
        className="w-full h-full block"
        style={{ cursor: cursorStyle }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
      >
        <defs data-editor-only="true">
          {showGrid && (
            <>
              <pattern
                id="minor-grid"
                x={modPos(viewport.panX, minorStepPx)}
                y={modPos(viewport.panY, minorStepPx)}
                width={minorStepPx}
                height={minorStepPx}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${minorStepPx} 0 L 0 0 0 ${minorStepPx}`}
                  fill="none"
                  stroke={isDark ? '#1e293b' : '#e6edf6'}
                  strokeOpacity={minorGridOpacity}
                  strokeWidth={1}
                />
              </pattern>
              <pattern
                id="major-grid"
                x={modPos(viewport.panX, majorStepPx)}
                y={modPos(viewport.panY, majorStepPx)}
                width={majorStepPx}
                height={majorStepPx}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${majorStepPx} 0 L 0 0 0 ${majorStepPx}`}
                  fill="none"
                  stroke={isDark ? '#334155' : '#d2ddec'}
                  strokeWidth={1}
                />
              </pattern>
            </>
          )}
        </defs>

        {/* Layer 0: Infinite Screen-Space Editor Grid (crisp 1px at all coordinates & zoom levels, stripped on export) */}
        {showGrid && (
          <g data-editor-only="true" style={{ pointerEvents: 'none' }}>
            <rect x={0} y={0} width="100%" height="100%" fill="url(#minor-grid)" />
            <rect x={0} y={0} width="100%" height="100%" fill="url(#major-grid)" />
          </g>
        )}

        <g
          data-viewport-transform="true"
          transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}
        >
          {/* Behind-content Marquee Grab Backing: lets users drag blank space inside the selection box
              WITHOUT blocking Ctrl+click or Ctrl+marquee on platforms/nodes/edges/annotations above it! */}
          {selection?.kind === 'marquee' && marqueeBoundsPx && (
            <rect
              data-editor-only="true"
              x={marqueeBoundsPx.x}
              y={marqueeBoundsPx.y}
              width={marqueeBoundsPx.w}
              height={marqueeBoundsPx.h}
              rx={6}
              fill="#2563eb"
              fillOpacity={0.06}
              style={{ cursor: 'move' }}
              onPointerDown={(e) => {
                if (
                  tool !== 'select' ||
                  e.button !== 0 ||
                  spaceDownRef.current ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                e.stopPropagation();
                const g = clientToGrid(e.clientX, e.clientY);
                svgRef.current?.setPointerCapture(e.pointerId);
                setDrag({
                  kind: 'subgraph',
                  sel: {
                    platformIds: selection.platformIds,
                    nodeIds: selection.nodeIds,
                    edgeIds: selection.edgeIds,
                    annotationIds: selection.annotationIds,
                  },
                  lastGrid: g,
                  moved: false,
                });
              }}
            />
          )}

          {/* Exportable Content Root */}
          <g data-export-content="true">
            {/* Layer 1: Station Hub Frames */}
            <g data-layer="hub-frames">
              {Object.values(project.stations).map((st) => {
                if (!st.hubFrame?.enabled) return null;
                const bounds = getStationGridBounds(project, st.id);
                if (!bounds) return null;
                const pad = st.hubFrame.paddingGrids ?? 2;
                const x = (bounds.minX - pad) * gridCellPx;
                const y = (bounds.minY - pad) * gridCellPx;
                const w = (bounds.maxX - bounds.minX + pad * 2) * gridCellPx;
                const h = (bounds.maxY - bounds.minY + pad * 2) * gridCellPx;
                const isSel = selection?.kind === 'station' && selection.id === st.id;
                return (
                  <g
                    key={st.id}
                    onPointerDown={(e) => {
                      if (tool !== 'select') return;
                      e.stopPropagation();
                      setSelection({ kind: 'station', id: st.id });
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={10}
                      fill={isDark ? '#1e293b' : '#f8fafc'}
                      fillOpacity={isDark ? 0.55 : 0.75}
                      stroke={isSel ? '#3b82f6' : isDark ? '#64748b' : '#94a3b8'}
                      strokeWidth={isSel ? 2 : 1.4}
                      strokeDasharray="6 4"
                    />
                  </g>
                );
              })}
            </g>

            {/* Layer 2 & 3 Unified: Tracks (elevation) and Platforms (zLayer) depth-sorted together */}
            <g data-layer="elevation-stack">
              {unifiedRenderItems.map((item) => {
                if (item.kind === 'track_halo') {
                  const chain = item.chain;
                  const pts: Point2D[] = [];
                  for (const nid of chain.nodeIds) {
                    const n = project.trackNodes[nid];
                    if (n) pts.push({ x: n.x * gridCellPx, y: n.y * gridCellPx });
                  }
                  if (pts.length < 2) return null;

                  // Trim halo back slightly at connected endpoints (degree >= 2) so even across
                  // different elevations, a white Halo never cuts a gap into an end-to-end connected rail
                  const startId = chain.nodeIds[0];
                  const endId = chain.nodeIds[chain.nodeIds.length - 1];
                  const isClosedLoop = startId === endId;
                  const trimStart =
                    !isClosedLoop && (trackNodeDegree.get(startId) ?? 0) >= 2
                      ? 4.8
                      : 0;
                  const trimEnd =
                    !isClosedLoop && (trackNodeDegree.get(endId) ?? 0) >= 2
                      ? 4.8
                      : 0;
                  const haloPts =
                    trimStart > 0 || trimEnd > 0
                      ? trimPolylineEnds(pts, trimStart, trimEnd)
                      : pts;
                  if (haloPts.length < 2) return null;

                  const dHalo = buildRoundedPolylinePath(haloPts, cornerRadiusPx);
                  return (
                    <path
                      key={`halo-${chain.id}`}
                      d={dHalo}
                      fill="none"
                      stroke={canvasBg}
                      strokeWidth={8.5}
                      strokeLinecap={trimStart > 0 || trimEnd > 0 ? 'butt' : 'round'}
                      strokeLinejoin="round"
                      style={{ pointerEvents: 'none' }}
                    />
                  );
                }

                if (item.kind === 'track_chain') {
                  const chain = item.chain;
                  const pts: Point2D[] = [];
                  for (const nid of chain.nodeIds) {
                    const n = project.trackNodes[nid];
                    if (n) pts.push({ x: n.x * gridCellPx, y: n.y * gridCellPx });
                  }
                  if (pts.length < 2) return null;
                  const d = buildRoundedPolylinePath(pts, cornerRadiusPx);
                  const isChainSelected = chain.edgeIds.some((eid) =>
                    selectedEdgeIdSet.has(eid),
                  );
                  const dash = dashForStyle(chain.style);

                  return (
                    <g key={chain.id}>
                      {/* Selection glow */}
                      {isChainSelected && (
                        <path
                          data-editor-only="true"
                          d={d}
                          fill="none"
                          stroke="#3b82f6"
                          strokeOpacity={0.35}
                          strokeWidth={9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ pointerEvents: 'none' }}
                        />
                      )}
                      {/* Main colored rail stroke */}
                      <path
                        d={d}
                        fill="none"
                        stroke={chain.color}
                        strokeWidth={3.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={dash}
                        style={{ pointerEvents: 'none' }}
                      />
                      {/* Per-edge hit targets so single-click selects edge & double-click selects full TrackChain */}
                      {chain.edgeIds.map((eid) => {
                        const e = project.trackEdges[eid];
                        if (!e) return null;
                        const sn = project.trackNodes[e.sourceNodeId];
                        const tn = project.trackNodes[e.targetNodeId];
                        if (!sn || !tn) return null;
                        return (
                          <line
                            key={eid}
                            data-editor-only="true"
                            x1={sn.x * gridCellPx}
                            y1={sn.y * gridCellPx}
                            x2={tn.x * gridCellPx}
                            y2={tn.y * gridCellPx}
                            stroke="transparent"
                            strokeWidth={11}
                            style={{
                              cursor: tool === 'select' ? 'pointer' : 'inherit',
                            }}
                            onPointerDown={(ev) => {
                              if (
                                tool !== 'select' ||
                                ev.button !== 0 ||
                                spaceDownRef.current
                              )
                                return;
                              ev.stopPropagation();
                              // Ctrl/Cmd-click adds/removes this edge's movable endpoints into the range selection
                              if (ev.ctrlKey || ev.metaKey) {
                                toggleSelectionInRange({ kind: 'edge', id: eid });
                                return;
                              }
                              // Dragging a track edge inside an active range selection moves the entire range
                              if (
                                selection?.kind === 'marquee' &&
                                selection.edgeIds.includes(eid)
                              ) {
                                const g = clientToGrid(ev.clientX, ev.clientY);
                                svgRef.current?.setPointerCapture(ev.pointerId);
                                setDrag({
                                  kind: 'subgraph',
                                  sel: {
                                    platformIds: selection.platformIds,
                                    nodeIds: selection.nodeIds,
                                    edgeIds: selection.edgeIds,
                                    annotationIds: selection.annotationIds,
                                  },
                                  lastGrid: g,
                                  moved: false,
                                });
                                return;
                              }
                              setSelection({ kind: 'edge', id: eid });
                            }}
                            onDoubleClick={(ev) => {
                              if (tool !== 'select') return;
                              ev.stopPropagation();
                              selectTrackChain(eid);
                            }}
                          />
                        );
                      })}
                    </g>
                  );
                }

                if (item.kind === 'platform') {
                  const p = project.platforms[item.id];
                  if (!p) return null;
                  const isSel =
                    (selection?.kind === 'platform' && selection.id === p.id) ||
                    (selection?.kind === 'multi_platforms' &&
                      selection.ids.includes(p.id)) ||
                    (selection?.kind === 'marquee' &&
                      selection.platformIds.includes(p.id));
                  return (
                    <StandalonePlatformSvg
                      key={`p-${p.id}`}
                      project={project}
                      platform={p}
                      isSelected={isSel}
                      isDark={isDark}
                      onPointerDown={handlePlatformPointerDown}
                    />
                  );
                }

                const pair = project.crossPlatformPairs[item.id];
                if (!pair) return null;
                const isPairSel =
                  (selection?.kind === 'pair' && selection.id === pair.id) ||
                  (selection?.kind === 'marquee' &&
                    (selection.platformIds.includes(pair.platformAId) ||
                      selection.platformIds.includes(pair.platformBId)));
                const selPlatId =
                  selection?.kind === 'platform' ? selection.id : null;
                return (
                  <CrossPlatformSvg
                    key={`pair-${pair.id}`}
                    project={project}
                    pair={pair}
                    isSelected={isPairSel}
                    selectedPlatformId={selPlatId}
                    isDark={isDark}
                    onPointerDownPair={handlePairPointerDown}
                  />
                );
              })}
            </g>

            {/* Layer 4: Portal Brackets `(` / `)` & Buffer Stops */}
            <g data-layer="symbols">
              {portalNodes.map((n) => (
                <PortalBracketSvg
                  key={`portal-${n.id}`}
                  node={n}
                  gridCellPx={gridCellPx}
                  isSelected={selection?.kind === 'node' && selection.id === n.id}
                  isDark={isDark}
                  onPointerDown={handleNodePointerDown}
                />
              ))}
              {bufferNodes.map((n) => (
                <BufferStopSvg
                  key={`buf-${n.id}`}
                  project={project}
                  node={n}
                  isSelected={selection?.kind === 'node' && selection.id === n.id}
                  isDark={isDark}
                  onPointerDown={handleNodePointerDown}
                />
              ))}
              {arrowNodes.map((n) => (
                <DirectionArrowSvg
                  key={`arr-${n.id}`}
                  project={project}
                  node={n}
                  isSelected={selection?.kind === 'node' && selection.id === n.id}
                  isDark={isDark}
                  onPointerDown={handleNodePointerDown}
                />
              ))}
            </g>

            {/* Layer 5: Station Names & Descriptive Stack/Transfer Notes */}
            <g data-layer="labels">
              {Object.values(project.stations).map((st) => {
                const bounds = getStationGridBounds(project, st.id);
                if (!bounds) return null;
                const lx = (bounds.cx + st.labelOffset.x) * gridCellPx;
                const ly = (bounds.cy + st.labelOffset.y) * gridCellPx;
                const isSel = selection?.kind === 'station' && selection.id === st.id;

                return (
                  <g key={`label-${st.id}`}>
                    <g
                      onPointerDown={(e) => {
                        if (tool !== 'select' || e.button !== 0 || spaceDownRef.current)
                          return;
                        e.stopPropagation();
                        setSelection({ kind: 'station', id: st.id });
                        const g = clientToGrid(e.clientX, e.clientY);
                        svgRef.current?.setPointerCapture(e.pointerId);
                        setDrag({
                          kind: 'station_label',
                          stationId: st.id,
                          lastGrid: g,
                          moved: false,
                        });
                      }}
                      style={{ cursor: tool === 'select' ? 'move' : 'inherit' }}
                    >
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        fontSize={stationFontSize}
                        fontWeight={700}
                        fill={isSel ? '#60a5fa' : isDark ? '#f1f5f9' : '#0f172a'}
                        stroke={canvasBg}
                        strokeWidth={Math.max(3, stationFontSize * 0.24)}
                        paintOrder="stroke"
                      >
                        {st.name}
                      </text>
                      {st.subName && (
                        <text
                          x={lx}
                          y={ly + stationFontSize * 0.95}
                          textAnchor="middle"
                          fontSize={subNameFontSize}
                          fill={isDark ? '#94a3b8' : '#64748b'}
                          stroke={canvasBg}
                          strokeWidth={Math.max(2.5, subNameFontSize * 0.22)}
                          paintOrder="stroke"
                        >
                          {st.subName}
                        </text>
                      )}
                    </g>
                    {st.notes.map((note) => (
                      <text
                        key={note.id}
                        x={(bounds.cx + note.offset.x) * gridCellPx}
                        y={(bounds.cy + note.offset.y) * gridCellPx}
                        textAnchor="middle"
                        fontSize={noteFontSize}
                        fill={isSel ? '#60a5fa' : isDark ? '#cbd5e1' : '#475569'}
                        stroke={canvasBg}
                        strokeWidth={Math.max(2.8, noteFontSize * 0.24)}
                        paintOrder="stroke"
                        style={{ cursor: tool === 'select' ? 'move' : 'inherit' }}
                        onPointerDown={(e) => {
                          if (tool !== 'select' || e.button !== 0 || spaceDownRef.current)
                            return;
                          e.stopPropagation();
                          setSelection({ kind: 'station', id: st.id });
                          const g = clientToGrid(e.clientX, e.clientY);
                          svgRef.current?.setPointerCapture(e.pointerId);
                          setDrag({
                            kind: 'station_note',
                            stationId: st.id,
                            noteId: note.id,
                            lastGrid: g,
                            moved: false,
                          });
                        }}
                      >
                        {note.text}
                      </text>
                    ))}
                  </g>
                );
              })}

              {/* Free-positioned Canvas Annotations (Inter-station Distances & Notes) */}
              {Object.values(project.annotations).map((ann) => {
                if (ann.kind === 'distance' && !showDistances) return null;
                const ax = ann.x * gridCellPx;
                const ay = ann.y * gridCellPx;
                const boundLine =
                  ann.lineId !== UNBOUND_ID ? project.lines[ann.lineId] : null;
                const rawFill = boundLine ? boundLine.color : ann.color;
                // Lift default dark-slate unbound annotation inks in dark mode so they stay crisp
                const fill =
                  isDark &&
                  !boundLine &&
                  (rawFill.toLowerCase() === '#475569' ||
                    rawFill.toLowerCase() === '#334155' ||
                    rawFill.toLowerCase() === '#64748b')
                    ? '#cbd5e1'
                    : rawFill;
                const fSize = Math.max(
                  6,
                  ann.fontSizeOverride ??
                    (ann.kind === 'distance' ? distanceFontSize : noteFontSize),
                );
                const isSel =
                  (selection?.kind === 'annotation' && selection.id === ann.id) ||
                  (selection?.kind === 'marquee' &&
                    selection.annotationIds.includes(ann.id));
                // Keep text readable (never upside-down) when rotated 135°/180°/225°
                const displayAngle =
                  ann.angle > 90 && ann.angle < 270
                    ? (ann.angle + 180) % 360
                    : ann.angle;

                return (
                  <g
                    key={`ann-${ann.id}`}
                    transform={`translate(${ax}, ${ay}) rotate(${displayAngle})`}
                    onPointerDown={(e) => handleAnnotationPointerDown(e, ann.id)}
                    style={{ cursor: tool === 'select' ? 'move' : 'inherit' }}
                  >
                    <text
                      x={0}
                      y={0}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={fSize}
                      fontWeight={ann.kind === 'distance' ? 600 : 500}
                      fontFamily={
                        ann.kind === 'distance'
                          ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
                          : undefined
                      }
                      fill={isSel ? '#60a5fa' : fill}
                      stroke={canvasBg}
                      strokeWidth={Math.max(2.6, fSize * 0.25)}
                      paintOrder="stroke"
                    >
                      {ann.text}
                    </text>
                    {isSel && (
                      <rect
                        data-editor-only="true"
                        x={-Math.max(18, ann.text.length * fSize * 0.42)}
                        y={-fSize * 0.72}
                        width={Math.max(36, ann.text.length * fSize * 0.84)}
                        height={fSize * 1.44}
                        rx={3}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={1.4}
                        strokeDasharray="3 2"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          </g>

          {/* Layer 6: Editor-Only Virtual Node / Turnout Handles & Live Previews */}
          <g data-editor-only="true">
            {showVirtualNodes &&
              editorHandleNodes.map((n) => {
                const isSel =
                  (selection?.kind === 'node' && selection.id === n.id) ||
                  (selection?.kind === 'marquee' &&
                    selection.nodeIds.includes(n.id));
                const px = n.x * gridCellPx;
                const py = n.y * gridCellPx;
                const isTurnout = n.kind === 'turnout';
                const isPort = n.kind === 'port';
                return (
                  <g
                    key={`handle-${n.id}`}
                    transform={`translate(${px}, ${py})`}
                    onPointerDown={(e) => handleNodePointerDown(e, n.id)}
                    style={{ cursor: isPort ? 'crosshair' : 'move' }}
                  >
                    {isTurnout ? (
                      <rect
                        x={-4}
                        y={-4}
                        width={8}
                        height={8}
                        transform="rotate(45)"
                        fill={isSel ? '#2563eb' : canvasBg}
                        stroke={isSel ? '#60a5fa' : isDark ? '#cbd5e1' : '#0f172a'}
                        strokeWidth={1.6}
                      />
                    ) : (
                      <circle
                        cx={0}
                        cy={0}
                        r={isPort ? 3.5 : isSel ? 5 : 3.5}
                        fill={
                          isSel
                            ? '#2563eb'
                            : isPort
                              ? '#10b981'
                              : canvasBg
                        }
                        stroke={isPort ? '#047857' : '#3b82f6'}
                        strokeWidth={1.5}
                      />
                    )}
                    <circle cx={0} cy={0} r={8} fill="transparent" />
                  </g>
                );
              })}

            {/* Active Marquee Selection Visual Outline (non-blocking so items inside remain Ctrl-clickable!) */}
            {selection?.kind === 'marquee' && marqueeBoundsPx && (
              <rect
                x={marqueeBoundsPx.x}
                y={marqueeBoundsPx.y}
                width={marqueeBoundsPx.w}
                height={marqueeBoundsPx.h}
                rx={6}
                fill="none"
                stroke="#2563eb"
                strokeWidth={1.6}
                strokeDasharray="6 4"
                style={{ pointerEvents: 'none' }}
              />
            )}

            {/* Live Marquee Drag Rectangle */}
            {drag?.kind === 'marquee' && (
              <rect
                x={Math.min(drag.startWorld.x, drag.currWorld.x)}
                y={Math.min(drag.startWorld.y, drag.currWorld.y)}
                width={Math.abs(drag.currWorld.x - drag.startWorld.x)}
                height={Math.abs(drag.currWorld.y - drag.startWorld.y)}
                fill={drag.additive ? '#0d9488' : '#2563eb'}
                fillOpacity={0.12}
                stroke={drag.additive ? '#0d9488' : '#2563eb'}
                strokeWidth={1.5}
                strokeDasharray="5 3"
                style={{ pointerEvents: 'none' }}
              />
            )}

            {/* Live track drawing preview */}
            {previewTrackPaths.map((seg, idx) => (
              <g key={idx} style={{ pointerEvents: 'none' }}>
                <path
                  d={seg.d}
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={3.2}
                  strokeOpacity={0.65}
                  strokeDasharray="6 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {seg.pts.map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.x * gridCellPx}
                    cy={pt.y * gridCellPx}
                    r={3.5}
                    fill={canvasBg}
                    stroke={activeColor}
                    strokeWidth={1.8}
                  />
                ))}
              </g>
            ))}

            {/* Ghost preview when placing a station */}
            {tool === 'place_station' && cursorGrid && (
              <g
                transform={`translate(${cursorGrid.x * gridCellPx}, ${cursorGrid.y * gridCellPx}) rotate(${placeOrientation})`}
                style={{ pointerEvents: 'none' }}
              >
                <rect
                  x={(-activeCarCount * project.settings.gridsPerCar * gridCellPx) / 2}
                  y={(-project.settings.islandRenderThickness * gridCellPx) / 2}
                  width={activeCarCount * project.settings.gridsPerCar * gridCellPx}
                  height={project.settings.islandRenderThickness * gridCellPx}
                  rx={4}
                  fill={activeColor}
                  fillOpacity={0.18}
                  stroke={activeColor}
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                />
                <circle cx={0} cy={0} r={3} fill={activeColor} />
                <text
                  x={0}
                  y={-project.settings.islandRenderThickness * gridCellPx * 0.75}
                  textAnchor="middle"
                  fontSize={10}
                  fill={isDark ? '#cbd5e1' : '#334155'}
                  fontWeight={600}
                >
                  {stationPreset} ({cursorGrid.x}, {cursorGrid.y})
                </text>
              </g>
            )}

            {/* Cursor integer-grid crosshair for draw_track / facility / annotation */}
            {(tool === 'draw_track' ||
              tool === 'facility' ||
              tool === 'annotation') &&
              cursorGrid && (
              <circle
                cx={cursorGrid.x * gridCellPx}
                cy={cursorGrid.y * gridCellPx}
                r={4.5}
                fill="none"
                stroke="#2563eb"
                strokeWidth={1.6}
                style={{ pointerEvents: 'none' }}
              />
            )}
          </g>
        </g>
      </svg>

      {/* Auto-hide Floating Legend (collapsed pill by default; hover to peek, click pin to keep open) */}
      <div
        className={`absolute bottom-3 right-3 z-10 transition-opacity ${
          drag ? 'opacity-20 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}
        onMouseEnter={handleLegendEnter}
        onMouseLeave={handleLegendLeave}
      >
        {showLegend || legendHovered ? (
          <div className="bg-white/95 backdrop-blur border border-slate-200 shadow-md rounded-lg p-3 text-xs max-w-[280px]">
            <div className="font-semibold text-slate-800 mb-1.5 flex items-center justify-between gap-2">
              <span className="truncate">{project.title} · 图例</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-normal text-slate-400">
                  1节={project.settings.gridsPerCar}格
                </span>
                <button
                  onClick={toggleLegend}
                  className={`p-1 rounded cursor-pointer transition-colors ${
                    showLegend
                      ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                  title={showLegend ? '取消固定（切回自动隐藏）' : '固定常显图例'}
                >
                  {showLegend ? (
                    <Pin className="w-3 h-3" />
                  ) : (
                    <PinOff className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>
            {linesList.length > 0 && (
              <div className="space-y-1 mb-2">
                {linesList.map((ln) => (
                  <div key={ln.id} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="inline-block w-3.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: ln.color }}
                      />
                      <span className="truncate text-slate-700 font-medium">
                        #{ln.id} {ln.name}
                      </span>
                      {ln.subName && (
                        <span className="truncate text-[10px] text-slate-400">
                          {ln.subName}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-500 shrink-0">
                      {ln.carCount}节
                      {ln.meta?.trainTypeLabel ? ` (${ln.meta.trainTypeLabel})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="border-t border-slate-100 pt-1.5 space-y-0.5 text-[11px] text-slate-500">
              <div>
                <span className="font-mono font-bold text-slate-800">( === )</span> 括号内为地上段，括号外为地下段
              </div>
              <div>编号/箭头居中：该侧站台仅下客 · X：备用/停用</div>
              <div>半透明/全透明错位：上下叠落站台示意</div>
            </div>
          </div>
        ) : (
          <button
            onClick={toggleLegend}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/90 backdrop-blur border border-slate-200 shadow-xs text-xs font-medium text-slate-600 hover:text-blue-600 hover:border-blue-300 cursor-pointer"
            title="悬停自动展开图例，点击可固定常显"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>图例</span>
          </button>
        )}
      </div>
    </div>
  );
};
