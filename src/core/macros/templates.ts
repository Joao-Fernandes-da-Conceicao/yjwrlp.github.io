import {
  allocId,
  CrossPlatformAlignment,
  CrossPlatformPair,
  EntityId,
  LineNodeEntity,
  LineTextColor,
  OpacityMode,
  OrientationDeg,
  PlatformEntity,
  RailLineProject,
  SoftRefId,
  StationEntity,
  TrackEdge,
  TrackEdgeKind,
  TrackNode,
  TrackStyle,
  UNBOUND_ID,
  createEmptySlot,
} from '../schema/types';
import {
  GridVec,
  RoutingBias,
  computeOctilinearGridPoints,
  computeParallelTrackWaypoints,
  getEdgeEffectiveColor,
  getOrientationVectors,
  getPlatformEffectiveCarCount,
  getPlatformEffectiveColor,
  getPlatformEffectiveTextColor,
  getPlatformLine,
  getSlotTrackNormalOffset,
  isPointStrictlyOnSegment,
  snapInt,
  syncAllPlatformPorts,
  vectorToOrientation,
} from '../geometry/grid';
import { syncTrackNodeKinds } from '../topology/analysis';

export type StationTemplateKind =
  | 'island'
  | 'separated_island'
  | 'double_side'
  | 'single_side'
  | 'spanish'
  | 'double_island_3track'
  | 'double_island_4track'
  | 'island_side_3track'
  | 'cross_platform';

export interface PlaceStationOptions {
  preset: StationTemplateKind;
  x: number;
  y: number;
  angle?: OrientationDeg;
  lineId?: SoftRefId;
  color?: string;
  textColor?: LineTextColor;
  carCount?: number;
  stationName?: string;
  /** Optional existing station ID to attach newly placed platforms into (instead of creating a new Station) */
  stationId?: SoftRefId;
  /** Whether to create a Station & LineNode wrapper (false = standalone unbound platforms with id 0) */
  createStation?: boolean;
  zLayer?: number;
  layerLabel?: string;
  opacityMode?: OpacityMode;
  /** Cross-platform second line options */
  lineBId?: SoftRefId;
  colorB?: string;
  textColorB?: LineTextColor;
  carCountB?: number;
  alignment?: CrossPlatformAlignment;
  isSeparated?: boolean;
  /** For Spanish solution: default Park-Front style (center board, outer alight_only) */
  spanishAlightOuter?: boolean;
}

export interface PlacedStationResult {
  stationId: SoftRefId;
  lineNodeIds: EntityId[];
  reusedLineNodeIds: EntityId[];
  platformIds: EntityId[];
  trackEdgeIds: EntityId[];
  crossPlatformPairId?: EntityId;
}

function createPlatformTrackPair(
  project: RailLineProject,
  lineId: SoftRefId,
  color: string,
  style: TrackStyle,
  elevation: number,
): { edge: TrackEdge; startNode: TrackNode; endNode: TrackNode } {
  const startId = allocId(project);
  const endId = allocId(project);
  const edgeId = allocId(project);

  const startNode: TrackNode = {
    id: startId,
    x: 0,
    y: 0,
    kind: 'port',
    attachedTrackEdge: { trackEdgeId: edgeId, end: 'start' },
  };
  const endNode: TrackNode = {
    id: endId,
    x: 0,
    y: 0,
    kind: 'port',
    attachedTrackEdge: { trackEdgeId: edgeId, end: 'end' },
  };
  const edge: TrackEdge = {
    id: edgeId,
    sourceNodeId: startId,
    targetNodeId: endId,
    lineId,
    color,
    edgeKind: 'platform',
    leftBinding: null,
    rightBinding: null,
    style,
    elevation,
    crossingMode: 'grade_separated',
  };

  project.trackNodes[startId] = startNode;
  project.trackNodes[endId] = endNode;
  project.trackEdges[edgeId] = edge;
  return { edge, startNode, endNode };
}

/**
 * Place a standard station template strictly on integer grid coordinates.
 */
