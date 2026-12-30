import React from 'react';

interface PixelMidiIconProps {
  bgColor: string;
  fgColor?: string;
  size?: number;
  selected?: boolean;
}

/**
 * Square pixel-art music note icon with crisp "MID" micro-caption at the bottom.
 */
export const PixelMidiIcon: React.FC<PixelMidiIconProps> = React.memo(
  ({ bgColor, fgColor = '#FAF7F0', size = 36, selected = false }) => {
    const fillBg = selected ? '#FAF7F0' : bgColor;
    const fillFg = selected ? '#171717' : fgColor;

    return (
      <span
        className="pixel-midi-icon"
        style={{
          width: size,
          height: size,
          backgroundColor: fillBg,
          color: fillFg,
        }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 18 18"
          width={size - 2}
          height={size - 2}
          className="pixel-midi-svg"
        >
          {/* Crisp 8-bit pixel beamed eighth-note (shapeRendering=crispEdges) */}
          <g fill={fillFg} shapeRendering="crispEdges">
            {/* Top stepped beam */}
            <rect x="6" y="2" width="7" height="2" />
            <rect x="6" y="3" width="3" height="1" />
            {/* Left stem */}
            <rect x="6" y="3" width="1.5" height="6" />
            {/* Right stem */}
            <rect x="11.5" y="2" width="1.5" height="6" />
            {/* Left pixel notehead */}
            <rect x="4" y="8" width="3.5" height="2" />
            <rect x="4.75" y="7.5" width="2" height="3" />
            {/* Right pixel notehead */}
            <rect x="9.5" y="7" width="3.5" height="2" />
            <rect x="10.25" y="6.5" width="2" height="3" />
          </g>
          {/* Subtle divider hairline */}
          <line
            x1="2"
            y1="11.8"
            x2="16"
            y2="11.8"
            stroke={fillFg}
            strokeWidth="0.6"
            opacity="0.35"
          />
          {/* Bottom micro label: MID */}
          <text
            x="9"
            y="16"
            textAnchor="middle"
            fill={fillFg}
            fontSize="4.6"
            fontWeight="700"
            fontFamily="'IBM Plex Mono', monospace"
            letterSpacing="0.4"
          >
            MID
          </text>
        </svg>
      </span>
    );
  }
);

PixelMidiIcon.displayName = 'PixelMidiIcon';
