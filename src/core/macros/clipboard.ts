import {
  allocId,
  CanvasAnnotation,
  CrossPlatformPair,
  EntityId,
  LineNodeEntity,
  PlatformEntity,
  RailLineProject,
  StationEntity,
  TrackEdge,
  TrackNode,
  UNBOUND_ID,
} from '../schema/types';
import { GridVec, snapInt, syncAllPlatformPorts } from '../geometry/grid';
import { syncTrackNodeKinds } from '../topology/analysis';
import { deletePlatform, deleteTrackEdge } from './templates';

export interface SubgraphSelection {
  platformIds: EntityId[];
  nodeIds: EntityId[];
  edgeIds: EntityId[];
  annotationIds?: EntityId[];
}

export interface ClipboardSnapshot {
  stations: StationEntity[];
  lineNodes: LineNodeEntity[];
  platforms: PlatformEntity[];
  crossPlatformPairs: CrossPlatformPair[];
  trackNodes: TrackNode[];
  trackEdges: TrackEdge[];
  annotations: CanvasAnnotation[];
}

/** Expand platform IDs to always include partner halves of any touched CrossPlatformPair */
function expandCrossPlatformPairs(
  project: RailLineProject,
  platformIds: Iterable<EntityId>,
): Set<EntityId> {
  const pSet = new Set<EntityId>();
  for (const id of platformIds) {
    if (project.platforms[id]) pSet.add(id);
  }
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (pSet.has(pair.platformAId) || pSet.has(pair.platformBId)) {
      if (project.platforms[pair.platformAId]) pSet.add(pair.platformAId);
      if (project.platforms[pair.platformBId]) pSet.add(pair.platformBId);
    }
  }
  return pSet;
}

/**
 * Normalize a SubgraphSelection by expanding CrossPlatformPair halves, filtering to valid
 * non-port TrackNodes & annotations, and automatically deriving all covered TrackEdges
 * from the pointer graph (edges whose BOTH endpoints are covered by selected platforms or nodes).
 */
export function normalizeSubgraphSelection(
  project: RailLineProject,
  raw: {
    platformIds: Iterable<EntityId>;
    nodeIds: Iterable<EntityId>;
    annotationIds?: Iterable<EntityId>;
  },
): SubgraphSelection {
  const pSet = expandCrossPlatformPairs(project, raw.platformIds);

  const nodeSet = new Set<EntityId>();
  for (const nid of raw.nodeIds) {
    const n = project.trackNodes[nid];
    if (n && n.kind !== 'port') {
      nodeSet.add(nid);
    }
  }

  // Ports belonging to selected platforms are implicitly covered by moving/copying those platforms
  const coveredNodeSet = new Set<EntityId>(nodeSet);
  const edgeSet = new Set<EntityId>();

  for (const pid of pSet) {
    const p = project.platforms[pid];
    if (!p) continue;
    for (const eid of [p.slotA.trackEdgeId, p.slotB.trackEdgeId]) {
      if (eid === UNBOUND_ID) continue;
      const e = project.trackEdges[eid];
      if (!e) continue;
      edgeSet.add(e.id);
      coveredNodeSet.add(e.sourceNodeId);
      coveredNodeSet.add(e.targetNodeId);
    }
  }

  // Include all TrackEdges whose BOTH endpoints are covered
  for (const e of Object.values(project.trackEdges)) {
    if (coveredNodeSet.has(e.sourceNodeId) && coveredNodeSet.has(e.targetNodeId)) {
      edgeSet.add(e.id);
    }
  }

  const annSet = new Set<EntityId>();
  for (const aid of raw.annotationIds ?? []) {
    if (project.annotations[aid]) {
      annSet.add(aid);
    }
  }

  return {
    platformIds: Array.from(pSet),
    nodeIds: Array.from(nodeSet),
    edgeIds: Array.from(edgeSet),
    annotationIds: Array.from(annSet),
  };
}

/** Union two SubgraphSelections cleanly */
export function mergeSubgraphSelections(
  project: RailLineProject,
  base: SubgraphSelection | null,
  added: SubgraphSelection,
): SubgraphSelection {
  return normalizeSubgraphSelection(project, {
    platformIds: [...(base?.platformIds ?? []), ...added.platformIds],
    nodeIds: [...(base?.nodeIds ?? []), ...added.nodeIds],
    annotationIds: [
      ...(base?.annotationIds ?? []),
      ...(added.annotationIds ?? []),
    ],
  });
}

/**
 * Symmetric-difference (XOR) toggle of a marquee box against an existing selection
 * (standard desktop Ctrl+marquee behavior: unselected items are added, already-selected items are removed).
 */