export function placeStationTemplate(
  project: RailLineProject,
  opts: PlaceStationOptions,
): PlacedStationResult {
  const gx = snapInt(opts.x);
  const gy = snapInt(opts.y);
  const angle: OrientationDeg = opts.angle ?? 0;
  const { n } = getOrientationVectors(angle);

  const lineId = opts.lineId ?? UNBOUND_ID;
  const line = lineId !== UNBOUND_ID ? project.lines[lineId] : null;
  const color = line ? line.color : (opts.color ?? '#2563eb');
  const textColor: LineTextColor = line ? line.textColor : (opts.textColor ?? 'white');
  const carCount = line ? line.carCount : (opts.carCount ?? 6);
  const style: TrackStyle = line ? line.defaultStyle : 'solid';
  const zLayer = opts.zLayer ?? -2;
  const opacityMode: OpacityMode = opts.opacityMode ?? 'solid';
  const createStation = opts.createStation ?? true;

  let stationId: SoftRefId = UNBOUND_ID;
  if (
    opts.stationId &&
    opts.stationId !== UNBOUND_ID &&
    project.stations[opts.stationId]
  ) {
    stationId = opts.stationId;
  } else if (createStation) {
    stationId = allocId(project);
    const station: StationEntity = {
      id: stationId,
      name: opts.stationName ?? `车站 ${stationId}`,
      labelOffset: { x: 0, y: -4 },
      notes: [],
    };
    project.stations[stationId] = station;
  }

  const lineNodeIds: EntityId[] = [];
  const reusedLineNodeIds: EntityId[] = [];
  const platformIds: EntityId[] = [];
  const trackEdgeIds: EntityId[] = [];

  const makeLineNode = (lnLineId: SoftRefId): SoftRefId => {
    if (stationId === UNBOUND_ID && lnLineId === UNBOUND_ID) return UNBOUND_ID;

    // When attaching into an existing station with a concrete line (lnLineId > 0),
    // reuse an existing LineNode in that station already bound to `lnLineId` before creating a new one.
    // Never group or reuse on UNBOUND_ID (0).
    if (stationId !== UNBOUND_ID && lnLineId !== UNBOUND_ID) {
      const existingLn = Object.values(project.lineNodes).find(
        (ln) => ln.stationId === stationId && ln.lineId === lnLineId,
      );
      if (existingLn) {
        if (!lineNodeIds.includes(existingLn.id)) {
          lineNodeIds.push(existingLn.id);
        }
        if (!reusedLineNodeIds.includes(existingLn.id)) {
          reusedLineNodeIds.push(existingLn.id);
        }
        return existingLn.id;
      }
    }

    const id = allocId(project);
    const ln: LineNodeEntity = { id, stationId, lineId: lnLineId };
    project.lineNodes[id] = ln;
    lineNodeIds.push(id);
    return id;
  };

  if (opts.preset === 'island' || opts.preset === 'separated_island') {
    const lnId = makeLineNode(lineId);
    const pId = allocId(project);
    const tA = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const tB = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const platform: PlatformEntity = {
      id: pId,
      lineNodeId: lnId,
      x: gx,
      y: gy,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: opts.preset === 'separated_island' || Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: tA.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: tB.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
    };
    tA.edge.rightBinding = { platformId: pId, slot: 'slotA' };
    tB.edge.leftBinding = { platformId: pId, slot: 'slotB' };

    project.platforms[pId] = platform;
    platformIds.push(pId);
    trackEdgeIds.push(tA.edge.id, tB.edge.id);
  } else if (opts.preset === 'double_side') {
    const lnId = makeLineNode(lineId);
    const pTopId = allocId(project);
    const pBotId = allocId(project);
    const tA = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const tB = createPlatformTrackPair(project, lineId, color, style, zLayer);

    // Double-side integer cross-section: platforms at -2n, +2n; inner tracks at -1n, +1n (gap = 2)
    const pTop: PlatformEntity = {
      id: pTopId,
      lineNodeId: lnId,
      x: gx - 2 * n.x,
      y: gy - 2 * n.y,
      angle,
      color,
      carCount,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: createEmptySlot(),
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: tA.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
    };
    const pBot: PlatformEntity = {
      id: pBotId,
      lineNodeId: lnId,
      x: gx + 2 * n.x,
      y: gy + 2 * n.y,
      angle,
      color,
      carCount,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: tB.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
      slotB: createEmptySlot(),
    };
    tA.edge.leftBinding = { platformId: pTopId, slot: 'slotB' };
    tB.edge.rightBinding = { platformId: pBotId, slot: 'slotA' };

    project.platforms[pTopId] = pTop;
    project.platforms[pBotId] = pBot;
    platformIds.push(pTopId, pBotId);
    trackEdgeIds.push(tA.edge.id, tB.edge.id);
  } else if (opts.preset === 'single_side') {
    const lnId = makeLineNode(lineId);
    const pId = allocId(project);
    const t = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const platform: PlatformEntity = {
      id: pId,
      lineNodeId: lnId,
      x: gx,
      y: gy,
      angle,
      color,
      textColor,
      carCount,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: createEmptySlot(),
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t.edge.id,
        platformNo: '1',
        direction: 'forward',
        boardingMode: 'both',
      },
    };
    t.edge.leftBinding = { platformId: pId, slot: 'slotB' };
    project.platforms[pId] = platform;
    platformIds.push(pId);
    trackEdgeIds.push(t.edge.id);
  } else if (opts.preset === 'spanish') {
    const lnId = makeLineNode(lineId);
    const pTopId = allocId(project);
    const pMidId = allocId(project);
    const pBotId = allocId(project);
    const tA = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const tB = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const alightOuter = opts.spanishAlightOuter ?? true;

    // Integer cross-section: outer platforms at ±3n, tracks at ±2n, center island at 0
    const pMid: PlatformEntity = {
      id: pMidId,
      lineNodeId: lnId,
      x: gx,
      y: gy,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: tA.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: alightOuter ? 'board_only' : 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: tB.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: alightOuter ? 'board_only' : 'both',
      },
    };
    const pTop: PlatformEntity = {
      id: pTopId,
      lineNodeId: lnId,
      x: gx - 3 * n.x,
      y: gy - 3 * n.y,
      angle,
      color,
      carCount,
      opacityMode,
      zLayer,
      slotA: createEmptySlot(),
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: tA.edge.id,
        platformNo: alightOuter ? '' : '3',
        direction: 'backward',
        boardingMode: alightOuter ? 'alight_only' : 'both',
      },
    };
    const pBot: PlatformEntity = {
      id: pBotId,
      lineNodeId: lnId,
      x: gx + 3 * n.x,
      y: gy + 3 * n.y,
      angle,
      color,
      carCount,
      opacityMode,
      zLayer,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: tB.edge.id,
        platformNo: alightOuter ? '' : '4',
        direction: 'forward',
        boardingMode: alightOuter ? 'alight_only' : 'both',
      },
      slotB: createEmptySlot(),
    };

    // Dual-side bindings on each track => Spanish solution!
    tA.edge.leftBinding = { platformId: pTopId, slot: 'slotB' };
    tA.edge.rightBinding = { platformId: pMidId, slot: 'slotA' };
    tB.edge.leftBinding = { platformId: pMidId, slot: 'slotB' };
    tB.edge.rightBinding = { platformId: pBotId, slot: 'slotA' };

    project.platforms[pTopId] = pTop;
    project.platforms[pMidId] = pMid;
    project.platforms[pBotId] = pBot;
    platformIds.push(pTopId, pMidId, pBotId);
    trackEdgeIds.push(tA.edge.id, tB.edge.id);
  } else if (opts.preset === 'double_island_3track') {
    // Double-Island 3-Track (e.g. Shenzhen Line 10 凉帽山 / Guangzhou 体育西路):
    // Track1 (-4n) — IslandA (-2n) — Shared Track2 (0) — IslandB (+2n) — Track3 (+4n)
    const lnId = makeLineNode(lineId);
    const pAId = allocId(project);
    const pBId = allocId(project);
    const t1 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t2 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t3 = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const pA: PlatformEntity = {
      id: pAId,
      lineNodeId: lnId,
      x: gx - 2 * n.x,
      y: gy - 2 * n.y,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t1.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t2.edge.id,
        platformNo: '3',
        direction: 'both',
        boardingMode: 'both',
      },
    };
    const pB: PlatformEntity = {
      id: pBId,
      lineNodeId: lnId,
      x: gx + 2 * n.x,
      y: gy + 2 * n.y,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t2.edge.id,
        platformNo: '4',
        direction: 'both',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t3.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
    };

    t1.edge.rightBinding = { platformId: pAId, slot: 'slotA' };
    // Center track is dual-bound to both islands (same atomic primitive as Spanish!)
    t2.edge.leftBinding = { platformId: pAId, slot: 'slotB' };
    t2.edge.rightBinding = { platformId: pBId, slot: 'slotA' };
    t3.edge.leftBinding = { platformId: pBId, slot: 'slotB' };

    project.platforms[pAId] = pA;
    project.platforms[pBId] = pB;
    platformIds.push(pAId, pBId);
    trackEdgeIds.push(t1.edge.id, t2.edge.id, t3.edge.id);
  } else if (opts.preset === 'double_island_4track') {
    // Double-Island 4-Track (express/local overtaking or branch junction):
    // Track1 (-5n) — IslandA (-3n) — Track2 (-1n) | Track3 (+1n) — IslandB (+3n) — Track4 (+5n)
    const lnId = makeLineNode(lineId);
    const pAId = allocId(project);
    const pBId = allocId(project);
    const t1 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t2 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t3 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t4 = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const pA: PlatformEntity = {
      id: pAId,
      lineNodeId: lnId,
      x: gx - 3 * n.x,
      y: gy - 3 * n.y,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t1.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t2.edge.id,
        platformNo: '3',
        direction: 'backward',
        boardingMode: 'both',
      },
    };
    const pB: PlatformEntity = {
      id: pBId,
      lineNodeId: lnId,
      x: gx + 3 * n.x,
      y: gy + 3 * n.y,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t3.edge.id,
        platformNo: '4',
        direction: 'forward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t4.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
    };

    t1.edge.rightBinding = { platformId: pAId, slot: 'slotA' };
    t2.edge.leftBinding = { platformId: pAId, slot: 'slotB' };
    t3.edge.rightBinding = { platformId: pBId, slot: 'slotA' };
    t4.edge.leftBinding = { platformId: pBId, slot: 'slotB' };

    project.platforms[pAId] = pA;
    project.platforms[pBId] = pB;
    platformIds.push(pAId, pBId);
    trackEdgeIds.push(t1.edge.id, t2.edge.id, t3.edge.id, t4.edge.id);
  } else if (opts.preset === 'island_side_3track') {
    // Island + Side Mixed 3-Track:
    // Track1 (-3n) — Island (-1n) — Track2 (+1n) | Track3 (+3n) — Side (+4n)
    const lnId = makeLineNode(lineId);
    const pIslandId = allocId(project);
    const pSideId = allocId(project);
    const t1 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t2 = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const t3 = createPlatformTrackPair(project, lineId, color, style, zLayer);

    const pIsland: PlatformEntity = {
      id: pIslandId,
      lineNodeId: lnId,
      x: gx - n.x,
      y: gy - n.y,
      angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(opts.isSeparated),
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t1.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: t2.edge.id,
        platformNo: '3',
        direction: 'both',
        boardingMode: 'both',
      },
    };
    const pSide: PlatformEntity = {
      id: pSideId,
      lineNodeId: lnId,
      x: gx + 4 * n.x,
      y: gy + 4 * n.y,
      angle,
      color,
      textColor,
      carCount,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: t3.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
      slotB: createEmptySlot(),
    };

    t1.edge.rightBinding = { platformId: pIslandId, slot: 'slotA' };
    t2.edge.leftBinding = { platformId: pIslandId, slot: 'slotB' };
    t3.edge.rightBinding = { platformId: pSideId, slot: 'slotA' };

    project.platforms[pIslandId] = pIsland;
    project.platforms[pSideId] = pSide;
    platformIds.push(pIslandId, pSideId);
    trackEdgeIds.push(t1.edge.id, t2.edge.id, t3.edge.id);
  } else if (opts.preset === 'cross_platform') {
    const lineBId = opts.lineBId ?? UNBOUND_ID;
    const lineB = lineBId !== UNBOUND_ID ? project.lines[lineBId] : null;
    const colorB = lineB ? lineB.color : (opts.colorB ?? '#ea580c');
    const textColorB: LineTextColor = lineB ? lineB.textColor : (opts.textColorB ?? 'white');
    const carCountB = lineB ? lineB.carCount : (opts.carCountB ?? 7);
    const styleB: TrackStyle = lineB ? lineB.defaultStyle : 'solid';

    const lnAId = makeLineNode(lineId);
    const lnBId = makeLineNode(lineBId);

    const pAId = allocId(project);
    const pBId = allocId(project);
    const pairId = allocId(project);

    const tA = createPlatformTrackPair(project, lineId, color, style, zLayer);
    const tB = createPlatformTrackPair(project, lineBId, colorB, styleB, zLayer);

    // Integer cross-section: halves at -1n and +1n (touching at 0), outer tracks at -2n and +2n!
    const pA: PlatformEntity = {
      id: pAId,
      lineNodeId: lnAId,
      x: gx - n.x,
      y: gy - n.y,
      angle,
      color,
      textColor,
      carCount,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: tA.edge.id,
        platformNo: '1',
        direction: 'backward',
        boardingMode: 'both',
      },
      slotB: {
        ...createEmptySlot(),
        bondedToPlatformId: pBId,
      },
    };
    const pB: PlatformEntity = {
      id: pBId,
      lineNodeId: lnBId,
      x: gx + n.x,
      y: gy + n.y,
      angle,
      color: colorB,
      textColor: textColorB,
      carCount: carCountB,
      opacityMode,
      zLayer,
      layerLabel: opts.layerLabel,
      slotA: {
        ...createEmptySlot(),
        bondedToPlatformId: pAId,
      },
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: tB.edge.id,
        platformNo: '2',
        direction: 'forward',
        boardingMode: 'both',
      },
    };

    tA.edge.rightBinding = { platformId: pAId, slot: 'slotA' };
    tB.edge.leftBinding = { platformId: pBId, slot: 'slotB' };

    const pair: CrossPlatformPair = {
      id: pairId,
      platformAId: pAId,
      platformBId: pBId,
      alignment: opts.alignment ?? 'center',
      isSeparated: Boolean(opts.isSeparated),
      seamStyle: 'line',
    };

    project.platforms[pAId] = pA;
    project.platforms[pBId] = pB;
    project.crossPlatformPairs[pairId] = pair;
    platformIds.push(pAId, pBId);
    trackEdgeIds.push(tA.edge.id, tB.edge.id);

    syncAllPlatformPorts(project);
    syncTrackNodeKinds(project);
    return {
      stationId,
      lineNodeIds,
      reusedLineNodeIds,
      platformIds,
      trackEdgeIds,
      crossPlatformPairId: pairId,
    };
  }

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
  return {
    stationId,
    lineNodeIds,
    reusedLineNodeIds,
    platformIds,
    trackEdgeIds,
  };
}

