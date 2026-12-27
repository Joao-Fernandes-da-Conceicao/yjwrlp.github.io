import React from 'react';
import {
  EntityId,
  RailLineProject,
  TrackNode,
} from '../../core/schema/types';
import { getEdgeEffectiveColor, vectorToOrientation } from '../../core/geometry/grid';

interface PortalBracketProps {
  node: TrackNode;
  gridCellPx: number;
  isSelected: boolean;
  onPointerDown: (e: React.PointerEvent, nodeId: EntityId) => void;
}

/**
 * Renders the standard above-ground (inside parenthesis) / underground (outside parenthesis)
 * portal bracket `(` or `)` oriented perpendicular to `portal.aboveGroundAngle`.
 */
export const PortalBracketSvg: React.FC<PortalBracketProps> = React.memo(
  ({ node, gridCellPx, isSelected, onPointerDown }) => {
    const px = node.x * gridCellPx;
    const py = node.y * gridCellPx;
    const angle = node.portal?.aboveGroundAngle ?? 0;
    const isDouble = node.portal?.span === 'double';

    const halfH = isDouble ? gridCellPx * 1.45 : gridCellPx * 0.62;
    const bow = isDouble ? 5.5 : 3.8;
    const tipX = isDouble ? 5.5 : 3.5;

    // Opens toward +X (the aboveGroundAngle direction): concave inside = above-ground, convex outside = underground
    const pathD = `M ${tipX} ${-halfH} Q ${-bow} 0 ${tipX} ${halfH}`;

    return (
      <g
        transform={`translate(${px}, ${py}) rotate(${angle})`}
        onPointerDown={(e) => onPointerDown(e, node.id)}
        style={{ cursor: 'pointer' }}
      >
        {/* Subtle white halo behind bracket for legibility */}
        <path
          d={pathD}
          fill="none"
          stroke="#ffffff"
          strokeWidth={5}
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke={isSelected ? '#2563eb' : '#0f172a'}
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
  onPointerDown: (e: React.PointerEvent, nodeId: EntityId) => void;
}

/** Renders a standard track diagram buffer stop (perpendicular T-cap at track end) */
export const BufferStopSvg: React.FC<BufferStopProps> = React.memo(
  ({ project, node, isSelected, onPointerDown }) => {
    const { gridCellPx } = project.settings;
    const px = node.x * gridCellPx;
    const py = node.y * gridCellPx;

    // Infer orientation from incident edge
    const inc = Object.values(project.trackEdges).find(
      (e) => e.sourceNodeId === node.id || e.targetNodeId === node.id,
    );
    let angle = 0;
    let color = '#0f172a';
    if (inc) {
      color = getEdgeEffectiveColor(project, inc);
      const otherId =
        inc.sourceNodeId === node.id ? inc.targetNodeId : inc.sourceNodeId;
      const other = project.trackNodes[otherId];
      if (other) {
        angle = vectorToOrientation(node.x - other.x, node.y - other.y);
      }
    }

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
          stroke={isSelected ? '#2563eb' : color}
          strokeWidth={3}
          strokeLinecap="square"
        />
        <circle data-editor-only="true" cx={0} cy={0} r={8} fill="transparent" />
      </g>
    );
  },
);
