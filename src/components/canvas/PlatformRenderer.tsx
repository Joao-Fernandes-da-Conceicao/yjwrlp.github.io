import React from 'react';
import {
  CrossPlatformPair,
  EntityId,
  OrientationDeg,
  PlatformEntity,
  PlatformSlot,
  RailLineProject,
  UNBOUND_ID,
} from '../../core/schema/types';
import {
  getCrossPlatformPairEffectiveThickness,
  getOrientationVectors,
  getPlatformAxialSpan,
  getPlatformEffectiveColor,
  getPlatformEffectiveTextColor,
  getPlatformEffectiveThickness,
} from '../../core/geometry/grid';
import { derivePlatformTopology } from '../../core/topology/analysis';

function getOpacityValues(platform: PlatformEntity): {
  fillOpacity: number;
  strokeOpacity: number;
  strokeDasharray?: string;
} {
  if (platform.opacityMode === 'transparent') {
    return {
      fillOpacity: 0,
      strokeOpacity: 0.95,
      strokeDasharray: '4 2',
    };
  }
  if (platform.opacityMode === 'translucent') {
    const op = platform.customOpacity ?? 0.55;
    return {
      fillOpacity: op,
      strokeOpacity: 0.9,
    };
  }
  return {
    fillOpacity: platform.customOpacity ?? 0.95,
    strokeOpacity: 1,
  };
}

function resolveSlotTextFill(
  platform: PlatformEntity,
  textColor: 'white' | 'black',
  isDark = false,
): string {
  // On hollow transparent platforms (no colored fill behind text), contrast against canvas background
  if (platform.opacityMode === 'transparent') return isDark ? '#f8fafc' : '#000000';
  return textColor === 'black' ? '#000000' : '#ffffff';
}

const ARROW_GLYPHS = new Set(['→', '←', '↔', '↑', '↓']);

function renderSlotAnnotation(
  slot: PlatformSlot,
  side: 'top' | 'bottom',
  startPx: number,
  endPx: number,
  yPx: number,
  textFill: string,
  fontSize: number,
  platformAngle: OrientationDeg,
) {
  if (slot.trackEdgeId === UNBOUND_ID) return null;

  const isClosed =
    slot.boardingMode === 'closed' ||
    slot.platformNo?.trim().toUpperCase() === 'X';
  const isAlightOnly = slot.boardingMode === 'alight_only';
  const centerPx = (startPx + endPx) / 2;
  const pad = Math.min(12, Math.max(7, (endPx - startPx) * 0.16));

  let text = slot.platformNo?.trim() ?? '';
  let isArrow = false;
  if (isClosed) {
    text = 'X';
  } else if (!text) {
    isArrow = true;
    if (slot.direction === 'backward') text = '←';
    else if (slot.direction === 'both') text = '↔';
    else text = '→';
  } else if (ARROW_GLYPHS.has(text)) {
    isArrow = true;
  }

  let xPx = centerPx;
  if (!isClosed && !isAlightOnly) {
    if (slot.direction === 'backward') xPx = startPx + pad;
    else if (slot.direction === 'forward') xPx = endPx - pad;
  }

  // Arrows keep rotating with platformAngle to show travel direction;
  // Numbers / text / X are counter-rotated by -platformAngle so they ALWAYS render upright!
  const uprightTransform =
    !isArrow && platformAngle !== 0
      ? `rotate(${-platformAngle}, ${xPx}, ${yPx})`
      : undefined;

  return (
    <text
      key={side}
      x={xPx}
      y={yPx}
      transform={uprightTransform}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={fontSize}
      fontWeight={700}
      fill={textFill}
      fillOpacity={isClosed ? 0.85 : 1}
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      {text}
    </text>
  );
}

interface StandalonePlatformProps {
  project: RailLineProject;
  platform: PlatformEntity;
  isSelected: boolean;
  isDark?: boolean;
  onPointerDown: (e: React.PointerEvent, platformId: EntityId) => void;
}