/**
 * Atomic incremental platform builder:
 * Given an existing platform and one of its bound track slots (slotA = -n, slotB = +n),
 * attach a new Side or Island platform on the FREE outer side of that track (sharing that track!).
 * - Island + append 'side' on both slots => Spanish solution (3 platforms, 2 tracks)
 * - Island + append 'island' on one slot => Double-Island 3-Track (凉帽山)
 * - Repeat => Triple-Island 4-Track, etc.
 * - Single-Side + append 'side' => Single-Track Dual-Side (2 platforms, 1 track)
 */
export function appendAdjacentPlatform(
  project: RailLineProject,
  basePlatformId: EntityId,
  side: 'slotA' | 'slotB',
  newKind: 'side' | 'island',
): EntityId | null {
  const base = project.platforms[basePlatformId];
  if (!base) return null;

  const sharedEdgeId = base[side].trackEdgeId;
  if (sharedEdgeId === UNBOUND_ID) return null;
  const sharedEdge = project.trackEdges[sharedEdgeId];
  if (!sharedEdge || sharedEdge.edgeKind !== 'platform') return null;

  // dir = -1 when extending from slotA (negative normal), +1 when extending from slotB (positive normal)
  const dir = side === 'slotA' ? -1 : 1;
  const freeBindingKey = dir === -1 ? 'leftBinding' : 'rightBinding';
  if (sharedEdge[freeBindingKey]) {
    // That outer side of the shared track already has a platform bound
    return null;
  }

  const { n } = getOrientationVectors(base.angle);
  const baseNormalOff = getSlotTrackNormalOffset(project, base, side);
  const trackX = base.x + baseNormalOff * n.x;
  const trackY = base.y + baseNormalOff * n.y;

  const color = getPlatformEffectiveColor(project, base);
  const textColor = getPlatformEffectiveTextColor(project, base);
  const carCount = getPlatformEffectiveCarCount(project, base);
  const ln = base.lineNodeId !== UNBOUND_ID ? project.lineNodes[base.lineNodeId] : null;
  const lineId = ln ? ln.lineId : sharedEdge.lineId;

  const newId = allocId(project);
  const facingSlot: 'slotA' | 'slotB' = side === 'slotA' ? 'slotB' : 'slotA';
  const outerSlot: 'slotA' | 'slotB' = side;

  if (newKind === 'side') {
    const newX = snapInt(trackX + dir * 1 * n.x);
    const newY = snapInt(trackY + dir * 1 * n.y);
    const newPlat: PlatformEntity = {
      id: newId,
      lineNodeId: base.lineNodeId,
      x: newX,
      y: newY,
      angle: base.angle,
      color,
      textColor,
      carCount,
      opacityMode: base.opacityMode,
      zLayer: base.zLayer,
      slotA: createEmptySlot(),
      slotB: createEmptySlot(),
    };
    newPlat[facingSlot] = {
      ...createEmptySlot(),
      trackEdgeId: sharedEdge.id,
      platformNo: '',
      direction: base[side].direction ?? 'forward',
      boardingMode: 'alight_only',
    };

    sharedEdge[freeBindingKey] = { platformId: newId, slot: facingSlot };
    project.platforms[newId] = newPlat;
  } else {
    // New island platform centered 2 grids beyond the shared track + fresh outer track 2 grids beyond that
    const newX = snapInt(trackX + dir * 2 * n.x);
    const newY = snapInt(trackY + dir * 2 * n.y);
    const outerTrack = createPlatformTrackPair(
      project,
      lineId,
      color,
      sharedEdge.style,
      base.zLayer,
    );

    const newPlat: PlatformEntity = {
      id: newId,
      lineNodeId: base.lineNodeId,
      x: newX,
      y: newY,
      angle: base.angle,
      color,
      textColor,
      carCount,
      isSeparated: Boolean(base.isSeparated),
      opacityMode: base.opacityMode,
      zLayer: base.zLayer,
      slotA: createEmptySlot(),
      slotB: createEmptySlot(),
    };
    newPlat[facingSlot] = {
      ...createEmptySlot(),
      trackEdgeId: sharedEdge.id,
      platformNo: '3',
      direction: 'both',
      boardingMode: 'both',
    };
    newPlat[outerSlot] = {
      ...createEmptySlot(),
      trackEdgeId: outerTrack.edge.id,
      platformNo: '4',
      direction: dir === -1 ? 'backward' : 'forward',
      boardingMode: 'both',
    };

    sharedEdge[freeBindingKey] = { platformId: newId, slot: facingSlot };
    // Outer track's inner face binds to newPlat[outerSlot]
    const outerTrackInnerKey = dir === -1 ? 'rightBinding' : 'leftBinding';
    outerTrack.edge[outerTrackInnerKey] = { platformId: newId, slot: outerSlot };
    project.platforms[newId] = newPlat;
  }

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
  return newId;
}

