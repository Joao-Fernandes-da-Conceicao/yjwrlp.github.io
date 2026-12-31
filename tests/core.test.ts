import { describe, expect, it } from 'vitest';
import {
  allocId,
  createEmptyProject,
  UNBOUND_ID,
} from '../src/core/schema/types';
import {
  BUFFER_ORIENTATIONS,
  computeOctilinearGridPoints,
  computeParallelTrackWaypoints,
  getCrossPlatformPairEffectiveThickness,
  getOrientationVectors,
  getPlatformAxialSpan,
  getPlatformEffectiveThickness,
  inferArrowAngle,
  inferBufferAngle,
  normalizeBufferOrientation,
  ORIENTATIONS,
  syncAllPlatformPorts,
  trimPolylineEnds,
} from '../src/core/geometry/grid';
import {
  autoBindLinesByColorAndConnectivity,
  buildUnifiedElevationRenderOrder,
  computeAllLineDistanceSummaries,
  derivePlatformTopology,
  extractTrackChains,
  parseDistanceMeters,
} from '../src/core/topology/analysis';
import {
  appendAdjacentPlatform,
  connectDoubleTrackParallel,
  connectGridPointsOctilinear,
  deleteLineNode,
  deletePlatform,
  groupPlatformsIntoStation,
  insertCrossoverAtGrid,
  mergeVirtualNode,
  placeStationTemplate,
  pruneEmptyHierarchy,
  splitTrackEdgeAtGrid,
  upgradeIslandToSpanish,
} from '../src/core/macros/templates';
import {
  extractClipboardSnapshot,
  getClipboardSnapshotCenter,
  moveSubgraphByGridDelta,
  pasteClipboardSnapshot,
  selectSubgraphInGridRect,
  toggleSubgraphItem,
  toggleSubgraphSelection,
} from '../src/core/macros/clipboard';
import { createDemoProject } from '../src/presets/demoProject';
import { compareZhNatural } from '../src/core/utils/sort';

