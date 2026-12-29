import {
  allocId,
  EntityId,
  LineEntity,
  LineNodeEntity,
  PlatformEntity,
  RailLineProject,
  TrackEdge,
  UNBOUND_ID,
} from '../schema/types';
import {
  findCrossPlatformPairForPlatform,
  getCrossPlatformPairEffectiveThickness,
  getEdgeEffectiveColor,
  getPlatformEffectiveCarCount,
  getPlatformEffectiveColor,
  getPlatformLine,
  getSlotTrackNormalOffset,
  syncAllPlatformPorts,
} from '../geometry/grid';

export type DerivedPlatformType = 'standalone' | 'side' | 'island';

export interface PlatformTopologyInfo {
  derivedType: DerivedPlatformType;
  isCrossPlatformHalf: boolean;
  /** True whenever any attached platform track is sandwiched on both sides (Spanish, double-island-3-track, etc.) */
  hasSharedTrack: boolean;
  /** Back-compat alias for hasSharedTrack */
  isSpanishPart: boolean;
  /** Human-readable badge for dual-bound track layouts */
  sharedTrackRole: 'none' | 'spanish' | 'double_island' | 'single_track_dual';
  effectiveColor: string;
  effectiveCarCount: number;
  lineName: string | null;
}

function rawSlotType(p: PlatformEntity): DerivedPlatformType {
  const a = p.slotA.trackEdgeId !== UNBOUND_ID;
  const b = p.slotB.trackEdgeId !== UNBOUND_ID;
  if (a && b) return 'island';
  if (a || b) return 'side';
  return 'standalone';
}

export function derivePlatformTopology(
  project: RailLineProject,
  platform: PlatformEntity,
): PlatformTopologyInfo {
  const derivedType = rawSlotType(platform);

  const isCrossPlatformHalf =
    findCrossPlatformPairForPlatform(project, platform.id) !== null;

  let hasSharedTrack = false;
  let sharedTrackRole: PlatformTopologyInfo['sharedTrackRole'] = 'none';

  for (const edgeId of [platform.slotA.trackEdgeId, platform.slotB.trackEdgeId]) {
    if (edgeId === UNBOUND_ID) continue;
    const edge = project.trackEdges[edgeId];
    if (edge && edge.leftBinding && edge.rightBinding) {
      hasSharedTrack = true;
      const otherBinding =
        edge.leftBinding.platformId === platform.id
          ? edge.rightBinding
          : edge.leftBinding;
      const otherPlat = project.platforms[otherBinding.platformId];
      const otherType = otherPlat ? rawSlotType(otherPlat) : 'standalone';
      if (derivedType === 'island' && otherType === 'island') {
        sharedTrackRole = 'double_island';
      } else if (derivedType === 'side' && otherType === 'side') {
        sharedTrackRole = 'single_track_dual';
      } else {
        sharedTrackRole = 'spanish';
      }
      break;
    }
  }

  const line = getPlatformLine(project, platform);

  return {
    derivedType,
    isCrossPlatformHalf,
    hasSharedTrack,
    isSpanishPart: hasSharedTrack,
    sharedTrackRole,
    effectiveColor: getPlatformEffectiveColor(project, platform),
    effectiveCarCount: getPlatformEffectiveCarCount(project, platform),
    lineName: line ? line.name : null,
  };
}

/** Build nodeId -> incident edgeIds adjacency map */
export function buildNodeEdgeAdjacency(
  project: RailLineProject,
): Map<EntityId, EntityId[]> {
  const adj = new Map<EntityId, EntityId[]>();
  for (const nodeIdStr of Object.keys(project.trackNodes)) {
    adj.set(Number(nodeIdStr), []);
  }
  for (const edge of Object.values(project.trackEdges)) {
    const sList = adj.get(edge.sourceNodeId);
    if (sList) sList.push(edge.id);
    const tList = adj.get(edge.targetNodeId);
    if (tList) tList.push(edge.id);
  }
  return adj;
}

/**
 * Automatically upgrade VirtualNode/Endpoint -> Turnout when degree >= 3,
 * and downgrade Turnout -> VirtualNode when degree drops to <= 2.
 */