/**
 * Upgrade an existing Island platform into a Spanish-solution 3-platform 2-track station in-place!
 */
export function upgradeIslandToSpanish(
  project: RailLineProject,
  islandPlatformId: EntityId,
): EntityId[] {
  const island = project.platforms[islandPlatformId];
  if (!island) return [];
  if (
    island.slotA.trackEdgeId === UNBOUND_ID ||
    island.slotB.trackEdgeId === UNBOUND_ID
  ) {
    return [];
  }

  const edgeA = project.trackEdges[island.slotA.trackEdgeId];
  const edgeB = project.trackEdges[island.slotB.trackEdgeId];
  if (!edgeA || !edgeB) return [];

  const { n } = getOrientationVectors(island.angle);
  const color = getPlatformEffectiveColor(project, island);
  const carCount = getPlatformEffectiveCarCount(project, island);
  const createdIds: EntityId[] = [];

  if (!edgeA.leftBinding) {
    const pTopId = allocId(project);
    project.platforms[pTopId] = {
      id: pTopId,
      lineNodeId: island.lineNodeId,
      x: island.x - 3 * n.x,
      y: island.y - 3 * n.y,
      angle: island.angle,
      color,
      carCount,
      opacityMode: island.opacityMode,
      zLayer: island.zLayer,
      slotA: createEmptySlot(),
      slotB: {
        ...createEmptySlot(),
        trackEdgeId: edgeA.id,
        platformNo: '',
        direction: island.slotA.direction ?? 'backward',
        boardingMode: 'alight_only',
      },
    };
    edgeA.leftBinding = { platformId: pTopId, slot: 'slotB' };
    createdIds.push(pTopId);
  }

  if (!edgeB.rightBinding) {
    const pBotId = allocId(project);
    project.platforms[pBotId] = {
      id: pBotId,
      lineNodeId: island.lineNodeId,
      x: island.x + 3 * n.x,
      y: island.y + 3 * n.y,
      angle: island.angle,
      color,
      carCount,
      opacityMode: island.opacityMode,
      zLayer: island.zLayer,
      slotA: {
        ...createEmptySlot(),
        trackEdgeId: edgeB.id,
        platformNo: '',
        direction: island.slotB.direction ?? 'forward',
        boardingMode: 'alight_only',
      },
      slotB: createEmptySlot(),
    };
    edgeB.rightBinding = { platformId: pBotId, slot: 'slotA' };
    createdIds.push(pBotId);
  }

  syncAllPlatformPorts(project);
  return createdIds;
}

