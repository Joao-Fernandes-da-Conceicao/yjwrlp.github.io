/** Positive integer entity ID (>= 1). 0 is strictly reserved as UNBOUND_ID. */
export type EntityId = number;

/**
 * Soft reference foreign key:
 * - 0 (UNBOUND_ID) means unbound / standalone (NEVER used as a grouping key)
 * - >= 1 references an existing EntityId
 */
export type SoftRefId = number;

export const UNBOUND_ID: SoftRefId = 0;

export type OrientationDeg = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;
/** Buffer stop has 180° rotational symmetry, so 4 distinct orientations: 0°, 45°, 90°, 135° */
export type BufferOrientationDeg = 0 | 45 | 90 | 135;
export type OpacityMode = 'solid' | 'translucent' | 'transparent';
export type TrackStyle = 'solid' | 'dashed' | 'dotted';
export type BoardingMode = 'both' | 'board_only' | 'alight_only' | 'closed';
export type CrossPlatformAlignment = 'align_a' | 'center' | 'align_b';
/** Strictly black or white text for platform slot labels & arrows (default 'white') */
export type LineTextColor = 'white' | 'black';
export type AnnotationKind = 'distance' | 'text';

/** Free-positioned canvas annotation for inter-station distances (e.g. 1380) or general notes */
export interface CanvasAnnotation {
  id: EntityId;
  kind: AnnotationKind;
  text: string;
  /** Strictly integer grid coordinate X */
  x: number;
  /** Strictly integer grid coordinate Y */
  y: number;
  angle: OrientationDeg;
  /** Soft reference: 0 = use own color; >0 = optionally follow line color */
  lineId: SoftRefId;
  color: string;
  fontSizeOverride?: number;
}

export type TrackNodeKind =
  | 'endpoint'
  | 'port'
  | 'virtual'
  | 'turnout'
  | 'buffer'
  | 'portal'
  | 'arrow';

export type TrackEdgeKind =
  | 'platform'
  | 'mainline'
  | 'crossover'
  | 'siding'
  | 'connector'
  | 'depot';

export interface TrackPlatformBinding {
  platformId: EntityId;
  slot: 'slotA' | 'slotB';
}

/** Layer 4: Line definition */
export interface LineEntity {
  id: EntityId;
  name: string;
  /** Optional English name / subtitle (e.g. 'Line 1', 'East Rail Line'), matching StationEntity.subName */
  subName?: string;
  color: string;
  /** Platform slot text/arrow color: strictly 'white' (default) or 'black' (friendly for light-colored lines) */
  textColor: LineTextColor;
  /** Number of cars (e.g. 4, 6, 7, 8, 9) — solely drives platform display length */
  carCount: number;
  defaultStyle: TrackStyle;
  meta?: {
    /** Display-only label for legend (e.g. '6A', '6B', '7As', '8D'); does NOT affect length */
    trainTypeLabel?: string;
    maxSpeedKmh?: number;
    termini?: [string, string];
    category?: 'metro' | 'intercity' | 'tram' | 'apm';
  };
}

export interface StationNote {
  id: EntityId;
  text: string;
  /** Offset in grid units relative to station anchor */
  offset: { x: number; y: number };
}

/** Layer 3: Metro station / interchange hub */
export interface StationEntity {
  id: EntityId;
  name: string;
  subName?: string;
  /** Offset in grid units relative to computed station center */
  labelOffset: { x: number; y: number };
  hubFrame?: {
    enabled: boolean;
    title?: string;
    paddingGrids: number;
  };
  notes: StationNote[];
}

/** Layer 2: LineNode (one line's stop facilities at one station) */
export interface LineNodeEntity {
  id: EntityId;
  /** Soft reference: 0 = unbound to any station */
  stationId: SoftRefId;
  /** Soft reference: 0 = unbound to any line */
  lineId: SoftRefId;
}

/** One side track interface slot of a Platform */
export interface PlatformSlot {
  /** Soft reference: 0 = no track attached on this side */
  trackEdgeId: SoftRefId;
  /** Soft reference: 0 = not bonded; >0 = bonded to adjacent side platform in a CrossPlatformPair */
  bondedToPlatformId: SoftRefId;
  /** '1', '2', '3', 'X', or empty */
  platformNo?: string;
  direction?: 'forward' | 'backward' | 'both';
  /** 'alight_only' renders number/arrow centered; 'closed' shows X */
  boardingMode?: BoardingMode;
}

/** Layer 1: Platform (minimal semantic unit) */
export interface PlatformEntity {
  id: EntityId;
  /** Soft reference: 0 = standalone platform not bound to a LineNode */
  lineNodeId: SoftRefId;
  /** Strictly integer grid coordinate X */
  x: number;
  /** Strictly integer grid coordinate Y */
  y: number;
  angle: OrientationDeg;
  /** Own color used when unbound (or before one-click line binding) */
  color: string;
  /** Own text color ('white' | 'black', default 'white') used when unbound; inherits Line.textColor when bound */
  textColor?: LineTextColor;
  /** Own car count used when unbound (default 6) */
  carCount: number;
  /** Optional per-platform override when bound to a line */
  overrideCarCount?: number;
  /** Optional per-platform thickness/width override in grid units (undefined = follow global default) */
  overrideThickness?: number;
  /** Renders as separated island platform (two narrow strips + cross passages) */
  isSeparated?: boolean;
  opacityMode: OpacityMode;
  customOpacity?: number;
  /** Physical level index (e.g. -2 for -2F, -3 for -3F, 2 for elevated 2F) */
  zLayer: number;
  layerLabel?: string;
  /** Optional visual-only sub-grid pixel offset (does not change integer grid topology) */
  visualOffsetPx?: { x: number; y: number };
  /** Normal negative side (top when angle === 0) */
  slotA: PlatformSlot;
  /** Normal positive side (bottom when angle === 0) */
  slotB: PlatformSlot;
}