export function syncTrackNodeKinds(project: RailLineProject): void {
  const adj = buildNodeEdgeAdjacency(project);
  for (const node of Object.values(project.trackNodes)) {
    const deg = adj.get(node.id)?.length ?? 0;
    if (node.kind === 'virtual' || node.kind === 'endpoint') {
      if (deg >= 3) {
        node.kind = 'turnout';
      } else if (deg === 2 && node.kind === 'endpoint') {
        node.kind = 'virtual';
      } else if (deg <= 1 && node.kind === 'virtual') {
        node.kind = 'endpoint';
      }
    } else if (node.kind === 'turnout' && deg <= 2) {
      node.kind = deg === 2 ? 'virtual' : 'endpoint';
    }
  }
}

export interface TrackChain {
  id: string;
  edgeIds: EntityId[];
  nodeIds: EntityId[];
  color: string;
  style: TrackEdge['style'];
  elevation: number;
  crossingMode: 'grade_separated' | 'at_grade';
  lineId: number;
}

function edgeRenderSignature(project: RailLineProject, edge: TrackEdge): string {
  const color = getEdgeEffectiveColor(project, edge).toLowerCase();
  const cm = edge.crossingMode ?? 'grade_separated';
  return `${color}|${edge.style}|${edge.elevation}|${cm}|${edge.lineId}`;
}

/**
 * Group contiguous TrackEdges into renderable TrackChains across degree-2 interior nodes
 * with matching visual signature so rounded corners flow seamlessly across VirtualNodes.
 */
export function extractTrackChains(project: RailLineProject): TrackChain[] {
  const adj = buildNodeEdgeAdjacency(project);
  const visited = new Set<EntityId>();
  const chains: TrackChain[] = [];

  const isPassThroughNode = (nodeId: EntityId, sig: string): boolean => {
    const node = project.trackNodes[nodeId];
    if (!node) return false;
    if (node.kind === 'turnout' || node.kind === 'buffer') return false;
    const inc = adj.get(nodeId) ?? [];
    if (inc.length !== 2) return false;
    const e1 = project.trackEdges[inc[0]];
    const e2 = project.trackEdges[inc[1]];
    if (!e1 || !e2) return false;
    // Keep crossovers independent so scissors/switches stay crisp
    if (e1.edgeKind === 'crossover' || e2.edgeKind === 'crossover') return false;
    return (
      edgeRenderSignature(project, e1) === sig &&
      edgeRenderSignature(project, e2) === sig
    );
  };

  for (const seedEdge of Object.values(project.trackEdges)) {
    if (visited.has(seedEdge.id)) continue;

    const sig = edgeRenderSignature(project, seedEdge);

    // Crossovers render as single-edge chains so switch geometry stays crisp
    if (seedEdge.edgeKind === 'crossover') {
      visited.add(seedEdge.id);
      chains.push({
        id: `chain-${seedEdge.id}`,
        edgeIds: [seedEdge.id],
        nodeIds: [seedEdge.sourceNodeId, seedEdge.targetNodeId],
        color: getEdgeEffectiveColor(project, seedEdge),
        style: seedEdge.style,
        elevation: seedEdge.elevation,
        crossingMode: seedEdge.crossingMode ?? 'grade_separated',
        lineId: seedEdge.lineId,
      });
      continue;
    }

    // Walk backward from sourceNodeId and forward from targetNodeId
    const edgeDeque: EntityId[] = [seedEdge.id];
    const nodeDeque: EntityId[] = [seedEdge.sourceNodeId, seedEdge.targetNodeId];
    visited.add(seedEdge.id);

    // Extend forward
    while (true) {
      const tipNode = nodeDeque[nodeDeque.length - 1];
      if (!isPassThroughNode(tipNode, sig)) break;
      const inc = adj.get(tipNode) ?? [];
      const nextEdgeId = inc.find((eid) => !visited.has(eid));
      if (!nextEdgeId) break;
      const nextEdge = project.trackEdges[nextEdgeId];
      if (!nextEdge) break;
      visited.add(nextEdgeId);
      edgeDeque.push(nextEdgeId);
      const nextNode =
        nextEdge.sourceNodeId === tipNode
          ? nextEdge.targetNodeId
          : nextEdge.sourceNodeId;
      nodeDeque.push(nextNode);
      if (nextNode === nodeDeque[0]) break; // Closed loop
    }

    // Extend backward
    while (true) {
      const headNode = nodeDeque[0];
      if (headNode === nodeDeque[nodeDeque.length - 1]) break;
      if (!isPassThroughNode(headNode, sig)) break;
      const inc = adj.get(headNode) ?? [];
      const prevEdgeId = inc.find((eid) => !visited.has(eid));
      if (!prevEdgeId) break;
      const prevEdge = project.trackEdges[prevEdgeId];
      if (!prevEdge) break;
      visited.add(prevEdgeId);
      edgeDeque.unshift(prevEdgeId);
      const prevNode =
        prevEdge.sourceNodeId === headNode
          ? prevEdge.targetNodeId
          : prevEdge.sourceNodeId;
      nodeDeque.unshift(prevNode);
    }

    chains.push({
      id: `chain-${edgeDeque[0]}`,
      edgeIds: edgeDeque,
      nodeIds: nodeDeque,
      color: getEdgeEffectiveColor(project, seedEdge),
      style: seedEdge.style,
      elevation: seedEdge.elevation,
      crossingMode: seedEdge.crossingMode ?? 'grade_separated',
      lineId: seedEdge.lineId,
    });
  }

  // Sort by elevation ascending so higher elevation renders on top with Halo gap
  chains.sort((a, b) => a.elevation - b.elevation);
  return chains;
}