/** Find an existing TrackNode at exact integer grid coordinates (x, y) */
export function findTrackNodeAtGrid(
  project: RailLineProject,
  gx: number,
  gy: number,
): TrackNode | null {
  const ix = snapInt(gx);
  const iy = snapInt(gy);
  for (const node of Object.values(project.trackNodes)) {
    if (node.x === ix && node.y === iy) return node;
  }
  return null;
}

/** Find a non-platform TrackEdge whose interior contains integer grid point (gx, gy) */
export function findSplittableEdgeAtGrid(
  project: RailLineProject,
  gx: number,
  gy: number,
): TrackEdge | null {
  const p: GridVec = { x: snapInt(gx), y: snapInt(gy) };
  for (const edge of Object.values(project.trackEdges)) {
    if (edge.edgeKind === 'platform') continue;
    const s = project.trackNodes[edge.sourceNodeId];
    const t = project.trackNodes[edge.targetNodeId];
    if (!s || !t) continue;
    if (isPointStrictlyOnSegment(p, s, t)) return edge;
  }
  return null;
}

/** Split a TrackEdge at an integer grid point by inserting a VirtualNode, Portal, or Direction Arrow node */
export function splitTrackEdgeAtGrid(
  project: RailLineProject,
  edgeId: EntityId,
  gx: number,
  gy: number,
  kind: 'virtual' | 'portal' | 'arrow' = 'virtual',
): TrackNode | null {
  const edge = project.trackEdges[edgeId];
  if (!edge || edge.edgeKind === 'platform') return null;

  const s = project.trackNodes[edge.sourceNodeId];
  const t = project.trackNodes[edge.targetNodeId];
  if (!s || !t) return null;

  const ix = snapInt(gx);
  const iy = snapInt(gy);

  const midId = allocId(project);
  const midNode: TrackNode = {
    id: midId,
    x: ix,
    y: iy,
    kind,
  };

  if (kind === 'portal') {
    midNode.portal = {
      aboveGroundAngle: vectorToOrientation(t.x - s.x, t.y - s.y),
      span: 'single',
    };
  } else if (kind === 'arrow') {
    midNode.arrowAngle = vectorToOrientation(t.x - s.x, t.y - s.y);
  }

  const newEdgeId = allocId(project);
  const secondEdge: TrackEdge = {
    ...edge,
    id: newEdgeId,
    sourceNodeId: midId,
    targetNodeId: edge.targetNodeId,
    leftBinding: null,
    rightBinding: null,
  };

  edge.targetNodeId = midId;
  project.trackNodes[midId] = midNode;
  project.trackEdges[newEdgeId] = secondEdge;

  syncTrackNodeKinds(project);
  return midNode;
}

/** Ensure a TrackNode exists at integer (gx, gy), splitting any edge passing through it */
export function ensureTrackNodeAtGrid(
  project: RailLineProject,
  gx: number,
  gy: number,
): TrackNode {
  const existing = findTrackNodeAtGrid(project, gx, gy);
  if (existing) return existing;

  const splittable = findSplittableEdgeAtGrid(project, gx, gy);
  if (splittable) {
    const splitNode = splitTrackEdgeAtGrid(project, splittable.id, gx, gy, 'virtual');
    if (splitNode) return splitNode;
  }

  const id = allocId(project);
  const node: TrackNode = {
    id,
    x: snapInt(gx),
    y: snapInt(gy),
    kind: 'endpoint',
  };
  project.trackNodes[id] = node;
  return node;
}

export interface ConnectTrackOptions {
  lineId?: SoftRefId;
  color?: string;
  style?: TrackStyle;
  elevation?: number;
  edgeKind?: TrackEdgeKind;
  bias?: RoutingBias;
  crossingMode?: 'grade_separated' | 'at_grade';
}

/**
 * Connect an ordered sequence of integer grid waypoints with TrackEdges,
 * landing real integer VirtualNodes at interior vertices.
 */
