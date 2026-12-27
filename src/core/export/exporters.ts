import { RailLineProject } from '../schema/types';

/** Serialize project JSON cleanly for offline save/load */
export function serializeProjectJSON(project: RailLineProject): string {
  return JSON.stringify(project, null, 2);
}

/** Parse and minimally validate a project JSON file */
export function parseProjectJSON(raw: string): RailLineProject {
  const parsed = JSON.parse(raw) as Partial<RailLineProject>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.settings ||
    !parsed.platforms ||
    !parsed.trackNodes ||
    !parsed.trackEdges
  ) {
    throw new Error('无效的配线图工程文件格式');
  }
  return parsed as RailLineProject;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Clone the live SVG element, strip editor-only layers (grid, handles, selection overlays),
 * crop tightly to the content bounding box, and return standalone vector SVG markup.
 */
export function buildCleanSvgMarkup(svgElement: SVGSVGElement): {
  markup: string;
  width: number;
  height: number;
} {
  const contentGroup = svgElement.querySelector(
    '[data-export-content="true"]',
  ) as SVGGElement | null;

  let minX = -200;
  let minY = -200;
  let width = 1200;
  let height = 800;

  if (contentGroup) {
    const bbox = contentGroup.getBBox();
    if (bbox.width > 0 && bbox.height > 0) {
      const pad = 48;
      minX = bbox.x - pad;
      minY = bbox.y - pad;
      width = bbox.width + pad * 2;
      height = bbox.height + pad * 2;
    }
  }

  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-editor-only="true"]').forEach((el) => el.remove());

  // Reset pan/zoom transform on viewport wrapper so export is in crisp 1:1 world space
  const viewportG = clone.querySelector('[data-viewport-transform="true"]');
  if (viewportG) {
    viewportG.removeAttribute('transform');
  }

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `${minX} ${minY} ${width} ${height}`);
  clone.setAttribute('width', `${Math.ceil(width)}`);
  clone.setAttribute('height', `${Math.ceil(height)}`);

  // Inject crisp white background rect
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', `${minX}`);
  bg.setAttribute('y', `${minY}`);
  bg.setAttribute('width', `${width}`);
  bg.setAttribute('height', `${height}`);
  bg.setAttribute('fill', '#ffffff');
  clone.insertBefore(bg, clone.firstChild);

  const serializer = new XMLSerializer();
  const markup = '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(clone);
  return { markup, width: Math.ceil(width), height: Math.ceil(height) };
}

export function exportSvgFile(svgElement: SVGSVGElement, filename: string): void {
  const { markup } = buildCleanSvgMarkup(svgElement);
  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, filename);
}

export async function exportPngFile(
  svgElement: SVGSVGElement,
  filename: string,
  scale = 2,
): Promise<void> {
  const { markup, width, height } = buildCleanSvgMarkup(svgElement);
  const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.min(16000, Math.round(width * scale)));
    canvas.height = Math.max(1, Math.min(16000, Math.round(height * scale)));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D 上下文不可用');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!pngBlob) throw new Error('PNG 导出失败');
    downloadBlob(pngBlob, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
