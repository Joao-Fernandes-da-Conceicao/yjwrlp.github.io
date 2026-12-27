import {
  allocId,
  createEmptyProject,
  RailLineProject,
  UNBOUND_ID,
} from '../core/schema/types';
import {
  connectGridPointsOctilinear,
  findSplittableEdgeAtGrid,
  insertCrossoverAtGrid,
  insertSidingAtGrid,
  placeStationTemplate,
  splitTrackEdgeAtGrid,
} from '../core/macros/templates';
import { syncAllPlatformPorts } from '../core/geometry/grid';
import { syncTrackNodeKinds } from '../core/topology/analysis';

/**
 * Built-in GBA-inspired demonstration project showcasing every core mechanism:
 * - 4-layer soft-binding hierarchy (Platform -> LineNode -> Station / Line)
 * - Car-count-driven platform lengths (4, 6, 7 odd-grid, 8 cars)
 * - Spanish-solution 3-platform 2-track station (公园前)
 * - Standard double-side station + 45° integer narrowing via VirtualNodes + single crossover
 * - Standard island station + siding/turnback with buffer stop + scissors crossover
 * - Cross-platform unequal-length interchange sugar (6-car Blue + 7-car Orange)
 * - Separated island platform (区庄, isSeparated = true)
 * - Stacked staggered translucent interchange + grade-separation Halo gap
 * - Above-ground / underground portal brackets `(` `)`
 * - Unbound (id = 0) draft platforms & tracks ready for one-click color+connectivity binding
 */