function connectWaypointChain(
  project: RailLineProject,
  waypoints: GridVec[],
  opts: ConnectTrackOptions = {},
): EntityId[] {
  if (waypoints.length < 2) return [];

  const lineId = opts.lineId ?? UNBOUND_ID;
  const line = lineId !== UNBOUND_ID ? project.lines[lineId] : null;
  const color = line ? line.color : (opts.color ?? '#2563eb');
  const style = opts.style ?? (line ? line.defaultStyle : 'solid');
  const elevation = opts.elevation ?? -2;
  const edgeKind = opts.edgeKind ?? 'mainline';
  const crossingMode = opts.crossingMode ?? 'grade_separated';

  const nodeIds: EntityId[] = waypoints.map((pt) =>
    ensureTrackNodeAtGrid(project, pt.x, pt.y).id,
  );

  const createdEdgeIds: EntityId[] = [];
  for (let i = 0; i < nodeIds.length - 1; i++) {
    const a = nodeIds[i];
    const b = nodeIds[i + 1];
    if (a === b) continue;

    // Avoid exact duplicate parallel edge between identical pair of nodes
    const dup = Object.values(project.trackEdges).find(
      (e) =>
        (e.sourceNodeId === a && e.targetNodeId === b) ||
        (e.sourceNodeId === b && e.targetNodeId === a),
    );
    if (dup) continue;

    const eid = allocId(project);
    project.trackEdges[eid] = {
      id: eid,
      sourceNodeId: a,
      targetNodeId: b,
      lineId,
      color,
      edgeKind,
      style,
      elevation,
      crossingMode,
    };
    createdEdgeIds.push(eid);
  }

  syncTrackNodeKinds(project);
  return createdEdgeIds;
}

/**
 * Connect two integer grid points with an octilinear (45°/135°) or orthogonal (90°)
 * chain of TrackEdges, landing real integer VirtualNodes at bends.
 */
export function connectGridPointsOctilinear(
  project: RailLineProject,
  start: GridVec,
  end: GridVec,
  opts: ConnectTrackOptions = {},
): EntityId[] {
  const waypoints = computeOctilinearGridPoints(start, end, opts.bias ?? 'near_source');
  return connectWaypointChain(project, waypoints, opts);
}

/**
 * Parallel double-track brush helper: draws two concentric parallel tracks (±1 grid)
 * around the dragged path from start to end, supporting both 45°/135° and 90° corners.
 */
export function connectDoubleTrackParallel(
  project: RailLineProject,
  start: GridVec,
  end: GridVec,
  opts: ConnectTrackOptions = {},
): EntityId[] {
  const chains = computeParallelTrackWaypoints(
    start,
    end,
    opts.bias ?? 'near_source',
  );
  const created: EntityId[] = [];
  for (const chain of chains) {
    created.push(...connectWaypointChain(project, chain, opts));
  }
  return created;
}

/**
 * Insert a single crossover or scissors crossover between two parallel horizontal/vertical tracks
 * around integer anchor (gx, gy).
 */
export function insertCrossoverAtGrid(
  project: RailLineProject,
  gx: number,
  gy: number,
  mode: 'single_slash' | 'single_backslash' | 'scissors',
  fallbackColor = '#2563eb',
  fallbackLineId: SoftRefId = UNBOUND_ID,
): EntityId[] {
  const ix = snapInt(gx);
  const iy = snapInt(gy);

  // Detect nearest parallel horizontal track pair around (ix, iy) (gap 2 or 4)
  let topY: number | null = null;
  let botY: number | null = null;
  let sampleEdge: TrackEdge | null = null;

  for (const gap of [2, 4]) {
    const candidates: Array<[number, number]> = [
      [iy - Math.floor(gap / 2), iy + Math.ceil(gap / 2)],
      [iy, iy + gap],
      [iy - gap, iy],
    ];
    for (const [y1, y2] of candidates) {
      const e1 =
        findSplittableEdgeAtGrid(project, ix, y1) ??
        findSplittableEdgeAtGrid(project, ix + gap, y1);
      const e2 =
        findSplittableEdgeAtGrid(project, ix, y2) ??
        findSplittableEdgeAtGrid(project, ix + gap, y2);
      if (e1 && e2) {
        topY = y1;
        botY = y2;
        sampleEdge = e1;
        break;
      }
    }
    if (topY !== null) break;
  }

  // Fallback: place standalone horizontal crossover around (ix, iy) with gap 2
  const y1 = topY ?? iy - 1;
  const y2 = botY ?? iy + 1;
  const span = Math.abs(y2 - y1);
  const xLeft = ix - Math.floor(span / 2);
  const xRight = xLeft + span;

  const lineId = sampleEdge ? sampleEdge.lineId : fallbackLineId;
  const color = sampleEdge
    ? getEdgeEffectiveColor(project, sampleEdge)
    : fallbackColor;
  const elevation = sampleEdge ? sampleEdge.elevation : -2;
  const style = sampleEdge ? sampleEdge.style : 'solid';

  const created: EntityId[] = [];
  const common: ConnectTrackOptions = {
    lineId,
    color,
    style,
    elevation,
    edgeKind: 'crossover',
    bias: 'direct',
    crossingMode: mode === 'scissors' ? 'at_grade' : 'grade_separated',
  };

  if (mode === 'single_backslash' || mode === 'scissors') {
    created.push(
      ...connectGridPointsOctilinear(
        project,
        { x: xLeft, y: y1 },
        { x: xRight, y: y2 },
        common,
      ),
    );
  }
  if (mode === 'single_slash' || mode === 'scissors') {
    created.push(
      ...connectGridPointsOctilinear(
        project,
        { x: xLeft, y: y2 },
        { x: xRight, y: y1 },
        common,
      ),
    );
  }

  return created;
}

/**
 * Insert a siding / turnback track branching off an edge (or free grid point) capped with a buffer stop.
 */