export function findChainContainingEdge(
  project: RailLineProject,
  edgeId: EntityId,
): TrackChain | null {
  const chains = extractTrackChains(project);
  return chains.find((c) => c.edgeIds.includes(edgeId)) ?? null;
}

export type UnifiedRenderItem =
  | { kind: 'track_halo'; level: number; subOrder: 0; chain: TrackChain }
  | { kind: 'track_chain'; level: number; subOrder: 1; chain: TrackChain }
  | { kind: 'platform'; level: number; subOrder: 2; id: EntityId }
  | { kind: 'pair'; level: number; subOrder: 2; id: EntityId };

/**
 * Unify TrackChains (elevation) and Platforms / CrossPlatformPairs (zLayer)
 * onto one shared vertical depth order using a 3-pass-per-level pipeline:
 * - Lower physical level always renders before higher physical level (Track vs Track,
 *   Platform vs Platform, Track vs Platform, and Platform vs Track all obey the same rule!).
 * - On the SAME physical level:
 *   - subOrder 0 (`track_halo`): ALL white grade-separation Halos on this level render first
 *     (masking ONLY lower levels, NEVER cutting a white gap into same-level connected rails!).
 *   - subOrder 1 (`track_chain`): ALL colored rail strokes render above all same-level halos,
 *     guaranteeing seamless visual continuity at every turnout, crossover, color/style/lineId junction.
 *   - subOrder 2 (`platform` / `pair`): Platforms render right above same-floor tracks.
 */
export function buildUnifiedElevationRenderOrder(
  project: RailLineProject,
): UnifiedRenderItem[] {
  const chains = extractTrackChains(project);
  const pairedPlatformIds = new Set<EntityId>();
  for (const pair of Object.values(project.crossPlatformPairs)) {
    pairedPlatformIds.add(pair.platformAId);
    pairedPlatformIds.add(pair.platformBId);
  }

  const items: UnifiedRenderItem[] = [];

  for (const chain of chains) {
    if (chain.crossingMode !== 'at_grade') {
      items.push({
        kind: 'track_halo',
        level: chain.elevation,
        subOrder: 0,
        chain,
      });
    }
    items.push({
      kind: 'track_chain',
      level: chain.elevation,
      subOrder: 1,
      chain,
    });
  }

  for (const p of Object.values(project.platforms)) {
    if (pairedPlatformIds.has(p.id)) continue;
    items.push({
      kind: 'platform',
      level: p.zLayer,
      subOrder: 2,
      id: p.id,
    });
  }

  for (const pair of Object.values(project.crossPlatformPairs)) {
    const pA = project.platforms[pair.platformAId];
    const pB = project.platforms[pair.platformBId];
    const level = Math.max(pA?.zLayer ?? -2, pB?.zLayer ?? -2);
    items.push({
      kind: 'pair',
      level,
      subOrder: 2,
      id: pair.id,
    });
  }

  items.sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    if (a.subOrder !== b.subOrder) return a.subOrder - b.subOrder;
    const keyA =
      a.kind === 'track_halo' || a.kind === 'track_chain'
        ? a.chain.edgeIds[0] ?? 0
        : a.id;
    const keyB =
      b.kind === 'track_halo' || b.kind === 'track_chain'
        ? b.chain.edgeIds[0] ?? 0
        : b.id;
    return keyA - keyB;
  });

  return items;
}

export interface AutoBindConflict {
  color: string;
  conflictingLineIds: EntityId[];
  edgeIds: EntityId[];
  platformIds: EntityId[];
}