describe('Core integer-grid platform & track model', () => {
  it('supports odd car counts (e.g. 7-car platforms) with strictly integer center & outer-snapped integer ports', () => {
    const project = createEmptyProject();
    // Explicitly test 1 grid/car (exact 7-grid odd platform)
    project.settings.gridsPerCar = 1;
    const lineId = allocId(project);
    project.lines[lineId] = {
      id: lineId,
      name: '重庆5号线',
      color: '#00a0e9',
      textColor: 'white',
      carCount: 7,
      defaultStyle: 'solid',
    };

    const res = placeStationTemplate(project, {
      preset: 'island',
      x: 10,
      y: 10,
      angle: 0,
      lineId,
    });

    const p = project.platforms[res.platformIds[0]];
    expect(Number.isInteger(p.x)).toBe(true);
    expect(Number.isInteger(p.y)).toBe(true);

    const span = getPlatformAxialSpan(project, p);
    expect(span.gridLength).toBe(7);
    expect(span.startAxial).toBe(-3.5);
    expect(span.endAxial).toBe(3.5);
    expect(span.portStartAxial).toBe(-4);
    expect(span.portEndAxial).toBe(4);

    // Every generated TrackNode must have integer coordinates
    for (const node of Object.values(project.trackNodes)) {
      expect(Number.isInteger(node.x)).toBe(true);
      expect(Number.isInteger(node.y)).toBe(true);
    }

    const edgeA = project.trackEdges[p.slotA.trackEdgeId];
    expect(project.trackNodes[edgeA.sourceNodeId].x).toBe(6);
    expect(project.trackNodes[edgeA.targetNodeId].x).toBe(14);
    expect(project.trackNodes[edgeA.sourceNodeId].y).toBe(8);

    // Also verify default elongated scale (1.5 grids/car -> 10.5 grids, integer ports ±6)
    project.settings.gridsPerCar = 1.5;
    syncAllPlatformPorts(project);
    const elongatedSpan = getPlatformAxialSpan(project, p);
    expect(elongatedSpan.gridLength).toBe(10.5);
    expect(elongatedSpan.portStartAxial).toBe(-6);
    expect(elongatedSpan.portEndAxial).toBe(6);
    expect(project.trackNodes[edgeA.sourceNodeId].x).toBe(4);
    expect(project.trackNodes[edgeA.targetNodeId].x).toBe(16);
  });

  it('derives side vs island vs standalone from slot occupancy and supports Spanish-solution dual bindings', () => {
    const project = createEmptyProject();
    const res = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 20,
      carCount: 6,
      color: '#d99600',
    });

    const islandId = res.platformIds[0];
    expect(derivePlatformTopology(project, project.platforms[islandId]).derivedType).toBe('island');
    expect(derivePlatformTopology(project, project.platforms[islandId]).isSpanishPart).toBe(false);

    // Upgrade to Spanish solution in-place
    const outerIds = upgradeIslandToSpanish(project, islandId);
    expect(outerIds).toHaveLength(2);

    const islandTopo = derivePlatformTopology(project, project.platforms[islandId]);
    expect(islandTopo.derivedType).toBe('island');
    expect(islandTopo.isSpanishPart).toBe(true);

    for (const oid of outerIds) {
      const outerTopo = derivePlatformTopology(project, project.platforms[oid]);
      expect(outerTopo.derivedType).toBe('side');
      expect(outerTopo.isSpanishPart).toBe(true);
    }

    // Deleting one outer platform should NOT delete the shared track edge!
    const sharedEdgeId = project.platforms[islandId].slotA.trackEdgeId;
    deletePlatform(project, outerIds[0]);
    expect(project.trackEdges[sharedEdgeId]).toBeDefined();
    expect(derivePlatformTopology(project, project.platforms[islandId]).derivedType).toBe('island');
  });

  it('handles CrossPlatformPair unequal lengths (6 vs 7) with align_a, center, and align_b cleanly', () => {
    const project = createEmptyProject();
    project.settings.gridsPerCar = 1;
    const res = placeStationTemplate(project, {
      preset: 'cross_platform',
      x: 20,
      y: 20,
      carCount: 6,
      carCountB: 7,
      color: '#1d6fd6',
      colorB: '#ea580c',
      alignment: 'align_a',
      isSeparated: true,
    });

    const pairId = res.crossPlatformPairId!;
    const pair = project.crossPlatformPairs[pairId];
    const pA = project.platforms[pair.platformAId];
    const pB = project.platforms[pair.platformBId];

    expect(pair.isSeparated).toBe(true);
    expect(getPlatformAxialSpan(project, pA).startAxial).toBe(-3.5);
    expect(getPlatformAxialSpan(project, pB).startAxial).toBe(-3.5);
    expect(getPlatformAxialSpan(project, pA).endAxial).toBe(2.5);
    expect(getPlatformAxialSpan(project, pB).endAxial).toBe(3.5);

    pair.alignment = 'align_b';
    syncAllPlatformPorts(project);
    expect(getPlatformAxialSpan(project, pA).endAxial).toBe(3.5);
    expect(getPlatformAxialSpan(project, pB).endAxial).toBe(3.5);
    expect(getPlatformAxialSpan(project, pA).startAxial).toBe(-2.5);

    for (const node of Object.values(project.trackNodes)) {
      expect(Number.isInteger(node.x)).toBe(true);
      expect(Number.isInteger(node.y)).toBe(true);
    }
  });

  it('creates 2 movable integer 45° narrowing virtual nodes and upgrades virtual -> turnout on crossover insertion', () => {
    const project = createEmptyProject();
    const ptsNear = computeOctilinearGridPoints({ x: 10, y: 8 }, { x: 20, y: 9 }, 'near_source');
    expect(ptsNear).toEqual([
      { x: 10, y: 8 },
      { x: 12, y: 8 },
      { x: 13, y: 9 },
      { x: 20, y: 9 },
    ]);

    const ptsMid = computeOctilinearGridPoints({ x: 10, y: 8 }, { x: 20, y: 9 }, 'midpoint');
    expect(ptsMid).toEqual([
      { x: 10, y: 8 },
      { x: 14, y: 8 },
      { x: 15, y: 9 },
      { x: 20, y: 9 },
    ]);

    const ptsTarget = computeOctilinearGridPoints({ x: 10, y: 8 }, { x: 20, y: 9 }, 'near_target');
    expect(ptsTarget).toEqual([
      { x: 10, y: 8 },
      { x: 17, y: 8 },
      { x: 18, y: 9 },
      { x: 20, y: 9 },
    ]);

    // Draw two parallel tracks y = 9 and y = 11
    connectGridPointsOctilinear(project, { x: 0, y: 9 }, { x: 20, y: 9 }, { color: '#1d6fd6' });
    connectGridPointsOctilinear(project, { x: 0, y: 11 }, { x: 20, y: 11 }, { color: '#1d6fd6' });

    const edgeTop = Object.values(project.trackEdges)[0];
    const vNode = splitTrackEdgeAtGrid(project, edgeTop.id, 5, 9, 'virtual');
    expect(vNode?.kind).toBe('virtual');

    // Insert crossover around x=12, y=10 => creates turnouts (degree >= 3)
    insertCrossoverAtGrid(project, 12, 10, 'single_backslash', '#1d6fd6');
    const turnouts = Object.values(project.trackNodes).filter((n) => n.kind === 'turnout');
    expect(turnouts.length).toBeGreaterThanOrEqual(2);

    // Merging degree-2 virtual node simplifies back cleanly
    expect(mergeVirtualNode(project, vNode!.id)).toBe(true);
    expect(project.trackNodes[vNode!.id]).toBeUndefined();
  });

  it('never uses UNBOUND_ID (0) as grouping key and binds same-color connected components on explicit click', () => {
    const project = createEmptyProject();

    // Two DISCONNECTED cyan unbound (lineId = 0) platforms -> must NOT merge because both are 0!
    placeStationTemplate(project, {
      preset: 'island',
      x: 10,
      y: 10,
      lineId: UNBOUND_ID,
      color: '#0e7490',
      carCount: 4,
      createStation: false,
    });
    placeStationTemplate(project, {
      preset: 'island',
      x: 40,
      y: 10,
      lineId: UNBOUND_ID,
      color: '#0e7490',
      carCount: 4,
      createStation: false,
    });

    // Neither is auto-bound before explicit click
    expect(Object.keys(project.lines)).toHaveLength(0);

    const report = autoBindLinesByColorAndConnectivity(project);
    // Two disconnected components => 2 distinct new positive LineEntity IDs!
    expect(report.createdLineIds).toHaveLength(2);
    expect(report.createdLineIds.every((id) => id > 0)).toBe(true);
    expect(report.conflicts).toHaveLength(0);
  });

  it('builds demo project with valid TrackChains, portals, and all integer TrackNodes', () => {
    const demo = createDemoProject();
    const chains = extractTrackChains(demo);
    expect(chains.length).toBeGreaterThan(5);

    const portals = Object.values(demo.trackNodes).filter((n) => n.kind === 'portal');
    expect(portals.length).toBe(4);

    for (const node of Object.values(demo.trackNodes)) {
      expect(Number.isInteger(node.x)).toBe(true);
      expect(Number.isInteger(node.y)).toBe(true);
    }
  });

  it('deletes a LineNode cleanly (soft-unbinds platforms to 0 by default, or cascades platforms)', () => {
    const project = createEmptyProject();
    const lineId = allocId(project);
    project.lines[lineId] = {
      id: lineId,
      name: '1号线',
      color: '#e5a100',
      textColor: 'black',
      carCount: 6,
      defaultStyle: 'solid',
    };

    const res = placeStationTemplate(project, {
      preset: 'double_side',
      x: 15,
      y: 15,
      lineId,
    });
    const lnId = res.lineNodeIds[0];
    expect(project.lineNodes[lnId]).toBeDefined();

    // Soft delete: LineNode removed, member platforms preserved & unbound to 0 with color/textColor intact
    deleteLineNode(project, lnId, false);
    expect(project.lineNodes[lnId]).toBeUndefined();
    for (const pid of res.platformIds) {
      const p = project.platforms[pid];
      expect(p).toBeDefined();
      expect(p.lineNodeId).toBe(UNBOUND_ID);
      expect(p.color).toBe('#e5a100');
      expect(p.textColor).toBe('black');
    }

    // Cascade delete: removes LineNode and all its platforms
    const res2 = placeStationTemplate(project, {
      preset: 'spanish',
      x: 35,
      y: 15,
      lineId,
    });
    const ln2Id = res2.lineNodeIds[0];
    deleteLineNode(project, ln2Id, true);
    expect(project.lineNodes[ln2Id]).toBeUndefined();
    for (const pid of res2.platformIds) {
      expect(project.platforms[pid]).toBeUndefined();
    }
  });

  it('orders tracks and platforms uniformly by elevation/zLayer (upper track over lower platform & vice versa)', () => {
    const project = createEmptyProject();
    // Low platform at zLayer = -3
    const lowPlatRes = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 20,
      zLayer: -3,
      color: '#c81e1e',
    });
    // High platform at zLayer = -1
    const highPlatRes = placeStationTemplate(project, {
      preset: 'island',
      x: 22,
      y: 22,
      zLayer: -1,
      color: '#1d6fd6',
    });
    // Crossing track at elevation = -2 (STRICTLY between low platform -3 and high platform -1!)
    const midEdges = connectGridPointsOctilinear(
      project,
      { x: 20, y: 10 },
      { x: 20, y: 30 },
      { elevation: -2, color: '#15803d' },
    );

    const order = buildUnifiedElevationRenderOrder(project);
    const lowPlatIdx = order.findIndex(
      (i) => i.kind === 'platform' && i.id === lowPlatRes.platformIds[0],
    );
    const midTrackIdx = order.findIndex(
      (i) => i.kind === 'track_chain' && i.chain.edgeIds.includes(midEdges[0]),
    );
    const highPlatIdx = order.findIndex(
      (i) => i.kind === 'platform' && i.id === highPlatRes.platformIds[0],
    );

    expect(lowPlatIdx).toBeGreaterThanOrEqual(0);
    expect(midTrackIdx).toBeGreaterThan(lowPlatIdx); // -2 track draws ABOVE -3 platform!
    expect(highPlatIdx).toBeGreaterThan(midTrackIdx); // -1 platform draws ABOVE -2 track!
  });

  it('supports marquee range selection, batch integer-grid move, and ID-remapped copy/paste', () => {
    const project = createEmptyProject();
    const lineA = allocId(project);
    project.lines[lineA] = {
      id: lineA,
      name: '1号线',
      color: '#e5a100',
      textColor: 'black',
      carCount: 6,
      defaultStyle: 'solid',
    };

    const st = placeStationTemplate(project, {
      preset: 'spanish',
      x: 10,
      y: 10,
      lineId: lineA,
      stationName: '公园前',
    });
    const portR =
      project.trackNodes[project.trackEdges[st.trackEdgeIds[0]].targetNodeId];
    connectGridPointsOctilinear(
      project,
      { x: portR.x, y: portR.y },
      { x: portR.x + 8, y: portR.y + 1 },
      { lineId: lineA, bias: 'near_source' },
    );

    const origPlatCount = Object.keys(project.platforms).length;
    const origEdgeCount = Object.keys(project.trackEdges).length;

    // Also add a distance annotation inside the marquee box
    const distId = allocId(project);
    project.annotations[distId] = {
      id: distId,
      kind: 'distance',
      text: '1380',
      x: 18,
      y: 8,
      angle: 0,
      lineId: lineA,
      color: '#475569',
    };

    // 1) Marquee select whole Spanish station + attached narrowing virtual nodes + distance annotation
    const sel = selectSubgraphInGridRect(project, 0, 0, 35, 25);
    expect(sel.platformIds).toHaveLength(3);
    expect(sel.nodeIds.length).toBeGreaterThanOrEqual(2);
    expect(sel.edgeIds.length).toBeGreaterThanOrEqual(4);
    expect(sel.annotationIds).toEqual([distId]);

    // 2) Copy & paste at (+10, +20)
    const snap = extractClipboardSnapshot(project, sel);
    expect(snap).not.toBeNull();
    const pasted = pasteClipboardSnapshot(project, snap!, 10, 20);

    expect(pasted.platformIds).toHaveLength(3);
    expect(pasted.annotationIds).toHaveLength(1);
    const pastedAnn = project.annotations[pasted.annotationIds![0]];
    expect(pastedAnn.text).toBe('1380');
    expect(pastedAnn.x).toBe(28);
    expect(pastedAnn.y).toBe(28);
    expect(pastedAnn.lineId).toBe(lineA);
    expect(Object.keys(project.platforms).length).toBe(origPlatCount * 2);
    expect(Object.keys(project.trackEdges).length).toBe(origEdgeCount * 2);

    // Zero ID collision between original & pasted platforms, and Line ref preserved!
    const origSet = new Set(sel.platformIds);
    for (const pid of pasted.platformIds) {
      expect(origSet.has(pid)).toBe(false);
      const p = project.platforms[pid];
      expect(Number.isInteger(p.x)).toBe(true);
      expect(Number.isInteger(p.y)).toBe(true);
      expect(project.lineNodes[p.lineNodeId].lineId).toBe(lineA);
    }

    // 3) Batch move pasted subgraph by (+5, -2)
    const beforeX = project.platforms[pasted.platformIds[0]].x;
    const beforeY = project.platforms[pasted.platformIds[0]].y;
    moveSubgraphByGridDelta(project, pasted, 5, -2);
    expect(project.platforms[pasted.platformIds[0]].x).toBe(beforeX + 5);
    expect(project.platforms[pasted.platformIds[0]].y).toBe(beforeY - 2);
  });

  it('recursively prunes empty LineNodes and Stations on delete/rebind without scanning unrelated entities', () => {
    const project = createEmptyProject();

    // Unrelated pre-existing empty Station & empty LineNode — must NOT be touched (no global scan!)
    const unrelatedStId = allocId(project);
    project.stations[unrelatedStId] = {
      id: unrelatedStId,
      name: '未触及空站',
      labelOffset: { x: 0, y: -4 },
      notes: [],
    };
    const unrelatedLnId = allocId(project);
    project.lineNodes[unrelatedLnId] = {
      id: unrelatedLnId,
      stationId: UNBOUND_ID,
      lineId: UNBOUND_ID,
    };

    // 1) Deleting the last platform of a station prunes its LineNode AND its Station recursively
    const st1 = placeStationTemplate(project, {
      preset: 'island',
      x: 10,
      y: 10,
      stationName: '单站台站',
    });
    deletePlatform(project, st1.platformIds[0]);
    expect(project.lineNodes[st1.lineNodeIds[0]]).toBeUndefined();
    expect(project.stations[st1.stationId]).toBeUndefined();
    // Unrelated empty entities remain untouched!
    expect(project.stations[unrelatedStId]).toBeDefined();
    expect(project.lineNodes[unrelatedLnId]).toBeDefined();

    // 2) Rebinding Platform from Source Station -> Target Station prunes vacated Source LineNode & Station
    const src = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 10,
      stationName: '源车站',
    });
    const dst = placeStationTemplate(project, {
      preset: 'island',
      x: 40,
      y: 10,
      stationName: '目标车站',
    });
    const srcPlat = project.platforms[src.platformIds[0]];
    const oldLnId = srcPlat.lineNodeId;
    srcPlat.lineNodeId = dst.lineNodeIds[0];
    pruneEmptyHierarchy(project, [oldLnId, dst.lineNodeIds[0]], []);

    expect(project.lineNodes[oldLnId]).toBeUndefined();
    expect(project.stations[src.stationId]).toBeUndefined();
    expect(project.lineNodes[dst.lineNodeIds[0]]).toBeDefined();
    expect(project.stations[dst.stationId]).toBeDefined();

    // 3) Rebinding a LineNode to a newly grouped station prunes the vacated source station
    const solo = placeStationTemplate(project, {
      preset: 'double_side',
      x: 60,
      y: 10,
      stationName: '将被搬空车站',
    });
    const newStationId = groupPlatformsIntoStation(
      project,
      solo.platformIds,
      '迁移目标新站',
    );
    expect(newStationId).not.toBeNull();
    expect(project.stations[solo.stationId]).toBeUndefined();
    expect(project.stations[newStationId!]).toBeDefined();
  });

  it('supports double-island 3-track (凉帽山) & incremental shared-track platform assembly using pure 1/2-slot primitives', () => {
    const project = createEmptyProject();
    const res = placeStationTemplate(project, {
      preset: 'double_island_3track',
      x: 20,
      y: 20,
      carCount: 6,
      color: '#ec4899',
      stationName: '凉帽山',
    });

    expect(res.platformIds).toHaveLength(2);
    expect(res.trackEdgeIds).toHaveLength(3);

    const [pAId, pBId] = res.platformIds;
    const [t1Id, t2Id, t3Id] = res.trackEdgeIds;

    // Cross-section strictly integer: Track1 y=16, IslandA y=18, Shared Track2 y=20, IslandB y=22, Track3 y=24
    expect(project.platforms[pAId].y).toBe(18);
    expect(project.platforms[pBId].y).toBe(22);
    expect(project.trackNodes[project.trackEdges[t1Id].sourceNodeId].y).toBe(16);
    expect(project.trackNodes[project.trackEdges[t2Id].sourceNodeId].y).toBe(20);
    expect(project.trackNodes[project.trackEdges[t3Id].sourceNodeId].y).toBe(24);

    // Center track is dual-bound to both islands and recognized as double_island shared track
    const t2 = project.trackEdges[t2Id];
    expect(t2.leftBinding?.platformId).toBe(pAId);
    expect(t2.rightBinding?.platformId).toBe(pBId);
    const topoA = derivePlatformTopology(project, project.platforms[pAId]);
    expect(topoA.derivedType).toBe('island');
    expect(topoA.sharedTrackRole).toBe('double_island');

    // Deleting Island A safely keeps Island B AND preserves the shared center track t2!
    deletePlatform(project, pAId);
    expect(project.trackEdges[t2Id]).toBeDefined();
    expect(project.platforms[pBId]).toBeDefined();
    expect(derivePlatformTopology(project, project.platforms[pBId]).derivedType).toBe('island');

    // Incremental assembly: from remaining Island B, append a new island on slotB => back to double-island 3-track!
    const pCId = appendAdjacentPlatform(project, pBId, 'slotB', 'island');
    expect(pCId).not.toBeNull();
    expect(project.platforms[pCId!].y).toBe(26);
    expect(derivePlatformTopology(project, project.platforms[pCId!]).derivedType).toBe('island');
    expect(derivePlatformTopology(project, project.platforms[pCId!]).sharedTrackRole).toBe('double_island');

    // Also test double_island_4track & island_side_3track presets keep all nodes strictly integer
    const di4 = placeStationTemplate(project, { preset: 'double_island_4track', x: 60, y: 20 });
    expect(di4.platformIds).toHaveLength(2);
    expect(di4.trackEdgeIds).toHaveLength(4);

    const is3 = placeStationTemplate(project, { preset: 'island_side_3track', x: 60, y: 40 });
    expect(is3.platformIds).toHaveLength(2);
    expect(is3.trackEdgeIds).toHaveLength(3);

    for (const node of Object.values(project.trackNodes)) {
      expect(Number.isInteger(node.x)).toBe(true);
      expect(Number.isInteger(node.y)).toBe(true);
    }
  });

  it('sorts Chinese line and station names by OS-standard Pinyin + natural numeric order', () => {
    const lineNames = ['10号线', '2号线', '18号线', '1号线'];
    const sortedLines = [...lineNames].sort(compareZhNatural);
    expect(sortedLines).toEqual(['1号线', '2号线', '10号线', '18号线']);

    const stationNames = ['体育西', '公园前', '农讲所', '区庄', '宝体'];
    const sortedStations = [...stationNames].sort(compareZhNatural);
    // Pinyin order: baoti < gongyuanqian < nongjiangsuo < ... < tiyuxi
    expect(sortedStations[0]).toBe('宝体');
    expect(sortedStations[1]).toBe('公园前');
    expect(sortedStations[2]).toBe('农讲所');
    expect(sortedStations[sortedStations.length - 1]).toBe('体育西');
  });

  it('supports 90-degree orthogonal track routing (HV, VH, Z) and concentric double-track corners', () => {
    // Even when |dx| === |dy| (45° diagonal endpoints), 90° modes must strictly bend at 90°
    const hvDiag = computeOctilinearGridPoints({ x: 0, y: 0 }, { x: 6, y: 6 }, 'ortho_hv');
    expect(hvDiag).toEqual([
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 6 },
    ]);

    const vhDiag = computeOctilinearGridPoints({ x: 0, y: 0 }, { x: 6, y: 6 }, 'ortho_vh');
    expect(vhDiag).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 6 },
      { x: 6, y: 6 },
    ]);

    // Z-shaped 90° orthogonal dogleg lands 2 movable intermediate bend vertices
    const zHoriz = computeOctilinearGridPoints({ x: 0, y: 0 }, { x: 10, y: 4 }, 'ortho_z');
    expect(zHoriz).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 4 },
      { x: 10, y: 4 },
    ]);

    const zVert = computeOctilinearGridPoints({ x: 0, y: 0 }, { x: 4, y: 10 }, 'ortho_z');
    expect(zVert).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 5 },
      { x: 4, y: 5 },
      { x: 4, y: 10 },
    ]);

    // Concentric 90° double-track parallel keeps exact 2-grid separation on BOTH legs without crossing
    const parallelHV = computeParallelTrackWaypoints({ x: 0, y: 0 }, { x: 10, y: 6 }, 'ortho_hv');
    expect(parallelHV).toEqual([
      [
        { x: 0, y: -1 },
        { x: 11, y: -1 },
        { x: 11, y: 6 },
      ],
      [
        { x: 0, y: 1 },
        { x: 9, y: 1 },
        { x: 9, y: 6 },
      ],
    ]);

    const parallelZ = computeParallelTrackWaypoints({ x: 0, y: 0 }, { x: 10, y: 4 }, 'ortho_z');
    expect(parallelZ).toEqual([
      [
        { x: 0, y: -1 },
        { x: 6, y: -1 },
        { x: 6, y: 3 },
        { x: 10, y: 3 },
      ],
      [
        { x: 0, y: 1 },
        { x: 4, y: 1 },
        { x: 4, y: 5 },
        { x: 10, y: 5 },
      ],
    ]);

    // Integration: committing a 90° track creates real VirtualNodes and chains cleanly
    const project = createEmptyProject();
    const edgeIds = connectDoubleTrackParallel(
      project,
      { x: 0, y: 0 },
      { x: 10, y: 6 },
      { bias: 'ortho_hv', color: '#2563eb' },
    );
    expect(edgeIds).toHaveLength(4); // 2 edges per L-track
    const chains = extractTrackChains(project);
    expect(chains).toHaveLength(2);
    expect(chains.every((c) => c.nodeIds.length === 3)).toBe(true);
  });

  it('supports per-platform & cross-platform width override with global fallback and integer track auto-expansion', () => {
    const project = createEmptyProject();
    const islandRes = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 20,
      carCount: 6,
    });
    const islandId = islandRes.platformIds[0];
    const island = project.platforms[islandId];

    // Defaults to global islandRenderThickness (1.85) with tracks at ±2 (y=18, y=22)
    expect(getPlatformEffectiveThickness(project, island)).toBe(
      project.settings.islandRenderThickness,
    );
    const edgeA = project.trackEdges[island.slotA.trackEdgeId];
    const edgeB = project.trackEdges[island.slotB.trackEdgeId];
    expect(project.trackNodes[edgeA.sourceNodeId].y).toBe(18);
    expect(project.trackNodes[edgeB.sourceNodeId].y).toBe(22);

    // Override island thickness to a very wide 6 grids -> tracks automatically expand outward to ±4 (y=16, y=24)
    island.overrideThickness = 6;
    syncAllPlatformPorts(project);
    expect(getPlatformEffectiveThickness(project, island)).toBe(6);
    expect(project.trackNodes[edgeA.sourceNodeId].y).toBe(16);
    expect(project.trackNodes[edgeB.sourceNodeId].y).toBe(24);
    expect(Number.isInteger(project.trackNodes[edgeA.sourceNodeId].y)).toBe(true);
    expect(Number.isInteger(project.trackNodes[edgeB.sourceNodeId].y)).toBe(true);

    // Clearing override falls back to global default and snaps tracks back to ±2
    island.overrideThickness = undefined;
    syncAllPlatformPorts(project);
    expect(getPlatformEffectiveThickness(project, island)).toBe(
      project.settings.islandRenderThickness,
    );
    expect(project.trackNodes[edgeA.sourceNodeId].y).toBe(18);
    expect(project.trackNodes[edgeB.sourceNodeId].y).toBe(22);

    // CrossPlatformPair width override also expands outer tracks cleanly
    const cpRes = placeStationTemplate(project, {
      preset: 'cross_platform',
      x: 50,
      y: 20,
      carCount: 6,
      carCountB: 6,
    });
    const pair = project.crossPlatformPairs[cpRes.crossPlatformPairId!];
    const pA = project.platforms[pair.platformAId];
    const pB = project.platforms[pair.platformBId];
    expect(getCrossPlatformPairEffectiveThickness(project, pair)).toBe(
      project.settings.islandRenderThickness,
    );
    expect(project.trackNodes[project.trackEdges[pA.slotA.trackEdgeId].sourceNodeId].y).toBe(18);
    expect(project.trackNodes[project.trackEdges[pB.slotB.trackEdgeId].sourceNodeId].y).toBe(22);

    pair.overrideThickness = 5;
    syncAllPlatformPorts(project);
    expect(getCrossPlatformPairEffectiveThickness(project, pair)).toBe(5);
    expect(project.trackNodes[project.trackEdges[pA.slotA.trackEdgeId].sourceNodeId].y).toBe(17);
    expect(project.trackNodes[project.trackEdges[pB.slotB.trackEdgeId].sourceNodeId].y).toBe(23);
  });

  it('keeps diagonal platforms (45/135/225/315 deg) the exact same Euclidean visual length as orthogonal platforms with integer ports', () => {
    const project = createEmptyProject();
    const { gridCellPx, gridsPerCar } = project.settings;
    const expectedPx = 6 * gridsPerCar * gridCellPx; // 6 cars * 1.5 * 18 = 162px

    for (const deg of ORIENTATIONS) {
      const res = placeStationTemplate(project, {
        preset: 'island',
        x: 30,
        y: 30,
        angle: deg,
        carCount: 6,
      });
      const p = project.platforms[res.platformIds[0]];
      const span = getPlatformAxialSpan(project, p);
      const { stepScale } = getOrientationVectors(deg);
      const renderedPx = (span.endAxial - span.startAxial) * gridCellPx * stepScale;

      expect(renderedPx).toBeCloseTo(expectedPx, 6);
      expect(span.gridLength).toBe(6 * gridsPerCar);

      // Port nodes stay strictly integer and tightly wrap the Euclidean platform span
      const edgeA = project.trackEdges[p.slotA.trackEdgeId];
      const src = project.trackNodes[edgeA.sourceNodeId];
      const tgt = project.trackNodes[edgeA.targetNodeId];
      expect(Number.isInteger(src.x)).toBe(true);
      expect(Number.isInteger(src.y)).toBe(true);
      expect(Number.isInteger(tgt.x)).toBe(true);
      expect(Number.isInteger(tgt.y)).toBe(true);

      const portDistGrids = Math.hypot(tgt.x - src.x, tgt.y - src.y);
      // Outer-snapped port length >= platform length and < platform length + 2*stepScale
      expect(portDistGrids).toBeGreaterThanOrEqual(span.gridLength - 1e-6);
      expect(portDistGrids).toBeLessThan(span.gridLength + 2 * stepScale + 1e-6);
    }
  });

  it('renders all same-level track halos before all same-level track strokes and trims connected halo endpoints', () => {
    const project = createEmptyProject();
    // Two end-to-end connected tracks at the same elevation (-2) with different styles/colors
    const e1 = connectGridPointsOctilinear(
      project,
      { x: 0, y: 10 },
      { x: 10, y: 10 },
      { elevation: -2, style: 'solid', color: '#2563eb' },
    );
    const e2 = connectGridPointsOctilinear(
      project,
      { x: 10, y: 10 },
      { x: 20, y: 10 },
      { elevation: -2, style: 'dashed', color: '#2563eb' },
    );
    // An upper-level crossing track at elevation -1
    const eUpper = connectGridPointsOctilinear(
      project,
      { x: 5, y: 0 },
      { x: 5, y: 20 },
      { elevation: -1, style: 'solid', color: '#dc2626' },
    );

    const order = buildUnifiedElevationRenderOrder(project);
    const h1 = order.findIndex((i) => i.kind === 'track_halo' && i.chain.edgeIds.includes(e1[0]));
    const h2 = order.findIndex((i) => i.kind === 'track_halo' && i.chain.edgeIds.includes(e2[0]));
    const s1 = order.findIndex((i) => i.kind === 'track_chain' && i.chain.edgeIds.includes(e1[0]));
    const s2 = order.findIndex((i) => i.kind === 'track_chain' && i.chain.edgeIds.includes(e2[0]));
    const hUpper = order.findIndex((i) => i.kind === 'track_halo' && i.chain.edgeIds.includes(eUpper[0]));
    const sUpper = order.findIndex((i) => i.kind === 'track_chain' && i.chain.edgeIds.includes(eUpper[0]));

    // Both same-level halos render BEFORE both same-level strokes -> zero white gap at joint!
    expect(Math.max(h1, h2)).toBeLessThan(Math.min(s1, s2));
    // Upper-level halo still renders ABOVE lower-level strokes for crisp grade separation!
    expect(hUpper).toBeGreaterThan(Math.max(s1, s2));
    expect(sUpper).toBeGreaterThan(hUpper);

    // Endpoint trimming pulls connected halo ends inward while preserving interior bend vertices
    const trimmed = trimPolylineEnds(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 50, y: 50 },
      ],
      5,
      5,
    );
    expect(trimmed).toEqual([
      { x: 5, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 45 },
    ]);
  });

  it('supports 4 buffer stop orientations (0, 45, 90, 135 deg) with explicit override and edge inference', () => {
    expect(BUFFER_ORIENTATIONS).toEqual([0, 45, 90, 135]);
    expect(normalizeBufferOrientation(180)).toBe(0);
    expect(normalizeBufferOrientation(225)).toBe(45);
    expect(normalizeBufferOrientation(270)).toBe(90);
    expect(normalizeBufferOrientation(315)).toBe(135);

    const project = createEmptyProject();
    // Diagonal 45° track ending at (10, 10)
    const eIds = connectGridPointsOctilinear(
      project,
      { x: 4, y: 4 },
      { x: 10, y: 10 },
      { color: '#2563eb' },
    );
    const endNodeId = project.trackEdges[eIds[0]].targetNodeId;
    const node = project.trackNodes[endNodeId];
    node.kind = 'buffer';

    // Without explicit bufferAngle, infers 45° from incident diagonal edge
    expect(inferBufferAngle(project, node)).toBe(45);

    // Explicit bufferAngle overrides inference for all 4 types (0, 45, 90, 135)
    for (const deg of BUFFER_ORIENTATIONS) {
      node.bufferAngle = deg;
      expect(inferBufferAngle(project, node)).toBe(deg);
    }
  });

  it('supports 8-way tailless direction arrow nodes (on-track split/chain continuity & standalone)', () => {
    const project = createEmptyProject();
    // Horizontal track from (0, 10) to (10, 10)
    const eIds = connectGridPointsOctilinear(
      project,
      { x: 0, y: 10 },
      { x: 10, y: 10 },
      { color: '#15803d' },
    );

    // Split track at (5, 10) with an 'arrow' node
    const arrowNode = splitTrackEdgeAtGrid(project, eIds[0], 5, 10, 'arrow');
    expect(arrowNode).not.toBeNull();
    expect(arrowNode!.kind).toBe('arrow');
    expect(inferArrowAngle(project, arrowNode!)).toBe(0);

    // Track remains one seamless TrackChain passing straight through the arrow node
    const chains = extractTrackChains(project);
    expect(chains).toHaveLength(1);
    expect(chains[0].nodeIds).toContain(arrowNode!.id);

    // Supports all 8 orientations (0, 45, 90, 135, 180, 225, 270, 315)
    for (const deg of ORIENTATIONS) {
      arrowNode!.arrowAngle = deg;
      expect(inferArrowAngle(project, arrowNode!)).toBe(deg);
    }

    // Deleting/merging an inline arrow cleanly heals the track back into 1 edge
    expect(mergeVirtualNode(project, arrowNode!.id)).toBe(true);
    expect(Object.keys(project.trackEdges)).toHaveLength(1);
  });

  it('attaches new platforms to an existing target station and reuses matching non-zero LineNode', () => {
    const project = createEmptyProject();
    const line1 = allocId(project);
    project.lines[line1] = {
      id: line1,
      name: '1号线',
      color: '#e5a100',
      textColor: 'black',
      carCount: 6,
      defaultStyle: 'solid',
    };
    const line2 = allocId(project);
    project.lines[line2] = {
      id: line2,
      name: '2号线',
      color: '#1d6fd6',
      textColor: 'white',
      carCount: 6,
      defaultStyle: 'solid',
    };

    // 1. Place initial station with Line 1
    const first = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 20,
      lineId: line1,
      stationName: '换乘枢纽站',
    });
    const stId = first.stationId;
    const ln1Id = first.lineNodeIds[0];
    expect(Object.keys(project.stations)).toHaveLength(1);

    // 2. Place another Line 1 platform targeting the SAME station -> MUST reuse ln1Id!
    const secondSameLine = placeStationTemplate(project, {
      preset: 'single_side',
      x: 20,
      y: 26,
      lineId: line1,
      stationId: stId,
    });
    expect(secondSameLine.stationId).toBe(stId);
    expect(secondSameLine.lineNodeIds).toEqual([ln1Id]);
    expect(secondSameLine.reusedLineNodeIds).toEqual([ln1Id]);
    expect(Object.keys(project.stations)).toHaveLength(1);
    expect(Object.keys(project.lineNodes)).toHaveLength(1);
    expect(project.platforms[secondSameLine.platformIds[0]].lineNodeId).toBe(ln1Id);

    // 3. Place a Line 2 platform targeting the SAME station -> creates a new LineNode under stId
    const thirdDiffLine = placeStationTemplate(project, {
      preset: 'island',
      x: 20,
      y: 34,
      lineId: line2,
      stationId: stId,
    });
    expect(thirdDiffLine.stationId).toBe(stId);
    expect(thirdDiffLine.reusedLineNodeIds).toEqual([]);
    expect(thirdDiffLine.lineNodeIds[0]).not.toBe(ln1Id);
    expect(project.lineNodes[thirdDiffLine.lineNodeIds[0]].stationId).toBe(stId);
    expect(project.lineNodes[thirdDiffLine.lineNodeIds[0]].lineId).toBe(line2);
    expect(Object.keys(project.stations)).toHaveLength(1);
    expect(Object.keys(project.lineNodes)).toHaveLength(2);

    // 4. Place two unbound (lineId = 0) platforms targeting the SAME station -> 0 is NEVER reused as grouping key
    const unboundA = placeStationTemplate(project, {
      preset: 'single_side',
      x: 20,
      y: 42,
      lineId: UNBOUND_ID,
      color: '#64748b',
      stationId: stId,
    });
    const unboundB = placeStationTemplate(project, {
      preset: 'single_side',
      x: 20,
      y: 46,
      lineId: UNBOUND_ID,
      color: '#64748b',
      stationId: stId,
    });
    expect(unboundA.stationId).toBe(stId);
    expect(unboundB.stationId).toBe(stId);
    expect(unboundB.reusedLineNodeIds).toEqual([]);
    expect(unboundA.lineNodeIds[0]).not.toBe(unboundB.lineNodeIds[0]);
  });

  it('computes clipboard snapshot bounding center accurately for viewport-centered paste', () => {
    const project = createEmptyProject();
    const st = placeStationTemplate(project, {
      preset: 'island',
      x: 10,
      y: 20,
      carCount: 6,
    });
    const snap = extractClipboardSnapshot(project, {
      platformIds: st.platformIds,
      nodeIds: [],
      edgeIds: [],
    });
    expect(snap).not.toBeNull();
    const center = getClipboardSnapshotCenter(snap!);
    expect(center).toEqual({ x: 10, y: 20 });

    // Paste centered at viewport center (100, 80) -> offset = (+90, +60)
    const pasted = pasteClipboardSnapshot(
      project,
      snap!,
      Math.round(100 - center!.x),
      Math.round(80 - center!.y),
    );
    const pastedPlat = project.platforms[pasted.platformIds[0]];
    expect(pastedPlat.x).toBe(100);
    expect(pastedPlat.y).toBe(80);
  });

  it('computes auxiliary line total length in meters by summing bound numeric annotations without mutating lines', () => {
    expect(parseDistanceMeters('1185')).toBe(1185);
    expect(parseDistanceMeters('1,420.5m')).toBe(1420.5);
    expect(parseDistanceMeters('850米')).toBe(850);
    expect(parseDistanceMeters('高架段')).toBeNull();

    const project = createEmptyProject();
    const line1 = allocId(project);
    project.lines[line1] = {
      id: line1,
      name: '1号线',
      color: '#e5a100',
      textColor: 'black',
      carCount: 6,
      defaultStyle: 'solid',
    };
    const line2 = allocId(project);
    project.lines[line2] = {
      id: line2,
      name: '2号线',
      color: '#1d6fd6',
      textColor: 'white',
      carCount: 6,
      defaultStyle: 'solid',
    };

    const addAnn = (kind: 'distance' | 'text', text: string, lineId: number) => {
      const id = allocId(project);
      project.annotations[id] = {
        id,
        kind,
        text,
        x: 0,
        y: 0,
        angle: 0,
        lineId,
        color: '#475569',
      };
    };

    addAnn('distance', '1185', line1);
    addAnn('distance', '1420', line1);
    addAnn('distance', '995.5米', line1);
    addAnn('distance', '待定', line1); // non-numeric -> ignored & tracked in invalidCount
    addAnn('distance', '2100', line2);
    addAnn('distance', '1500', UNBOUND_ID); // unbound -> tracked in unboundDistanceCount

    const res = computeAllLineDistanceSummaries(project);
    expect(res.byLineId[line1].totalMeters).toBe(3600.5);
    expect(res.byLineId[line1].count).toBe(3);
    expect(res.byLineId[line1].invalidCount).toBe(1);
    expect(res.byLineId[line2].totalMeters).toBe(2100);
    expect(res.byLineId[line2].count).toBe(1);
    expect(res.unboundDistanceCount).toBe(1);
  });

  it('supports Ctrl+click and Ctrl+marquee additive range selection across platforms, nodes, and edges', () => {
    const project = createEmptyProject();
    const stA = placeStationTemplate(project, {
      preset: 'island',
      x: 10,
      y: 10,
      carCount: 6,
    });
    const stB = placeStationTemplate(project, {
      preset: 'island',
      x: 40,
      y: 30,
      carCount: 6,
    });
    const freeEdges = connectGridPointsOctilinear(
      project,
      { x: 10, y: 25 },
      { x: 20, y: 25 },
      { color: '#2563eb' },
    );
    const freeEdge = project.trackEdges[freeEdges[0]];

    // 1. Box-select stA, then Ctrl+marquee add stB -> non-contiguous union!
    const boxA = selectSubgraphInGridRect(project, 5, 5, 15, 15);
    const boxB = selectSubgraphInGridRect(project, 35, 25, 45, 35);
    const merged = toggleSubgraphSelection(project, boxA, boxB);
    expect(merged.platformIds).toContain(stA.platformIds[0]);
    expect(merged.platformIds).toContain(stB.platformIds[0]);

    // 1b. Ctrl+marquee over already-selected stB subtracts (deselects) stB cleanly!
    const subtracted = toggleSubgraphSelection(project, merged, boxB);
    expect(subtracted.platformIds).toContain(stA.platformIds[0]);
    expect(subtracted.platformIds).not.toContain(stB.platformIds[0]);

    // Re-add stB for batch drag test
    const reAdded = toggleSubgraphSelection(project, subtracted, boxB);
    expect(reAdded.platformIds).toContain(stA.platformIds[0]);
    expect(reAdded.platformIds).toContain(stB.platformIds[0]);

    // 2. Ctrl+click the free track edge -> adds both non-port endpoints & automatically covers the edge!
    const withEdge = toggleSubgraphItem(project, reAdded, {
      kind: 'edge',
      id: freeEdge.id,
    });
    expect(withEdge.nodeIds).toContain(freeEdge.sourceNodeId);
    expect(withEdge.nodeIds).toContain(freeEdge.targetNodeId);
    expect(withEdge.edgeIds).toContain(freeEdge.id);

    // 3. Batch drag the entire Ctrl-built selection by (+3, -2)
    moveSubgraphByGridDelta(project, withEdge, 3, -2);
    expect(project.platforms[stA.platformIds[0]].x).toBe(13);
    expect(project.platforms[stA.platformIds[0]].y).toBe(8);
    expect(project.platforms[stB.platformIds[0]].x).toBe(43);
    expect(project.platforms[stB.platformIds[0]].y).toBe(28);
    expect(project.trackNodes[freeEdge.sourceNodeId].x).toBe(13);
    expect(project.trackNodes[freeEdge.sourceNodeId].y).toBe(23);
    expect(project.trackNodes[freeEdge.targetNodeId].x).toBe(23);
    expect(project.trackNodes[freeEdge.targetNodeId].y).toBe(23);

    // 4. Ctrl+click the edge again toggles it cleanly back out of the selection
    const withoutEdge = toggleSubgraphItem(project, withEdge, {
      kind: 'edge',
      id: freeEdge.id,
    });
    expect(withoutEdge.edgeIds).not.toContain(freeEdge.id);
    expect(withoutEdge.platformIds).toContain(stA.platformIds[0]);
  });
});