export function insertSidingAtGrid(
  project: RailLineProject,
  gx: number,
  gy: number,
  side: -1 | 1 = 1,
  lengthGrids = 4,
  fallbackColor = '#2563eb',
  fallbackLineId: SoftRefId = UNBOUND_ID,
): EntityId[] {
  const ix = snapInt(gx);
  const iy = snapInt(gy);

  const edge = findSplittableEdgeAtGrid(project, ix, iy);
  const lineId = edge ? edge.lineId : fallbackLineId;
  const color = edge ? getEdgeEffectiveColor(project, edge) : fallbackColor;
  const elevation = edge ? edge.elevation : -2;
  const style = edge ? edge.style : 'solid';

  // Branch at 45° by 2 grids then straight for lengthGrids
  const branchPt: GridVec = { x: ix + 2, y: iy + side * 2 };
  const bufferPt: GridVec = { x: ix + 2 + lengthGrids, y: iy + side * 2 };

  const e1 = connectGridPointsOctilinear(
    project,
    { x: ix, y: iy },
    branchPt,
    { lineId, color, style, elevation, edgeKind: 'siding', bias: 'direct' },
  );
  const e2 = connectGridPointsOctilinear(
    project,
    branchPt,
    bufferPt,
    { lineId, color, style, elevation, edgeKind: 'siding', bias: 'direct' },
  );

  const bufNode = findTrackNodeAtGrid(project, bufferPt.x, bufferPt.y);
  if (bufNode) {
    bufNode.kind = 'buffer';
  }
  return [...e1, ...e2];
}

/** Merge & remove a degree-2 virtual/portal/arrow node, reconnecting its two incident edges */
export function mergeVirtualNode(
  project: RailLineProject,
  nodeId: EntityId,
): boolean {
  const node = project.trackNodes[nodeId];
  if (
    !node ||
    (node.kind !== 'virtual' && node.kind !== 'portal' && node.kind !== 'arrow')
  ) {
    return false;
  }

  const incident = Object.values(project.trackEdges).filter(
    (e) => e.sourceNodeId === nodeId || e.targetNodeId === nodeId,
  );
  if (incident.length !== 2) return false;
  if (incident[0].edgeKind === 'platform' || incident[1].edgeKind === 'platform') {
    return false;
  }

  const [e1, e2] = incident;
  const n1 = e1.sourceNodeId === nodeId ? e1.targetNodeId : e1.sourceNodeId;
  const n2 = e2.sourceNodeId === nodeId ? e2.targetNodeId : e2.sourceNodeId;
  if (n1 === n2) return false;

  e1.sourceNodeId = n1;
  e1.targetNodeId = n2;
  delete project.trackEdges[e2.id];
  delete project.trackNodes[nodeId];

  syncTrackNodeKinds(project);
  return true;
}

/**
 * Translate a set of platforms (and any attached non-port endpoints if moving whole selection)
 * by integer grid delta (dx, dy), keeping all CrossPlatformPairs and platform ports synced.
 */
export function movePlatformsByGridDelta(
  project: RailLineProject,
  platformIds: EntityId[],
  dx: number,
  dy: number,
): void {
  const idx = snapInt(dx);
  const idy = snapInt(dy);
  if (idx === 0 && idy === 0) return;

  const expanded = new Set<EntityId>(platformIds);
  // Keep bonded CrossPlatformPair halves moving together
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (expanded.has(pair.platformAId) || expanded.has(pair.platformBId)) {
      expanded.add(pair.platformAId);
      expanded.add(pair.platformBId);
    }
  }

  for (const pid of expanded) {
    const p = project.platforms[pid];
    if (!p) continue;
    p.x = snapInt(p.x + idx);
    p.y = snapInt(p.y + idy);
  }

  syncAllPlatformPorts(project);
}

/** Rotate a platform (or its whole LineNode / CrossPlatformPair) around its center in 45° steps */
export function rotatePlatform(
  project: RailLineProject,
  platformId: EntityId,
  newAngle: OrientationDeg,
): void {
  const p = project.platforms[platformId];
  if (!p) return;
  p.angle = newAngle;

  // If part of CrossPlatformPair, re-position partner symmetrically around midpoint
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (pair.platformAId === platformId || pair.platformBId === platformId) {
      const pA = project.platforms[pair.platformAId];
      const pB = project.platforms[pair.platformBId];
      if (pA && pB) {
        const cx = snapInt((pA.x + pB.x) / 2);
        const cy = snapInt((pA.y + pB.y) / 2);
        const { n } = getOrientationVectors(newAngle);
        pA.angle = newAngle;
        pB.angle = newAngle;
        pA.x = cx - n.x;
        pA.y = cy - n.y;
        pB.x = cx + n.x;
        pB.y = cy + n.y;
      }
    }
  }

  syncAllPlatformPorts(project);
}

/**
 * Targeted recursive upward pruning (NO global scan):
 * 1) For each affected non-zero LineNode, if 0 platforms bind to it, delete the LineNode
 *    and enqueue its former stationId.
 * 2) For each affected non-zero Station (including stations enqueued in step 1), if 0 LineNodes
 *    bind to it, delete the Station.
 */
export function pruneEmptyHierarchy(
  project: RailLineProject,
  candidateLineNodeIds: Iterable<SoftRefId> = [],
  candidateStationIds: Iterable<SoftRefId> = [],
): { deletedLineNodeIds: EntityId[]; deletedStationIds: EntityId[] } {
  const deletedLineNodeIds: EntityId[] = [];
  const deletedStationIds: EntityId[] = [];
  const stationsToCheck = new Set<EntityId>();

  for (const stId of candidateStationIds) {
    if (stId !== UNBOUND_ID && project.stations[stId]) {
      stationsToCheck.add(stId);
    }
  }

  const checkedLNs = new Set<EntityId>();
  for (const lnId of candidateLineNodeIds) {
    if (lnId === UNBOUND_ID || checkedLNs.has(lnId)) continue;
    checkedLNs.add(lnId);
    const ln = project.lineNodes[lnId];
    if (!ln) continue;

    const hasPlatform = Object.values(project.platforms).some(
      (p) => p.lineNodeId === lnId,
    );
    if (!hasPlatform) {
      if (ln.stationId !== UNBOUND_ID) {
        stationsToCheck.add(ln.stationId);
      }
      delete project.lineNodes[lnId];
      deletedLineNodeIds.push(lnId);
    }
  }

  for (const stId of stationsToCheck) {
    if (!project.stations[stId]) continue;
    const hasLineNode = Object.values(project.lineNodes).some(
      (ln) => ln.stationId === stId,
    );
    if (!hasLineNode) {
      delete project.stations[stId];
      deletedStationIds.push(stId);
    }
  }

  return { deletedLineNodeIds, deletedStationIds };
}

