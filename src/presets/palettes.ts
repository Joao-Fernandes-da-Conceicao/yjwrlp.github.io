import { LineTextColor } from '../core/schema/types';

export interface ColorPreset {
  name: string;
  subName: string;
  color: string;
  textColor: LineTextColor;
  defaultCars: number;
  trainTypeLabel?: string;
}

export const METRO_COLOR_PRESETS: ColorPreset[] = [
  { name: '广州1号线 / 黄', subName: 'Line 1', color: '#e5a100', textColor: 'black', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州2号线 / 蓝', subName: 'Line 2', color: '#1d6fd6', textColor: 'white', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州3号线 / 橙', subName: 'Line 3', color: '#ea580c', textColor: 'white', defaultCars: 6, trainTypeLabel: '6B' },
  { name: '广州4号线 / 绿', subName: 'Line 4', color: '#15803d', textColor: 'white', defaultCars: 4, trainTypeLabel: '4L' },
  { name: '广州5号线 / 红', subName: 'Line 5', color: '#c81e1e', textColor: 'white', defaultCars: 6, trainTypeLabel: '6L' },
  { name: '广州6号线 / 紫红', subName: 'Line 6', color: '#7e22ce', textColor: 'white', defaultCars: 4, trainTypeLabel: '4L' },
  { name: '广州7号线 / 嫩绿', subName: 'Line 7', color: '#84cc16', textColor: 'black', defaultCars: 6, trainTypeLabel: '6B' },
  { name: '广州8号线 / 青', subName: 'Line 8', color: '#0e7490', textColor: 'white', defaultCars: 6, trainTypeLabel: '6A' },
  { name: '广州18号线 / 深海蓝', subName: 'Line 18', color: '#1e3a8a', textColor: 'white', defaultCars: 8, trainTypeLabel: '8D' },
  { name: '7节示范 / 暖橙', subName: '7-Car Demo Line', color: '#d97706', textColor: 'white', defaultCars: 7, trainTypeLabel: '7As' },
  { name: '港铁东铁 / 浅蓝', subName: 'East Rail Line', color: '#38bdf8', textColor: 'black', defaultCars: 9, trainTypeLabel: '9卡' },
  { name: '城际 / 棕褐', subName: 'Intercity Line', color: '#92400e', textColor: 'white', defaultCars: 8, trainTypeLabel: '8C' },
];
