import {
  DEFAULT_SETTINGS,
  RailLineProject,
  UNBOUND_ID,
} from '../schema/types';
import { snapInt, syncAllPlatformPorts } from '../geometry/grid';
import { syncTrackNodeKinds } from '../topology/analysis';
import { createDemoProject } from '../../presets/demoProject';

export const SAVE_FORMAT_ID = 'YJWRailLinePainter';
export const CURRENT_SCHEMA_VERSION = '1.1.0';

const INDEX_STORAGE_KEY = 'yjw_rlp_workspace_v1';
const SLOT_KEY_PREFIX = 'yjw_rlp_slot_';

export interface SaveSlotMeta {
  id: string;
  title: string;
  updatedAt: number;
  createdAt: number;
  lineCount: number;
  stationCount: number;
  platformCount: number;
  edgeCount: number;
  sizeBytes: number;
}

export interface WorkspaceIndex {
  version: 1;
  activeSlotId: string;
  slots: Record<string, SaveSlotMeta>;
}

export interface SaveEnvelope {
  format: typeof SAVE_FORMAT_ID;
  schemaVersion: string;
  exportedAt: number;
  project: RailLineProject;
}

export interface ValidationResult {
  project: RailLineProject;
  warnings: string[];
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function generateSlotId(): string {
  return `slot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Validate, migrate, and sanitize a parsed JSON object into a strictly consistent RailLineProject.
 * Supports both raw RailLineProject JSON and SaveEnvelope JSON.
 */
export function validateAndMigrateProject(raw: unknown): ValidationResult {
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object') {
    throw new Error('存档文件格式无效：根节点必须是 JSON 对象');
  }

  let candidate: Record<string, unknown>;
  const obj = raw as Record<string, unknown>;

  if (obj.format === SAVE_FORMAT_ID && obj.project && typeof obj.project === 'object') {
    candidate = obj.project as Record<string, unknown>;
  } else {
    candidate = obj;
  }

  if (
    !candidate.platforms ||
    typeof candidate.platforms !== 'object' ||
    !candidate.trackNodes ||
    typeof candidate.trackNodes !== 'object' ||
    !candidate.trackEdges ||
    typeof candidate.trackEdges !== 'object'
  ) {
    throw new Error('存档缺少核心数据表（platforms / trackNodes / trackEdges）');
  }

  // Deep clone to avoid mutating caller input
  const cloned = JSON.parse(JSON.stringify(candidate)) as Partial<RailLineProject>;

  const isLegacyV100 = !cloned.schemaVersion || cloned.schemaVersion === '1.0.0';
  const mergedSettings = {
    ...DEFAULT_SETTINGS,
    ...(cloned.settings ?? {}),
  };
  if (isLegacyV100 && cloned.settings?.distanceFontSize === 12) {
    mergedSettings.distanceFontSize = DEFAULT_SETTINGS.distanceFontSize;
  }

  const project: RailLineProject = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title:
      typeof cloned.title === 'string' && cloned.title.trim()
        ? cloned.title
        : '未命名配线图',
    nextId: typeof cloned.nextId === 'number' && cloned.nextId >= 1 ? Math.floor(cloned.nextId) : 1,
    settings: mergedSettings,
    lines: cloned.lines ?? {},
    stations: cloned.stations ?? {},
    lineNodes: cloned.lineNodes ?? {},
    platforms: cloned.platforms ?? {},
    crossPlatformPairs: cloned.crossPlatformPairs ?? {},
    trackNodes: cloned.trackNodes ?? {},
    trackEdges: cloned.trackEdges ?? {},
    annotations: cloned.annotations ?? {},
  };

  // Compute max existing ID so nextId can never collide
  let maxId = 0;
  const recordBuckets = [
    project.lines,
    project.stations,
    project.lineNodes,
    project.platforms,
    project.crossPlatformPairs,
    project.trackNodes,
    project.trackEdges,
    project.annotations,
  ];
  for (const bucket of recordBuckets) {
    for (const key of Object.keys(bucket)) {
      const n = Number(key);
      if (Number.isFinite(n) && n > maxId) maxId = Math.floor(n);
    }
  }
  for (const st of Object.values(project.stations)) {
    if (!Array.isArray(st.notes)) st.notes = [];
    for (const note of st.notes) {
      if (note.id > maxId) maxId = Math.floor(note.id);
    }
  }
  if (project.nextId <= maxId) {
    project.nextId = maxId + 1;
    warnings.push(`已自动修正 nextId 为 ${project.nextId}`);
  }

  // Ensure all lines have valid textColor ('white' | 'black', default 'white')
  for (const ln of Object.values(project.lines)) {
    if (ln.textColor !== 'white' && ln.textColor !== 'black') {
      ln.textColor = 'white';
    }
  }

  // Enforce strict integer coordinates & clean dangling soft refs back to 0 (UNBOUND_ID)
  let snappedCoords = 0;
  let cleanedRefs = 0;

  for (const ln of Object.values(project.lineNodes)) {
    if (ln.lineId !== UNBOUND_ID && !project.lines[ln.lineId]) {
      ln.lineId = UNBOUND_ID;
      cleanedRefs++;
    }
    if (ln.stationId !== UNBOUND_ID && !project.stations[ln.stationId]) {
      ln.stationId = UNBOUND_ID;
      cleanedRefs++;
    }
  }

  for (const p of Object.values(project.platforms)) {
    const ix = snapInt(p.x);
    const iy = snapInt(p.y);
    if (ix !== p.x || iy !== p.y) {
      p.x = ix;
      p.y = iy;
      snappedCoords++;
    }
    if (p.lineNodeId !== UNBOUND_ID && !project.lineNodes[p.lineNodeId]) {
      p.lineNodeId = UNBOUND_ID;
      cleanedRefs++;
    }
    if (p.slotA.trackEdgeId !== UNBOUND_ID && !project.trackEdges[p.slotA.trackEdgeId]) {
      p.slotA.trackEdgeId = UNBOUND_ID;
      cleanedRefs++;
    }
    if (p.slotB.trackEdgeId !== UNBOUND_ID && !project.trackEdges[p.slotB.trackEdgeId]) {
      p.slotB.trackEdgeId = UNBOUND_ID;
      cleanedRefs++;
    }
  }

  for (const node of Object.values(project.trackNodes)) {
    const ix = snapInt(node.x);
    const iy = snapInt(node.y);
    if (ix !== node.x || iy !== node.y) {
      node.x = ix;
      node.y = iy;
      snappedCoords++;
    }
  }

  for (const edge of Object.values(project.trackEdges)) {
    if (edge.lineId !== UNBOUND_ID && !project.lines[edge.lineId]) {
      edge.lineId = UNBOUND_ID;
      cleanedRefs++;
    }
  }

  for (const ann of Object.values(project.annotations)) {
    const ix = snapInt(ann.x);
    const iy = snapInt(ann.y);
    if (ix !== ann.x || iy !== ann.y) {
      ann.x = ix;
      ann.y = iy;
      snappedCoords++;
    }
    if (ann.lineId !== UNBOUND_ID && !project.lines[ann.lineId]) {
      ann.lineId = UNBOUND_ID;
      cleanedRefs++;
    }
  }

  // Remove broken CrossPlatformPairs
  for (const [pidStr, pair] of Object.entries(project.crossPlatformPairs)) {
    if (!project.platforms[pair.platformAId] || !project.platforms[pair.platformBId]) {
      delete project.crossPlatformPairs[Number(pidStr)];
      cleanedRefs++;
    }
  }

  if (snappedCoords > 0) {
    warnings.push(`已将 ${snappedCoords} 处非整数坐标自动吸附至整数格点`);
  }
  if (cleanedRefs > 0) {
    warnings.push(`已将 ${cleanedRefs} 处失效外键软重置为 0`);
  }

  syncAllPlatformPorts(project);
  syncTrackNodeKinds(project);

  return { project, warnings };
}

export function serializeSaveEnvelope(project: RailLineProject): string {
  const envelope: SaveEnvelope = {
    format: SAVE_FORMAT_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    project,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parse a JSON save file OR an exported SVG file containing embedded `<metadata data-yjw-rlp-project="true">`.
 */
export function parseProjectFromFileContent(
  content: string,
  filename = '',
): ValidationResult {
  const trimmed = content.trim();

  // Check if SVG file with embedded metadata
  if (
    filename.toLowerCase().endsWith('.svg') ||
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<svg')
  ) {
    const match = trimmed.match(
      /<metadata[^>]*data-yjw-rlp-project="true"[^>]*>([\s\S]*?)<\/metadata>/i,
    );
    if (!match) {
      throw new Error('该 SVG 文件未包含可编辑的配线图工程存档数据');
    }
    const rawMeta = match[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .trim();
    const decoded = rawMeta
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    return validateAndMigrateProject(JSON.parse(decoded));
  }

  return validateAndMigrateProject(JSON.parse(trimmed));
}

function buildSlotMeta(
  id: string,
  project: RailLineProject,
  createdAt: number,
  updatedAt: number,
  sizeBytes: number,
): SaveSlotMeta {
  return {
    id,
    title: project.title || '未命名配线图',
    createdAt,
    updatedAt,
    lineCount: Object.keys(project.lines).length,
    stationCount: Object.keys(project.stations).length,
    platformCount: Object.keys(project.platforms).length,
    edgeCount: Object.keys(project.trackEdges).length,
    sizeBytes,
  };
}

export function readWorkspaceIndex(): WorkspaceIndex | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(INDEX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceIndex;
    if (!parsed || parsed.version !== 1 || !parsed.slots) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeWorkspaceIndex(index: WorkspaceIndex): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
    return true;
  } catch {
    return false;
  }
}

export function listSaveSlots(): SaveSlotMeta[] {
  const index = readWorkspaceIndex();
  if (!index) return [];
  return Object.values(index.slots).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveProjectToLocalSlot(
  slotId: string,
  project: RailLineProject,
  setAsActive = true,
): { ok: boolean; savedAt: number; slots: SaveSlotMeta[]; error?: string } {
  const storage = getStorage();
  const now = Date.now();
  if (!storage) {
    return {
      ok: false,
      savedAt: now,
      slots: [],
      error: '当前环境不支持 localStorage 本地存储',
    };
  }

  try {
    const payload = JSON.stringify({
      format: SAVE_FORMAT_ID,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: now,
      project,
    } satisfies SaveEnvelope);

    storage.setItem(SLOT_KEY_PREFIX + slotId, payload);

    const index: WorkspaceIndex = readWorkspaceIndex() ?? {
      version: 1,
      activeSlotId: slotId,
      slots: {},
    };
    const existing = index.slots[slotId];
    index.slots[slotId] = buildSlotMeta(
      slotId,
      project,
      existing?.createdAt ?? now,
      now,
      payload.length,
    );
    if (setAsActive) {
      index.activeSlotId = slotId;
    }

    const ok = writeWorkspaceIndex(index);
    if (!ok) {
      return {
        ok: false,
        savedAt: now,
        slots: listSaveSlots(),
        error: 'localStorage 空间不足，无法写入存档索引',
      };
    }

    return {
      ok: true,
      savedAt: now,
      slots: Object.values(index.slots).sort((a, b) => b.updatedAt - a.updatedAt),
    };
  } catch (err) {
    return {
      ok: false,
      savedAt: now,
      slots: listSaveSlots(),
      error:
        err instanceof Error
          ? `本地自动保存失败：${err.message}`
          : 'localStorage 容量已满，建议导出 JSON 并清理旧存档',
    };
  }
}

export function loadProjectFromLocalSlot(
  slotId: string,
): ValidationResult | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SLOT_KEY_PREFIX + slotId);
    if (!raw) return null;
    const res = validateAndMigrateProject(JSON.parse(raw));
    const index = readWorkspaceIndex();
    if (index && index.slots[slotId]) {
      index.activeSlotId = slotId;
      writeWorkspaceIndex(index);
    }
    return res;
  } catch {
    return null;
  }
}

export function deleteLocalSlot(slotId: string): {
  slots: SaveSlotMeta[];
  nextActiveSlotId: string | null;
} {
  const storage = getStorage();
  if (!storage) return { slots: [], nextActiveSlotId: null };

  storage.removeItem(SLOT_KEY_PREFIX + slotId);
  const index = readWorkspaceIndex();
  if (!index) return { slots: [], nextActiveSlotId: null };

  delete index.slots[slotId];
  const remaining = Object.values(index.slots).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const nextActiveSlotId =
    index.activeSlotId === slotId
      ? (remaining[0]?.id ?? null)
      : index.activeSlotId;

  if (nextActiveSlotId) {
    index.activeSlotId = nextActiveSlotId;
  }
  writeWorkspaceIndex(index);
  return { slots: remaining, nextActiveSlotId };
}

/**
 * Bootstraps the editor on page load / refresh:
 * - Restores the active slot from localStorage if available.
 * - Falls back to the most recently updated valid slot if active slot is missing.
 * - Only initializes with the GBA demo project if localStorage has no valid saves yet.
 */
export function loadInitialWorkspaceFromStorage(): {
  slotId: string;
  project: RailLineProject;
  slots: SaveSlotMeta[];
  restoredFromStorage: boolean;
  savedAt: number | null;
} {
  const index = readWorkspaceIndex();
  if (index) {
    const candidateIds = [
      index.activeSlotId,
      ...Object.values(index.slots)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((s) => s.id),
    ];

    const seen = new Set<string>();
    for (const sid of candidateIds) {
      if (!sid || seen.has(sid)) continue;
      seen.add(sid);
      const loaded = loadProjectFromLocalSlot(sid);
      if (loaded) {
        return {
          slotId: sid,
          project: loaded.project,
          slots: listSaveSlots(),
          restoredFromStorage: true,
          savedAt: index.slots[sid]?.updatedAt ?? Date.now(),
        };
      }
    }
  }

  // First-time visit: create initial slot with GBA demo project & persist immediately
  const initialSlotId = generateSlotId();
  const demo = createDemoProject();
  const res = saveProjectToLocalSlot(initialSlotId, demo, true);
  return {
    slotId: initialSlotId,
    project: demo,
    slots: res.slots,
    restoredFromStorage: false,
    savedAt: res.ok ? res.savedAt : null,
  };
}