export function toggleSubgraphSelection(
  project: RailLineProject,
  base: SubgraphSelection | null,
  toggled: SubgraphSelection,
): SubgraphSelection {
  const pSet = new Set<EntityId>(base?.platformIds ?? []);
  for (const pid of toggled.platformIds) {
    if (pSet.has(pid)) pSet.delete(pid);
    else pSet.add(pid);
  }

  const nSet = new Set<EntityId>(base?.nodeIds ?? []);
  for (const nid of toggled.nodeIds) {
    if (nSet.has(nid)) nSet.delete(nid);
    else nSet.add(nid);
  }

  const aSet = new Set<EntityId>(base?.annotationIds ?? []);
  for (const aid of toggled.annotationIds ?? []) {
    if (aSet.has(aid)) aSet.delete(aid);
    else aSet.add(aid);
  }

  return normalizeSubgraphSelection(project, {
    platformIds: pSet,
    nodeIds: nSet,
    annotationIds: aSet,
  });
}

export type ToggleRangeItem =
  | { kind: 'platform'; id: EntityId }
  | { kind: 'pair'; id: EntityId }
  | { kind: 'node'; id: EntityId }
  | { kind: 'edge'; id: EntityId }
  | { kind: 'annotation'; id: EntityId };

/**
 * Toggle a single platform, pair, track node, track edge, or annotation into/out of
 * a draggable SubgraphSelection (for Ctrl+click additive multi-select).
 */
export function toggleSubgraphItem(
  project: RailLineProject,
  base: SubgraphSelection | null,
  item: ToggleRangeItem,
): SubgraphSelection {
  const pSet = new Set<EntityId>(base?.platformIds ?? []);
  const nSet = new Set<EntityId>(base?.nodeIds ?? []);
  const aSet = new Set<EntityId>(base?.annotationIds ?? []);

  if (item.kind === 'platform') {
    const group = expandCrossPlatformPairs(project, [item.id]);
    const allIn = group.size > 0 && Array.from(group).every((id) => pSet.has(id));
    if (allIn) {
      for (const id of group) pSet.delete(id);
    } else {
      for (const id of group) pSet.add(id);
    }
  } else if (item.kind === 'pair') {
    const pair = project.crossPlatformPairs[item.id];
    if (pair) {
      const ids = [pair.platformAId, pair.platformBId].filter(
        (id) => Boolean(project.platforms[id]),
      );
      const allIn = ids.length > 0 && ids.every((id) => pSet.has(id));
      if (allIn) {
        for (const id of ids) pSet.delete(id);
      } else {
        for (const id of ids) pSet.add(id);
      }
    }
  } else if (item.kind === 'node') {
    const node = project.trackNodes[item.id];
    if (node && node.kind !== 'port') {
      if (nSet.has(item.id)) nSet.delete(item.id);
      else nSet.add(item.id);
    }
  } else if (item.kind === 'edge') {
    const edge = project.trackEdges[item.id];
    if (edge) {
      // Platform edge -> toggle its bound platform(s); otherwise toggle its non-port endpoint nodes
      if (edge.edgeKind === 'platform') {
        const boundPlats = [
          edge.leftBinding?.platformId,
          edge.rightBinding?.platformId,
        ].filter((pid): pid is EntityId => Boolean(pid && project.platforms[pid]));
        const expanded = expandCrossPlatformPairs(project, boundPlats);
        const allIn =
          expanded.size > 0 && Array.from(expanded).every((id) => pSet.has(id));
        if (allIn) {
          for (const id of expanded) pSet.delete(id);
        } else {
          for (const id of expanded) pSet.add(id);
        }
      } else {
        const movableEnds = [edge.sourceNodeId, edge.targetNodeId].filter((nid) => {
          const n = project.trackNodes[nid];
          return Boolean(n && n.kind !== 'port');
        });
        const allIn =
          movableEnds.length > 0 && movableEnds.every((nid) => nSet.has(nid));
        if (allIn) {
          for (const nid of movableEnds) nSet.delete(nid);
        } else {
          for (const nid of movableEnds) nSet.add(nid);
        }
      }
    }
  } else if (item.kind === 'annotation') {
    if (project.annotations[item.id]) {
      if (aSet.has(item.id)) aSet.delete(item.id);
      else aSet.add(item.id);
    }
  }

  return normalizeSubgraphSelection(project, {
    platformIds: pSet,
    nodeIds: nSet,
    annotationIds: aSet,
  });
}

