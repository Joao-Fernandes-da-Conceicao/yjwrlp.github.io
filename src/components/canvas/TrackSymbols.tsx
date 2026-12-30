import React from 'react';
import {
  EntityId,
  RailLineProject,
  TrackNode,
} from '../../core/schema/types';
import {
  getEdgeEffectiveColor,
  inferArrowAngle,
  inferBufferAngle,
} from '../../core/geometry/grid';

interface PortalBracketProps {
  node: TrackNode;
  gridCellPx: number;
  isSelected: boolean;
  isDark?: boolean;
  onPointerDown: (e: React.PointerEvent, nodeId: EntityId) => void;
}

/**
 * Renders the standard above-ground (inside parenthesis) / underground (outside parenthesis)
 * portal bracket `(` or `)` oriented perpendicular to `portal.aboveGroundAngle`.
 */
export const PortalBracketSvg: React.FC<PortalBracketProps> = React.memo(
  ({ node, gridCellPx, isSelected, isDark = false, onPointerDown }) => {
    const px = node.x * gridCellPx;
    const py = node.y * gridCellPx;
    const angle = node.portal?.aboveGroundAngle ?? 0;
    const isDouble = node.portal?.span === 'double';
    const canvasBg = isDark ? '#0f172a' : '#ffffff';
    const defaultStroke = isDark ? '#e2e8f0' : '#0f172a';

    const halfH = isDouble ? gridCellPx * 1.82 : gridCellPx * 0.78;
    const bow = isDouble ? 6.9 : 4.8;
    const tipX = isDouble ? 6.9 : 4.4;

    // Opens toward +X (the aboveGroundAngle direction): concave inside = above-ground, convex outside = underground
    const pathD = `M ${tipX} ${-halfH} Q ${-bow} 0 ${tipX} ${halfH}`;

    return (
      <g
        transform={`translate(${px}, ${py}) rotate(${angle})`}
        onPointerDown={(e) => onPointerDown(e, node.id)}
        style={{ cursor: 'pointer' }}
      >
        {/* Subtle halo behind bracket matching canvas background for legibility */}
        <path
          d={pathD}
          fill="none"
          stroke={canvasBg}
          strokeWidth={5}
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke={isSelected ? '#3b82f6' : defaultStroke}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        {/* Invisible wider hit target */}
        <circle
          data-editor-only="true"
          cx={0}
          cy={0}
          r={Math.max(10, halfH * 0.7)}
          fill="transparent"
        />
      </g>
    );
  },
);

interface BufferStopProps {
  project: RailLineProject;
  node: TrackNode;
  isSelected: boolean;
  isDark?: boolean;
  onPointerDown: (e: React.PointerEvent, nodeId: EntityId) => void;
}

/** Renders a standard track diagram buffer stop (perpendicular T-cap at track end) */
export const BufferStopSvg: React.FC<BufferStopProps> = React.memo(
  ({ project, node, isSelected, isDark = false, onPointerDown }) => {
    const { gridCellPx } = project.settings;
    const px = node.x * gridCellPx;
    const py = node.y * gridCellPx;

    // Resolve buffer orientation (explicit 0/45/90/135 or inferred from incident edge)
    const inc = Object.values(project.trackEdges).find(
      (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
    );
    const color = inc
      ? getEdgeEffectiveColor(project, inc)
      : isDark
        ? '#e2e8f0'
        : '#0f172a';
    const angle = inferBufferAngle(project, node);

    return (
      <g
        transform={`translate(${px}, ${py}) rotate(${angle})`}
        onPointerDown={(e) => onPointerDown(e, node.id)}
        style={{ cursor: 'pointer' }}
      >
        <line
          x1={0}
          y1={-6}
          x2={0}
          y2={6}
          stroke={isSelected ? '#3b82f6' : color}
          strokeWidth={3}
          strokeLinecap="square"
        />
        <circle data-editor-only="true" cx={0} cy={0} r={8} fill="transparent" />
      </g>
    );
  },
);

interface DirectionArrowProps {
  project: RailLineProject;
  node: TrackNode;
  isSelected: boolean;
  isDark?: boolean;
  onPointerDown: (e: React.PointerEvent, nodeId: EntityId) => void;
}

/**
 * Renders a tailless direction arrowhead (8 orientations: 0°~315°) for indicating travel direction.
 * Inherits incident track color when attached to a track, or uses `node.arrowColor` when standalone.
 */
export const DirectionArrowSvg: React.FC<DirectionArrowProps> = React.memo(
  ({ project, node, isSelected, isDark = false, onPointerDown }) => {
    const { gridCellPx } = project.settings;
    const px = node.x * gridCellPx;
    const py = node.y * gridCellPx;
    const canvasBg = isDark ? '#0f172a' : '#ffffff';

    const inc = Object.values(project.trackEdges).find(
      (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
    );
    const color = inc
      ? getEdgeEffectiveColor(project, inc)
      : (node.arrowColor ?? (isDark ? '#e2e8f0' : '#0f172a'));
    const angle = inferArrowAngle(project, node);

    // Crisp tailless chevron-dart pointing along +X
    const arrowPath = 'M -4.8 -5.0 L 5.4 0 L -4.8 5.0 L -2.3 0 Z';

    return (
      <g
        transform={`translate(${px}, ${py}) rotate(${angle})`}
        onPointerDown={(e) => onPointerDown(e, node.id)}
        style={{ cursor: 'pointer' }}
      >
        {isSelected && (
          <circle
            data-editor-only="true"
            cx={0}
            cy={0}
            r={8.5}
            fill="#3b82f6"
            fillOpacity={0.18}
            stroke="#2563eb"
            strokeWidth={1.2}
          />
        )}
        <path
          d={arrowPath}
          fill={isSelected ? '#3b82f6' : color}
          stroke={canvasBg}
          strokeWidth={1.6}
          strokeLinejoin="round"
          paintOrder="stroke"
        />
        <circle data-editor-only="true" cx={0} cy={0} r={9} fill="transparent" />
      </g>
    );
  },
);