export const StandalonePlatformSvg: React.FC<StandalonePlatformProps> = React.memo(
  ({ project, platform, isSelected, isDark = false, onPointerDown }) => {
    const canvasBg = isDark ? '#0f172a' : '#ffffff';
    const { gridCellPx, platformFontSize } = project.settings;
    const { stepScale } = getOrientationVectors(platform.angle);
    const topo = derivePlatformTopology(project, platform);
    const span = getPlatformAxialSpan(project, platform);
    const color = getPlatformEffectiveColor(project, platform);
    const textFill = resolveSlotTextFill(
      platform,
      getPlatformEffectiveTextColor(project, platform),
      isDark,
    );
    const op = getOpacityValues(platform);

    const cx = platform.x * gridCellPx + (platform.visualOffsetPx?.x ?? 0);
    const cy = platform.y * gridCellPx + (platform.visualOffsetPx?.y ?? 0);
    const startPx = span.startAxial * gridCellPx * stepScale;
    const endPx = span.endAxial * gridCellPx * stepScale;
    const lenPx = Math.max(12, endPx - startPx);

    const isIsland = topo.derivedType === 'island';
    const thickPx = getPlatformEffectiveThickness(project, platform) * gridCellPx;
    const halfH = thickPx / 2;
    const rx = Math.min(4.5, halfH * 0.45);
    const fontSize = platformFontSize ?? 13;
    const badgeFontSize = Math.max(9, Math.round(fontSize * 0.78));

    const showSeparated = isIsland && Boolean(platform.isSeparated);
    const stripH = Math.min(
      thickPx * 0.34,
      Math.max(gridCellPx * 0.85, fontSize * 1.45),
    );
    const islandEdgeInset = Math.min(halfH * 0.52, Math.max(fontSize * 0.85, 11));
    const passageCount = Math.max(2, Math.min(6, Math.round(span.gridLength / 2)));

    return (
      <g
        transform={`translate(${cx}, ${cy}) rotate(${platform.angle})`}
        onPointerDown={(e) => onPointerDown(e, platform.id)}
        style={{ cursor: 'move' }}
      >
        {/* Solid opaque canvas backing ONLY for solid mode so lower overlapping items stay crisp */}
        {platform.opacityMode === 'solid' && !showSeparated && (
          <rect
            x={startPx}
            y={-halfH}
            width={lenPx}
            height={thickPx}
            rx={rx}
            fill={canvasBg}
          />
        )}

        {showSeparated ? (
          <g>
            {/* Cross-passages connecting the two separated platform strips */}
            {Array.from({ length: passageCount }).map((_, idx) => {
              const t = (idx + 1) / (passageCount + 1);
              const px = startPx + t * lenPx;
              const passW = Math.min(7, lenPx / (passageCount * 2.6));
              return (
                <g key={idx}>
                  {platform.opacityMode === 'solid' && (
                    <rect
                      x={px - passW / 2}
                      y={-halfH + stripH - 0.5}
                      width={passW}
                      height={thickPx - stripH * 2 + 1}
                      fill={canvasBg}
                    />
                  )}
                  <rect
                    x={px - passW / 2}
                    y={-halfH + stripH - 0.5}
                    width={passW}
                    height={thickPx - stripH * 2 + 1}
                    fill={color}
                    fillOpacity={op.fillOpacity}
                    stroke={color}
                    strokeOpacity={op.strokeOpacity}
                    strokeWidth={1.1}
                  />
                </g>
              );
            })}
            {/* Top strip */}
            {platform.opacityMode === 'solid' && (
              <rect
                x={startPx}
                y={-halfH}
                width={lenPx}
                height={stripH}
                rx={2.5}
                fill={canvasBg}
              />
            )}
            <rect
              x={startPx}
              y={-halfH}
              width={lenPx}
              height={stripH}
              rx={2.5}
              fill={color}
              fillOpacity={op.fillOpacity}
              stroke={color}
              strokeOpacity={op.strokeOpacity}
              strokeWidth={1.6}
              strokeDasharray={op.strokeDasharray}
            />
            {/* Bottom strip */}
            {platform.opacityMode === 'solid' && (
              <rect
                x={startPx}
                y={halfH - stripH}
                width={lenPx}
                height={stripH}
                rx={2.5}
                fill={canvasBg}
              />
            )}
            <rect
              x={startPx}
              y={halfH - stripH}
              width={lenPx}
              height={stripH}
              rx={2.5}
              fill={color}
              fillOpacity={op.fillOpacity}
              stroke={color}
              strokeOpacity={op.strokeOpacity}
              strokeWidth={1.6}
              strokeDasharray={op.strokeDasharray}
            />
          </g>
        ) : (
          <rect
            x={startPx}
            y={-halfH}
            width={lenPx}
            height={thickPx}
            rx={rx}
            fill={color}
            fillOpacity={op.fillOpacity}
            stroke={color}
            strokeOpacity={op.strokeOpacity}
            strokeWidth={1.8}
            strokeDasharray={op.strokeDasharray}
          />
        )}

        {/* Slot A & Slot B numbers (always upright) / direction arrows (follow platform angle) */}
        {isIsland ? (
          <>
            {renderSlotAnnotation(
              platform.slotA,
              'top',
              startPx,
              endPx,
              showSeparated ? -halfH + stripH / 2 : -halfH + islandEdgeInset,
              textFill,
              fontSize,
              platform.angle,
            )}
            {renderSlotAnnotation(
              platform.slotB,
              'bottom',
              startPx,
              endPx,
              showSeparated ? halfH - stripH / 2 : halfH - islandEdgeInset,
              textFill,
              fontSize,
              platform.angle,
            )}
          </>
        ) : (
          <>
            {renderSlotAnnotation(
              platform.slotA,
              'top',
              startPx,
              endPx,
              0,
              textFill,
              fontSize,
              platform.angle,
            )}
            {renderSlotAnnotation(
              platform.slotB,
              'bottom',
              startPx,
              endPx,
              0,
              textFill,
              fontSize,
              platform.angle,
            )}
          </>
        )}

        {/* Optional floor / layer badge (e.g. -2F, -3F) — always upright */}
        {platform.layerLabel && (() => {
          const bw = Math.max(
            22,
            platform.layerLabel.length * (badgeFontSize * 0.68) + 8,
          );
          const bh = badgeFontSize + 5;
          return (
            <g
              transform={`translate(${endPx + 4 + bw / 2}, ${-halfH + 4}) rotate(${-platform.angle})`}
            >
              <rect
                x={-bw / 2}
                y={-bh / 2}
                width={bw}
                height={bh}
                rx={3}
                fill={canvasBg}
                fillOpacity={0.92}
                stroke={color}
                strokeWidth={0.9}
              />
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={badgeFontSize}
                fontWeight={700}
                fill={color}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {platform.layerLabel}
              </text>
            </g>
          );
        })()}

        {/* Selection highlight */}
        {isSelected && (
          <rect
            data-editor-only="true"
            x={startPx - 3}
            y={-halfH - 3}
            width={lenPx + 6}
            height={thickPx + 6}
            rx={rx + 2}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2}
            strokeDasharray="4 2"
          />
        )}
      </g>
    );
  },
);