export function createDemoProject(): RailLineProject {
  const project = createEmptyProject('大湾区风格配线示范图');

  // Create 4 core lines
  const line1Id = allocId(project);
  project.lines[line1Id] = {
    id: line1Id,
    name: '1号线',
    subName: 'Line 1',
    color: '#e5a100',
    textColor: 'black',
    carCount: 6,
    defaultStyle: 'solid',
    meta: { trainTypeLabel: '6A', maxSpeedKmh: 80, category: 'metro' },
  };

  const line2Id = allocId(project);
  project.lines[line2Id] = {
    id: line2Id,
    name: '2号线',
    subName: 'Line 2',
    color: '#1d6fd6',
    textColor: 'white',
    carCount: 6,
    defaultStyle: 'solid',
    meta: { trainTypeLabel: '6A', maxSpeedKmh: 80, category: 'metro' },
  };

  const line5Id = allocId(project);
  project.lines[line5Id] = {
    id: line5Id,
    name: '5号线',
    subName: 'Line 5',
    color: '#c81e1e',
    textColor: 'white',
    carCount: 6,
    defaultStyle: 'solid',
    meta: { trainTypeLabel: '6L', maxSpeedKmh: 90, category: 'metro' },
  };

  const line7CarId = allocId(project);
  project.lines[line7CarId] = {
    id: line7CarId,
    name: '7节示范线',
    subName: '7-Car Demo Line',
    color: '#ea580c',
    textColor: 'white',
    carCount: 7,
    defaultStyle: 'solid',
    meta: { trainTypeLabel: '7As', maxSpeedKmh: 100, category: 'metro' },
  };

  const getPort = (edgeId: number, end: 'start' | 'end') => {
    const e = project.trackEdges[edgeId];
    const node =
      project.trackNodes[end === 'start' ? e.sourceNodeId : e.targetNodeId];
    return { x: node.x, y: node.y };
  };

  // === Row 1 (y = 10): Line 1 (Yellow, 6 cars) ===
  // 1) 公园前 (Spanish solution, 3 platforms / 2 tracks, center at (12, 10))
  const gyq = placeStationTemplate(project, {
    preset: 'spanish',
    x: 12,
    y: 10,
    angle: 0,
    lineId: line1Id,
    stationName: '公园前（西班牙式）',
    zLayer: -2,
    layerLabel: '-2F',
    spanishAlightOuter: true,
  });
  if (gyq.stationId !== UNBOUND_ID) {
    project.stations[gyq.stationId].labelOffset = { x: 0, y: -5 };
  }

  // 2) 农讲所 (Double-side station at (38, 10), inner tracks at y = 9, 11)
  const njs = placeStationTemplate(project, {
    preset: 'double_side',
    x: 38,
    y: 10,
    angle: 0,
    lineId: line1Id,
    stationName: '农讲所（双侧式）',
    zLayer: -2,
  });
  if (njs.stationId !== UNBOUND_ID) {
    project.stations[njs.stationId].labelOffset = { x: 0, y: -4 };
  }

  // 3) 体育西 (Standard island at (66, 10), tracks at y = 8, 12)
  const tyx = placeStationTemplate(project, {
    preset: 'island',
    x: 66,
    y: 10,
    angle: 0,
    lineId: line1Id,
    stationName: '体育西（岛式+折返）',
    zLayer: -2,
  });
  if (tyx.stationId !== UNBOUND_ID) {
    project.stations[tyx.stationId].labelOffset = { x: 0, y: -4 };
  }

  // Connect 公园前 -> 农讲所 using actual derived integer ports with 45° narrowing!
  const gyqTopR = getPort(gyq.trackEdgeIds[0], 'end');
  const gyqBotR = getPort(gyq.trackEdgeIds[1], 'end');
  const njsTopL = getPort(njs.trackEdgeIds[0], 'start');
  const njsBotL = getPort(njs.trackEdgeIds[1], 'start');

  connectGridPointsOctilinear(project, gyqTopR, njsTopL, {
    lineId: line1Id,
    elevation: -2,
    bias: 'throat_source',
  });
  connectGridPointsOctilinear(project, gyqBotR, njsBotL, {
    lineId: line1Id,
    elevation: -2,
    bias: 'throat_source',
  });

  // Add a single crossover on the narrowed double-track section
  insertCrossoverAtGrid(project, 26, 10, 'single_backslash', '#e5a100', line1Id);

  // Connect 农讲所 -> 体育西
  const njsTopR = getPort(njs.trackEdgeIds[0], 'end');
  const njsBotR = getPort(njs.trackEdgeIds[1], 'end');
  const tyxTopL = getPort(tyx.trackEdgeIds[0], 'start');
  const tyxBotL = getPort(tyx.trackEdgeIds[1], 'start');

  connectGridPointsOctilinear(project, njsTopR, tyxTopL, {
    lineId: line1Id,
    elevation: -2,
    bias: 'near_target',
  });
  connectGridPointsOctilinear(project, njsBotR, tyxBotL, {
    lineId: line1Id,
    elevation: -2,
    bias: 'near_target',
  });

  // Add above-ground / underground portal brackets `( ==== )` on Line 1
  for (const py of [9, 11]) {
    const eLeft = findSplittableEdgeAtGrid(project, 47, py);
    if (eLeft) {
      const pNode = splitTrackEdgeAtGrid(project, eLeft.id, 47, py, 'portal');
      if (pNode && pNode.portal) {
        pNode.portal.aboveGroundAngle = 0; // Opens right => inside [47..55] is above-ground
      }
    }
    const eRight = findSplittableEdgeAtGrid(project, 55, py);
    if (eRight) {
      const pNode = splitTrackEdgeAtGrid(project, eRight.id, 55, py, 'portal');
      if (pNode && pNode.portal) {
        pNode.portal.aboveGroundAngle = 180; // Opens left => inside [47..55] is above-ground
      }
    }
  }

  // East tail tracks out of 体育西 + scissors crossover + turnback siding with buffer stop
  const tyxTopR = getPort(tyx.trackEdgeIds[0], 'end');
  const tyxBotR = getPort(tyx.trackEdgeIds[1], 'end');
  connectGridPointsOctilinear(
    project,
    tyxTopR,
    { x: tyxTopR.x + 11, y: 9 },
    { lineId: line1Id, elevation: -2, bias: 'near_source' },
  );
  connectGridPointsOctilinear(
    project,
    tyxBotR,
    { x: tyxBotR.x + 11, y: 11 },
    { lineId: line1Id, elevation: -2, bias: 'near_source' },
  );
  insertCrossoverAtGrid(project, tyxTopR.x + 5, 10, 'scissors', '#e5a100', line1Id);
  insertSidingAtGrid(project, tyxBotR.x + 8, 11, 1, 5, '#e5a100', line1Id);

  // West approach tracks into 公园前
  const gyqTopL = getPort(gyq.trackEdgeIds[0], 'start');
  const gyqBotL = getPort(gyq.trackEdgeIds[1], 'start');
  connectGridPointsOctilinear(
    project,
    { x: gyqTopL.x - 5, y: 9 },
    gyqTopL,
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    { x: gyqBotL.x - 5, y: 11 },
    gyqBotL,
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );

  // === Row 2 (y = 26): Cross-platform unequal-length (6 vs 7), Stacked Staggered, & Separated Island ===
  // 4) 东湖示范（叠落错位 + 透明度换乘：-2F 蓝线实心 + -3F 红线半透明错位）
  const stackedTop = placeStationTemplate(project, {
    preset: 'island',
    x: 12,
    y: 25,
    angle: 0,
    lineId: line2Id,
    stationName: '叠落换乘站',
    zLayer: -2,
    layerLabel: '-2F',
    opacityMode: 'solid',
  });
  const stackedBot = placeStationTemplate(project, {
    preset: 'island',
    x: 13,
    y: 27,
    angle: 0,
    lineId: line5Id,
    createStation: false,
    zLayer: -3,
    layerLabel: '-3F',
    opacityMode: 'translucent',
  });
  if (stackedTop.stationId !== UNBOUND_ID && stackedBot.lineNodeIds[0]) {
    project.lineNodes[stackedBot.lineNodeIds[0]].stationId = stackedTop.stationId;
    project.stations[stackedTop.stationId].labelOffset = { x: 0, y: -4.2 };
    project.stations[stackedTop.stationId].hubFrame = {
      enabled: true,
      title: '叠落换乘枢纽',
      paddingGrids: 3.5,
    };
    project.stations[stackedTop.stationId].notes.push({
      id: allocId(project),
      text: '-2F 2号线(实心) / -3F 5号线(半透明错位)',
      offset: { x: 0, y: 6 },
    });
  }

  // 5) 沙园示范（异长异色同台换乘岛式：蓝线 6 节 + 橙线 7 节！）
  const cross = placeStationTemplate(project, {
    preset: 'cross_platform',
    x: 38,
    y: 26,
    angle: 0,
    lineId: line2Id,
    lineBId: line7CarId,
    stationName: '异长同台换乘（6节+7节）',
    alignment: 'center',
    zLayer: -2,
    layerLabel: '-2F',
  });
  if (cross.stationId !== UNBOUND_ID) {
    project.stations[cross.stationId].labelOffset = { x: 0, y: -4 };
  }

  // 6) 区庄示范（分离岛式站台 isSeparated = true，红线 5 号线）
  const qz = placeStationTemplate(project, {
    preset: 'separated_island',
    x: 66,
    y: 26,
    angle: 0,
    lineId: line5Id,
    stationName: '区庄（分离岛式）',
    zLayer: -3,
    layerLabel: '-3F',
  });
  if (qz.stationId !== UNBOUND_ID) {
    project.stations[qz.stationId].labelOffset = { x: 0, y: -4 };
  }

  // Connect Line 2 (Blue, elevation -2 / 0 upper crossing!)
  const stTopR = getPort(stackedTop.trackEdgeIds[0], 'end');
  const crossTopL = getPort(cross.trackEdgeIds[0], 'start');
  const crossTopR = getPort(cross.trackEdgeIds[0], 'end');
  connectGridPointsOctilinear(project, stTopR, crossTopL, {
    lineId: line2Id,
    elevation: -2,
    bias: 'near_source',
  });
  // Blue line north branch crossing OVER Line 1 (elevation 0 > -2 => automatic Halo gap!)
  connectGridPointsOctilinear(
    project,
    crossTopR,
    { x: 51, y: 4 },
    { lineId: line2Id, elevation: 0, bias: 'near_source' },
  );

  // Connect Orange 7-car line using actual derived integer ports
  const crossBotL = getPort(cross.trackEdgeIds[1], 'start');
  const crossBotR = getPort(cross.trackEdgeIds[1], 'end');
  connectGridPointsOctilinear(
    project,
    { x: crossBotL.x - 8, y: 32 },
    crossBotL,
    { lineId: line7CarId, elevation: -2, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    crossBotR,
    { x: crossBotR.x + 8, y: 33 },
    { lineId: line7CarId, elevation: -2, bias: 'near_source' },
  );

  // Connect Red Line 5 (elevation -3, passes UNDER Blue & Orange!)
  const stBotTopR = getPort(stackedBot.trackEdgeIds[0], 'end');
  const stBotBotR = getPort(stackedBot.trackEdgeIds[1], 'end');
  const qzTopL = getPort(qz.trackEdgeIds[0], 'start');
  const qzBotL = getPort(qz.trackEdgeIds[1], 'start');

  connectGridPointsOctilinear(project, stBotBotR, qzBotL, {
    lineId: line5Id,
    elevation: -3,
    bias: 'near_target',
  });
  connectGridPointsOctilinear(
    project,
    stBotTopR,
    { x: stBotTopR.x + 7, y: 20 },
    { lineId: line5Id, elevation: -3, bias: 'near_source' },
  );
  connectGridPointsOctilinear(
    project,
    { x: stBotTopR.x + 7, y: 20 },
    { x: qzTopL.x - 6, y: 20 },
    { lineId: line5Id, elevation: -3, bias: 'direct' },
  );
  connectGridPointsOctilinear(
    project,
    { x: qzTopL.x - 6, y: 20 },
    qzTopL,
    { lineId: line5Id, elevation: -3, bias: 'near_source' },
  );

  // === Unbound soft-binding demo (lineId = 0, cyan color) at bottom ===
  const unboundDemo = placeStationTemplate(project, {
    preset: 'island',
    x: 66,
    y: 37,
    angle: 0,
    lineId: UNBOUND_ID,
    color: '#0e7490',
    carCount: 4,
    createStation: false,
    zLayer: -2,
  });
  const ubTopL = getPort(unboundDemo.trackEdgeIds[0], 'start');
  const ubBotL = getPort(unboundDemo.trackEdgeIds[1], 'start');
  connectGridPointsOctilinear(
    project,
    { x: ubTopL.x - 9, y: ubTopL.y },
    ubTopL,
    { lineId: UNBOUND_ID, color: '#0e7490', elevation: -2, style: 'dashed' },
  );
  connectGridPointsOctilinear(
    project,
    { x: ubBotL.x - 9, y: ubBotL.y },
    ubBotL,
    { lineId: UNBOUND_ID, color: '#0e7490', elevation: -2, style: 'dashed' },
  );

  // === Sample inter-station distance annotations & free text note ===
  const dist1Id = allocId(project);
  project.annotations[dist1Id] = {
    id: dist1Id,
    kind: 'distance',
    text: '1185',
    x: 24,
    y: 8,
    angle: 0,
    lineId: UNBOUND_ID,
    color: '#475569',
  };
  const dist2Id = allocId(project);
  project.annotations[dist2Id] = {
    id: dist2Id,
    kind: 'distance',
    text: '1420',
    x: 51,
    y: 8,
    angle: 0,
    lineId: UNBOUND_ID,
    color: '#475569',
  };
  const note1Id = allocId(project);
  project.annotations[note1Id] = {
    id: note1Id,
    kind: 'text',
    text: '高架地上段 (单位:米)',
    x: 51,
    y: 13,
    angle: 0,
    lineId: UNBOUND_ID,
    color: '#64748b',
  };

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
  return project;
}
