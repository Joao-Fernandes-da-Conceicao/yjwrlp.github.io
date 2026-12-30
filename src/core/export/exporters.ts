import { RailLineProject } from '../schema/types';
import {
  parseProjectFromFileContent,
  serializeSaveEnvelope,
} from '../storage/saveSystem';

/** Serialize project JSON wrapped in versioned SaveEnvelope for offline save/load */
export function serializeProjectJSON(project: RailLineProject): string {
  return serializeSaveEnvelope(project);
}

/** Parse, validate, and sanitize a JSON or embedded-SVG project file */
export function parseProjectJSON(raw: string, filename = ''): RailLineProject {
  return parseProjectFromFileContent(raw, filename).project;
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
 * crop tightly to the content bounding box, optionally embed editable project JSON in <metadata>,
 * and return standalone vector SVG markup.
 */
export function buildCleanSvgMarkup(
  svgElement: SVGSVGElement,
  projectForMetadata?: RailLineProject,
): {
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

  // Inject crisp theme-matched background rect (light #ffffff or dark #0f172a)
  const canvasBg = svgElement.getAttribute('data-canvas-bg') || '#ffffff';
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', `${minX}`);
  bg.setAttribute('y', `${minY}`);
  bg.setAttribute('width', `${width}`);
  bg.setAttribute('height', `${height}`);
  bg.setAttribute('fill', canvasBg);
  clone.insertBefore(bg, clone.firstChild);

  // Embed editable project save inside standard SVG <metadata> so the SVG can be dragged back to re-edit!
  if (projectForMetadata) {
    const meta = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
    meta.setAttribute('data-yjw-rlp-project', 'true');
    meta.textContent = serializeSaveEnvelope(projectForMetadata);
    clone.insertBefore(meta, clone.firstChild);
  }

  const serializer = new XMLSerializer();
  const markup = '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(clone);
  return { markup, width: Math.ceil(width), height: Math.ceil(height) };
}

export function exportSvgFile(
  svgElement: SVGSVGElement,
  filename: string,
  projectForMetadata?: RailLineProject,
): void {
  const { markup } = buildCleanSvgMarkup(svgElement, projectForMetadata);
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
