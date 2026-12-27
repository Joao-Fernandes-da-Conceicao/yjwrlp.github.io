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

  // === Row 1 (y = 10): Line 1 (Yellow, 6 cars) ===
  // 1) 公园前 (Spanish solution, 3 platforms / 2 tracks, center at (10, 10))
  const gyq = placeStationTemplate(project, {
    preset: 'spanish',
    x: 10,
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

  // 2) 农讲所 (Double-side station at (32, 10), inner tracks at y = 9, 11)
  const njs = placeStationTemplate(project, {
    preset: 'double_side',
    x: 32,
    y: 10,
    angle: 0,
    lineId: line1Id,
    stationName: '农讲所（双侧式）',
    zLayer: -2,
  });
  if (njs.stationId !== UNBOUND_ID) {
    project.stations[njs.stationId].labelOffset = { x: 0, y: -4 };
  }

  // 3) 体育西 (Standard island at (56, 10), tracks at y = 8, 12)
  const tyx = placeStationTemplate(project, {
    preset: 'island',
    x: 56,
    y: 10,
    angle: 0,
    lineId: line1Id,
    stationName: '体育西（岛式+折返）',
    zLayer: -2,
  });
  if (tyx.stationId !== UNBOUND_ID) {
    project.stations[tyx.stationId].labelOffset = { x: 0, y: -4 };
  }

  // Connect 公园前 (ports x=13, y=8 & 12) -> 农讲所 (ports x=29, y=9 & 11) with 45° narrowing!
  connectGridPointsOctilinear(
    project,
    { x: 13, y: 8 },
    { x: 29, y: 9 },
    { lineId: line1Id, elevation: -2, bias: 'throat_source' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 13, y: 12 },
    { x: 29, y: 11 },
    { lineId: line1Id, elevation: -2, bias: 'throat_source' },
  );

  // Add a single crossover on the narrowed double-track section around x = 22
  insertCrossoverAtGrid(project, 22, 10, 'single_backslash', '#d99600', line1Id);

  // Connect 农讲所 (ports x=35, y=9 & 11) -> 体育西 (ports x=53, y=8 & 12)
  connectGridPointsOctilinear(
    project,
    { x: 35, y: 9 },
    { x: 53, y: 8 },
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 35, y: 11 },
    { x: 53, y: 12 },
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );

  // Add above-ground / underground portal brackets `( ==== )` between x=39 and x=47 on Line 1!
  for (const py of [9, 11]) {
    const eLeft = findSplittableEdgeAtGrid(project, 39, py);
    if (eLeft) {
      const pNode = splitTrackEdgeAtGrid(project, eLeft.id, 39, py, 'portal');
      if (pNode && pNode.portal) {
        pNode.portal.aboveGroundAngle = 0; // Opens right => inside [39..47] is above-ground
      }
    }
    const eRight = findSplittableEdgeAtGrid(project, 47, py);
    if (eRight) {
      const pNode = splitTrackEdgeAtGrid(project, eRight.id, 47, py, 'portal');
      if (pNode && pNode.portal) {
        pNode.portal.aboveGroundAngle = 180; // Opens left => inside [39..47] is above-ground
      }
    }
  }

  // East tail tracks out of 体育西 + scissors crossover + turnback siding with buffer stop
  connectGridPointsOctilinear(
    project,
    { x: 59, y: 8 },
    { x: 69, y: 9 },
    { lineId: line1Id, elevation: -2, bias: 'near_source' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 59, y: 12 },
    { x: 69, y: 11 },
    { lineId: line1Id, elevation: -2, bias: 'near_source' },
  );
  insertCrossoverAtGrid(project, 64, 10, 'scissors', '#d99600', line1Id);
  insertSidingAtGrid(project, 66, 11, 1, 4, '#d99600', line1Id);

  // West approach tracks into 公园前
  connectGridPointsOctilinear(
    project,
    { x: 2, y: 9 },
    { x: 7, y: 8 },
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 2, y: 11 },
    { x: 7, y: 12 },
    { lineId: line1Id, elevation: -2, bias: 'near_target' },
  );

  // === Row 2 (y = 26): Cross-platform unequal-length (6 vs 7), Stacked Staggered, & Separated Island ===
  // 4) 东湖示范（叠落错位 + 透明度换乘：-2F 蓝线实心 + -3F 红线半透明错位）
  const stackedTop = placeStationTemplate(project, {
    preset: 'island',
    x: 10,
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
    x: 11,
    y: 27,
    angle: 0,
    lineId: line5Id,
    createStation: false,
    zLayer: -3,
    layerLabel: '-3F',
    opacityMode: 'translucent',
  });
  // Attach lower LineNode to the same Station + add descriptive note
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

  // 5) 沙园示范（异长异色同台换乘岛式：蓝线 6 节 + 橙线 7 节奇数格！）
  const cross = placeStationTemplate(project, {
    preset: 'cross_platform',
    x: 32,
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
    x: 56,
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

  // Connect Line 2 (Blue, elevation -2, upper crossing!) from 叠落站 (13, 23/27) -> 同台站 (29, 24) & pass north to Line 1 crossing!
  connectGridPointsOctilinear(
    project,
    { x: 13, y: 23 },
    { x: 29, y: 24 },
    { lineId: line2Id, elevation: -2, bias: 'near_source' },
  );
  // Blue line north branch crossing OVER Line 1 (elevation 0 > -2 => automatic Halo gap!)
  connectGridPointsOctilinear(
    project,
    { x: 35, y: 24 },
    { x: 43, y: 4 },
    { lineId: line2Id, elevation: 0, bias: 'near_source' },
  );

  // Connect Orange 7-car line (ports at x=28, 36 due to ceil(7/2)=4!)
  connectGridPointsOctilinear(
    project,
    { x: 20, y: 31 },
    { x: 28, y: 28 },
    { lineId: line7CarId, elevation: -2, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 36, y: 28 },
    { x: 44, y: 33 },
    { lineId: line7CarId, elevation: -2, bias: 'near_source' },
  );

  // Connect Red Line 5 (elevation -3, passes UNDER Blue & Orange!) from 叠落下层 (14, 25/29) -> 区庄 (53, 24/28)
  connectGridPointsOctilinear(
    project,
    { x: 14, y: 29 },
    { x: 53, y: 28 },
    { lineId: line5Id, elevation: -3, bias: 'near_target' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 14, y: 25 },
    { x: 21, y: 20 },
    { lineId: line5Id, elevation: -3, bias: 'near_source' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 21, y: 20 },
    { x: 47, y: 20 },
    { lineId: line5Id, elevation: -3, bias: 'direct' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 47, y: 20 },
    { x: 53, y: 24 },
    { lineId: line5Id, elevation: -3, bias: 'near_source' },
  );

  // === Unbound soft-binding demo (lineId = 0, cyan color) at bottom ===
  placeStationTemplate(project, {
    preset: 'island',
    x: 56,
    y: 37,
    angle: 0,
    lineId: UNBOUND_ID,
    color: '#0e7490',
    carCount: 4,
    createStation: false,
    zLayer: -2,
  });
  connectGridPointsOctilinear(
    project,
    { x: 46, y: 35 },
    { x: 54, y: 35 },
    { lineId: UNBOUND_ID, color: '#0e7490', elevation: -2, style: 'dashed' },
  );
  connectGridPointsOctilinear(
    project,
    { x: 46, y: 39 },
    { x: 54, y: 39 },
    { lineId: UNBOUND_ID, color: '#0e7490', elevation: -2, style: 'dashed' },
  );

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);
  return project;
}