/**
 * Select all platforms, non-port track nodes, and internal track edges inside an integer grid rectangle.
 */
export function selectSubgraphInGridRect(
  project: RailLineProject,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): SubgraphSelection {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const rawPlatformIds: EntityId[] = [];
  for (const p of Object.values(project.platforms)) {
    if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
      rawPlatformIds.push(p.id);
    }
  }

  const nodeIds: EntityId[] = [];
  for (const n of Object.values(project.trackNodes)) {
    if (n.kind === 'port') continue;
    if (n.x >= minX && n.x <= maxX && n.y >= minY && n.y <= maxY) {
      nodeIds.push(n.id);
    }
  }

  const annotationIds: EntityId[] = [];
  for (const ann of Object.values(project.annotations)) {
    if (ann.x >= minX && ann.x <= maxX && ann.y >= minY && ann.y <= maxY) {
      annotationIds.push(ann.id);
    }
  }

  return normalizeSubgraphSelection(project, {
    platformIds: rawPlatformIds,
    nodeIds,
    annotationIds,
  });
}

/**
 * Translate a selected subgraph (platforms + non-port track nodes) by an integer grid delta.
 * Platform ports automatically stay synced and external edges stretch cleanly.
 */
export function moveSubgraphByGridDelta(
  project: RailLineProject,
  sel: SubgraphSelection,
  dx: number,
  dy: number,
): void {
  const idx = snapInt(dx);
  const idy = snapInt(dy);
  if (idx === 0 && idy === 0) return;

  const pSet = expandCrossPlatformPairs(project, sel.platformIds);
  for (const pid of pSet) {
    const p = project.platforms[pid];
    if (!p) continue;
    p.x = snapInt(p.x + idx);
    p.y = snapInt(p.y + idy);
  }

  for (const nid of sel.nodeIds) {
    const n = project.trackNodes[nid];
    if (!n || n.kind === 'port') continue;
    n.x = snapInt(n.x + idx);
    n.y = snapInt(n.y + idy);
  }

  for (const aid of sel.annotationIds ?? []) {
    const ann = project.annotations[aid];
    if (!ann) continue;
    ann.x = snapInt(ann.x + idx);
    ann.y = snapInt(ann.y + idy);
  }

  syncAllPlatformPorts(project);
}

/** Delete all platforms, internal edges, annotations, and isolated nodes in a SubgraphSelection cleanly */
export function deleteSubgraph(
  project: RailLineProject,
  sel: SubgraphSelection,
): void {
  const pSet = expandCrossPlatformPairs(project, sel.platformIds);
  for (const pid of pSet) {
    deletePlatform(project, pid);
  }
  for (const eid of sel.edgeIds) {
    if (project.trackEdges[eid]) {
      deleteTrackEdge(project, eid);
    }
  }
  for (const aid of sel.annotationIds ?? []) {
    delete project.annotations[aid];
  }
  for (const nid of sel.nodeIds) {
    const n = project.trackNodes[nid];
    if (!n) continue;
    const stillUsed = Object.values(project.trackEdges).some(
      (e) => e.sourceNodeId === nid || e.targetNodeId === nid,
    );
    if (!stillUsed) {
      delete project.trackNodes[nid];
    }
  }
  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
}

/**
 * Capture a detached, deep-cloned ClipboardSnapshot of a selected subgraph.
 * Lines are referenced (not duplicated) so pasted items remain on the same lineId.
 */
