import {
  BufferOrientationDeg,
  CrossPlatformPair,
  EntityId,
  LineEntity,
  LineTextColor,
  OrientationDeg,
  PlatformEntity,
  RailLineProject,
  TrackEdge,
  TrackNode,
  UNBOUND_ID,
} from '../schema/types';

export interface GridVec {
  x: number;
  y: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export const ORIENTATIONS: OrientationDeg[] = [
  0, 45, 90, 135, 180, 225, 270, 315,
];

export const BUFFER_ORIENTATIONS: BufferOrientationDeg[] = [0, 45, 90, 135];

export function normalizeBufferOrientation(deg: number): BufferOrientationDeg {
  const norm = normalizeOrientation(deg) % 180;
  return (norm === 0 || norm === 45 || norm === 90 || norm === 135
    ? norm
    : 0) as BufferOrientationDeg;
}

/**
 * Resolve effective orientation (0 | 45 | 90 | 135 deg) for a buffer stop node.
 * Uses explicit `node.bufferAngle` when set, otherwise auto-infers from an incident TrackEdge.
 */
export function inferBufferAngle(
  project: RailLineProject,
  node: TrackNode,
): BufferOrientationDeg {
  if (node.bufferAngle !== undefined) {
    return normalizeBufferOrientation(node.bufferAngle);
  }
  const inc = Object.values(project.trackEdges).find(
    (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
  );
  if (!inc) return 0;
  const otherId =
    inc.sourceNodeId === node.id ? inc.targetNodeId : inc.sourceNodeId;
  const other = project.trackNodes[otherId];
  if (!other) return 0;
  return normalizeBufferOrientation(
    vectorToOrientation(node.x - other.x, node.y - other.y),
  );
}

/**
 * Resolve effective 8-way orientation (0 | 45 | 90 | 135 | 180 | 225 | 270 | 315 deg) for a direction arrow node.
 * Uses explicit `node.arrowAngle` when set, otherwise auto-infers from an incident TrackEdge.
 */
export function inferArrowAngle(
  project: RailLineProject,
  node: TrackNode,
): OrientationDeg {
  if (node.arrowAngle !== undefined) {
    return normalizeOrientation(node.arrowAngle);
  }
  const inc = Object.values(project.trackEdges).find(
    (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
  );
  if (!inc) return 0;
  const otherId =
    inc.sourceNodeId === node.id ? inc.targetNodeId : inc.sourceNodeId;
  const other = project.trackNodes[otherId];
  if (!other) return 0;
  return vectorToOrientation(node.x - other.x, node.y - other.y);
}

/** Integer axial unit step (u) and right-hand normal step (n) for all 8 orientations */
export function getOrientationVectors(angle: OrientationDeg): {
  u: GridVec;
  n: GridVec;
  rad: number;
  stepScale: number;
} {
  const map: Record<OrientationDeg, GridVec> = {
    0: { x: 1, y: 0 },
    45: { x: 1, y: 1 },
    90: { x: 0, y: 1 },
    135: { x: -1, y: 1 },
    180: { x: -1, y: 0 },
    225: { x: -1, y: -1 },
    270: { x: 0, y: -1 },
    315: { x: 1, y: -1 },
  };
  const u = map[angle];
  // Right-hand normal in SVG Y-down coordinates: slotB (+n) is below when angle=0
  const n: GridVec = { x: -u.y, y: u.x };
  const rad = (angle * Math.PI) / 180;
  const stepScale = u.x !== 0 && u.y !== 0 ? Math.SQRT2 : 1;
  return { u, n, rad, stepScale };
}

export function normalizeOrientation(deg: number): OrientationDeg {
  const snapped = (Math.round(deg / 45) * 45) % 360;
  const positive = snapped < 0 ? snapped + 360 : snapped;
  return positive as OrientationDeg;
}

export function oppositeOrientation(angle: OrientationDeg): OrientationDeg {
  return normalizeOrientation(angle + 180);
}

export function snapInt(v: number): number {
  return Math.round(v);
}

export function gridToPixel(
  gx: number,
  gy: number,
  gridCellPx: number,
): Point2D {
  return { x: gx * gridCellPx, y: gy * gridCellPx };
}

export function pixelToGrid(
  px: number,
  py: number,
  gridCellPx: number,
): GridVec {
  return {
    x: Math.round(px / gridCellPx),
    y: Math.round(py / gridCellPx),
  };
}

/** Resolve bound LineEntity via Platform -> LineNode -> Line (soft references) */
export function getPlatformLine(
  project: RailLineProject,
  platform: PlatformEntity,
): LineEntity | null {
  if (platform.lineNodeId === UNBOUND_ID) return null;
  const ln = project.lineNodes[platform.lineNodeId];
  if (!ln || ln.lineId === UNBOUND_ID) return null;
  return project.lines[ln.lineId] ?? null;
}

/** Effective car count (solely drives platform length, regardless of train type A/B/C/D) */
export function getPlatformEffectiveCarCount(
  project: RailLineProject,
  platform: PlatformEntity,
): number {
  if (
    typeof platform.overrideCarCount === 'number' &&
    platform.overrideCarCount >= 1
  ) {
    return Math.round(platform.overrideCarCount);
  }
  const line = getPlatformLine(project, platform);
  if (line) return Math.max(1, Math.round(line.carCount));
  return Math.max(1, Math.round(platform.carCount || 6));
}

export function getPlatformEffectiveColor(
  project: RailLineProject,
  platform: PlatformEntity,
): string {
  const line = getPlatformLine(project, platform);
  return line ? line.color : platform.color;
}

/** Resolve effective platform slot text/arrow color: strictly 'white' (default) or 'black' */
export function getPlatformEffectiveTextColor(
  project: RailLineProject,
  platform: PlatformEntity,
): LineTextColor {
  const line = getPlatformLine(project, platform);
  if (line) return line.textColor === 'black' ? 'black' : 'white';
  return platform.textColor === 'black' ? 'black' : 'white';
}

export function getEdgeEffectiveColor(
  project: RailLineProject,
  edge: TrackEdge,
): string {
  if (edge.lineId !== UNBOUND_ID) {
    const line = project.lines[edge.lineId];
    if (line) return line.color;
  }
  return edge.color;
}

export function getPlatformGridLength(
  project: RailLineProject,
  platform: PlatformEntity,
): number {
  const cars = getPlatformEffectiveCarCount(project, platform);
  return Math.max(1, cars * project.settings.gridsPerCar);
}

export function findCrossPlatformPairForPlatform(
  project: RailLineProject,
  platformId: EntityId,
): CrossPlatformPair | null {
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (pair.platformAId === platformId || pair.platformBId === platformId) {
      return pair;
    }
  }
  return null;
}

export interface PlatformVisualSpan {
  /** Axial start offset in steps of orientation vector u (multiply by gridCellPx * stepScale for px) */
  startAxial: number;
  /** Axial end offset in steps of orientation vector u (multiply by gridCellPx * stepScale for px) */
  endAxial: number;
  /** True Euclidean platform length in grid units (identical across all 8 orientations) */
  gridLength: number;
  /** Outer-snapped integer start offset along u (Math.floor(startAxial)) */
  portStartAxial: number;
  /** Outer-snapped integer end offset along u (Math.ceil(endAxial)) */
  portEndAxial: number;
}

/**
 * Compute visual axial span (in steps of u) & outer-snapped integer port offsets for a platform.
 * Because diagonal unit vectors u = (±1, ±1) have Euclidean length √2, we divide the desired
 * Euclidean length L by `stepScale` so 45°/135°/225°/315° platforms render at the EXACT same
 * physical length as 0°/90°/180°/270° platforms while keeping all port nodes on integer grid points.
 * - For standalone platforms: symmetric [-L/(2*stepScale), +L/(2*stepScale)].
 * - For platforms in a CrossPlatformPair: deterministically derived from align_a / center / align_b
 *   using L_max = max(L_A, L_B) so unequal-length halves align cleanly with integer ports.
 */
export function getPlatformAxialSpan(
  project: RailLineProject,
  platform: PlatformEntity,
): PlatformVisualSpan {
  const { stepScale } = getOrientationVectors(platform.angle);
  const L = getPlatformGridLength(project, platform);
  const stepL = L / stepScale;
  const pair = findCrossPlatformPairForPlatform(project, platform.id);

  if (!pair) {
    const startAxial = -stepL / 2;
    const endAxial = stepL / 2;
    return {
      startAxial,
      endAxial,
      gridLength: L,
      portStartAxial: Math.floor(startAxial),
      portEndAxial: Math.ceil(endAxial),
    };
  }

  const pA = project.platforms[pair.platformAId];
  const pB = project.platforms[pair.platformBId];
  if (!pA || !pB) {
    const startAxial = -stepL / 2;
    const endAxial = stepL / 2;
    return {
      startAxial,
      endAxial,
      gridLength: L,
      portStartAxial: Math.floor(startAxial),
      portEndAxial: Math.ceil(endAxial),
    };
  }

  const lA = getPlatformGridLength(project, pA);
  const lB = getPlatformGridLength(project, pB);
  const stepMax = Math.max(lA, lB) / stepScale;

  let startAxial = -stepL / 2;
  let endAxial = stepL / 2;

  if (pair.alignment === 'align_a') {
    startAxial = -stepMax / 2;
    endAxial = startAxial + stepL;
  } else if (pair.alignment === 'align_b') {
    endAxial = stepMax / 2;
    startAxial = endAxial - stepL;
  }

  return {
    startAxial,
    endAxial,
    gridLength: L,
    portStartAxial: Math.floor(startAxial),
    portEndAxial: Math.ceil(endAxial),
  };
}

/**
 * Resolve effective visual thickness (width perpendicular to track, in grid cells) for a standalone platform.
 * Falls back to global `islandRenderThickness` (2 bound slots) or `sideRenderThickness` (0/1 bound slots)
 * unless overridden per platform via `platform.overrideThickness`.
 */
export function getPlatformEffectiveThickness(
  project: RailLineProject,
  platform: PlatformEntity,
): number {
  if (
    platform.overrideThickness !== undefined &&
    Number.isFinite(platform.overrideThickness) &&
    platform.overrideThickness > 0
  ) {
    return platform.overrideThickness;
  }
  const hasA = platform.slotA.trackEdgeId !== UNBOUND_ID;
  const hasB = platform.slotB.trackEdgeId !== UNBOUND_ID;
  return hasA && hasB
    ? project.settings.islandRenderThickness
    : project.settings.sideRenderThickness;
}

/**
 * Resolve effective total thickness (in grid cells) for a CrossPlatformPair.
 * Falls back to global `islandRenderThickness` unless overridden via `pair.overrideThickness`.
 */
export function getCrossPlatformPairEffectiveThickness(
  project: RailLineProject,
  pair: CrossPlatformPair,
): number {
  if (
    pair.overrideThickness !== undefined &&
    Number.isFinite(pair.overrideThickness) &&
    pair.overrideThickness > 0
  ) {
    return pair.overrideThickness;
  }
  return project.settings.islandRenderThickness;
}

/**
 * Normal offset in integer grid steps from platform center to its slotA (-1, -2, ...) / slotB (+1, +2, ...) track.
 * Automatically expands outward onto strictly integer grid lines whenever a platform's custom or global
 * thickness exceeds the standard track clearance so wide special platforms never cover their own tracks.
 */
export function getSlotTrackNormalOffset(
  project: RailLineProject,
  platform: PlatformEntity,
  slot: 'slotA' | 'slotB',
): number {
  const sign = slot === 'slotA' ? -1 : 1;
  const { stepScale } = getOrientationVectors(platform.angle);

  // CrossPlatformPair halves sit at ±1n from the shared seam; outer track clears total pair thickness
  const pair = findCrossPlatformPairForPlatform(project, platform.id);
  if (pair) {
    const totalT = getCrossPlatformPairEffectiveThickness(project, pair);
    const halfFromSeam = Math.max(
      Math.round(project.settings.islandTrackGapGrids / 2),
      Math.ceil((totalT / 2 + 0.35) / stepScale),
    );
    return sign * Math.max(1, halfFromSeam - 1);
  }

  const hasA = platform.slotA.trackEdgeId !== UNBOUND_ID;
  const hasB = platform.slotB.trackEdgeId !== UNBOUND_ID;
  const thickness = getPlatformEffectiveThickness(project, platform);

  if (hasA && hasB) {
    const defaultHalfGap = Math.round(project.settings.islandTrackGapGrids / 2);
    const minRequired = Math.ceil((thickness / 2 + 0.35) / stepScale);
    return sign * Math.max(defaultHalfGap, minRequired);
  }

  const minRequired = Math.ceil((thickness / 2 + 0.3) / stepScale);
  return sign * Math.max(1, minRequired);
}

/**
 * Synchronize all TrackNode(kind === 'port') coordinates for every platform TrackEdge.
 * Supports:
 * - Even & odd platform lengths (e.g. 6, 7, 8, 9 grids)
 * - CrossPlatformPair align_a / center / align_b
 * - Spanish-solution dual-bound tracks (takes union envelope [minStart, maxEnd] of left & right bound platforms!)
 */
export function syncAllPlatformPorts(project: RailLineProject): void {
  for (const edge of Object.values(project.trackEdges)) {
    if (edge.edgeKind !== 'platform') continue;

    const bindings = [edge.leftBinding, edge.rightBinding].filter(
      (b): b is NonNullable<typeof b> => Boolean(b),
    );
    if (bindings.length === 0) continue;

    const primaryBinding = bindings[0];
    const primaryPlatform = project.platforms[primaryBinding.platformId];
    if (!primaryPlatform) continue;

    const { u, n } = getOrientationVectors(primaryPlatform.angle);
    const normalOff = getSlotTrackNormalOffset(
      project,
      primaryPlatform,
      primaryBinding.slot,
    );

    // Track anchor point in integer grid coordinates
    const trackOriginX = primaryPlatform.x + normalOff * n.x;
    const trackOriginY = primaryPlatform.y + normalOff * n.y;

    let minAxial = Infinity;
    let maxAxial = -Infinity;

    for (const binding of bindings) {
      const p = project.platforms[binding.platformId];
      if (!p) continue;
      const span = getPlatformAxialSpan(project, p);
      // Project platform center delta onto primary u axis (for exact union envelope even if staggered)
      const dx = p.x - primaryPlatform.x;
      const dy = p.y - primaryPlatform.y;
      const uLenSq = u.x * u.x + u.y * u.y;
      const centerAxialDelta = (dx * u.x + dy * u.y) / uLenSq;

      minAxial = Math.min(minAxial, centerAxialDelta + span.startAxial);
      maxAxial = Math.max(maxAxial, centerAxialDelta + span.endAxial);
    }

    if (!Number.isFinite(minAxial) || !Number.isFinite(maxAxial)) continue;

    const startStep = Math.floor(minAxial);
    const endStep = Math.ceil(maxAxial);

    const srcNode = project.trackNodes[edge.sourceNodeId];
    const tgtNode = project.trackNodes[edge.targetNodeId];

    if (srcNode && srcNode.kind === 'port') {
      srcNode.x = snapInt(trackOriginX + startStep * u.x);
      srcNode.y = snapInt(trackOriginY + startStep * u.y);
      srcNode.attachedTrackEdge = { trackEdgeId: edge.id, end: 'start' };
    }
    if (tgtNode && tgtNode.kind === 'port') {
      tgtNode.x = snapInt(trackOriginX + endStep * u.x);
      tgtNode.y = snapInt(trackOriginY + endStep * u.y);
      tgtNode.attachedTrackEdge = { trackEdgeId: edge.id, end: 'end' };
    }
  }
}

export type RoutingBias =
  | 'near_source'
  | 'midpoint'
  | 'near_target'
  | 'throat_source'
  | 'ortho_hv'
  | 'ortho_vh'
  | 'ortho_z'
  | 'direct';

export function isOrthogonalBias(bias: RoutingBias): boolean {
  return bias === 'ortho_hv' || bias === 'ortho_vh' || bias === 'ortho_z';
}

function dedupeConsecutiveGridPoints(pts: GridVec[]): GridVec[] {
  const out: GridVec[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || prev.x !== p.x || prev.y !== p.y) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Compute integer waypoints (including endpoints) between two integer grid points.
 * - 45°/135° octilinear modes (`near_source`, `midpoint`, `near_target`, `throat_source`):
 *   Whenever straight slack >= 2, lands TWO intermediate VirtualNodes framing the 45° bend.
 * - 90° orthogonal modes (`ortho_hv`, `ortho_vh`, `ortho_z`):
 *   Strictly horizontal/vertical segments turning at 90° (even when |dx| === |dy|).
 * - `direct`: single straight segment between A and B.
 */
export function computeOctilinearGridPoints(
  a: GridVec,
  b: GridVec,
  bias: RoutingBias = 'near_source',
): GridVec[] {
  const ax = snapInt(a.x);
  const ay = snapInt(a.y);
  const bx = snapInt(b.x);
  const by = snapInt(b.y);

  if (ax === bx && ay === by) return [{ x: ax, y: ay }];

  const dx = bx - ax;
  const dy = by - ay;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);

  if (bias === 'direct' || dx === 0 || dy === 0) {
    return [
      { x: ax, y: ay },
      { x: bx, y: by },
    ];
  }

  const sx = Math.sign(dx);
  const sy = Math.sign(dy);

  // 90° orthogonal routing modes (must precede the adx === ady diagonal check)
  if (bias === 'ortho_hv') {
    return [
      { x: ax, y: ay },
      { x: bx, y: ay },
      { x: bx, y: by },
    ];
  }
  if (bias === 'ortho_vh') {
    return [
      { x: ax, y: ay },
      { x: ax, y: by },
      { x: bx, y: by },
    ];
  }
  if (bias === 'ortho_z') {
    if (adx >= ady) {
      if (adx >= 2) {
        const midX = ax + sx * Math.floor(adx / 2);
        return [
          { x: ax, y: ay },
          { x: midX, y: ay },
          { x: midX, y: by },
          { x: bx, y: by },
        ];
      }
      return [
        { x: ax, y: ay },
        { x: bx, y: ay },
        { x: bx, y: by },
      ];
    }
    if (ady >= 2) {
      const midY = ay + sy * Math.floor(ady / 2);
      return [
        { x: ax, y: ay },
        { x: ax, y: midY },
        { x: bx, y: midY },
        { x: bx, y: by },
      ];
    }
    return [
      { x: ax, y: ay },
      { x: ax, y: by },
      { x: bx, y: by },
    ];
  }

  // 45°/135° octilinear routing modes
  if (adx === ady) {
    return [
      { x: ax, y: ay },
      { x: bx, y: by },
    ];
  }

  const diag = Math.min(adx, ady);
  const straight = Math.abs(adx - ady);
  const isHorizDominant = adx > ady;

  // With >= 2 grids of straight slack, place 2 movable intermediate VirtualNodes framing the 45° diagonal
  if (straight >= 2) {
    let lead: number;
    if (bias === 'midpoint') {
      lead = Math.floor(straight / 2);
    } else if (bias === 'near_target') {
      lead = straight - Math.min(2, Math.floor(straight / 2));
    } else if (bias === 'throat_source') {
      lead = 1;
    } else {
      // 'near_source': short straight throat (1~2 grids) -> VN1 -> 45° diagonal -> VN2 -> straight
      lead = Math.min(2, Math.floor(straight / 2));
    }

    const p1: GridVec = isHorizDominant
      ? { x: ax + sx * lead, y: ay }
      : { x: ax, y: ay + sy * lead };
    const p2: GridVec = { x: p1.x + sx * diag, y: p1.y + sy * diag };
    return [{ x: ax, y: ay }, p1, p2, { x: bx, y: by }];
  }

  // Ultra-tight span (straight === 1): mathematically only room for 1 integer bend point
  if (bias === 'near_target') {
    const mid: GridVec = isHorizDominant
      ? { x: ax + sx * straight, y: ay }
      : { x: ax, y: ay + sy * straight };
    return [{ x: ax, y: ay }, mid, { x: bx, y: by }];
  }

  const mid: GridVec = { x: ax + sx * diag, y: ay + sy * diag };
  return [{ x: ax, y: ay }, mid, { x: bx, y: by }];
}

/**
 * Compute concentric parallel double-track waypoint chains (±1 grid spacing) for both
 * 45°/135° octilinear tracks and 90° orthogonal corners (keeping exact 2-grid parallel gap
 * around L-bends and Z-bends without crossing).
 */
export function computeParallelTrackWaypoints(
  start: GridVec,
  end: GridVec,
  bias: RoutingBias = 'near_source',
): GridVec[][] {
  const ax = snapInt(start.x);
  const ay = snapInt(start.y);
  const bx = snapInt(end.x);
  const by = snapInt(end.y);
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return [];

  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);

  if (dx !== 0 && dy !== 0 && bias === 'ortho_hv') {
    const outer = dedupeConsecutiveGridPoints([
      { x: ax, y: ay - sy },
      { x: bx + sx, y: ay - sy },
      { x: bx + sx, y: by },
    ]);
    const inner = dedupeConsecutiveGridPoints([
      { x: ax, y: ay + sy },
      { x: bx - sx, y: ay + sy },
      { x: bx - sx, y: by },
    ]);
    return [outer, inner].filter((chain) => chain.length >= 2);
  }

  if (dx !== 0 && dy !== 0 && bias === 'ortho_vh') {
    const outer = dedupeConsecutiveGridPoints([
      { x: ax - sx, y: ay },
      { x: ax - sx, y: by + sy },
      { x: bx, y: by + sy },
    ]);
    const inner = dedupeConsecutiveGridPoints([
      { x: ax + sx, y: ay },
      { x: ax + sx, y: by - sy },
      { x: bx, y: by - sy },
    ]);
    return [outer, inner].filter((chain) => chain.length >= 2);
  }

  if (dx !== 0 && dy !== 0 && bias === 'ortho_z') {
    if (adx >= ady && adx >= 2) {
      const midX = ax + sx * Math.floor(adx / 2);
      const t1 = dedupeConsecutiveGridPoints([
        { x: ax, y: ay - sy },
        { x: midX + sx, y: ay - sy },
        { x: midX + sx, y: by - sy },
        { x: bx, y: by - sy },
      ]);
      const t2 = dedupeConsecutiveGridPoints([
        { x: ax, y: ay + sy },
        { x: midX - sx, y: ay + sy },
        { x: midX - sx, y: by + sy },
        { x: bx, y: by + sy },
      ]);
      return [t1, t2].filter((chain) => chain.length >= 2);
    }
    if (ady > adx && ady >= 2) {
      const midY = ay + sy * Math.floor(ady / 2);
      const t1 = dedupeConsecutiveGridPoints([
        { x: ax - sx, y: ay },
        { x: ax - sx, y: midY + sy },
        { x: bx - sx, y: midY + sy },
        { x: bx - sx, y: by },
      ]);
      const t2 = dedupeConsecutiveGridPoints([
        { x: ax + sx, y: ay },
        { x: ax + sx, y: midY - sy },
        { x: bx + sx, y: midY - sy },
        { x: bx + sx, y: by },
      ]);
      return [t1, t2].filter((chain) => chain.length >= 2);
    }
    // 1x1 fallback to ortho_hv concentric pair
    return computeParallelTrackWaypoints(start, end, 'ortho_hv');
  }

  const angle = vectorToOrientation(dx, dy);
  const { n } = getOrientationVectors(angle);
  const t1 = computeOctilinearGridPoints(
    { x: ax - n.x, y: ay - n.y },
    { x: bx - n.x, y: by - n.y },
    bias,
  );
  const t2 = computeOctilinearGridPoints(
    { x: ax + n.x, y: ay + n.y },
    { x: bx + n.x, y: by + n.y },
    bias,
  );
  return [t1, t2].filter((chain) => chain.length >= 2);
}

/**
 * Build an SVG path string with smooth quadratic rounded corners across interior vertices.
 * Interior vertices are VirtualNodes along a TrackChain.
 */
export function buildRoundedPolylinePath(
  points: Point2D[],
  cornerRadiusPx: number,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2 || cornerRadiusPx <= 0) {
    return (
      `M ${points[0].x} ${points[0].y} ` +
      points
        .slice(1)
        .map((p) => `L ${p.x} ${p.y}`)
        .join(' ')
    );
  }

  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 1e-4 || len2 < 1e-4) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }

    // Skip rounding if points are collinear
    const cross = Math.abs((v1x * v2y - v1y * v2x) / (len1 * len2));
    if (cross < 1e-3) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }

    const r = Math.min(cornerRadiusPx, len1 * 0.45, len2 * 0.45);
    const pInX = curr.x + (v1x / len1) * r;
    const pInY = curr.y + (v1y / len1) * r;
    const pOutX = curr.x + (v2x / len2) * r;
    const pOutY = curr.y + (v2y / len2) * r;

    parts.push(`L ${pInX.toFixed(2)} ${pInY.toFixed(2)}`);
    parts.push(
      `Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${pOutX.toFixed(2)} ${pOutY.toFixed(2)}`,
    );
  }

  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
}

