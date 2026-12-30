# YJWRailLinePainter

纯前端、离线优先的地铁与城际铁路配线图绘制工具（React 19 + TypeScript + Vite + Tailwind CSS + Zustand）。

## 主要特性
- **四层软绑定模型**：`站台 (Platform)` → `线路节点 (LineNode)` → `地铁站 (Station)` / `线路 (Line)`，所有未绑定引用默认为 `0`，支持一键按色连通绑定与递归清理空节点。
- **严格整数网格坐标**：支持 8 向朝向（0°~315°）、45°/135° 双虚拟节点弯折与 90° 正交（先横后竖 / 先竖后横 / Z 形）路由、同心平行双线绘制。
- **丰富站台与配线设施**：标准岛式、分离岛式、双侧式、单侧式、西班牙式、双岛三线/四线、岛侧混合、异长同台换乘、单/交叉渡线、存车折返线、地上/地下分界括号、4 向车挡、8 向无尾方向箭头、站距与自由标注。
- **本地存档与无损导出**：浏览器 `localStorage` 多槽自动保存、JSON 存档导入导出、内嵌可二次编辑工程数据的 SVG 及高清 PNG 导出。

## 本地开发
```bash
npm install
npm run dev
npm test
npm run build
```

## 许可协议
本项目采用 **MIT + NO CLAUDE License (MITNC-1.0)**（`LicenseRef-MITNC-1.0`），详见 [LICENSE](./LICENSE)。