export interface AutoBindReport {
  createdLineIds: EntityId[];
  boundEdgeCount: number;
  boundPlatformCount: number;
  createdLineNodeCount: number;
  conflicts: AutoBindConflict[];
}

function normalizeColor(c: string): string {
  return c.trim().toLowerCase();
}

/**
 * Explicit one-click action: Bind unbound (0) tracks, platforms, and lineNodes into Lines
 * based on identical color + track graph connectivity.
 *
 * Guarantees:
 * - UNBOUND_ID (0) is NEVER used as a grouping/matching key.
 * - Connector edges (`edgeKind === 'connector'`) do not bridge distinct lines.
 * - Pure-0 same-color connected component -> creates a new positive LineEntity and binds.
 * - Component with exactly 1 distinct non-0 lineId -> absorbs unbound items into that lineId.
 * - Component with >1 distinct non-0 lineIds -> skips overwriting and reports a conflict.
 */
export function autoBindLinesByColorAndConnectivity(
  project: RailLineProject,
): AutoBindReport {
  const report: AutoBindReport = {
    createdLineIds: [],
    boundEdgeCount: 0,
    boundPlatformCount: 0,
    createdLineNodeCount: 0,
    conflicts: [],
  };

  // Build graph items: e:<id> for non-connector edges, p:<id> for platforms
  const itemAdj = new Map<string, Set<string>>();
  const itemColor = new Map<string, string>();

  const ensureItem = (key: string, color: string) => {
    if (!itemAdj.has(key)) itemAdj.set(key, new Set());
    itemColor.set(key, normalizeColor(color));
  };

  const linkItems = (a: string, b: string) => {
    itemAdj.get(a)?.add(b);
    itemAdj.get(b)?.add(a);
  };

  const nodeToEdges = new Map<EntityId, EntityId[]>();

  for (const edge of Object.values(project.trackEdges)) {
    if (edge.edgeKind === 'connector') continue;
    const key = `e:${edge.id}`;
    ensureItem(key, getEdgeEffectiveColor(project, edge));

    if (!nodeToEdges.has(edge.sourceNodeId)) {
      nodeToEdges.set(edge.sourceNodeId, []);
    }
    nodeToEdges.get(edge.sourceNodeId)!.push(edge.id);

    if (!nodeToEdges.has(edge.targetNodeId)) {
      nodeToEdges.set(edge.targetNodeId, []);
    }
    nodeToEdges.get(edge.targetNodeId)!.push(edge.id);
  }

  // Link same-color edges sharing a track node
  for (const edgeIds of nodeToEdges.values()) {
    for (let i = 0; i < edgeIds.length; i++) {
      for (let j = i + 1; j < edgeIds.length; j++) {
        const k1 = `e:${edgeIds[i]}`;
        const k2 = `e:${edgeIds[j]}`;
        if (itemColor.get(k1) === itemColor.get(k2)) {
          linkItems(k1, k2);
        }
      }
    }
  }

  // Add platforms and link to their same-color attached tracks
  for (const platform of Object.values(project.platforms)) {
    const pKey = `p:${platform.id}`;
    const pCol = normalizeColor(getPlatformEffectiveColor(project, platform));
    ensureItem(pKey, pCol);

    for (const eid of [platform.slotA.trackEdgeId, platform.slotB.trackEdgeId]) {
      if (eid === UNBOUND_ID) continue;
      const eKey = `e:${eid}`;
      if (itemColor.has(eKey) && itemColor.get(eKey) === pCol) {
        linkItems(pKey, eKey);
      }
    }
  }

  // Also link platforms that already share a non-zero LineNode (never 0!)
  const lnToPlatforms = new Map<EntityId, EntityId[]>();
  for (const p of Object.values(project.platforms)) {
    if (p.lineNodeId !== UNBOUND_ID) {
      if (!lnToPlatforms.has(p.lineNodeId)) lnToPlatforms.set(p.lineNodeId, []);
      lnToPlatforms.get(p.lineNodeId)!.push(p.id);
    }
  }
  for (const pIds of lnToPlatforms.values()) {
    for (let i = 0; i < pIds.length; i++) {
      for (let j = i + 1; j < pIds.length; j++) {
        const k1 = `p:${pIds[i]}`;
        const k2 = `p:${pIds[j]}`;
        if (itemColor.get(k1) === itemColor.get(k2)) {
          linkItems(k1, k2);
        }
      }
    }
  }

  // BFS for connected components
  const visited = new Set<string>();

  for (const startKey of itemAdj.keys()) {
    if (visited.has(startKey)) continue;

    const compEdgeIds: EntityId[] = [];
    const compPlatformIds: EntityId[] = [];
    const queue: string[] = [startKey];
    visited.add(startKey);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr.startsWith('e:')) compEdgeIds.push(Number(curr.slice(2)));
      else if (curr.startsWith('p:')) compPlatformIds.push(Number(curr.slice(2)));

      for (const nxt of itemAdj.get(curr) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const compColor = itemColor.get(startKey) ?? '#2563eb';

    // Gather all distinct NON-ZERO lineIds in this component
    const nonZeroLineIds = new Set<EntityId>();
    for (const eid of compEdgeIds) {
      const e = project.trackEdges[eid];
      if (e && e.lineId !== UNBOUND_ID && project.lines[e.lineId]) {
        nonZeroLineIds.add(e.lineId);
      }
    }
    for (const pid of compPlatformIds) {
      const p = project.platforms[pid];
      if (p && p.lineNodeId !== UNBOUND_ID) {
        const ln = project.lineNodes[p.lineNodeId];
        if (ln && ln.lineId !== UNBOUND_ID && project.lines[ln.lineId]) {
          nonZeroLineIds.add(ln.lineId);
        }
      }
    }

    if (nonZeroLineIds.size > 1) {
      report.conflicts.push({
        color: compColor,
        conflictingLineIds: Array.from(nonZeroLineIds),
        edgeIds: compEdgeIds,
        platformIds: compPlatformIds,
      });
      continue;
    }

    // Determine target lineId (reuse unique non-0 line, or create a new line if component has >0 unbound items)
    let targetLineId: EntityId;
    if (nonZeroLineIds.size === 1) {
      targetLineId = Array.from(nonZeroLineIds)[0];
    } else {
      // Pick modal carCount from platforms in component, fallback to 6
      const freq = new Map<number, number>();
      for (const pid of compPlatformIds) {
        const c = project.platforms[pid]?.carCount ?? 6;
        freq.set(c, (freq.get(c) ?? 0) + 1);
      }
      let bestCars = 6;
      let bestCount = -1;
      for (const [cars, cnt] of freq.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestCars = cars;
        }
      }

      const newId = allocId(project);
      const displayOrder = Object.keys(project.lines).length + 1;
      const firstPlatTextColor =
        compPlatformIds.length > 0 &&
        project.platforms[compPlatformIds[0]]?.textColor === 'black'
          ? 'black'
          : 'white';
      const newLine: LineEntity = {
        id: newId,
        name: `线路 ${displayOrder}`,
        color: compColor,
        textColor: firstPlatTextColor,
        carCount: bestCars,
        defaultStyle: 'solid',
        meta: { category: 'metro' },
      };
      project.lines[newId] = newLine;
      report.createdLineIds.push(newId);
      targetLineId = newId;
    }

    // Bind unbound edges
    for (const eid of compEdgeIds) {
      const edge = project.trackEdges[eid];
      if (edge && edge.lineId === UNBOUND_ID) {
        edge.lineId = targetLineId;
        edge.color = project.lines[targetLineId].color;
        report.boundEdgeCount++;
      }
    }

    // Bind unbound platforms / lineNodes
    for (const pid of compPlatformIds) {
      const platform = project.platforms[pid];
      if (!platform) continue;
      if (platform.lineNodeId === UNBOUND_ID) {
        const lnId = allocId(project);
        const ln: LineNodeEntity = {
          id: lnId,
          stationId: UNBOUND_ID,
          lineId: targetLineId,
        };
        project.lineNodes[lnId] = ln;
        platform.lineNodeId = lnId;
        platform.color = project.lines[targetLineId].color;
        report.createdLineNodeCount++;
        report.boundPlatformCount++;
      } else {
        const ln = project.lineNodes[platform.lineNodeId];
        if (ln && ln.lineId === UNBOUND_ID) {
          ln.lineId = targetLineId;
          platform.color = project.lines[targetLineId].color;
          report.boundPlatformCount++;
        }
      }
    }
  }

  syncAllPlatformPorts(project);
  return report;
}

