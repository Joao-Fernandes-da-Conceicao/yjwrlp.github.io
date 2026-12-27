import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, UNBOUND_ID } from '../src/core/schema/types';
import { placeStationTemplate } from '../src/core/macros/templates';
import {
  deleteLocalSlot,
  generateSlotId,
  listSaveSlots,
  loadInitialWorkspaceFromStorage,
  loadProjectFromLocalSlot,
  parseProjectFromFileContent,
  saveProjectToLocalSlot,
  serializeSaveEnvelope,
  validateAndMigrateProject,
} from '../src/core/storage/saveSystem';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe('localStorage save system, autosave, and sanitization', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('initializes with demo on first visit and restores saved edits after refresh', () => {
    const firstBoot = loadInitialWorkspaceFromStorage();
    expect(firstBoot.restoredFromStorage).toBe(false);
    expect(firstBoot.slots).toHaveLength(1);

    // Mutate project title and add an unbound 7-car platform, then autosave
    const edited = firstBoot.project;
    edited.title = '广州局部配线草稿';
    placeStationTemplate(edited, {
      preset: 'island',
      x: 80,
      y: 40,
      carCount: 7,
      lineId: UNBOUND_ID,
      color: '#15803d',
      createStation: false,
    });

    const saveRes = saveProjectToLocalSlot(firstBoot.slotId, edited, true);
    expect(saveRes.ok).toBe(true);

    // Simulate page refresh
    const secondBoot = loadInitialWorkspaceFromStorage();
    expect(secondBoot.restoredFromStorage).toBe(true);
    expect(secondBoot.slotId).toBe(firstBoot.slotId);
    expect(secondBoot.project.title).toBe('广州局部配线草稿');
    expect(Object.keys(secondBoot.project.platforms).length).toBe(
      Object.keys(edited.platforms).length,
    );
  });

  it('supports multiple save slots (create, switch, delete)', () => {
    const boot = loadInitialWorkspaceFromStorage();
    const slot2 = generateSlotId();
    const blank = createEmptyProject('重庆7节线网草图');
    saveProjectToLocalSlot(slot2, blank, true);

    expect(listSaveSlots()).toHaveLength(2);

    // Refresh loads slot2 because it is active
    const afterRefresh = loadInitialWorkspaceFromStorage();
    expect(afterRefresh.slotId).toBe(slot2);
    expect(afterRefresh.project.title).toBe('重庆7节线网草图');

    // Switch back to slot 1
    const loaded1 = loadProjectFromLocalSlot(boot.slotId);
    expect(loaded1?.project.title).toBe('大湾区风格配线示范图');

    // Delete slot2
    const del = deleteLocalSlot(slot2);
    expect(del.slots).toHaveLength(1);
    expect(del.nextActiveSlotId).toBe(boot.slotId);
  });

  it('sanitizes broken nextId, fractional coords, and dangling soft refs back to 0', () => {
    const p = createEmptyProject('损坏测试');
    placeStationTemplate(p, {
      preset: 'island',
      x: 10,
      y: 12,
      carCount: 6,
      createStation: true,
    });
    const plat = Object.values(p.platforms)[0];
    plat.x = 10.4 as number; // Corrupt float
    plat.lineNodeId = 99999; // Dangling soft ref
    p.nextId = 1; // Corrupt nextId

    const { project, warnings } = validateAndMigrateProject(p);
    expect(project.platforms[plat.id].x).toBe(10);
    expect(project.platforms[plat.id].lineNodeId).toBe(UNBOUND_ID);
    expect(project.nextId).toBeGreaterThan(plat.id);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('round-trips SaveEnvelope JSON and SVG embedded metadata cleanly', () => {
    const p = createEmptyProject('可二次编辑SVG测试');
    placeStationTemplate(p, { preset: 'spanish', x: 15, y: 15, carCount: 6 });

    const jsonText = serializeSaveEnvelope(p);
    const parsedJson = parseProjectFromFileContent(jsonText, 'test.json');
    expect(parsedJson.project.title).toBe('可二次编辑SVG测试');

    const fakeSvg = `<?xml version="1.0"?><svg><metadata data-yjw-rlp-project="true">${jsonText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')}</metadata></svg>`;
    const parsedSvg = parseProjectFromFileContent(fakeSvg, 'map.svg');
    expect(parsedSvg.project.title).toBe('可二次编辑SVG测试');
    expect(Object.keys(parsedSvg.project.platforms)).toHaveLength(3);
  });
});