/**
 * Trim a polyline inward from its start and/or end by the given pixel distances.
 * Used for grade-separation white Halos at connected endpoints so an upper-level track's
 * white Halo never clips an adjacent track that meets it end-to-end at a shared node.
 */
export function trimPolylineEnds(
  points: Point2D[],
  trimStartPx: number,
  trimEndPx: number,
): Point2D[] {
  if (points.length < 2) return [];
  let pts: Point2D[] = points.map((p) => ({ x: p.x, y: p.y }));

  if (trimStartPx > 0) {
    let rem = trimStartPx;
    while (pts.length >= 2 && rem > 1e-6) {
      const a = pts[0];
      const b = pts[1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen <= rem + 1e-6) {
        rem -= segLen;
        pts.shift();
      } else {
        const t = rem / segLen;
        pts[0] = {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        };
        rem = 0;
      }
    }
  }

  if (pts.length < 2) return [];

  if (trimEndPx > 0) {
    let rem = trimEndPx;
    while (pts.length >= 2 && rem > 1e-6) {
      const a = pts[pts.length - 1];
      const b = pts[pts.length - 2];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen <= rem + 1e-6) {
        rem -= segLen;
        pts.pop();
      } else {
        const t = rem / segLen;
        pts[pts.length - 1] = {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        };
        rem = 0;
      }
    }
  }

  if (pts.length < 2) return [];
  // Ensure remaining length is non-degenerate
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return totalLen > 0.5 ? pts : [];
}

/** Check if an integer grid point P lies strictly between integer endpoints A and B on an octilinear segment */
export function isPointStrictlyOnSegment(
  p: GridVec,
  a: GridVec,
  b: GridVec,
): boolean {
  if ((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y)) {
    return false;
  }
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
    return false;
  }
  const cross = (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);
  return cross === 0;
}

/** Infer nearest 8-way orientation from vector (dx, dy) */
export function vectorToOrientation(dx: number, dy: number): OrientationDeg {
  if (dx === 0 && dy === 0) return 0;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return normalizeOrientation(deg);
}