interface CrossPlatformSvgProps {
  project: RailLineProject;
  pair: CrossPlatformPair;
  isSelected: boolean;
  selectedPlatformId: EntityId | null;
  isDark?: boolean;
  onPointerDownPair: (e: React.PointerEvent, pairId: EntityId, platformId: EntityId) => void;
}

/**
 * Renders a CrossPlatformPair ("two touching side platforms forming an unequal-length,
 * multi-color cross-platform island", with optional isSeparated cross-passages).
 */
export const CrossPlatformSvg: React.FC<CrossPlatformSvgProps> = React.memo(
  ({ project, pair, isSelected, selectedPlatformId, isDark = false, onPointerDownPair }) => {
    const pA = project.platforms[pair.platformAId];
    const pB = project.platforms[pair.platformBId];
    if (!pA || !pB) return null;

    const canvasBg = isDark ? '#0f172a' : '#ffffff';
    const { gridCellPx, platformFontSize } = project.settings;
    const slotFontSize = Math.max(8, (platformFontSize ?? 13) * 0.92);
    const badgeFontSize = Math.max(9, Math.round((platformFontSize ?? 13) * 0.78));
    const { stepScale } = getOrientationVectors(pA.angle);

    // Midpoint between pA (-1n) and pB (+1n) is the shared seam line y = 0
    const cx = ((pA.x + pB.x) / 2) * gridCellPx + (pA.visualOffsetPx?.x ?? 0);
    const cy = ((pA.y + pB.y) / 2) * gridCellPx + (pA.visualOffsetPx?.y ?? 0);

    const spanA = getPlatformAxialSpan(project, pA);
    const spanB = getPlatformAxialSpan(project, pB);
    const colorA = getPlatformEffectiveColor(project, pA);
    const colorB = getPlatformEffectiveColor(project, pB);
    const textFillA = resolveSlotTextFill(
      pA,
      getPlatformEffectiveTextColor(project, pA),
      isDark,
    );
    const textFillB = resolveSlotTextFill(
      pB,
      getPlatformEffectiveTextColor(project, pB),
      isDark,
    );
    const opA = getOpacityValues(pA);
    const opB = getOpacityValues(pB);

    const startAPx = spanA.startAxial * gridCellPx * stepScale;
    const endAPx = spanA.endAxial * gridCellPx * stepScale;
    const startBPx = spanB.startAxial * gridCellPx * stepScale;
    const endBPx = spanB.endAxial * gridCellPx * stepScale;

    const totalH =
      getCrossPlatformPairEffectiveThickness(project, pair) * gridCellPx;
    const halfH = totalH / 2;
    const isSep = Boolean(pair.isSeparated);
    const stripH = isSep
      ? Math.min(totalH * 0.38, Math.max(gridCellPx * 0.85, slotFontSize * 1.5))
      : totalH / 2;
    const gapPx = isSep ? Math.max(2, totalH - stripH * 2) : 0;
    const crossEdgeInset = Math.min(stripH / 2, Math.max(slotFontSize * 0.9, 11));

    const overlapStart = Math.max(startAPx, startBPx);
    const overlapEnd = Math.min(endAPx, endBPx);
    const overlapLen = Math.max(0, overlapEnd - overlapStart);
    const passageCount = Math.max(
      2,
      Math.min(5, Math.round(overlapLen / (gridCellPx * 2.2))),
    );

    const minX = Math.min(startAPx, startBPx);
    const maxX = Math.max(endAPx, endBPx);

    return (
      <g
        transform={`translate(${cx}, ${cy}) rotate(${pA.angle})`}
        style={{ cursor: 'move' }}
      >
        {/* Separated cross-passages in overlap zone */}
        {isSep && overlapLen > 8 && (
          <g>
            {Array.from({ length: passageCount }).map((_, idx) => {
              const t = (idx + 1) / (passageCount + 1);
              const px = overlapStart + t * overlapLen;
              const passW = Math.min(7, overlapLen / (passageCount * 2.5));
              return (
                <g key={idx}>
                  <rect
                    x={px - passW / 2}
                    y={-gapPx / 2 - 1}
                    width={passW}
                    height={gapPx / 2 + 1}
                    fill={colorA}
                    fillOpacity={Math.max(0.2, opA.fillOpacity)}
                    stroke={colorA}
                    strokeWidth={0.9}
                  />
                  <rect
                    x={px - passW / 2}
                    y={0}
                    width={passW}
                    height={gapPx / 2 + 1}
                    fill={colorB}
                    fillOpacity={Math.max(0.2, opB.fillOpacity)}
                    stroke={colorB}
                    strokeWidth={0.9}
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* Half A (top / slotA outer track) */}
        <g onPointerDown={(e) => onPointerDownPair(e, pair.id, pA.id)}>
          {pA.opacityMode === 'solid' && (
            <rect
              x={startAPx}
              y={-halfH}
              width={endAPx - startAPx}
              height={stripH}
              rx={isSep ? 2.5 : 2}
              fill={canvasBg}
            />
          )}
          <rect
            x={startAPx}
            y={-halfH}
            width={endAPx - startAPx}
            height={stripH}
            rx={isSep ? 2.5 : 2}
            fill={colorA}
            fillOpacity={opA.fillOpacity}
            stroke={colorA}
            strokeOpacity={opA.strokeOpacity}
            strokeWidth={1.7}
            strokeDasharray={opA.strokeDasharray}
          />
          {renderSlotAnnotation(
            pA.slotA,
            'top',
            startAPx,
            endAPx,
            -halfH + crossEdgeInset,
            textFillA,
            slotFontSize,
            pA.angle,
          )}
        </g>

        {/* Half B (bottom / slotB outer track) */}
        <g onPointerDown={(e) => onPointerDownPair(e, pair.id, pB.id)}>
          {pB.opacityMode === 'solid' && (
            <rect
              x={startBPx}
              y={halfH - stripH}
              width={endBPx - startBPx}
              height={stripH}
              rx={isSep ? 2.5 : 2}
              fill={canvasBg}
            />
          )}
          <rect
            x={startBPx}
            y={halfH - stripH}
            width={endBPx - startBPx}
            height={stripH}
            rx={isSep ? 2.5 : 2}
            fill={colorB}
            fillOpacity={opB.fillOpacity}
            stroke={colorB}
            strokeOpacity={opB.strokeOpacity}
            strokeWidth={1.7}
            strokeDasharray={opB.strokeDasharray}
          />
          {renderSlotAnnotation(
            pB.slotB,
            'bottom',
            startBPx,
            endBPx,
            halfH - crossEdgeInset,
            textFillB,
            slotFontSize,
            pB.angle,
          )}
        </g>

        {/* Touching seam divider when not separated */}
        {!isSep && pair.seamStyle !== 'none' && overlapLen > 0 && (
          <line
            x1={overlapStart + 1}
            y1={0}
            x2={overlapEnd - 1}
            y2={0}
            stroke="#ffffff"
            strokeOpacity={0.85}
            strokeWidth={1.1}
            strokeDasharray={pair.seamStyle === 'dashed' ? '3 2' : undefined}
            style={{ pointerEvents: 'none' }}
          />
        )}

        {/* Layer badge — always upright */}
        {pA.layerLabel && (() => {
          const bw = Math.max(
            22,
            pA.layerLabel.length * (badgeFontSize * 0.68) + 8,
          );
          const bh = badgeFontSize + 5;
          return (
            <g
              transform={`translate(${maxX + 4 + bw / 2}, ${-halfH + 4}) rotate(${-pA.angle})`}
            >
              <rect
                x={-bw / 2}
                y={-bh / 2}
                width={bw}
                height={bh}
                rx={3}
                fill={canvasBg}
                fillOpacity={0.92}
                stroke={isDark ? '#94a3b8' : '#475569'}
                strokeWidth={0.9}
              />
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={badgeFontSize}
                fontWeight={700}
                fill={isDark ? '#e2e8f0' : '#334155'}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {pA.layerLabel}
              </text>
            </g>
          );
        })()}

        {/* Pair or individual half selection box */}
        {(isSelected ||
          selectedPlatformId === pA.id ||
          selectedPlatformId === pB.id) && (
          <rect
            data-editor-only="true"
            x={minX - 3}
            y={-halfH - 3}
            width={maxX - minX + 6}
            height={totalH + 6}
            rx={5}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2}
            strokeDasharray="4 2"
          />
        )}
      </g>
    );
  },
);