/** Get all platforms belonging to a Station (only non-zero stationId) */
export function getStationPlatforms(
  project: RailLineProject,
  stationId: EntityId,
): PlatformEntity[] {
  if (stationId === UNBOUND_ID) return [];
  const lnIds = new Set<EntityId>();
  for (const ln of Object.values(project.lineNodes)) {
    if (ln.stationId === stationId) lnIds.add(ln.id);
  }
  return Object.values(project.platforms).filter(
    (p) => p.lineNodeId !== UNBOUND_ID && lnIds.has(p.lineNodeId),
  );
}

/** Compute integer-ish bounding box of a Station in grid coordinates */
export function getStationGridBounds(
  project: RailLineProject,
  stationId: EntityId,
): { minX: number; minY: number; maxX: number; maxY: number; cx: number; cy: number } | null {
  const platforms = getStationPlatforms(project, stationId);
  if (platforms.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of platforms) {
    const halfL = Math.ceil(
      (getPlatformEffectiveCarCount(project, p) * project.settings.gridsPerCar) / 2,
    );
    const isVert = p.angle === 90 || p.angle === 270;
    const isDiag =
      p.angle === 45 || p.angle === 135 || p.angle === 225 || p.angle === 315;
    const pair = findCrossPlatformPairForPlatform(project, p.id);
    const halfW = pair
      ? Math.max(
          2,
          Math.ceil(getCrossPlatformPairEffectiveThickness(project, pair) / 2 + 0.35),
        )
      : Math.max(
          2,
          Math.abs(getSlotTrackNormalOffset(project, p, 'slotA')),
          Math.abs(getSlotTrackNormalOffset(project, p, 'slotB')),
        );
    const halfDiag = Math.ceil(halfL / Math.SQRT2) + Math.ceil(halfW / Math.SQRT2);
    const rx = isDiag ? halfDiag : isVert ? halfW : halfL;
    const ry = isDiag ? halfDiag : isVert ? halfL : halfW;
    minX = Math.min(minX, p.x - rx);
    maxX = Math.max(maxX, p.x + rx);
    minY = Math.min(minY, p.y - ry);
    maxY = Math.max(maxY, p.y + ry);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export interface ParsedDistanceItem {
  annotationId: EntityId;
  text: string;
  meters: number;
  x: number;
  y: number;
}

export interface LineDistanceSummary {
  lineId: EntityId;
  /** Sum of all numeric annotations bound to this line (meters) */
  totalMeters: number;
  /** Number of numeric annotations included in the sum */
  count: number;
  items: ParsedDistanceItem[];
  /** Number of `distance` annotations bound to this line whose text could not be parsed as a number */
  invalidCount: number;
}

/**
 * Parse a numeric annotation string into meters (supports integers/decimals,
 * optional thousands commas, and optional trailing 'm' / 'M' / '米').
 * Returns null if the text is not a valid standalone number.
 */
export function parseDistanceMeters(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/,/g, '')
    .replace(/\s*(?:m|M|米)\s*$/u, '');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

/**
 * Auxiliary on-demand calculation (never stored on LineEntity):
 * Sums all numeric canvas annotations bound to each registered line (`lineId > 0`).
 */
export function computeAllLineDistanceSummaries(project: RailLineProject): {
  byLineId: Record<EntityId, LineDistanceSummary>;
  unboundDistanceCount: number;
} {
  const byLineId: Record<EntityId, LineDistanceSummary> = {};
  for (const line of Object.values(project.lines)) {
    byLineId[line.id] = {
      lineId: line.id,
      totalMeters: 0,
      count: 0,
      items: [],
      invalidCount: 0,
    };
  }

  let unboundDistanceCount = 0;

  for (const ann of Object.values(project.annotations)) {
    const parsed = parseDistanceMeters(ann.text);
    if (ann.lineId === UNBOUND_ID || !byLineId[ann.lineId]) {
      if (ann.kind === 'distance' && parsed !== null) {
        unboundDistanceCount += 1;
      }
      continue;
    }

    const summary = byLineId[ann.lineId];
    if (parsed !== null) {
      summary.items.push({
        annotationId: ann.id,
        text: ann.text.trim(),
        meters: parsed,
        x: ann.x,
        y: ann.y,
      });
      summary.count += 1;
      summary.totalMeters += parsed;
    } else if (ann.kind === 'distance') {
      summary.invalidCount += 1;
    }
  }

  for (const summary of Object.values(byLineId)) {
    summary.totalMeters = Math.round(summary.totalMeters * 1000) / 1000;
  }

  return { byLineId, unboundDistanceCount };
}
