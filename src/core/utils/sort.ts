import { LineEntity, StationEntity } from '../schema/types';

/**
 * OS-standard Chinese collation (Windows Explorer / macOS Finder style):
 * - Chinese characters sorted by Pinyin lexicographical order (`zh-Hans-CN`)
 * - Embedded numbers sorted numerically (`numeric: true`, so `2号线` < `10号线` < `18号线`)
 * - Case-insensitive (`sensitivity: 'base'`)
 */
const zhNaturalCollator = new Intl.Collator('zh-Hans-CN', {
  numeric: true,
  sensitivity: 'base',
});

export function compareZhNatural(a: string, b: string): number {
  return zhNaturalCollator.compare(a, b);
}

export function sortLinesNatural(lines: LineEntity[]): LineEntity[] {
  return [...lines].sort(
    (a, b) => compareZhNatural(a.name, b.name) || a.id - b.id,
  );
}

export function sortStationsNatural(stations: StationEntity[]): StationEntity[] {
  return [...stations].sort(
    (a, b) => compareZhNatural(a.name, b.name) || a.id - b.id,
  );
}