/** Delete a platform cleanly without corrupting shared Spanish tracks or other entities */
export function deletePlatform(
  project: RailLineProject,
  platformId: EntityId,
): void {
  const p = project.platforms[platformId];
  if (!p) return;
  const origLineNodeId = p.lineNodeId;

  // Unbind any CrossPlatformPair referencing this platform
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (pair.platformAId === platformId || pair.platformBId === platformId) {
      const otherId =
        pair.platformAId === platformId ? pair.platformBId : pair.platformAId;
      const other = project.platforms[otherId];
      if (other) {
        if (other.slotA.bondedToPlatformId === platformId) {
          other.slotA.bondedToPlatformId = UNBOUND_ID;
        }
        if (other.slotB.bondedToPlatformId === platformId) {
          other.slotB.bondedToPlatformId = UNBOUND_ID;
        }
      }
      delete project.crossPlatformPairs[pair.id];
    }
  }

  // Unbind from platform tracks; delete a platform track only if no other platform binds it (Spanish-safe!)
  for (const edgeId of [p.slotA.trackEdgeId, p.slotB.trackEdgeId]) {
    if (edgeId === UNBOUND_ID) continue;
    const edge = project.trackEdges[edgeId];
    if (!edge) continue;
    if (edge.leftBinding?.platformId === platformId) edge.leftBinding = null;
    if (edge.rightBinding?.platformId === platformId) edge.rightBinding = null;

    if (!edge.leftBinding && !edge.rightBinding) {
      deleteTrackEdge(project, edge.id);
    }
  }

  delete project.platforms[platformId];
  // Recursively prune vacated LineNode -> Station if now empty
  pruneEmptyHierarchy(project, [origLineNodeId], []);
  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
}

export function deleteTrackEdge(
  project: RailLineProject,
  edgeId: EntityId,
): void {
  const edge = project.trackEdges[edgeId];
  if (!edge) return;

  // Unbind from any platforms referencing this edge
  for (const p of Object.values(project.platforms)) {
    if (p.slotA.trackEdgeId === edgeId) p.slotA.trackEdgeId = UNBOUND_ID;
    if (p.slotB.trackEdgeId === edgeId) p.slotB.trackEdgeId = UNBOUND_ID;
  }

  const sId = edge.sourceNodeId;
  const tId = edge.targetNodeId;
  delete project.trackEdges[edgeId];

  // Clean up orphaned nodes with 0 incident edges
  for (const nid of [sId, tId]) {
    const stillUsed = Object.values(project.trackEdges).some(
      (e) => e.sourceNodeId === nid || e.targetNodeId === nid,
    );
    if (!stillUsed) {
      delete project.trackNodes[nid];
    }
  }

  syncTrackNodeKinds(project);
}

/**
 * Delete a LineNode:
 * - Default (cascadePlatforms = false): softly unbinds all member platforms back to UNBOUND_ID (0)
 *   while preserving their current effective color, textColor, and carCount so visuals do not jump.
 * - Cascade (cascadePlatforms = true): deletes all member platforms (Spanish-track-safe) along with the LineNode.
 */
export function deleteLineNode(
  project: RailLineProject,
  lineNodeId: EntityId,
  cascadePlatforms = false,
): void {
  const ln = project.lineNodes[lineNodeId];
  if (!ln) return;
  const origStationId = ln.stationId;

  const members = Object.values(project.platforms).filter(
    (p) => p.lineNodeId === lineNodeId,
  );

  if (cascadePlatforms) {
    for (const p of members) {
      deletePlatform(project, p.id);
    }
  } else {
    for (const p of members) {
      p.color = getPlatformEffectiveColor(project, p);
      p.textColor = getPlatformEffectiveTextColor(project, p);
      p.carCount = getPlatformEffectiveCarCount(project, p);
      p.lineNodeId = UNBOUND_ID;
    }
  }

  delete project.lineNodes[lineNodeId];
  // Check whether the former parent Station now has 0 LineNodes left
  pruneEmptyHierarchy(project, [], [origStationId]);
  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
}

/** Delete a Line cleanly (soft-unbinding all referencing LineNodes & TrackEdges back to 0) */
export function deleteLine(project: RailLineProject, lineId: EntityId): void {
  const line = project.lines[lineId];
  if (!line) return;

  for (const ln of Object.values(project.lineNodes)) {
    if (ln.lineId === lineId) ln.lineId = UNBOUND_ID;
  }
  for (const edge of Object.values(project.trackEdges)) {
    if (edge.lineId === lineId) {
      edge.lineId = UNBOUND_ID;
      edge.color = line.color;
    }
  }
  for (const ann of Object.values(project.annotations)) {
    if (ann.lineId === lineId) {
      ann.lineId = UNBOUND_ID;
      ann.color = line.color;
    }
  }
  for (const p of Object.values(project.platforms)) {
    const pLine = getPlatformLine(project, p);
    if (!pLine && p.lineNodeId !== UNBOUND_ID) {
      // Preserve last visual color/carCount on platform when line is deleted
      p.color = p.color || line.color;
    }
  }

  delete project.lines[lineId];
}

/** Group selected platforms into a new Station + LineNode(s) */
export function groupPlatformsIntoStation(
  project: RailLineProject,
  platformIds: EntityId[],
  stationName?: string,
): EntityId | null {
  const validPlatforms = platformIds
    .map((id) => project.platforms[id])
    .filter((p): p is PlatformEntity => Boolean(p));
  if (validPlatforms.length === 0) return null;

  const stationId = allocId(project);
  project.stations[stationId] = {
    id: stationId,
    name: stationName ?? `车站 ${stationId}`,
    labelOffset: { x: 0, y: -4 },
    notes: [],
  };

  const affectedStations = new Set<SoftRefId>([stationId]);

  for (const p of validPlatforms) {
    if (p.lineNodeId === UNBOUND_ID) {
      const lnId = allocId(project);
      project.lineNodes[lnId] = {
        id: lnId,
        stationId,
        lineId: UNBOUND_ID,
      };
      p.lineNodeId = lnId;
    } else {
      const ln = project.lineNodes[p.lineNodeId];
      if (ln) {
        if (ln.stationId !== UNBOUND_ID) affectedStations.add(ln.stationId);
        ln.stationId = stationId;
      }
    }
  }

  pruneEmptyHierarchy(project, [], affectedStations);
  return stationId;
}