export function extractClipboardSnapshot(
  project: RailLineProject,
  sel: SubgraphSelection,
): ClipboardSnapshot | null {
  const pSet = expandCrossPlatformPairs(project, sel.platformIds);
  const edgeSet = new Set<EntityId>();
  const nodeSet = new Set<EntityId>();

  // Always include platform tracks attached to selected platforms
  for (const pid of pSet) {
    const p = project.platforms[pid];
    if (!p) continue;
    for (const eid of [p.slotA.trackEdgeId, p.slotB.trackEdgeId]) {
      if (eid !== UNBOUND_ID && project.trackEdges[eid]) {
        edgeSet.add(eid);
      }
    }
  }

  // Include selected non-port nodes and edges
  for (const nid of sel.nodeIds) {
    if (project.trackNodes[nid]) nodeSet.add(nid);
  }
  for (const eid of sel.edgeIds) {
    if (project.trackEdges[eid]) edgeSet.add(eid);
  }

  // Include all endpoints of selected edges
  for (const eid of edgeSet) {
    const e = project.trackEdges[eid];
    if (!e) continue;
    if (project.trackNodes[e.sourceNodeId]) nodeSet.add(e.sourceNodeId);
    if (project.trackNodes[e.targetNodeId]) nodeSet.add(e.targetNodeId);
  }

  // Also capture any extra non-platform edges connecting two already-selected nodes
  for (const e of Object.values(project.trackEdges)) {
    if (nodeSet.has(e.sourceNodeId) && nodeSet.has(e.targetNodeId)) {
      edgeSet.add(e.id);
    }
  }

  const annIds = (sel.annotationIds ?? []).filter((id) => Boolean(project.annotations[id]));

  if (pSet.size === 0 && nodeSet.size === 0 && edgeSet.size === 0 && annIds.length === 0) {
    return null;
  }

  // Gather referenced LineNodes and Stations (never UNBOUND_ID = 0!)
  const lnSet = new Set<EntityId>();
  for (const pid of pSet) {
    const p = project.platforms[pid];
    if (p && p.lineNodeId !== UNBOUND_ID && project.lineNodes[p.lineNodeId]) {
      lnSet.add(p.lineNodeId);
    }
  }

  const stationSet = new Set<EntityId>();
  for (const lnId of lnSet) {
    const ln = project.lineNodes[lnId];
    if (ln && ln.stationId !== UNBOUND_ID && project.stations[ln.stationId]) {
      stationSet.add(ln.stationId);
    }
  }

  const pairList: CrossPlatformPair[] = [];
  for (const pair of Object.values(project.crossPlatformPairs)) {
    if (pSet.has(pair.platformAId) && pSet.has(pair.platformBId)) {
      pairList.push(pair);
    }
  }

  const snapshot: ClipboardSnapshot = {
    stations: Array.from(stationSet).map((id) => project.stations[id]),
    lineNodes: Array.from(lnSet).map((id) => project.lineNodes[id]),
    platforms: Array.from(pSet).map((id) => project.platforms[id]),
    crossPlatformPairs: pairList,
    trackNodes: Array.from(nodeSet).map((id) => project.trackNodes[id]),
    trackEdges: Array.from(edgeSet).map((id) => project.trackEdges[id]),
    annotations: annIds.map((id) => project.annotations[id]),
  };

  return JSON.parse(JSON.stringify(snapshot)) as ClipboardSnapshot;
}

/** Compute the bounding-box center (in grid coordinates) of a ClipboardSnapshot */
export function getClipboardSnapshotCenter(
  snapshot: ClipboardSnapshot,
): GridVec | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of snapshot.platforms) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  for (const n of snapshot.trackNodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }
  for (const a of snapshot.annotations ?? []) {
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
  };
}

/**
 * Paste a ClipboardSnapshot into the project at integer grid offset (dx, dy),
 * remapping every cloned EntityId cleanly while keeping Line references intact.
 */
