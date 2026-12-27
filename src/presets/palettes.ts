export interface ColorPreset {
  name: string;
  color: string;
  defaultCars: number;
  trainTypeLabel?: string;
}

export const METRO_COLOR_PRESETS: ColorPreset[] = [
  { name: '广州1号线 / 黄', color: '#e5a100', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州2号线 / 蓝', color: '#1d6fd6', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州3号线 / 橙', color: '#ea580c', defaultCars: 6, trainTypeLabel: '6B' },
  { name: '广州4号线 / 绿', color: '#15803d', defaultCars: 4, trainTypeLabel: '4L' },
  { name: '广州5号线 / 红', color: '#c81e1e', defaultCars: 6, trainTypeLabel: '6L' },
  { name: '广州6号线 / 紫红', color: '#7e22ce', defaultCars: 4, trainTypeLabel: '4L' },
  { name: '广州7号线 / 嫩绿', color: '#65a30d', defaultCars: 6, trainTypeLabel: '6B' },
  { name: '广州8号线 / 青', color: '#0e7490', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州18号线 / 深海蓝', color: '#1e3a8a', defaultCars: 8, trainTypeLabel: '8D' },
  { name: '7节示范 / 暖橙', color: '#d97706', defaultCars: 7, trainTypeLabel: '7As' },
  { name: '港铁东铁 / 浅蓝', color: '#38bdf8', defaultCars: 9, trainTypeLabel: '9卡' },
  { name: '城际 / 棕褐', color: '#92400e', defaultCars: 8, trainTypeLabel: '8C' },
];
