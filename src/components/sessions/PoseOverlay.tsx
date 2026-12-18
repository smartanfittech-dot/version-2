/**
 * Pose Overlay
 *
 * SVG overlay displaying skeleton and joint angles from SMPL-X or MHR data.
 * Shows pose tracking on top of video with configurable visibility.
 */

'use client';

import React from 'react';
import type { PoseOverlayConfig } from '@/types/annotations';

interface Joint {
  name: string;
  x: number; // Normalized 0-1
  y: number; // Normalized 0-1
  angle?: number; // Degrees
}

interface PoseData {
  joints: Joint[];
  connections: [number, number][]; // Joint index pairs to connect
}

interface PoseOverlayProps {
  poseData?: PoseData;
  config: PoseOverlayConfig;
  dimensions: { width: number; height: number };
  currentFrame: number;
}

export function PoseOverlay({ poseData, config, dimensions, currentFrame }: PoseOverlayProps) {
  // Clicking a joint makes it the single "active" point (glowing/pulsing) and
  // hides every other joint marker until it's clicked again to reset.
  const [activeJoint, setActiveJoint] = React.useState<number | null>(null);

  if (!config.show_skeleton || !poseData) {
    return null;
  }

  const { width, height } = dimensions;

  return (
    <svg
      width={width}
      height={height}
      className="absolute left-0 top-0"
      style={{ zIndex: 10, pointerEvents: 'none' }}
    >
      <defs>
        <filter id="pose-overlay-glow" x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      {/* Draw skeleton connections */}
      {config.show_skeleton &&
        poseData.connections.map((connection, index) => {
          const [startIdx, endIdx] = connection;
          const startJoint = poseData.joints[startIdx];
          const endJoint = poseData.joints[endIdx];

          if (!startJoint || !endJoint) return null;

          return (
            <line
              key={`connection-${index}`}
              x1={startJoint.x * width}
              y1={startJoint.y * height}
              x2={endJoint.x * width}
              y2={endJoint.y * height}
              stroke="#4ECDC4"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.8"
            />
          );
        })}

      {/* Draw joints */}
      {poseData.joints.map((joint, index) => {
        const isHighlighted = config.highlighted_joints.includes(joint.name);
        const showAngle = config.show_angles && joint.angle !== undefined && isHighlighted;
        const isActive = activeJoint === index;
        const cx = joint.x * width;
        const cy = joint.y * height;

        // Once a point is picked as active, every other point disappears.
        if (activeJoint !== null && !isActive) return null;

        return (
          <g key={`joint-${index}`}>
            {isActive && (
              <>
                {/* Soft blurred halo that breathes outward */}
                <circle cx={cx} cy={cy} r="6" fill="#FF6B6B" filter="url(#pose-overlay-glow)" opacity="0.55">
                  <animate attributeName="r" values="6;16;6" dur="1.4s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.55;0;0.55" dur="1.4s" repeatCount="indefinite" />
                </circle>
                {/* Expanding ring pulse ("blip") */}
                <circle cx={cx} cy={cy} r="6" fill="none" stroke="#FF6B6B" strokeWidth="2" opacity="0.8">
                  <animate attributeName="r" values="6;18" dur="1.4s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.8;0" dur="1.4s" repeatCount="indefinite" />
                </circle>
              </>
            )}

            {/* Joint circle */}
            <circle
              cx={cx}
              cy={cy}
              r={isActive ? 7 : isHighlighted ? 6 : 4}
              fill={isActive || isHighlighted ? '#FF6B6B' : '#4ECDC4'}
              stroke="#FFFFFF"
              strokeWidth="2"
              opacity="0.9"
              style={{ pointerEvents: 'auto', cursor: 'pointer' }}
              onClick={() => setActiveJoint((prev) => (prev === index ? null : index))}
            >
              {isActive && (
                <animate attributeName="r" values="7;9;7" dur="1.4s" repeatCount="indefinite" />
              )}
            </circle>

            {/* Joint angle label */}
            {showAngle && (
              <g>
                {/* Background for text */}
                <rect
                  x={joint.x * width - 25}
                  y={joint.y * height - 30}
                  width="50"
                  height="20"
                  fill="rgba(0, 0, 0, 0.7)"
                  rx="4"
                />
                {/* Angle text */}
                <text
                  x={joint.x * width}
                  y={joint.y * height - 16}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="Inter, sans-serif"
                >
                  {joint.angle!.toFixed(config.angle_precision)}°
                </text>
              </g>
            )}

            {/* Joint name label (only for highlighted joints) */}
            {isHighlighted && (
              <text
                x={joint.x * width}
                y={joint.y * height + 20}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontWeight="500"
                fontFamily="Inter, sans-serif"
                style={{
                  textShadow: '0 1px 3px rgba(0, 0, 0, 0.8)',
                }}
              >
                {formatJointName(joint.name)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Default skeleton connections for SMPL-X model
 */
export const SMPLX_CONNECTIONS: [number, number][] = [
  // Spine
  [0, 1], [1, 2], [2, 3],
  // Left arm
  [3, 13], [13, 16], [16, 18], [18, 20],
  // Right arm
  [3, 14], [14, 17], [17, 19], [19, 21],
  // Left leg
  [0, 4], [4, 7], [7, 10],
  // Right leg
  [0, 5], [5, 8], [8, 11],
];

/**
 * Default skeleton connections for MHR model (seated/lying exercises)
 */
export const MHR_CONNECTIONS: [number, number][] = [
  // Torso
  [0, 1], [1, 2],
  // Left arm
  [1, 3], [3, 4], [4, 5],
  // Right arm
  [1, 6], [6, 7], [7, 8],
  // Left leg
  [0, 9], [9, 10], [10, 11],
  // Right leg
  [0, 12], [12, 13], [13, 14],
];

/**
 * Format joint name for display
 */
function formatJointName(name: string): string {
  return name
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Example pose data generator (for testing)
 * In production, this would come from parsing animation files
 */
export function generateExamplePoseData(frame: number, model: 'smplx' | 'mhr'): PoseData {
  // This is just example data - in production, parse actual animation files
  const connections = model === 'smplx' ? SMPLX_CONNECTIONS : MHR_CONNECTIONS;

  // Generate random joint positions (in production, read from animation data)
  const joints: Joint[] = Array.from({ length: 22 }, (_, i) => ({
    name: `joint_${i}`,
    x: 0.3 + Math.random() * 0.4,
    y: 0.2 + Math.random() * 0.6,
    angle: i === 7 ? 118 + Math.sin(frame * 0.1) * 5 : undefined, // Example knee angle
  }));

  // Add specific named joints
  joints[7] = { name: 'knee_left', x: 0.4, y: 0.6, angle: 118 };
  joints[8] = { name: 'knee_right', x: 0.6, y: 0.6, angle: 120 };
  joints[10] = { name: 'ankle_left', x: 0.35, y: 0.85 };
  joints[11] = { name: 'ankle_right', x: 0.65, y: 0.85 };

  return { joints, connections };
}