export function pasteClipboardSnapshot(
  project: RailLineProject,
  snapshot: ClipboardSnapshot,
  offsetX = 4,
  offsetY = 4,
): SubgraphSelection {
  const dx = snapInt(offsetX);
  const dy = snapInt(offsetY);

  const idMap = new Map<EntityId, EntityId>();
  const allocMapped = (oldId: EntityId): EntityId => {
    const existing = idMap.get(oldId);
    if (existing !== undefined) return existing;
    const fresh = allocId(project);
    idMap.set(oldId, fresh);
    return fresh;
  };
  const remapRef = (oldId: EntityId): EntityId => {
    if (oldId === UNBOUND_ID) return UNBOUND_ID;
    return idMap.get(oldId) ?? UNBOUND_ID;
  };

  // Pre-allocate all new IDs so cross-references resolve in a single pass
  for (const st of snapshot.stations) allocMapped(st.id);
  for (const ln of snapshot.lineNodes) allocMapped(ln.id);
  for (const p of snapshot.platforms) allocMapped(p.id);
  for (const pair of snapshot.crossPlatformPairs) allocMapped(pair.id);
  for (const n of snapshot.trackNodes) allocMapped(n.id);
  for (const e of snapshot.trackEdges) allocMapped(e.id);

  // 1) Stations
  for (const st of snapshot.stations) {
    const newId = idMap.get(st.id)!;
    project.stations[newId] = {
      ...st,
      id: newId,
      labelOffset: { ...st.labelOffset },
      hubFrame: st.hubFrame ? { ...st.hubFrame } : undefined,
      notes: st.notes.map((note) => ({
        ...note,
        id: allocId(project),
        offset: { ...note.offset },
      })),
    };
  }

  // 2) LineNodes (keep existing lineId if still valid, remap stationId)
  for (const ln of snapshot.lineNodes) {
    const newId = idMap.get(ln.id)!;
    const keepLineId =
      ln.lineId !== UNBOUND_ID && project.lines[ln.lineId]
        ? ln.lineId
        : UNBOUND_ID;
    project.lineNodes[newId] = {
      id: newId,
      lineId: keepLineId,
      stationId: remapRef(ln.stationId),
    };
  }

  // 3) Platforms
  const newPlatformIds: EntityId[] = [];
  for (const p of snapshot.platforms) {
    const newId = idMap.get(p.id)!;
    newPlatformIds.push(newId);
    project.platforms[newId] = {
      ...p,
      id: newId,
      lineNodeId: remapRef(p.lineNodeId),
      x: snapInt(p.x + dx),
      y: snapInt(p.y + dy),
      visualOffsetPx: p.visualOffsetPx ? { ...p.visualOffsetPx } : undefined,
      slotA: {
        ...p.slotA,
        trackEdgeId: remapRef(p.slotA.trackEdgeId),
        bondedToPlatformId: remapRef(p.slotA.bondedToPlatformId),
      },
      slotB: {
        ...p.slotB,
        trackEdgeId: remapRef(p.slotB.trackEdgeId),
        bondedToPlatformId: remapRef(p.slotB.bondedToPlatformId),
      },
    };
  }

  // 4) CrossPlatformPairs
  for (const pair of snapshot.crossPlatformPairs) {
    const newId = idMap.get(pair.id)!;
    const newA = idMap.get(pair.platformAId);
    const newB = idMap.get(pair.platformBId);
    if (!newA || !newB) continue;
    project.crossPlatformPairs[newId] = {
      ...pair,
      id: newId,
      platformAId: newA,
      platformBId: newB,
    };
  }

  // 5) TrackNodes
  const newNonPortNodeIds: EntityId[] = [];
  for (const n of snapshot.trackNodes) {
    const newId = idMap.get(n.id)!;
    if (n.kind !== 'port') newNonPortNodeIds.push(newId);
    project.trackNodes[newId] = {
      ...n,
      id: newId,
      x: snapInt(n.x + dx),
      y: snapInt(n.y + dy),
      attachedTrackEdge:
        n.attachedTrackEdge && idMap.has(n.attachedTrackEdge.trackEdgeId)
          ? {
              trackEdgeId: idMap.get(n.attachedTrackEdge.trackEdgeId)!,
              end: n.attachedTrackEdge.end,
            }
          : undefined,
      portal: n.portal ? { ...n.portal } : undefined,
    };
  }

  // 6) TrackEdges
  const newEdgeIds: EntityId[] = [];
  for (const e of snapshot.trackEdges) {
    const newId = idMap.get(e.id)!;
    const newSrc = idMap.get(e.sourceNodeId);
    const newTgt = idMap.get(e.targetNodeId);
    if (!newSrc || !newTgt) continue;
    newEdgeIds.push(newId);

    const keepLineId =
      e.lineId !== UNBOUND_ID && project.lines[e.lineId]
        ? e.lineId
        : UNBOUND_ID;

    project.trackEdges[newId] = {
      ...e,
      id: newId,
      sourceNodeId: newSrc,
      targetNodeId: newTgt,
      lineId: keepLineId,
      sharedLineIds: e.sharedLineIds ? [...e.sharedLineIds] : undefined,
      leftBinding:
        e.leftBinding && idMap.has(e.leftBinding.platformId)
          ? {
              platformId: idMap.get(e.leftBinding.platformId)!,
              slot: e.leftBinding.slot,
            }
          : null,
      rightBinding:
        e.rightBinding && idMap.has(e.rightBinding.platformId)
          ? {
              platformId: idMap.get(e.rightBinding.platformId)!,
              slot: e.rightBinding.slot,
            }
          : null,
    };
  }

  // 7) Canvas Annotations
  const newAnnotationIds: EntityId[] = [];
  for (const ann of snapshot.annotations ?? []) {
    const newId = allocId(project);
    newAnnotationIds.push(newId);
    const keepLineId =
      ann.lineId !== UNBOUND_ID && project.lines[ann.lineId]
        ? ann.lineId
        : UNBOUND_ID;
    project.annotations[newId] = {
      ...ann,
      id: newId,
      x: snapInt(ann.x + dx),
      y: snapInt(ann.y + dy),
      lineId: keepLineId,
    };
  }

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);

  return {
    platformIds: newPlatformIds,
    nodeIds: newNonPortNodeIds,
    edgeIds: newEdgeIds,
    annotationIds: newAnnotationIds,
  };
}