/** Syntactic sugar: two touching side platforms forming a cross-platform island */
export interface CrossPlatformPair {
  id: EntityId;
  platformAId: EntityId;
  platformBId: EntityId;
  /** Simplified 3-state alignment for unequal lengths */
  alignment: CrossPlatformAlignment;
  /** Supports separated-island appearance even for cross-platform interchange */
  isSeparated?: boolean;
  /** Optional per-pair total thickness/width override in grid units (undefined = follow global islandRenderThickness) */
  overrideThickness?: number;
  seamStyle: 'line' | 'none' | 'dashed';
}

export interface PortalMeta {
  /** Direction the bracket opens toward (= above-ground section direction) */
  aboveGroundAngle: OrientationDeg;
  span: 'single' | 'double';
}

/** Underlying track graph node (strictly integer grid coordinates) */
export interface TrackNode {
  id: EntityId;
  /** Strictly integer grid coordinate X */
  x: number;
  /** Strictly integer grid coordinate Y */
  y: number;
  kind: TrackNodeKind;
  /** For kind === 'port', derived from its platform TrackEdge's union envelope */
  attachedTrackEdge?: {
    trackEdgeId: EntityId;
    end: 'start' | 'end';
  };
  /** For kind === 'portal', above-ground (inside) / underground (outside) bracket metadata */
  portal?: PortalMeta;
  /** For kind === 'buffer', explicit orientation (0 | 45 | 90 | 135 deg); undefined = auto-infer from incident edge */
  bufferAngle?: BufferOrientationDeg;
  /** For kind === 'arrow', explicit 8-way direction (0..315 deg); undefined = auto-infer from incident edge */
  arrowAngle?: OrientationDeg;
  /** Optional standalone arrow color when not attached to a track edge */
  arrowColor?: string;
}

/** Underlying track graph edge */
export interface TrackEdge {
  id: EntityId;
  sourceNodeId: EntityId;
  targetNodeId: EntityId;
  /** Soft reference: 0 = unbound free track */
  lineId: SoftRefId;
  /** Additional shared lines for shared-track segments (all > 0) */
  sharedLineIds?: EntityId[];
  /** Own color used when unbound and as input to one-click color+connectivity binding */
  color: string;
  edgeKind: TrackEdgeKind;
  /** Dual-side platform bindings (both non-null => Spanish-solution sandwiched track) */
  leftBinding?: TrackPlatformBinding | null;
  rightBinding?: TrackPlatformBinding | null;
  style: TrackStyle;
  /** Grade separation elevation (higher renders on top with background halo gap) */
  elevation: number;
  crossingMode?: 'grade_separated' | 'at_grade';
}

export interface ProjectSettings {
  gridCellPx: number;
  /** Grid cells per car (default 1 => 6 cars = 6 grids, 7 cars = 7 grids) */
  gridsPerCar: number;
  mainlineTrackGapGrids: number;
  islandTrackGapGrids: number;
  islandRenderThickness: number;
  sideRenderThickness: number;
  cornerRadiusPx: number;
  /** Station name font size in SVG logical px (notes & subtitles scale proportionally) */
  stationFontSize: number;
  /** Platform interface number/arrow font size in SVG logical px */
  platformFontSize: number;
  /** Inter-station distance annotation font size in SVG logical px */
  distanceFontSize: number;
}

export interface RailLineProject {
  schemaVersion: string;
  title: string;
  nextId: EntityId;
  settings: ProjectSettings;
  lines: Record<EntityId, LineEntity>;
  stations: Record<EntityId, StationEntity>;
  lineNodes: Record<EntityId, LineNodeEntity>;
  platforms: Record<EntityId, PlatformEntity>;
  crossPlatformPairs: Record<EntityId, CrossPlatformPair>;
  trackNodes: Record<EntityId, TrackNode>;
  trackEdges: Record<EntityId, TrackEdge>;
  annotations: Record<EntityId, CanvasAnnotation>;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  gridCellPx: 18,
  gridsPerCar: 1.5,
  mainlineTrackGapGrids: 2,
  islandTrackGapGrids: 4,
  islandRenderThickness: 1.85,
  sideRenderThickness: 0.95,
  cornerRadiusPx: 9,
  stationFontSize: 16,
  platformFontSize: 13,
  distanceFontSize: 12,
};

export function createEmptyProject(title = '新建地铁配线图'): RailLineProject {
  return {
    schemaVersion: '1.0.0',
    title,
    nextId: 1,
    settings: { ...DEFAULT_SETTINGS },
    lines: {},
    stations: {},
    lineNodes: {},
    platforms: {},
    crossPlatformPairs: {},
    trackNodes: {},
    trackEdges: {},
    annotations: {},
  };
}

export function allocId(project: RailLineProject): EntityId {
  const id = Math.max(1, Math.floor(project.nextId));
  project.nextId = id + 1;
  return id;
}

export function createEmptySlot(): PlatformSlot {
  return {
    trackEdgeId: UNBOUND_ID,
    bondedToPlatformId: UNBOUND_ID,
    platformNo: '',
    direction: 'forward',
    boardingMode: 'both',
  };
}
