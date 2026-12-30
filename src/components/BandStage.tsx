import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CharacterConfig,
  PlaybackSnapshot,
  ThemeAccentMode,
  TrackConfig,
} from '../types/music';
import { ACCENT_THEMES, computeStageLayout, StageSlotLayout } from '../config/defaults';
import { BauhausCharacterSvg, CharacterDomRefs } from './BauhausCharacterSvg';

export interface BandStageHandle {
  updateFrame: (snapshot: PlaybackSnapshot) => void;
}

interface BandStageProps {
  characters: CharacterConfig[];
  tracks: TrackConfig[];
  selectedCharacterId: string | null;
  accentMode: ThemeAccentMode;
  autoFocusEnabled: boolean;
  openingSeq: number;
  curtainStandby: boolean;
  curtainTapHint?: string;
  songTitle?: string;
  onCurtainClick?: () => void;
  onSelectCharacter: (id: string | null) => void;
}

type ViewBoxTuple = [number, number, number, number];

function getCameraViewBox(
  performerCount: number,
  compactMode: boolean,
  containerAspect: number
): ViewBoxTuple {
  let baseW: number;
  let topY: number;
  let bottomY: number;

  if (compactMode) {
    if (performerCount <= 1) {
      baseW = 540;
      topY = 148;
      bottomY = 608;
    } else if (performerCount <= 3) {
      baseW = 630;
      topY = 114;
      bottomY = 612;
    } else if (performerCount <= 6) {
      baseW = 680;
      topY = 78;
      bottomY = 614;
    } else if (performerCount <= 11) {
      baseW = 720;
      topY = 46;
      bottomY = 616;
    } else {
      // 4 staggered checkerboard rows (12..16 performers)
      baseW = 740;
      topY = 12;
      bottomY = 618;
    }
  } else {
    if (performerCount <= 1) {
      baseW = 750;
      topY = 168;
      bottomY = 580;
    } else if (performerCount <= 3) {
      baseW = 888;
      topY = 134;
      bottomY = 580;
    } else if (performerCount <= 6) {
      baseW = 1000;
      topY = 88;
      bottomY = 582;
    } else if (performerCount <= 10) {
      baseW = 1080;
      topY = 56;
      bottomY = 582;
    } else {
      baseW = 1168;
      topY = 34;
      bottomY = 584;
    }
  }

  let vw = baseW;
  let vh = bottomY - topY;
  let vy = topY;

  // If the container is taller than our base framing (e.g. tall mobile screen or dragged splitter),
  // distribute extra height mostly downward into the 3-row audience pit so the band stays centered
  // without a giant empty gray wall above the performers!
  const safeAspect = Math.max(0.65, Math.min(3.2, containerAspect));
  const baseAspect = vw / vh;
  if (safeAspect < baseAspect) {
    const targetH = vw / safeAspect;
    const extraH = Math.min(180, targetH - vh);
    vy = topY - extraH * 0.3;
    vh = vh + extraH;
  }

  const vx = 540 - vw / 2;
  return [
    Number(vx.toFixed(1)),
    Number(vy.toFixed(1)),
    Number(vw.toFixed(1)),
    Number(vh.toFixed(1)),
  ];
}

interface AudienceMember {
  x: number;
  baseY: number;
  scale: number;
  tilt: number;
  species: 'cat' | 'dog';
  earStyle: 'pointy' | 'floppy' | 'perky';
  fill: string;
  hat: 'none' | 'beanie' | 'beret' | 'headphones' | 'camera' | 'lightstick' | 'cheer';
  phase: number;
  bounceAmp: number;
  swayAmp: number;
  layer: 'back' | 'front' | 'fore';
}

// Organic, clustered, two-layer crowd in softer warm-gray low-light palette
const AUDIENCE_MEMBERS: AudienceMember[] = [
  // Back low-light crowd silhouettes (smaller, slightly higher, staggered irregularly)
  { x: -195, baseY: 486, scale: 0.78, tilt: -5, species: 'cat', earStyle: 'pointy', fill: '#4A4744', hat: 'none', phase: 0.11, bounceAmp: 6, swayAmp: 3, layer: 'back' },
  { x: -92, baseY: 492, scale: 0.82, tilt: 4, species: 'dog', earStyle: 'floppy', fill: '#54504C', hat: 'beanie', phase: 0.34, bounceAmp: 5, swayAmp: 2.5, layer: 'back' },
  { x: 18, baseY: 484, scale: 0.76, tilt: -7, species: 'cat', earStyle: 'pointy', fill: '#464340', hat: 'none', phase: 0.21, bounceAmp: 6.5, swayAmp: 3.5, layer: 'back' },
  { x: 112, baseY: 490, scale: 0.84, tilt: 6, species: 'dog', earStyle: 'perky', fill: '#57534E', hat: 'lightstick', phase: 0.45, bounceAmp: 7.5, swayAmp: 4, layer: 'back' },
  { x: 188, baseY: 482, scale: 0.74, tilt: -3, species: 'cat', earStyle: 'pointy', fill: '#4C4945', hat: 'none', phase: 0.08, bounceAmp: 5.5, swayAmp: 2, layer: 'back' },
  { x: 282, baseY: 491, scale: 0.82, tilt: 8, species: 'dog', earStyle: 'floppy', fill: '#55524E', hat: 'none', phase: 0.62, bounceAmp: 6, swayAmp: 3, layer: 'back' },
  { x: 374, baseY: 483, scale: 0.77, tilt: -6, species: 'cat', earStyle: 'pointy', fill: '#494643', hat: 'cheer', phase: 0.19, bounceAmp: 8, swayAmp: 4.5, layer: 'back' },
  { x: 454, baseY: 489, scale: 0.85, tilt: 3, species: 'dog', earStyle: 'perky', fill: '#585450', hat: 'none', phase: 0.52, bounceAmp: 6, swayAmp: 2.5, layer: 'back' },
  { x: 548, baseY: 481, scale: 0.75, tilt: -8, species: 'cat', earStyle: 'pointy', fill: '#4B4844', hat: 'beanie', phase: 0.28, bounceAmp: 7, swayAmp: 3.5, layer: 'back' },
  { x: 632, baseY: 490, scale: 0.83, tilt: 5, species: 'dog', earStyle: 'floppy', fill: '#524F4B', hat: 'none', phase: 0.73, bounceAmp: 5.5, swayAmp: 3, layer: 'back' },
  { x: 726, baseY: 484, scale: 0.79, tilt: -4, species: 'cat', earStyle: 'pointy', fill: '#484542', hat: 'lightstick', phase: 0.15, bounceAmp: 8, swayAmp: 4, layer: 'back' },
  { x: 806, baseY: 492, scale: 0.84, tilt: 7, species: 'dog', earStyle: 'perky', fill: '#56524D', hat: 'none', phase: 0.41, bounceAmp: 6, swayAmp: 2.5, layer: 'back' },
  { x: 912, baseY: 483, scale: 0.76, tilt: -6, species: 'cat', earStyle: 'pointy', fill: '#4D4A46', hat: 'none', phase: 0.67, bounceAmp: 6.5, swayAmp: 3, layer: 'back' },
  { x: 998, baseY: 491, scale: 0.81, tilt: 4, species: 'dog', earStyle: 'floppy', fill: '#54504C', hat: 'cheer', phase: 0.04, bounceAmp: 7.5, swayAmp: 4, layer: 'back' },
  { x: 1110, baseY: 486, scale: 0.79, tilt: -5, species: 'cat', earStyle: 'pointy', fill: '#4A4744', hat: 'none', phase: 0.36, bounceAmp: 6, swayAmp: 3, layer: 'back' },
  { x: 1218, baseY: 490, scale: 0.82, tilt: 6, species: 'dog', earStyle: 'floppy', fill: '#54504C', hat: 'beanie', phase: 0.58, bounceAmp: 5.5, swayAmp: 2.5, layer: 'back' },

  // Foreground crowd silhouettes (uneven clusters, varied heights/scales/tilts, softer muted gray tones)
  { x: -145, baseY: 516, scale: 1.02, tilt: 5, species: 'dog', earStyle: 'floppy', fill: '#625E59', hat: 'none', phase: 0.05, bounceAmp: 9, swayAmp: 4, layer: 'front' },
  { x: -38, baseY: 508, scale: 0.94, tilt: -7, species: 'cat', earStyle: 'pointy', fill: '#524F4B', hat: 'beret', phase: 0.24, bounceAmp: 8, swayAmp: 4.5, layer: 'front' },
  { x: 56, baseY: 518, scale: 1.08, tilt: 4, species: 'cat', earStyle: 'pointy', fill: '#5B5752', hat: 'none', phase: 0.0, bounceAmp: 10.5, swayAmp: 4, layer: 'front' },
  { x: 146, baseY: 506, scale: 0.92, tilt: -9, species: 'dog', earStyle: 'floppy', fill: '#6E6962', hat: 'beanie', phase: 0.17, bounceAmp: 8.5, swayAmp: 5, layer: 'front' },
  { x: 226, baseY: 522, scale: 1.12, tilt: 6, species: 'cat', earStyle: 'pointy', fill: '#54514D', hat: 'cheer', phase: 0.33, bounceAmp: 12, swayAmp: 5.5, layer: 'front' },
  { x: 330, baseY: 510, scale: 0.98, tilt: -4, species: 'dog', earStyle: 'perky', fill: '#566070', hat: 'beret', phase: 0.09, bounceAmp: 9, swayAmp: 3.5, layer: 'front' },
  { x: 416, baseY: 519, scale: 1.04, tilt: 7, species: 'cat', earStyle: 'pointy', fill: '#4E4B47', hat: 'camera', phase: 0.22, bounceAmp: 7, swayAmp: 3, layer: 'front' },
  { x: 504, baseY: 504, scale: 0.9, tilt: -6, species: 'dog', earStyle: 'floppy', fill: '#716C64', hat: 'none', phase: 0.48, bounceAmp: 9.5, swayAmp: 4.5, layer: 'front' },
  { x: 598, baseY: 520, scale: 1.14, tilt: 5, species: 'cat', earStyle: 'pointy', fill: '#6C6255', hat: 'headphones', phase: 0.14, bounceAmp: 11, swayAmp: 5, layer: 'front' },
  { x: 696, baseY: 509, scale: 0.95, tilt: -8, species: 'dog', earStyle: 'floppy', fill: '#5E5A55', hat: 'none', phase: 0.38, bounceAmp: 8.5, swayAmp: 4, layer: 'front' },
  { x: 774, baseY: 523, scale: 1.06, tilt: 8, species: 'cat', earStyle: 'pointy', fill: '#504D49', hat: 'beret', phase: 0.06, bounceAmp: 11.5, swayAmp: 5, layer: 'front' },
  { x: 874, baseY: 507, scale: 0.93, tilt: -5, species: 'dog', earStyle: 'perky', fill: '#6A655E', hat: 'lightstick', phase: 0.29, bounceAmp: 10, swayAmp: 4.5, layer: 'front' },
  { x: 958, baseY: 519, scale: 1.09, tilt: 6, species: 'cat', earStyle: 'pointy', fill: '#6D5753', hat: 'beanie', phase: 0.13, bounceAmp: 10.5, swayAmp: 4, layer: 'front' },
  { x: 1044, baseY: 511, scale: 0.96, tilt: -7, species: 'dog', earStyle: 'floppy', fill: '#5A5652', hat: 'cheer', phase: 0.44, bounceAmp: 9.5, swayAmp: 5, layer: 'front' },
  { x: 1152, baseY: 517, scale: 1.05, tilt: 5, species: 'cat', earStyle: 'pointy', fill: '#53504C', hat: 'none', phase: 0.2, bounceAmp: 9, swayAmp: 3.5, layer: 'front' },
  { x: 1260, baseY: 512, scale: 0.98, tilt: -4, species: 'dog', earStyle: 'floppy', fill: '#635F5A', hat: 'beret', phase: 0.37, bounceAmp: 8.5, swayAmp: 4, layer: 'front' },

  // Third deep foreground crowd row (gives rich 3-row concert pit depth on mobile & tall stages)
  { x: -100, baseY: 556, scale: 1.16, tilt: -5, species: 'cat', earStyle: 'pointy', fill: '#474440', hat: 'none', phase: 0.14, bounceAmp: 10, swayAmp: 4.5, layer: 'fore' },
  { x: 12, baseY: 562, scale: 1.18, tilt: 6, species: 'dog', earStyle: 'floppy', fill: '#524E49', hat: 'beanie', phase: 0.42, bounceAmp: 9, swayAmp: 4, layer: 'fore' },
  { x: 110, baseY: 554, scale: 1.12, tilt: -6, species: 'cat', earStyle: 'pointy', fill: '#43403D', hat: 'none', phase: 0.26, bounceAmp: 10.5, swayAmp: 4.5, layer: 'fore' },
  { x: 196, baseY: 564, scale: 1.2, tilt: 4, species: 'dog', earStyle: 'perky', fill: '#4F4C48', hat: 'none', phase: 0.61, bounceAmp: 9.5, swayAmp: 3.5, layer: 'fore' },
  { x: 288, baseY: 552, scale: 1.14, tilt: -7, species: 'cat', earStyle: 'pointy', fill: '#494642', hat: 'headphones', phase: 0.08, bounceAmp: 11, swayAmp: 5, layer: 'fore' },
  { x: 382, baseY: 560, scale: 1.18, tilt: 5, species: 'dog', earStyle: 'floppy', fill: '#57534E', hat: 'none', phase: 0.35, bounceAmp: 9, swayAmp: 4, layer: 'fore' },
  { x: 472, baseY: 553, scale: 1.12, tilt: -4, species: 'cat', earStyle: 'pointy', fill: '#44413E', hat: 'beret', phase: 0.54, bounceAmp: 10.5, swayAmp: 4.5, layer: 'fore' },
  { x: 562, baseY: 564, scale: 1.22, tilt: 6, species: 'dog', earStyle: 'perky', fill: '#4E5461', hat: 'cheer', phase: 0.19, bounceAmp: 11.5, swayAmp: 5, layer: 'fore' },
  { x: 658, baseY: 554, scale: 1.15, tilt: -6, species: 'cat', earStyle: 'pointy', fill: '#4B4844', hat: 'none', phase: 0.47, bounceAmp: 10, swayAmp: 4, layer: 'fore' },
  { x: 744, baseY: 562, scale: 1.18, tilt: 5, species: 'dog', earStyle: 'floppy', fill: '#55504B', hat: 'lightstick', phase: 0.03, bounceAmp: 11, swayAmp: 4.5, layer: 'fore' },
  { x: 836, baseY: 552, scale: 1.12, tilt: -5, species: 'cat', earStyle: 'pointy', fill: '#464340', hat: 'none', phase: 0.31, bounceAmp: 9.5, swayAmp: 4, layer: 'fore' },
  { x: 924, baseY: 561, scale: 1.2, tilt: 7, species: 'dog', earStyle: 'floppy', fill: '#564E4A', hat: 'beanie', phase: 0.64, bounceAmp: 10, swayAmp: 4.5, layer: 'fore' },
  { x: 1018, baseY: 555, scale: 1.14, tilt: -4, species: 'cat', earStyle: 'pointy', fill: '#484541', hat: 'none', phase: 0.22, bounceAmp: 9.5, swayAmp: 4, layer: 'fore' },
  { x: 1120, baseY: 560, scale: 1.18, tilt: 5, species: 'dog', earStyle: 'perky', fill: '#514D48', hat: 'none', phase: 0.49, bounceAmp: 9, swayAmp: 3.5, layer: 'fore' },
];

const CAT_SOUNDS = ['MEOW!', 'PRRR!', 'NYAA!', 'BAP!'];
const DOG_SOUNDS = ['WOOF!', 'ARF!', 'BARK!', 'THUMP!'];

const MIN_STAGE_ZOOM = 1;
const MAX_PINCH_ZOOM = 5;
const MAX_AUTO_FOCUS_ZOOM = 2.4;
const FOCUS_ACTIVE_HOLD_SEC = 1.65;
const FOCUS_COOLDOWN_MS = 2200;
const FOCUS_OFFSCREEN_COOLDOWN_MS = 750;
const FOCUS_DWELL_MS = 520;
const FOCUS_OFFSCREEN_DWELL_MS = 260;
const PINCH_SPRING_BACK_MS = 280;
export const CURTAIN_HOLD_MS = 3000;
export const CURTAIN_OPEN_MS = 960;
export const POST_CURTAIN_PLAY_DELAY_MS = 1000;
export const STANDBY_TITLE_LEAD_MS = 280;
const CURTAIN_TITLE_PRE_FADE_MS = 520;
const OPENING_CAMERA_DURATION_MS = 1480;
const OPENING_START_ZOOM = 0.78;

interface CameraPose {
  cx: number;
  cy: number;
  zoom: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

// Quintic smootherstep S-curve: zero velocity & zero acceleration at both ends (cinematic ease-in-out)
function smootherstep(u: number): number {
  const t = clamp(u, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Snappy cubic ease-out for temporary pinch spring-back
function easeOutCubic(u: number): number {
  const t = clamp(u, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function estimateJostUpperWidth(text: string, fontSize: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = text.charCodeAt(i);
    if (ch === ' ') units += 0.36;
    else if (ch === 'I' || ch === '1' || ch === '.' || ch === ',' || ch === '!' || ch === "'")
      units += 0.38;
    else if (ch === 'W' || ch === 'M') units += 0.94;
    else if (code > 0x2e7f) units += 1.06;
    else units += 0.72;
  }
  const spacing = Math.max(0, text.length - 1) * 0.06;
  return (units + spacing) * fontSize;
}

function formatDisplaySongTitle(rawTitle: string | undefined): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/\.mid(i)?$/i, '')
    .replace(/[-_–—·]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function buildFloorTitleLayout(
  rawTitle: string | undefined,
  maxWidth: number
): { lines: string[]; fontSize: number; lineHeight: number } {
  if (!rawTitle || maxWidth <= 20) return { lines: [], fontSize: 32, lineHeight: 34 };
  const cleaned = formatDisplaySongTitle(rawTitle);
  if (!cleaned) return { lines: [], fontSize: 32, lineHeight: 34 };

  const words = cleaned.split(' ').filter(Boolean);
  const maxLines = 3;
  const maxFont = Math.min(48, Math.max(24, maxWidth * 0.145));
  const minFont = Math.min(20, Math.max(14, maxWidth * 0.068));

  const tryWrap = (fontSize: number): { lines: string[]; fits: boolean } => {
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (estimateJostUpperWidth(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else if (!current) {
        let chunk = '';
        for (const ch of word) {
          if (chunk && estimateJostUpperWidth(chunk + ch, fontSize) > maxWidth) {
            lines.push(chunk);
            chunk = ch;
            if (lines.length >= maxLines) return { lines, fits: false };
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        lines.push(current);
        current = word;
        if (lines.length >= maxLines) return { lines, fits: false };
      }
    }
    if (current) lines.push(current);
    return { lines, fits: lines.length <= maxLines };
  };

  let chosenSize = Math.round(minFont);
  let chosenLines: string[] = [];
  for (let fs = Math.round(maxFont); fs >= Math.round(minFont); fs -= 2) {
    const res = tryWrap(fs);
    if (res.fits) {
      chosenSize = fs;
      chosenLines = res.lines;
      break;
    }
  }

  if (chosenLines.length === 0) {
    const lines: string[] = [];
    let current = '';
    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const candidate = current ? `${current} ${word}` : word;
      if (estimateJostUpperWidth(candidate, chosenSize) <= maxWidth) {
        current = candidate;
      } else {
        if (lines.length === maxLines - 1) {
          let trimmed = current || word;
          while (
            trimmed.length > 1 &&
            estimateJostUpperWidth(`${trimmed}…`, chosenSize) > maxWidth
          ) {
            trimmed = trimmed.slice(0, -1).trimEnd();
          }
          lines.push(`${trimmed}…`);
          current = '';
          break;
        }
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    chosenLines = lines.slice(0, maxLines);
  }

  return {
    lines: chosenLines,
    fontSize: chosenSize,
    lineHeight: Number((chosenSize * 1.06).toFixed(1)),
  };
}

// Fast attribute diffing cache — skips redundant SVG DOM mutations when values are unchanged
const svgAttrCache = new WeakMap<Element, Record<string, string>>();
function setAttr(el: Element | null | undefined, name: string, value: string): void {
  if (!el) return;
  let cache = svgAttrCache.get(el);
  if (!cache) {
    cache = Object.create(null) as Record<string, string>;
    svgAttrCache.set(el, cache);
  }
  if (cache[name] !== value) {
    cache[name] = value;
    el.setAttribute(name, value);
  }
}

// Partition the 46 audience members into 6 interleaved wave clusters (back/front/fore × A/B)
// so crowd animation needs only 6 SVG transforms per frame instead of 46 (87% less DOM overhead!)
interface AudienceWaveCluster {
  key: string;
  phase: number;
  bounceAmp: number;
  swayAmp: number;
  members: Array<{ m: AudienceMember; origIdx: number }>;
}

const AUDIENCE_CLUSTERS: AudienceWaveCluster[] = (() => {
  const specs: Array<{
    key: string;
    layer: AudienceMember['layer'];
    parity: number;
    phase: number;
    bounceAmp: number;
    swayAmp: number;
  }> = [
    { key: 'back-0', layer: 'back', parity: 0, phase: 0.08, bounceAmp: 6.2, swayAmp: 2.6 },
    { key: 'back-1', layer: 'back', parity: 1, phase: 0.36, bounceAmp: 6.8, swayAmp: 3.0 },
    { key: 'front-0', layer: 'front', parity: 0, phase: 0.16, bounceAmp: 9.2, swayAmp: 3.8 },
    { key: 'front-1', layer: 'front', parity: 1, phase: 0.48, bounceAmp: 10.2, swayAmp: 4.2 },
    { key: 'fore-0', layer: 'fore', parity: 0, phase: 0.24, bounceAmp: 10.4, swayAmp: 4.0 },
    { key: 'fore-1', layer: 'fore', parity: 1, phase: 0.56, bounceAmp: 11.2, swayAmp: 4.5 },
  ];
  return specs.map((spec) => ({
    key: spec.key,
    phase: spec.phase,
    bounceAmp: spec.bounceAmp,
    swayAmp: spec.swayAmp,
    members: AUDIENCE_MEMBERS.map((m, origIdx) => ({ m, origIdx })).filter(
      ({ m, origIdx }) => m.layer === spec.layer && origIdx % 2 === spec.parity
    ),
  }));
})();

const BG_BAR_XS = [310, 425, 540, 655, 770];

interface StageCurtainsProps {
  phase: 'closed' | 'opening';
  standby?: boolean;
  titleExiting?: boolean;
  titleAnimKey?: string;
  tapHint?: string;
  accentPrimary: string;
  accentSecondary: string;
  accentTertiary: string;
  songTitle?: string;
  onCurtainClick?: () => void;
}

/**
 * Curved theater swag curtains (opens wider at the bottom, narrower at the top
 * along a smooth cubic-Bezier arc, unmounting completely once open).
 */
const StageCurtains: React.FC<StageCurtainsProps> = React.memo(
  ({
    phase,
    standby = false,
    titleExiting = false,
    titleAnimKey,
    tapHint,
    accentPrimary,
    accentSecondary: _accentSecondary,
    accentTertiary: _accentTertiary,
    songTitle,
    onCurtainClick,
  }) => {
    const leftBodyRef = useRef<SVGPathElement | null>(null);
    const leftTrimRef = useRef<SVGPathElement | null>(null);
    const leftFold1Ref = useRef<SVGPathElement | null>(null);
    const leftFold2Ref = useRef<SVGPathElement | null>(null);
    const rightBodyRef = useRef<SVGPathElement | null>(null);
    const rightTrimRef = useRef<SVGPathElement | null>(null);
    const rightFold1Ref = useRef<SVGPathElement | null>(null);
    const rightFold2Ref = useRef<SVGPathElement | null>(null);
    const valanceRef = useRef<SVGGElement | null>(null);

    const applyCurtainProgress = useCallback((pRaw: number) => {
      const p = clamp(pRaw, 0, 1);
      // Top edge lags behind (stays narrower longer); bottom edge sweeps open wide & fast
      const topP = Math.pow(p, 1.72);
      const botP = 1 - Math.pow(1 - p, 2.38);

      const topX = 502 * (1 - topP) - 24 * topP;
      const botX = 502 * (1 - botP) - 96 * botP;
      const spread = Math.max(0, topX - botX);
      const belly = Math.sin(p * Math.PI);

      const c1x = topX - spread * 0.06;
      const c1y = 175 + 24 * belly;
      const c2x = botX + spread * 0.44;
      const c2y = 355 + 18 * belly;

      const leftBody = `M -40,0 L ${topX.toFixed(1)},0 C ${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${botX.toFixed(1)},500 L -40,500 Z`;
      const leftTrim = `M ${(topX - 10).toFixed(1)},0 C ${(c1x - 10).toFixed(1)},${c1y.toFixed(1)} ${(c2x - 10).toFixed(1)},${c2y.toFixed(1)} ${(botX - 10).toFixed(1)},500`;
      const leftF1 = `M ${(topX * 0.68).toFixed(1)},0 C ${(c1x * 0.68).toFixed(1)},${c1y.toFixed(1)} ${(c2x * 0.68).toFixed(1)},${c2y.toFixed(1)} ${(botX * 0.68).toFixed(1)},500`;
      const leftF2 = `M ${(topX * 0.36).toFixed(1)},0 C ${(c1x * 0.36).toFixed(1)},${c1y.toFixed(1)} ${(c2x * 0.36).toFixed(1)},${c2y.toFixed(1)} ${(botX * 0.36).toFixed(1)},500`;

      const rTopX = 1000 - topX;
      const rBotX = 1000 - botX;
      const rc1x = 1000 - c1x;
      const rc2x = 1000 - c2x;

      const rightBody = `M 1040,0 L ${rTopX.toFixed(1)},0 C ${rc1x.toFixed(1)},${c1y.toFixed(1)} ${rc2x.toFixed(1)},${c2y.toFixed(1)} ${rBotX.toFixed(1)},500 L 1040,500 Z`;
      const rightTrim = `M ${(rTopX + 10).toFixed(1)},0 C ${(rc1x + 10).toFixed(1)},${c1y.toFixed(1)} ${(rc2x + 10).toFixed(1)},${c2y.toFixed(1)} ${(rBotX + 10).toFixed(1)},500`;
      const rightF1 = `M ${(1000 - topX * 0.68).toFixed(1)},0 C ${(1000 - c1x * 0.68).toFixed(1)},${c1y.toFixed(1)} ${(1000 - c2x * 0.68).toFixed(1)},${c2y.toFixed(1)} ${(1000 - botX * 0.68).toFixed(1)},500`;
      const rightF2 = `M ${(1000 - topX * 0.36).toFixed(1)},0 C ${(1000 - c1x * 0.36).toFixed(1)},${c1y.toFixed(1)} ${(1000 - c2x * 0.36).toFixed(1)},${c2y.toFixed(1)} ${(1000 - botX * 0.36).toFixed(1)},500`;

      leftBodyRef.current?.setAttribute('d', leftBody);
      leftTrimRef.current?.setAttribute('d', leftTrim);
      leftFold1Ref.current?.setAttribute('d', leftF1);
      leftFold2Ref.current?.setAttribute('d', leftF2);
      rightBodyRef.current?.setAttribute('d', rightBody);
      rightTrimRef.current?.setAttribute('d', rightTrim);
      rightFold1Ref.current?.setAttribute('d', rightF1);
      rightFold2Ref.current?.setAttribute('d', rightF2);

      if (valanceRef.current) {
        const valOp = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
        valanceRef.current.setAttribute('opacity', valOp.toFixed(3));
      }
    }, []);

    useEffect(() => {
      if (phase === 'closed') {
        applyCurtainProgress(0);
        return;
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        applyCurtainProgress(1);
        return;
      }

      const startMs = performance.now();
      const durationMs = CURTAIN_OPEN_MS;
      let rafId = 0;

      const step = (now: number) => {
        const raw = clamp((now - startMs) / durationMs, 0, 1);
        // Smooth theatrical acceleration into wide sweep & gentle settle
        const eased = smootherstep(raw);
        applyCurtainProgress(eased);
        if (raw < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };
      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    }, [phase, applyCurtainProgress]);

    return (
      <div
        className={`stage-curtains phase-${phase} ${standby && phase === 'closed' ? 'is-standby' : ''}`}
        onClick={
          standby && phase === 'closed' && onCurtainClick
            ? (e) => {
                e.stopPropagation();
                onCurtainClick();
              }
            : undefined
        }
        role={standby && phase === 'closed' ? 'button' : undefined}
        tabIndex={standby && phase === 'closed' ? 0 : undefined}
        aria-label={standby && phase === 'closed' ? tapHint || songTitle : undefined}
        onKeyDown={
          standby && phase === 'closed' && onCurtainClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onCurtainClick();
                }
              }
            : undefined
        }
        aria-hidden={standby && phase === 'closed' ? undefined : true}
      >
        <svg
          className="stage-curtains-svg"
          viewBox="0 0 1000 500"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="curtainFabricL" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1A1817" />
              <stop offset="28%" stopColor="#2A2724" />
              <stop offset="56%" stopColor="#211F1D" />
              <stop offset="82%" stopColor="#2E2A26" />
              <stop offset="100%" stopColor="#1E1C1A" />
            </linearGradient>
            <linearGradient id="curtainFabricR" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%" stopColor="#1A1817" />
              <stop offset="28%" stopColor="#2A2724" />
              <stop offset="56%" stopColor="#211F1D" />
              <stop offset="82%" stopColor="#2E2A26" />
              <stop offset="100%" stopColor="#1E1C1A" />
            </linearGradient>
          </defs>

          {/* Left Curved Swag Curtain */}
          <path
            ref={leftBodyRef}
            d="M -40,0 L 502,0 C 502,175 502,355 502,500 L -40,500 Z"
            fill="url(#curtainFabricL)"
            stroke="#141312"
            strokeWidth="3"
          />
          <path
            ref={leftFold1Ref}
            d="M 341,0 C 341,175 341,355 341,500"
            fill="none"
            stroke="#FAF6EE"
            strokeWidth="12"
            opacity="0.055"
          />
          <path
            ref={leftFold2Ref}
            d="M 180,0 C 180,175 180,355 180,500"
            fill="none"
            stroke="#0E0D0C"
            strokeWidth="16"
            opacity="0.28"
          />
          <path
            ref={leftTrimRef}
            d="M 492,0 C 492,175 492,355 492,500"
            fill="none"
            stroke={accentPrimary}
            strokeWidth="7"
          />

          {/* Right Curved Swag Curtain */}
          <path
            ref={rightBodyRef}
            d="M 1040,0 L 498,0 C 498,175 498,355 498,500 L 1040,500 Z"
            fill="url(#curtainFabricR)"
            stroke="#141312"
            strokeWidth="3"
          />
          <path
            ref={rightFold1Ref}
            d="M 659,0 C 659,175 659,355 659,500"
            fill="none"
            stroke="#FAF6EE"
            strokeWidth="12"
            opacity="0.055"
          />
          <path
            ref={rightFold2Ref}
            d="M 820,0 C 820,175 820,355 820,500"
            fill="none"
            stroke="#0E0D0C"
            strokeWidth="16"
            opacity="0.28"
          />
          <path
            ref={rightTrimRef}
            d="M 508,0 C 508,175 508,355 508,500"
            fill="none"
            stroke={accentPrimary}
            strokeWidth="7"
          />

          {/* Top Proscenium Valance Rail */}
          <g ref={valanceRef}>
            <rect x="0" y="0" width="1000" height="12" fill="#181615" />
            <rect x="0" y="12" width="1000" height="3" fill={accentPrimary} opacity="0.88" />
          </g>
        </svg>

        {/* Left-curtain vertically centered, left-aligned light logo typography (no box, glides in from right & fades out before curtains open) */}
        {songTitle && (
          <div
            key={titleAnimKey}
            className={`stage-curtain-title ${titleExiting || phase === 'opening' ? 'is-exiting' : ''}`}
          >
            <div className="stage-curtain-title-text">
              {formatDisplaySongTitle(songTitle)}
            </div>
            {standby && tapHint && (
              <div className="stage-curtain-hint">{tapHint}</div>
            )}
          </div>
        )}
      </div>
    );
  }
);

export const BandStage = React.memo(
  forwardRef<BandStageHandle, BandStageProps>(
    (
      {
        characters,
        tracks,
        selectedCharacterId,
        accentMode,
        autoFocusEnabled,
        openingSeq,
        curtainStandby,
        curtainTapHint,
        songTitle,
        onCurtainClick,
        onSelectCharacter,
      },
      ref
    ) => {
      const wrapRef = useRef<HTMLDivElement | null>(null);
      const svgRef = useRef<SVGSVGElement | null>(null);
      const domMapRef = useRef<Map<string, CharacterDomRefs>>(new Map());
      const audienceClusterRefs = useRef<Array<SVGGElement | null>>([]);
      const spotlightRefs = useRef<Array<SVGGElement | null>>([]);

      // Stage Curtain Opening & Cinematic Camera Push-In state
      const [curtainPhase, setCurtainPhase] = useState<'idle' | 'closed' | 'opening'>('idle');
      const [titleExiting, setTitleExiting] = useState<boolean>(false);
      const prevStandbyRef = useRef<boolean>(curtainStandby);
      const openingZoomRef = useRef<number>(1);
      const openingAnimRef = useRef<{ active: boolean; startMs: number }>({
        active: false,
        startMs: 0,
      });

      // Kinetic Bauhaus backdrop refs (BPM-locked, themed)
      const bgRingRef = useRef<SVGGElement | null>(null);
      const bgLeftBlockRef = useRef<SVGGElement | null>(null);
      const bgRightGeoRef = useRef<SVGGElement | null>(null);
      const bgDiagLinesRef = useRef<SVGGElement | null>(null);
      const bgOuterLeftRef = useRef<SVGGElement | null>(null);
      const bgOuterRightRef = useRef<SVGGElement | null>(null);
      const bgBarRefs = useRef<Array<SVGRectElement | null>>([]);

      const lastStageAnimTimeRef = useRef<number>(0);
      const lastAmbientAnimTimeRef = useRef<number>(0);
      const lastPausedTimeRef = useRef<number>(-1);
      const wasPlayingRef = useRef<boolean>(false);
      const stageDirtyRef = useRef<boolean>(true);
      const autoFocusEnabledRef = useRef<boolean>(autoFocusEnabled);
      autoFocusEnabledRef.current = autoFocusEnabled;

      // Temporary pinch zoom state (springs back cleanly to 1.0x upon release!)
      const [pinchZoomDisplay, setPinchZoomDisplay] = useState<number>(1);
      const userZoomRef = useRef<number>(1);
      const userPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
      const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
      const pinchStateRef = useRef<{
        startDist: number;
        startZoom: number;
        anchorSvgX: number;
        anchorSvgY: number;
      } | null>(null);
      const springBackRef = useRef<{
        active: boolean;
        startMs: number;
        startZoom: number;
        startPanX: number;
        startPanY: number;
      }>({ active: false, startMs: 0, startZoom: 1, startPanX: 0, startPanY: 0 });
      const wheelReleaseTimerRef = useRef<number | null>(null);
      const suppressNextClickRef = useRef<boolean>(false);

    const [containerAspect, setContainerAspect] = useState<number>(() =>
      typeof window !== 'undefined' && window.innerWidth <= 980 ? 1.15 : 1.95
    );

    useEffect(() => {
      const el = wrapRef.current;
      if (!el) return;
      const syncAspect = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40) {
          const next = Number((rect.width / rect.height).toFixed(3));
          setContainerAspect((prev) => (Math.abs(prev - next) > 0.02 ? next : prev));
        }
      };
      syncAspect();
      const observer = new ResizeObserver(syncAspect);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    const compactMode = containerAspect < 1.45;
    const stageLayout = useMemo(
      () => computeStageLayout(characters, compactMode),
      [characters, compactMode]
    );
    const targetViewBox = useMemo(
      () => getCameraViewBox(characters.length, compactMode, containerAspect),
      [characters.length, compactMode, containerAspect]
    );
    const initialViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
    const currentViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
    const targetViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
    targetViewBoxRef.current = targetViewBox;

    // Auto-Focus cinematic camera state (non-linear S-curve + anti-shake dwell/cooldown)
    const defaultFocusPose = (vb: ViewBoxTuple): CameraPose => ({
      cx: vb[0] + vb[2] / 2,
      cy: vb[1] + vb[3] / 2,
      zoom: 1,
    });
    const focusCurrentRef = useRef<CameraPose>(defaultFocusPose(targetViewBox));
    const focusStartRef = useRef<CameraPose>(defaultFocusPose(targetViewBox));
    const focusTargetRef = useRef<CameraPose>(defaultFocusPose(targetViewBox));
    const focusAnimStartMsRef = useRef<number>(0);
    const focusAnimDurMsRef = useRef<number>(0);
    const focusLastCommitMsRef = useRef<number>(0);
    const focusCandidateRef = useRef<{ pose: CameraPose; sinceMs: number } | null>(null);

    // Exact SVG viewport geometry helper for preserveAspectRatio="xMidYMax meet"
    const getSvgMetrics = useCallback((base: ViewBoxTuple) => {
      const svg = svgRef.current;
      const rect = svg?.getBoundingClientRect();
      const rectW = rect && rect.width > 1 ? rect.width : 1000;
      const rectH = rect && rect.height > 1 ? rect.height : 500;
      const left = rect ? rect.left : 0;
      const top = rect ? rect.top : 0;
      const [bx, by, bw, bh] = base;
      const baseScale = Math.min(rectW / bw, rectH / bh);
      const offX = (rectW - bw * baseScale) / 2;
      const offY = rectH - bh * baseScale;
      return { left, top, rectW, rectH, bx, by, bw, bh, baseScale, offX, offY };
    }, []);

    const clampPan = useCallback(
      (base: ViewBoxTuple, zoom: number, ox: number, oy: number): { x: number; y: number } => {
        if (zoom <= 1.0005) return { x: 0, y: 0 };
        const { rectW, rectH, baseScale, offX, offY } = getSvgMetrics(base);
        const factor = 1 - 1 / zoom;
        const minOx = -(offX / baseScale) * factor;
        const maxOx = ((rectW - offX) / baseScale) * factor;
        const minOy = -(offY / baseScale) * factor;
        const maxOy = ((rectH - offY) / baseScale) * factor;
        return {
          x: clamp(ox, Math.min(minOx, maxOx), Math.max(minOx, maxOx)),
          y: clamp(oy, Math.min(minOy, maxOy), Math.max(minOy, maxOy)),
        };
      },
      [getSvgMetrics]
    );

    // Compute the active focus-layer viewBox from baseViewBox + focusCurrentRef
    const getFocusViewBox = useCallback((): ViewBoxTuple => {
      const base = currentViewBoxRef.current;
      const [bx, by, bw, bh] = base;
      const fz = clamp(focusCurrentRef.current.zoom, 1, MAX_AUTO_FOCUS_ZOOM);
      if (fz <= 1.001) {
        return [bx, by, bw, bh];
      }
      const fw = bw / fz;
      const fh = bh / fz;
      const rawOx = focusCurrentRef.current.cx - fw / 2 - bx;
      const rawOy = focusCurrentRef.current.cy - fh / 2 - by;
      const clamped = clampPan(base, fz, rawOx, rawOy);
      return [bx + clamped.x, by + clamped.y, fw, fh];
    }, [clampPan]);

    const applyStageViewBox = useCallback(() => {
      const svg = svgRef.current;
      if (!svg) return;
      const rawFocusVB = getFocusViewBox();

      // Apply theatrical opening push-in zoom (starts wide at 0.78x and glides into 1.0x)
      const opZ = clamp(openingZoomRef.current, OPENING_START_ZOOM, 1);
      let focusVB: ViewBoxTuple = rawFocusVB;
      if (opZ < 0.999) {
        const ow = rawFocusVB[2] / opZ;
        const oh = rawFocusVB[3] / opZ;
        const ox = rawFocusVB[0] + (rawFocusVB[2] - ow) / 2;
        const oy = rawFocusVB[1] + (rawFocusVB[3] - oh) * 0.86;
        focusVB = [ox, oy, ow, oh];
      }

      const pinchZ = clamp(userZoomRef.current, MIN_STAGE_ZOOM, MAX_PINCH_ZOOM);
      userZoomRef.current = pinchZ;

      if (pinchZ <= 1.001) {
        userPanRef.current = { x: 0, y: 0 };
        svg.setAttribute(
          'viewBox',
          `${focusVB[0].toFixed(2)} ${focusVB[1].toFixed(2)} ${focusVB[2].toFixed(2)} ${focusVB[3].toFixed(2)}`
        );
        return;
      }

      const clampedPinchPan = clampPan(
        focusVB,
        pinchZ,
        userPanRef.current.x,
        userPanRef.current.y
      );
      userPanRef.current = clampedPinchPan;
      const vx = focusVB[0] + clampedPinchPan.x;
      const vy = focusVB[1] + clampedPinchPan.y;
      const vw = focusVB[2] / pinchZ;
      const vh = focusVB[3] / pinchZ;
      svg.setAttribute(
        'viewBox',
        `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`
      );
    }, [clampPan, getFocusViewBox]);

    const syncPinchDisplay = useCallback((nextZoom: number) => {
      const rounded = Number(nextZoom.toFixed(1));
      setPinchZoomDisplay((prev) =>
        Math.abs(prev - rounded) >= 0.1 || (nextZoom <= 1.01 && prev !== 1)
          ? nextZoom <= 1.01
            ? 1
            : rounded
          : prev
      );
    }, []);

    // Trigger rapid smooth spring-back to 1.0x after temporary pinch finishes
    const triggerPinchSpringBack = useCallback(() => {
      if (userZoomRef.current <= 1.002) {
        userZoomRef.current = 1;
        userPanRef.current = { x: 0, y: 0 };
        springBackRef.current.active = false;
        syncPinchDisplay(1);
        applyStageViewBox();
        return;
      }
      springBackRef.current = {
        active: true,
        startMs: performance.now(),
        startZoom: userZoomRef.current,
        startPanX: userPanRef.current.x,
        startPanY: userPanRef.current.y,
      };
      stageDirtyRef.current = true;
    }, [applyStageViewBox, syncPinchDisplay]);

    // Commit a slow, graceful non-linear ease-in-out focus camera transition
    const commitFocusTarget = useCallback(
      (nextPose: CameraPose, nowMs: number, customDurationMs?: number) => {
        const cur = focusCurrentRef.current;
        const bw = Math.max(200, currentViewBoxRef.current[2]);
        const distNorm = Math.hypot(nextPose.cx - cur.cx, nextPose.cy - cur.cy) / bw;
        const zoomDiff = Math.abs(nextPose.zoom - cur.zoom);
        const travel = Math.max(distNorm, zoomDiff / 1.4);
        const dur = customDurationMs ?? clamp(1850 + travel * 1350, 1850, 3200);

        focusStartRef.current = { ...cur };
        focusTargetRef.current = { ...nextPose };
        focusAnimStartMsRef.current = nowMs;
        focusAnimDurMsRef.current = dur;
        focusLastCommitMsRef.current = nowMs;
        focusCandidateRef.current = null;
        stageDirtyRef.current = true;
      },
      []
    );

    // Smoothly return to full stage when user disables Focus toggle or switches band size
    useEffect(() => {
      if (!autoFocusEnabled) {
        const base = currentViewBoxRef.current;
        const full = { cx: base[0] + base[2] / 2, cy: base[1] + base[3] / 2, zoom: 1 };
        if (focusCurrentRef.current.zoom > 1.01 || focusTargetRef.current.zoom > 1.01) {
          commitFocusTarget(full, performance.now(), 1350);
        }
      }
    }, [autoFocusEnabled, commitFocusTarget]);

    useEffect(() => {
      const full = {
        cx: targetViewBox[0] + targetViewBox[2] / 2,
        cy: targetViewBox[1] + targetViewBox[3] / 2,
        zoom: 1,
      };
      focusCurrentRef.current = full;
      focusStartRef.current = full;
      focusTargetRef.current = full;
      focusAnimDurMsRef.current = 0;
      focusCandidateRef.current = null;
      stageDirtyRef.current = true;
    }, [characters.length, targetViewBox]);

    // Standby closed curtain mode (entered from Welcome with a recent song; title fades out briefly before curtains part)
    useEffect(() => {
      const wasStandby = prevStandbyRef.current;
      prevStandbyRef.current = curtainStandby;

      if (curtainStandby) {
        currentViewBoxRef.current = [...targetViewBoxRef.current] as ViewBoxTuple;
        openingZoomRef.current = OPENING_START_ZOOM;
        openingAnimRef.current = { active: false, startMs: 0 };
        stageDirtyRef.current = true;
        applyStageViewBox();
        setTitleExiting(false);
        setCurtainPhase('closed');
        return;
      }

      if (wasStandby && !curtainStandby) {
        openingZoomRef.current = OPENING_START_ZOOM;
        openingAnimRef.current = {
          active: true,
          startMs: performance.now() + STANDBY_TITLE_LEAD_MS + 40,
        };
        stageDirtyRef.current = true;
        applyStageViewBox();
        setTitleExiting(true);
        const openTimer = window.setTimeout(() => {
          setCurtainPhase('opening');
        }, STANDBY_TITLE_LEAD_MS);
        const doneTimer = window.setTimeout(() => {
          setCurtainPhase('idle');
          setTitleExiting(false);
        }, STANDBY_TITLE_LEAD_MS + CURTAIN_OPEN_MS + 120);
        return () => {
          window.clearTimeout(openTimer);
          window.clearTimeout(doneTimer);
        };
      }
    }, [curtainStandby, applyStageViewBox]);

    // Theatrical Stage Curtain Opening + Wide-to-1x Camera Push-In whenever a new song opens
    useEffect(() => {
      if (openingSeq <= 0 || curtainStandby) return;

      // Snap base viewBox immediately behind closed curtains so the new cast starts cleanly framed
      currentViewBoxRef.current = [...targetViewBoxRef.current] as ViewBoxTuple;
      const full = {
        cx: currentViewBoxRef.current[0] + currentViewBoxRef.current[2] / 2,
        cy: currentViewBoxRef.current[1] + currentViewBoxRef.current[3] / 2,
        zoom: 1,
      };
      focusCurrentRef.current = full;
      focusStartRef.current = full;
      focusTargetRef.current = full;
      focusAnimDurMsRef.current = 0;
      focusCandidateRef.current = null;
      userZoomRef.current = 1;
      userPanRef.current = { x: 0, y: 0 };
      springBackRef.current.active = false;

      openingZoomRef.current = OPENING_START_ZOOM;
      openingAnimRef.current = {
        active: true,
        startMs: performance.now() + CURTAIN_HOLD_MS + 60,
      };
      stageDirtyRef.current = true;
      applyStageViewBox();

      setTitleExiting(false);
      setCurtainPhase('closed');
      let titleFadeTimer = 0;
      let openTimer = 0;
      let doneTimer = 0;
      const raf = window.requestAnimationFrame(() => {
        titleFadeTimer = window.setTimeout(() => {
          setTitleExiting(true);
        }, Math.max(0, CURTAIN_HOLD_MS - CURTAIN_TITLE_PRE_FADE_MS));
        openTimer = window.setTimeout(() => {
          setCurtainPhase('opening');
        }, CURTAIN_HOLD_MS);
        doneTimer = window.setTimeout(() => {
          setCurtainPhase('idle');
          setTitleExiting(false);
        }, CURTAIN_HOLD_MS + CURTAIN_OPEN_MS + 120);
      });

      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(titleFadeTimer);
        window.clearTimeout(openTimer);
        window.clearTimeout(doneTimer);
      };
    }, [openingSeq, applyStageViewBox]);

    // Convert a screen client point into SVG user-space coordinates under the current viewBox
    const clientToSvgPoint = useCallback(
      (clientX: number, clientY: number) => {
        const focusVB = getFocusViewBox();
        const { left, top, bx, by, baseScale, offX, offY } = getSvgMetrics(focusVB);
        const s = baseScale * userZoomRef.current;
        const vx = bx + userPanRef.current.x;
        const vy = by + userPanRef.current.y;
        return {
          x: vx + (clientX - left - offX) / s,
          y: vy + (clientY - top - offY) / s,
        };
      },
      [getFocusViewBox, getSvgMetrics]
    );

    // Temporary pinch zoom anchored around an arbitrary screen client point
    const zoomAtPoint = useCallback(
      (nextZoomRaw: number, clientX: number, clientY: number, anchorSvg?: { x: number; y: number }) => {
        springBackRef.current.active = false;
        const focusVB = getFocusViewBox();
        const anchor = anchorSvg ?? clientToSvgPoint(clientX, clientY);
        const nextZoom = clamp(nextZoomRaw, MIN_STAGE_ZOOM, MAX_PINCH_ZOOM);
        const { left, top, bx, by, baseScale, offX, offY } = getSvgMetrics(focusVB);
        const nextS = baseScale * nextZoom;
        const nextVx = anchor.x - (clientX - left - offX) / nextS;
        const nextVy = anchor.y - (clientY - top - offY) / nextS;

        userZoomRef.current = nextZoom;
        userPanRef.current = clampPan(focusVB, nextZoom, nextVx - bx, nextVy - by);
        applyStageViewBox();
        syncPinchDisplay(nextZoom);
      },
      [applyStageViewBox, clampPan, clientToSvgPoint, getFocusViewBox, getSvgMetrics, syncPinchDisplay]
    );

    // Trackpad pinch (ctrlKey + wheel) -> temporary zoom, springs back quickly when gesture ends
    useEffect(() => {
      const el = wrapRef.current;
      if (!el) return;

      const onWheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const factor = Math.exp(-e.deltaY * 0.0085);
          zoomAtPoint(userZoomRef.current * factor, e.clientX, e.clientY);
          if (wheelReleaseTimerRef.current !== null) {
            window.clearTimeout(wheelReleaseTimerRef.current);
          }
          wheelReleaseTimerRef.current = window.setTimeout(() => {
            wheelReleaseTimerRef.current = null;
            triggerPinchSpringBack();
          }, 190);
        }
      };

      const preventGesture = (e: Event) => {
        e.preventDefault();
      };

      el.addEventListener('wheel', onWheel, { passive: false });
      el.addEventListener('gesturestart', preventGesture, { passive: false });
      el.addEventListener('gesturechange', preventGesture, { passive: false });
      return () => {
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('gesturestart', preventGesture);
        el.removeEventListener('gesturechange', preventGesture);
        if (wheelReleaseTimerRef.current !== null) {
          window.clearTimeout(wheelReleaseTimerRef.current);
        }
      };
    }, [triggerPinchSpringBack, zoomAtPoint]);

    useEffect(() => {
      applyStageViewBox();
    }, [applyStageViewBox, containerAspect]);

    // Temporary two-finger pinch-to-zoom (1x..5x); springs back swiftly upon release
    const beginPinchFromPointers = useCallback(() => {
      const pts = Array.from(activePointersRef.current.values());
      if (pts.length < 2) return;
      springBackRef.current.active = false;
      const [p1, p2] = pts;
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const anchor = clientToSvgPoint(midX, midY);
      pinchStateRef.current = {
        startDist: Math.max(10, dist),
        startZoom: userZoomRef.current,
        anchorSvgX: anchor.x,
        anchorSvgY: anchor.y,
      };
      suppressNextClickRef.current = true;
    }, [clientToSvgPoint]);

    const handleStagePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointersRef.current.size >= 2) {
          beginPinchFromPointers();
        }
      },
      [beginPinchFromPointers]
    );

    const handleStagePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!activePointersRef.current.has(e.pointerId)) return;
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
          const pts = Array.from(activePointersRef.current.values());
          const [p1, p2] = pts;
          const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const nextZoom =
            pinchStateRef.current.startZoom * (dist / pinchStateRef.current.startDist);
          zoomAtPoint(nextZoom, midX, midY, {
            x: pinchStateRef.current.anchorSvgX,
            y: pinchStateRef.current.anchorSvgY,
          });
          suppressNextClickRef.current = true;
        }
      },
      [zoomAtPoint]
    );

    const handleStagePointerUp = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        activePointersRef.current.delete(e.pointerId);

        if (activePointersRef.current.size < 2 && pinchStateRef.current) {
          pinchStateRef.current = null;
          triggerPinchSpringBack();
        }

        if (activePointersRef.current.size === 0 && suppressNextClickRef.current) {
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 0);
        }
      },
      [triggerPinchSpringBack]
    );

    const handleStageClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
      if (suppressNextClickRef.current) {
        e.stopPropagation();
        e.preventDefault();
        suppressNextClickRef.current = false;
      }
    }, []);

    const charsRef = useRef(characters);
    const tracksRef = useRef(tracks);
    const accentRef = useRef(accentMode);
    const slotsRef = useRef<Record<string, StageSlotLayout>>(stageLayout.slotsByCharId);
    const horizonYRef = useRef<number>(stageLayout.stageHorizonY);

    charsRef.current = characters;
    tracksRef.current = tracks;
    accentRef.current = accentMode;
    slotsRef.current = stageLayout.slotsByCharId;
    horizonYRef.current = stageLayout.stageHorizonY;

    const trackColorMap = useMemo(() => {
      const m = new Map<string, string>();
      for (const tr of tracks) m.set(tr.id, tr.color);
      return m;
    }, [tracks]);
    const trackColorMapRef = useRef(trackColorMap);
    trackColorMapRef.current = trackColorMap;

    // Mark stage dirty whenever characters, tracks, layout, or theme changes so paused view updates once
    useEffect(() => {
      stageDirtyRef.current = true;
    }, [characters, tracks, accentMode, stageLayout]);

    const registerRefs = useCallback((id: string, refs: CharacterDomRefs) => {
      domMapRef.current.set(id, refs);
      stageDirtyRef.current = true;
    }, []);

    const getAccentForChar = useCallback((char: CharacterConfig) => {
      const theme = ACCENT_THEMES[accentRef.current];
      if (accentRef.current === 'bauhaus-tri' && char.trackId) {
        const col = trackColorMapRef.current.get(char.trackId);
        if (col) return col;
      }
      return theme.primary;
    }, []);

    useImperativeHandle(ref, () => ({
      updateFrame: (snapshot: PlaybackSnapshot) => {
        const nowMs = performance.now();
        const isPlaying = snapshot.isPlaying;
        const t = snapshot.currentTime;
        let viewBoxChanged = false;

        // 0A. Base framing viewBox easing (adapts smoothly to performer count / resize)
        if (svgRef.current) {
          const cur = currentViewBoxRef.current;
          const tgt = targetViewBoxRef.current;
          const diff =
            Math.abs(cur[0] - tgt[0]) +
            Math.abs(cur[1] - tgt[1]) +
            Math.abs(cur[2] - tgt[2]) +
            Math.abs(cur[3] - tgt[3]);
          if (diff > 0.4) {
            const ease = 0.14;
            cur[0] += (tgt[0] - cur[0]) * ease;
            cur[1] += (tgt[1] - cur[1]) * ease;
            cur[2] += (tgt[2] - cur[2]) * ease;
            cur[3] += (tgt[3] - cur[3]) * ease;
            viewBoxChanged = true;
          } else if (diff > 0) {
            currentViewBoxRef.current = [...tgt] as ViewBoxTuple;
            viewBoxChanged = true;
          }
        }

        // 0B. Temporary pinch-zoom spring-back animation (rapid cubic ease-out back to 1.0x)
        const sb = springBackRef.current;
        if (sb.active) {
          const u = clamp((nowMs - sb.startMs) / PINCH_SPRING_BACK_MS, 0, 1);
          const e = easeOutCubic(u);
          userZoomRef.current = sb.startZoom + (1 - sb.startZoom) * e;
          userPanRef.current = {
            x: sb.startPanX * (1 - e),
            y: sb.startPanY * (1 - e),
          };
          syncPinchDisplay(userZoomRef.current);
          viewBoxChanged = true;
          if (u >= 1) {
            sb.active = false;
            userZoomRef.current = 1;
            userPanRef.current = { x: 0, y: 0 };
            syncPinchDisplay(1);
          }
        }

        // 0B-2. Theatrical Opening Camera Push-In (0.78x wide establishing shot -> 1.0x S-curve)
        const opAnim = openingAnimRef.current;
        if (opAnim.active) {
          if (nowMs >= opAnim.startMs) {
            const u = clamp((nowMs - opAnim.startMs) / OPENING_CAMERA_DURATION_MS, 0, 1);
            const e = smootherstep(u);
            openingZoomRef.current = OPENING_START_ZOOM + (1 - OPENING_START_ZOOM) * e;
            viewBoxChanged = true;
            if (u >= 1) {
              openingZoomRef.current = 1;
              opAnim.active = false;
            }
          } else {
            viewBoxChanged = true;
          }
        }

        // 0C. Smart Auto-Focus Director Camera (max 2.4x, anti-shake dwell/cooldown, S-curve ease-in-out)
        const base = currentViewBoxRef.current;
        const [bx, by, bw, bh] = base;
        const fullPose: CameraPose = { cx: bx + bw / 2, cy: by + bh / 2, zoom: 1 };

        if (isPlaying && autoFocusEnabledRef.current && charsRef.current.length > 1) {
          const activeBoxes: Array<{
            x: number;
            y: number;
            minX: number;
            maxX: number;
            minY: number;
            maxY: number;
          }> = [];

          for (const char of charsRef.current) {
            const st = snapshot.characterStates[char.id];
            const slot = slotsRef.current[char.id];
            if (!st || !slot) continue;
            const since = t - st.lastTriggerTime;
            const recentlyActive = st.active || (since >= 0 && since < FOCUS_ACTIVE_HOLD_SEC);
            if (!recentlyActive) continue;

            const isDrum = char.instrumentType === 'drums';
            const halfW = (isDrum ? 112 : 62) * slot.scale;
            const topH = 104 * slot.scale;
            const botH = 88 * slot.scale;
            activeBoxes.push({
              x: slot.x,
              y: slot.y,
              minX: slot.x - halfW,
              maxX: slot.x + halfW,
              minY: slot.y - topH,
              maxY: slot.y + botH,
            });
          }

          let idealPose: CameraPose = fullPose;
          if (activeBoxes.length > 0 && activeBoxes.length < charsRef.current.length) {
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const b of activeBoxes) {
              if (b.minX < minX) minX = b.minX;
              if (b.maxX > maxX) maxX = b.maxX;
              if (b.minY < minY) minY = b.minY;
              if (b.maxY > maxY) maxY = b.maxY;
            }
            const boxW = Math.max(150, (maxX - minX) * 1.32);
            const boxH = Math.max(130, (maxY - minY) * 1.32);
            const reqW = Math.max(boxW, boxH * (bw / bh));
            const rawZoom = clamp(bw / reqW, 1, MAX_AUTO_FOCUS_ZOOM);

            if (rawZoom >= 1.18) {
              const fw = bw / rawZoom;
              const fh = bh / rawZoom;
              const rawCx = (minX + maxX) / 2;
              const rawCy = (minY + maxY) / 2;
              const clamped = clampPan(base, rawZoom, rawCx - fw / 2 - bx, rawCy - fh / 2 - by);
              idealPose = {
                cx: bx + clamped.x + fw / 2,
                cy: by + clamped.y + fh / 2,
                zoom: rawZoom,
              };
            }
          }

          // Check whether any active player falls outside the currently framed focus viewBox
          const curFocusVB = getFocusViewBox();
          const padInX = curFocusVB[2] * 0.06;
          const padInY = curFocusVB[3] * 0.06;
          let anyOffscreen = false;
          for (const b of activeBoxes) {
            if (
              b.x < curFocusVB[0] + padInX ||
              b.x > curFocusVB[0] + curFocusVB[2] - padInX ||
              b.y < curFocusVB[1] + padInY ||
              b.y > curFocusVB[1] + curFocusVB[3] - padInY
            ) {
              anyOffscreen = true;
              break;
            }
          }

          const committed = focusTargetRef.current;
          const distNorm = Math.hypot(idealPose.cx - committed.cx, idealPose.cy - committed.cy) / bw;
          const zoomDiff = Math.abs(idealPose.zoom - committed.zoom);
          const wantsFullReset = idealPose.zoom <= 1.01 && committed.zoom > 1.15;
          const significantChange =
            anyOffscreen || wantsFullReset || distNorm >= 0.085 || zoomDiff >= 0.18;

          if (!significantChange) {
            focusCandidateRef.current = null;
          } else {
            const cand = focusCandidateRef.current;
            if (!cand) {
              focusCandidateRef.current = { pose: idealPose, sinceMs: nowMs };
            } else {
              // Smooth candidate pose gently while waiting through dwell window
              cand.pose = {
                cx: cand.pose.cx * 0.72 + idealPose.cx * 0.28,
                cy: cand.pose.cy * 0.72 + idealPose.cy * 0.28,
                zoom: cand.pose.zoom * 0.72 + idealPose.zoom * 0.28,
              };
              const dwellNeeded = anyOffscreen ? FOCUS_OFFSCREEN_DWELL_MS : FOCUS_DWELL_MS;
              const cooldownNeeded = anyOffscreen ? FOCUS_OFFSCREEN_COOLDOWN_MS : FOCUS_COOLDOWN_MS;
              if (
                nowMs - cand.sinceMs >= dwellNeeded &&
                nowMs - focusLastCommitMsRef.current >= cooldownNeeded
              ) {
                commitFocusTarget(cand.pose, nowMs);
              }
            }
          }
        } else if (!isPlaying && focusTargetRef.current.zoom > 1.01) {
          // Smoothly glide back to full stage overview when paused/stopped
          commitFocusTarget(fullPose, nowMs, 1350);
        }

        // Advance active S-curve focus animation at smooth 60fps
        let focusAnimating = false;
        if (focusAnimDurMsRef.current > 0) {
          const u = clamp((nowMs - focusAnimStartMsRef.current) / focusAnimDurMsRef.current, 0, 1);
          const e = smootherstep(u);
          const st = focusStartRef.current;
          const tg = focusTargetRef.current;
          focusCurrentRef.current = {
            cx: st.cx + (tg.cx - st.cx) * e,
            cy: st.cy + (tg.cy - st.cy) * e,
            zoom: Math.exp(Math.log(Math.max(1, st.zoom)) + (Math.log(Math.max(1, tg.zoom)) - Math.log(Math.max(1, st.zoom))) * e),
          };
          viewBoxChanged = true;
          if (u >= 1) {
            focusCurrentRef.current = { ...tg };
            focusAnimDurMsRef.current = 0;
          } else {
            focusAnimating = true;
          }
        }

        if (viewBoxChanged) {
          applyStageViewBox();
        }

        // Zero-cost paused idle: skip all SVG element mutations when paused and nothing changed!
        if (!isPlaying) {
          const timeChanged = Math.abs(t - lastPausedTimeRef.current) > 0.001;
          if (
            !wasPlayingRef.current &&
            !stageDirtyRef.current &&
            !timeChanged &&
            !viewBoxChanged &&
            !focusAnimating &&
            !sb.active &&
            !opAnim.active
          ) {
            return;
          }
          wasPlayingRef.current = false;
          stageDirtyRef.current = false;
          lastPausedTimeRef.current = t;
        } else {
          wasPlayingRef.current = true;
          // Adaptive SVG frame pacing for large ensembles (10-12 -> ~33fps, 13-16 -> ~26fps) while camera stays 60fps
          const charCount = charsRef.current.length;
          const minIntervalMs = charCount >= 13 ? 38 : charCount >= 10 ? 30 : 14;
          if (nowMs - lastStageAnimTimeRef.current < minIntervalMs && !stageDirtyRef.current) {
            return;
          }
          lastStageAnimTimeRef.current = nowMs;
          stageDirtyRef.current = false;
        }

        const beats = snapshot.totalBeats;
        const songSecPerBeat = 60 / Math.max(30, snapshot.bpm);
        const beatBounce = isPlaying
          ? Math.pow(Math.max(0, Math.cos(snapshot.beatPhase * Math.PI * 2)), 2)
          : 0;
        const downbeatAccent = isPlaying && snapshot.beat === 1 ? beatBounce * 0.45 : 0;

        // Throttle ambient spotlights / backdrop / crowd updates slightly on 10+ performer stages
        const ambientIntervalMs = charsRef.current.length >= 10 ? 44 : 16;
        const updateAmbient =
          !isPlaying || nowMs - lastAmbientAnimTimeRef.current >= ambientIntervalMs;
        if (updateAmbient) {
          lastAmbientAnimTimeRef.current = nowMs;

          // 1. Overhead stage spotlight beams pulse warmly on beat
          for (let i = 0; i < spotlightRefs.current.length; i++) {
            const beam = spotlightRefs.current[i];
            if (!beam) continue;
            const baseOp = i === 1 ? 0.24 : 0.16;
            const op = isPlaying ? baseOp + beatBounce * 0.11 : baseOp;
            setAttr(beam, 'opacity', op.toFixed(2));
          }

          // 1b. BPM-synced Bauhaus Kinetic Backdrop (themed color blocks, rings & lines)
          const hY = horizonYRef.current;
          if (bgRingRef.current) {
            const ringRot = isPlaying ? (beats * 12) % 360 : 0;
            const ringScale = isPlaying ? 1 + beatBounce * 0.048 + downbeatAccent * 0.04 : 1;
            setAttr(
              bgRingRef.current,
              'transform',
              `translate(540, 232) rotate(${ringRot.toFixed(1)}) scale(${ringScale.toFixed(2)})`
            );
          }
          if (bgLeftBlockRef.current) {
            const sway = isPlaying ? Math.sin(beats * Math.PI) * 14 : 0;
            const lift = isPlaying ? -beatBounce * 9 : 0;
            const tilt = isPlaying ? Math.cos(beats * Math.PI * 0.5) * 6 : 0;
            const sc = isPlaying ? 1 + beatBounce * 0.075 : 1;
            setAttr(
              bgLeftBlockRef.current,
              'transform',
              `translate(${(248 + sway).toFixed(0)}, ${(116 + lift).toFixed(0)}) rotate(${tilt.toFixed(1)}) scale(${sc.toFixed(2)})`
            );
          }
          if (bgRightGeoRef.current) {
            const sway = isPlaying ? -Math.sin(beats * Math.PI) * 14 : 0;
            const lift = isPlaying ? -Math.pow(Math.max(0, Math.sin(snapshot.beatPhase * Math.PI * 2)), 2) * 8 - beatBounce * 5 : 0;
            const tilt = isPlaying ? -Math.cos(beats * Math.PI * 0.5) * 7 : 0;
            const sc = isPlaying ? 1 + beatBounce * 0.07 : 1;
            setAttr(
              bgRightGeoRef.current,
              'transform',
              `translate(${(832 + sway).toFixed(0)}, ${(118 + lift).toFixed(0)}) rotate(${tilt.toFixed(1)}) scale(${sc.toFixed(2)})`
            );
          }
          if (bgDiagLinesRef.current) {
            const glide = isPlaying ? Math.sin(beats * Math.PI * 0.5) * 34 : 0;
            const op = isPlaying ? 0.34 + beatBounce * 0.24 : 0.32;
            setAttr(bgDiagLinesRef.current, 'transform', `translate(${glide.toFixed(0)}, 0)`);
            setAttr(bgDiagLinesRef.current, 'opacity', op.toFixed(2));
          }
          if (focusCurrentRef.current.zoom <= 1.35) {
            if (bgOuterLeftRef.current) {
              const sc = isPlaying ? 1 + beatBounce * 0.08 : 1;
              const yOff = isPlaying ? Math.sin(beats * Math.PI * 0.5) * 10 : 0;
              setAttr(
                bgOuterLeftRef.current,
                'transform',
                `translate(74, ${(204 + yOff).toFixed(0)}) scale(${sc.toFixed(2)})`
              );
            }
            if (bgOuterRightRef.current) {
              const sc = isPlaying ? 1 + beatBounce * 0.08 : 1;
              const yOff = isPlaying ? -Math.sin(beats * Math.PI * 0.5) * 10 : 0;
              setAttr(
                bgOuterRightRef.current,
                'transform',
                `translate(1006, ${(198 + yOff).toFixed(0)}) scale(${sc.toFixed(2)})`
              );
            }
          }
          for (let i = 0; i < BG_BAR_XS.length; i++) {
            const bar = bgBarRefs.current[i];
            if (!bar) continue;
            const phase = ((beats + i * 0.22) % 1 + 1) % 1;
            const wave = isPlaying
              ? 0.42 + Math.pow(Math.sin(phase * Math.PI), 1.4) * 0.72 + (i === 2 ? downbeatAccent * 0.4 : 0)
              : 0.48 + (i % 2 === 0 ? 0.14 : 0);
            setAttr(
              bar,
              'transform',
              `translate(${BG_BAR_XS[i]}, ${hY}) scale(1, ${wave.toFixed(2)})`
            );
          }

          // 2. Audience wave clusters (6 group transforms instead of 46 individual transforms!)
          const crowdEnergy = Math.max(0.7, Math.min(1.25, snapshot.effectiveBpm / 115));
          for (let i = 0; i < AUDIENCE_CLUSTERS.length; i++) {
            const g = audienceClusterRefs.current[i];
            if (!g) continue;
            if (!isPlaying) {
              setAttr(g, 'transform', 'translate(0, 0)');
              continue;
            }
            const cl = AUDIENCE_CLUSTERS[i];
            const beatCycle = ((beats + cl.phase * 0.45) % 1 + 1) % 1;
            const bob = Math.pow(Math.sin(beatCycle * Math.PI), 1.35) * -cl.bounceAmp * crowdEnergy;
            const swayX = Math.sin((beats + cl.phase * 1.6) * Math.PI) * cl.swayAmp * (0.85 + 0.15 * crowdEnergy);
            setAttr(g, 'transform', `translate(${swayX.toFixed(1)}, ${bob.toFixed(1)})`);
          }
        }

        // 3. Drive all dynamic performers strictly in musical beat subdivisions (matches live BPM & playbackRate!)
        const noteFloatDur = Math.max(0.28, Math.min(0.85, songSecPerBeat * 1.15));
        for (const char of charsRef.current) {
          const dom = domMapRef.current.get(char.id);
          if (!dom) continue;

          const slot = slotsRef.current[char.id];
          const baseTilt = slot?.baseTilt ?? 0;
          const groovePhase = slot?.groovePhase ?? 0;

          const state = snapshot.characterStates[char.id];
          const active = state?.active ?? false;
          const intensity = state?.intensity ?? 0;
          const accent = getAccentForChar(char);

          // Individualized BPM-locked groove sway (1 full sway cycle every 2 beats)
          const charBeat = (snapshot.beatPhase + groovePhase * 0.35) % 1;
          const charBounce = isPlaying
            ? Math.pow(Math.max(0, Math.cos(charBeat * Math.PI * 2)), 2)
            : 0;
          const idleY = isPlaying ? -charBounce * (2.2 + groovePhase * 2.4) : 0;
          const idleSway = isPlaying
            ? Math.sin(beats * Math.PI + groovePhase * 6.28) * (1.8 + groovePhase * 1.6)
            : 0;

          // Tail wags once per beat idle, twice per beat (eighth-note) while playing
          const tailFreq = active ? 2.0 : 1.0;
          const tailWag = isPlaying
            ? Math.sin(beats * Math.PI * 2 * tailFreq + char.slotIndex) * (active ? 16 : 7)
            : 0;
          setAttr(dom.tailG, 'transform', `translate(-25, 22) rotate(${tailWag.toFixed(1)})`);

          // Floating borderless theme-colored note text (duration scales cleanly with BPM!)
          if (dom.noteBadgeG && dom.noteBadgeText && char.instrumentType !== 'drums') {
            const since = t - (state?.lastTriggerTime ?? -10);
            if (isPlaying && state?.latestNoteName && since >= 0 && since < noteFloatDur) {
              const progress = since / noteFloatDur;
              const fade = progress < 0.24 ? 1 : Math.max(0, 1 - (progress - 0.24) / 0.76);
              const floatY = -86 - progress * 20;
              setAttr(dom.noteBadgeG, 'opacity', fade.toFixed(2));
              setAttr(dom.noteBadgeG, 'transform', `translate(0, ${floatY.toFixed(1)})`);
              setAttr(dom.noteBadgeText, 'fill', accent);
              if (dom.noteBadgeText.textContent !== state.latestNoteName) {
                dom.noteBadgeText.textContent = state.latestNoteName;
              }
            } else {
              setAttr(dom.noteBadgeG, 'opacity', '0');
            }
          }

          // Instrument-specific kinetic transforms (all diff-cached via setAttr to skip redundant DOM writes!)
          if (char.instrumentType === 'brass') {
            const lean = baseTilt + (active ? -7.5 * intensity : idleSway);
            const lift = active ? -4.5 * intensity : idleY;
            setAttr(dom.torsoG, 'transform', `translate(0, ${lift.toFixed(1)}) rotate(${lean.toFixed(1)})`);
            const bellScale = active ? 1 + 0.1 * intensity : 1;
            setAttr(dom.instrumentBodyG, 'transform', `translate(22, -28) rotate(-14) scale(${bellScale.toFixed(3)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#E8E1D1');
            setAttr(dom.soundWavesG, 'opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'keys' || char.instrumentType === 'epiano' || char.instrumentType === 'vibraphone') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const headNod = active ? 4 * intensity : idleY;
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY * 0.7).toFixed(1)}) rotate(${(baseTilt * 0.5 + idleSway * 0.55).toFixed(1)})`
            );
            setAttr(
              dom.headG,
              'transform',
              `translate(0, ${(-34 + headNod * 0.5).toFixed(1)}) rotate(${((pitchNorm - 0.5) * 11 + idleSway * 0.6).toFixed(1)})`
            );

            const targetX = -42 + pitchNorm * 84;
            const tapY = active ? 4.5 * intensity : 0;
            const altHand = (state?.triggerCount ?? 0) % 2 === 0;

            if (dom.leftPawG && dom.rightPawG) {
              const lx = Math.min(targetX - 10, -8);
              const rx = Math.max(targetX + 10, 8);
              const lTap = active && altHand ? tapY : 0;
              const rTap = active && !altHand ? tapY : 0;
              const baseY = char.instrumentType === 'vibraphone' ? -6 : 1;
              setAttr(dom.leftPawG, 'transform', `translate(${lx.toFixed(1)}, ${(baseY + lTap).toFixed(1)})`);
              setAttr(dom.rightPawG, 'transform', `translate(${rx.toFixed(1)}, ${(baseY + rTap).toFixed(1)})`);
            }

            if (dom.keyHighlight) {
              setAttr(dom.keyHighlight, 'x', (targetX - 7).toFixed(1));
              setAttr(dom.keyHighlight, 'fill', accent);
              setAttr(dom.keyHighlight, 'opacity', active ? '0.92' : '0');
            }
          } else if (char.instrumentType === 'synth') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const headBounce = active ? 5.5 * intensity : idleY;
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${(baseTilt * 0.6 + idleSway * 0.9).toFixed(1)})`
            );
            setAttr(
              dom.headG,
              'transform',
              `translate(0, ${(-34 + headBounce * 0.55).toFixed(1)}) rotate(${((pitchNorm - 0.5) * 14).toFixed(1)})`
            );
            const padCols = [-30, -14, 2, 18];
            const colIdx = Math.min(3, Math.floor(pitchNorm * 4));
            const padX = padCols[colIdx];
            const altHand = (state?.triggerCount ?? 0) % 2 === 0;
            const tapY = active ? 4.5 * intensity : 0;
            if (dom.leftPawG && dom.rightPawG) {
              setAttr(dom.leftPawG, 'transform', `translate(${Math.min(padX + 4, -8).toFixed(1)}, ${(altHand ? tapY : 0).toFixed(1)})`);
              setAttr(dom.rightPawG, 'transform', `translate(${Math.max(padX + 8, 8).toFixed(1)}, ${(!altHand ? tapY : 0).toFixed(1)})`);
            }
            if (dom.keyHighlight) {
              setAttr(dom.keyHighlight, 'x', String(padX));
              setAttr(dom.keyHighlight, 'fill', accent);
              setAttr(dom.keyHighlight, 'opacity', active ? '0.94' : '0');
            }
          } else if (char.instrumentType === 'harp') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const stringX = -14 + pitchNorm * 30;
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY * 0.7).toFixed(1)}) rotate(${(baseTilt + idleSway * 0.8 + (active ? 2.5 : 0)).toFixed(1)})`
            );
            if (dom.leftPawG && dom.rightPawG) {
              const gliss = active ? Math.sin(beats * Math.PI * 3 + groovePhase * 3) * 5.5 : 0;
              setAttr(dom.leftPawG, 'transform', `translate(${(stringX - 6).toFixed(1)}, ${(2 + gliss).toFixed(1)})`);
              setAttr(dom.rightPawG, 'transform', `translate(${(stringX + 6).toFixed(1)}, ${(12 - gliss).toFixed(1)})`);
            }
            if (dom.keyHighlight) {
              setAttr(dom.keyHighlight, 'x', (stringX - 2).toFixed(1));
              setAttr(dom.keyHighlight, 'fill', accent);
              setAttr(dom.keyHighlight, 'opacity', active ? '0.88' : '0');
            }
          } else if (char.instrumentType === 'violin') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const bowCyclesPerBeat = 0.5 + pitchNorm * 0.75;
            const bowStroke = active
              ? Math.sin(beats * Math.PI * 2 * bowCyclesPerBeat + groovePhase * 6) * 16 * (0.55 + 0.45 * intensity)
              : 0;
            const lean = baseTilt + (active ? -3.5 * intensity + Math.sin(beats * Math.PI) * 2.2 : idleSway * 0.7);
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${lean.toFixed(1)})`
            );
            setAttr(dom.headG, 'transform', `translate(0, -34) rotate(${(active ? -8 - intensity * 4 : -3).toFixed(1)})`);
            const bx = -6 + bowStroke * Math.cos(0.84);
            const by = -6 + bowStroke * Math.sin(0.84);
            setAttr(dom.bowG, 'transform', `translate(${bx.toFixed(1)}, ${by.toFixed(1)}) rotate(${(48 + bowStroke * 0.25).toFixed(1)})`);
            setAttr(dom.leftPawG, 'transform', `translate(${(-34 + pitchNorm * 16).toFixed(1)}, 3)`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#C96F36');
          } else if (char.instrumentType === 'cello') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const celloCyclesPerBeat = 0.35 + pitchNorm * 0.45;
            const bowStroke = active
              ? Math.sin(beats * Math.PI * 2 * celloCyclesPerBeat + groovePhase * 6) * 22 * (0.55 + 0.45 * intensity)
              : 0;
            const breathe = active ? -3 * intensity : idleY;
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${breathe.toFixed(1)}) rotate(${(baseTilt + (active ? 3 * intensity : idleSway * 0.6)).toFixed(1)})`
            );
            setAttr(dom.headG, 'transform', `translate(0, -34) rotate(${(active ? 7 * intensity : 2).toFixed(1)})`);
            const pulse = active ? 1 + 0.035 * intensity : 1;
            setAttr(dom.instrumentBodyG, 'transform', `scale(${pulse.toFixed(3)})`);
            setAttr(
              dom.bowG,
              'transform',
              `translate(${(8 + bowStroke).toFixed(1)}, ${(17 + bowStroke * -0.14).toFixed(1)}) rotate(${(-8 + bowStroke * 0.15).toFixed(1)})`
            );
            setAttr(dom.leftPawG, 'transform', `translate(-8, ${(-34 + pitchNorm * 26).toFixed(1)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#C46630');
          } else if (char.instrumentType === 'guitar') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const pulse = active ? 1 + 0.055 * intensity : 1;
            const grooveRot = baseTilt + (active ? -4.5 * intensity + Math.sin(beats * Math.PI) * 2.4 : idleSway);
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY - (active ? 3 * intensity : 0)).toFixed(1)}) rotate(${grooveRot.toFixed(1)})`
            );
            setAttr(dom.instrumentBodyG, 'transform', `translate(6, 13) scale(${pulse.toFixed(3)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#D97A42');
            const neckDist = 14 + pitchNorm * 36;
            setAttr(
              dom.leftPawG,
              'transform',
              `translate(${(neckDist * Math.cos(-0.38)).toFixed(1)}, ${(neckDist * Math.sin(-0.38)).toFixed(1)})`
            );
            const strumArc = active ? Math.sin(beats * Math.PI * 4 + (state?.triggerCount ?? 0) * 1.1) * 7 * intensity : 0;
            setAttr(dom.rightPawG, 'transform', `translate(${(-8 + strumArc * 0.35).toFixed(1)}, ${(12 + strumArc).toFixed(1)})`);
          } else if (char.instrumentType === 'vocal') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const singLift = active ? -4.5 * intensity : idleY;
            const headTilt = active ? -5 - pitchNorm * 7 : idleSway * 0.7;
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${singLift.toFixed(1)}) rotate(${(baseTilt + (active ? -2.5 * intensity : idleSway * 0.8)).toFixed(1)})`
            );
            setAttr(dom.headG, 'transform', `translate(0, -34) rotate(${headTilt.toFixed(1)})`);
            if (dom.vocalMouth) {
              const openRy = active ? 2.6 + intensity * 3.8 : 0.2;
              setAttr(dom.vocalMouth, 'ry', openRy.toFixed(2));
              setAttr(dom.vocalMouth, 'opacity', active ? '0.95' : '0');
            }
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#EAE4D7');
            setAttr(dom.soundWavesG, 'opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'sax') {
            const lean = baseTilt + (active ? -9.5 * intensity : idleSway);
            const lift = active ? -4.5 * intensity : idleY;
            setAttr(dom.torsoG, 'transform', `translate(0, ${lift.toFixed(1)}) rotate(${lean.toFixed(1)})`);
            const bellScale = active ? 1 + 0.08 * intensity : 1;
            setAttr(dom.instrumentBodyG, 'transform', `translate(8, -20) scale(${bellScale.toFixed(3)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#E5B031');
            setAttr(dom.soundWavesG, 'opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'woodwind') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const sway = baseTilt + (active ? Math.sin(beats * Math.PI) * 4.5 * intensity : idleSway);
            setAttr(
              dom.torsoG,
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${sway.toFixed(1)})`
            );
            const flutter = active ? Math.sin(beats * Math.PI * 8) * 2.2 : 0;
            setAttr(dom.leftPawG, 'transform', `translate(18, ${(4 + flutter).toFixed(1)})`);
            setAttr(dom.rightPawG, 'transform', `translate(44, ${(4 - flutter + (pitchNorm - 0.5) * 2).toFixed(1)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#E8EDF2');
            setAttr(dom.soundWavesG, 'opacity', active ? (0.4 + intensity * 0.6).toFixed(2) : '0');
          } else if (char.instrumentType === 'percussion') {
            const bounce = active ? -5.5 * intensity : idleY;
            const shakeL = active ? Math.sin(beats * Math.PI * 4) * 24 * intensity : 0;
            const shakeR = active ? Math.cos(beats * Math.PI * 4) * 22 * intensity : 0;
            setAttr(dom.torsoG, 'transform', `translate(0, ${bounce.toFixed(1)}) rotate(${(baseTilt + idleSway * 1.1).toFixed(1)})`);
            setAttr(dom.leftPawG, 'transform', `translate(-32, -4) rotate(${shakeL.toFixed(1)})`);
            setAttr(dom.rightPawG, 'transform', `translate(34, -6) rotate(${shakeR.toFixed(1)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#E8DFCE');
            setAttr(dom.soundWavesG, 'opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'bass') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const pulse = active ? 1 + 0.055 * intensity : 1;
            const grooveRot = baseTilt + (active ? -3.5 * intensity : idleSway * 1.1);
            setAttr(dom.torsoG, 'transform', `translate(0, ${idleY.toFixed(1)}) rotate(${grooveRot.toFixed(1)})`);
            setAttr(dom.instrumentBodyG, 'transform', `translate(8, 12) scale(${pulse.toFixed(3)})`);
            setAttr(dom.instrumentAccent, 'fill', active ? accent : '#DDD6C7');
            const neckDist = 18 + pitchNorm * 40;
            const fx = neckDist * Math.cos(-0.49);
            const fy = neckDist * Math.sin(-0.49);
            setAttr(dom.leftPawG, 'transform', `translate(${fx.toFixed(1)}, ${fy.toFixed(1)})`);
            const pluckY = active ? 14 + Math.sin(beats * Math.PI * 4) * 3.5 : 14;
            setAttr(dom.rightPawG, 'transform', `translate(-14, ${pluckY.toFixed(1)})`);
          } else if (char.instrumentType === 'drums') {
            const dtMap = state?.drumTriggers ?? { KK: -10, SN: -10, TM: -10, HH: -10, CY: -10 };
            const kkDur = Math.max(0.1, Math.min(0.28, songSecPerBeat * 0.36));
            const snDur = Math.max(0.08, Math.min(0.24, songSecPerBeat * 0.3));
            const tmDur = Math.max(0.09, Math.min(0.25, songSecPerBeat * 0.32));
            const hhDur = Math.max(0.07, Math.min(0.18, songSecPerBeat * 0.24));
            const cyDur = Math.max(0.14, Math.min(0.38, songSecPerBeat * 0.5));
            const bubbleDur = Math.max(0.22, Math.min(0.55, songSecPerBeat * 0.72));

            const kkPulse = Math.max(0, 1 - (t - dtMap.KK) / kkDur);
            const snPulse = Math.max(0, 1 - (t - dtMap.SN) / snDur);
            const tmPulse = Math.max(0, 1 - (t - dtMap.TM) / tmDur);
            const hhPulse = Math.max(0, 1 - (t - dtMap.HH) / hhDur);
            const cyPulse = Math.max(0, 1 - (t - dtMap.CY) / cyDur);

            const bounce = -(kkPulse * 5.5 + snPulse * 3);
            const rock = (snPulse - cyPulse) * 2.8 + idleSway * 0.5;
            setAttr(dom.torsoG, 'transform', `translate(0, ${bounce.toFixed(1)}) rotate(${rock.toFixed(1)})`);

            const kickScale = 1 + kkPulse * 0.1;
            setAttr(dom.kickDrumG, 'transform', `translate(0, 32) scale(${kickScale.toFixed(3)})`);
            if (dom.kickFace && dom.kickPawG) {
              setAttr(dom.kickFace, 'fill', kkPulse > 0.15 ? accent : '#FAF6EE');
              setAttr(dom.kickPawG, 'fill', kkPulse > 0.15 ? '#FAF6EE' : accent);
            }

            setAttr(dom.snareG, 'transform', `translate(-62, ${(20 + snPulse * 3.5).toFixed(1)})`);
            setAttr(dom.snareFace, 'fill', snPulse > 0.15 ? accent : '#FAF6EE');

            setAttr(dom.tomG, 'transform', `translate(-22, ${(-4 + tmPulse * 3.5).toFixed(1)})`);
            setAttr(dom.tomFace, 'fill', tmPulse > 0.15 ? accent : '#DDD6C7');

            setAttr(dom.hhG, 'transform', `translate(-78, -14) rotate(${(hhPulse * -10).toFixed(1)})`);
            setAttr(dom.cyG, 'transform', `translate(80, -24) rotate(${(Math.sin(beats * Math.PI * 8) * cyPulse * 14).toFixed(1)})`);

            const leftAngle = -(snPulse * 28 + hhPulse * 22 + tmPulse * 18);
            const rightAngle = cyPulse * 30 + tmPulse * 20 + kkPulse * 10;
            setAttr(dom.leftStickG, 'transform', `translate(-26, -12) rotate(${leftAngle.toFixed(1)})`);
            setAttr(dom.rightStickG, 'transform', `translate(26, -12) rotate(${rightAngle.toFixed(1)})`);

            if (dom.bubbleG && dom.bubbleText) {
              const sinceKick = t - dtMap.KK;
              if (isPlaying && sinceKick >= 0 && sinceKick < bubbleDur) {
                const progress = sinceKick / bubbleDur;
                const op = Math.max(0, 1 - progress);
                const lift = -78 - progress * 14;
                setAttr(dom.bubbleG, 'opacity', op.toFixed(2));
                setAttr(dom.bubbleG, 'transform', `translate(56, ${lift.toFixed(1)})`);
                const words = char.species === 'cat' ? CAT_SOUNDS : DOG_SOUNDS;
                const word = words[Math.floor(Math.abs(dtMap.KK * 10)) % words.length];
                if (dom.bubbleText.textContent !== word) {
                  dom.bubbleText.textContent = word;
                }
              } else {
                setAttr(dom.bubbleG, 'opacity', '0');
              }
            }
          }
        }
      },
    }));

    const theme = ACCENT_THEMES[accentMode];
    const charById = useMemo(() => {
      const m = new Map<string, CharacterConfig>();
      for (const ch of characters) m.set(ch.id, ch);
      return m;
    }, [characters]);
    const orderedChars = useMemo(
      () =>
        stageLayout.orderedCharIds
          .map((id) => charById.get(id))
          .filter((c): c is CharacterConfig => Boolean(c)),
      [stageLayout.orderedCharIds, charById]
    );

    const renderAudienceMember = (m: AudienceMember, i: number) => {
      const isBack = m.layer === 'back';
      const strokeCol = isBack ? '#353330' : '#2C2A28';
      const rimOpacity = isBack ? 0.22 : 0.42;

      return (
        <g
          key={i}
          transform={`translate(${m.x}, ${m.baseY}) rotate(${m.tilt}) scale(${m.scale})`}
        >
          {/* Optional raised cheering paws behind/beside head */}
          {m.hat === 'cheer' && (
            <g>
              <path
                d="M -26,18 Q -35,-2 -30,-22"
                fill="none"
                stroke={strokeCol}
                strokeWidth="9.5"
                strokeLinecap="round"
              />
              <path
                d="M -26,18 Q -35,-2 -30,-22"
                fill="none"
                stroke={m.fill}
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <path
                d="M 26,18 Q 35,-4 29,-24"
                fill="none"
                stroke={strokeCol}
                strokeWidth="9.5"
                strokeLinecap="round"
              />
              <path
                d="M 26,18 Q 35,-4 29,-24"
                fill="none"
                stroke={m.fill}
                strokeWidth="5.5"
                strokeLinecap="round"
              />
            </g>
          )}

          {/* Glowing concert lightstick in the dim pit */}
          {m.hat === 'lightstick' && (
            <g transform="translate(28, -24) rotate(14)">
              <rect x="-2.5" y="0" width="5" height="22" rx="2.5" fill="#17171F" />
              <rect x="-3.5" y="-18" width="7" height="20" rx="3.5" fill={theme.tertiary} opacity="0.95" />
              <circle cx="0" cy="-9" r="10" fill={theme.primary} opacity="0.26" />
            </g>
          )}

          {/* Full Audience Shoulders & Elongated Body/Torso (zero gap at bottom!) */}
          <path
            d="M -39,230 L -38,34 C -37,16 -20,11 0,11 C 20,11 37,16 38,34 L 39,230 Z"
            fill={m.fill}
            stroke={strokeCol}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Subtle back-of-outfit details (collar / hoodie seam / stripes) so bodies feel lived-in */}
          {!isBack && i % 3 === 0 && (
            <path
              d="M -14,15 Q 0,25 14,15"
              fill="none"
              stroke={strokeCol}
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.55"
            />
          )}
          {!isBack && i % 3 === 1 && (
            <>
              <line x1="-34" y1="36" x2="34" y2="36" stroke="#FDE9BC" strokeWidth="3.5" opacity="0.12" />
              <line x1="-35" y1="48" x2="35" y2="48" stroke="#FDE9BC" strokeWidth="3.5" opacity="0.1" />
            </>
          )}
          {!isBack && i % 3 === 2 && (
            <>
              <line x1="-18" y1="15" x2="-22" y2="82" stroke={strokeCol} strokeWidth="2.6" opacity="0.45" />
              <line x1="18" y1="15" x2="22" y2="82" stroke={strokeCol} strokeWidth="2.6" opacity="0.45" />
            </>
          )}

          {/* Species Ears */}
          {m.earStyle === 'pointy' && (
            <>
              <path d="M -19,-13 C -23,-25 -21,-35 -16,-35 C -11,-35 -6,-26 -4,-21 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M 19,-13 C 23,-25 21,-35 16,-35 C 11,-35 6,-26 4,-21 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
            </>
          )}
          {m.earStyle === 'perky' && (
            <>
              <path d="M -18,-13 C -25,-26 -20,-36 -13,-34 C -8,-32 -5,-24 -4,-19 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M 18,-13 C 25,-26 20,-36 13,-34 C 8,-32 5,-24 4,-19 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
            </>
          )}
          {m.earStyle === 'floppy' && (
            <>
              <path d="M -18,-14 C -29,-14 -32,-2 -30,9 C -28,15 -21,16 -18,10 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M 18,-14 C 29,-14 32,-2 30,9 C 28,15 21,16 18,10 Z" fill={m.fill} stroke={strokeCol} strokeWidth="2.2" strokeLinejoin="round" />
            </>
          )}

          {/* Head */}
          <circle cx="0" cy="-4" r="22" fill={m.fill} stroke={strokeCol} strokeWidth="2.4" />

          {/* Subtle warm stage rim-light along top of head catching the bright stage above */}
          <path
            d="M -16,-16 A 21,21 0 0 1 16,-16"
            fill="none"
            stroke="#FDE9BC"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity={rimOpacity}
          />

          {/* Low-light Audience Props & Hats */}
          {m.hat === 'beanie' && (
            <g>
              <path d="M -18,-14 A 18,14 0 0 1 18,-14 Z" fill="#3B3937" stroke={strokeCol} strokeWidth="1.6" />
              <circle cx="0" cy="-29" r="3.8" fill="#6F675E" />
            </g>
          )}
          {m.hat === 'beret' && (
            <ellipse cx="4" cy="-24" rx="16" ry="5.8" fill="#7D4C44" stroke={strokeCol} strokeWidth="1.8" />
          )}
          {m.hat === 'headphones' && (
            <g>
              <path d="M -21,-7 A 22,22 0 0 1 21,-7" fill="none" stroke="#32302E" strokeWidth="4" />
              <rect x="-26" y="-12" width="7" height="14" rx="3.5" fill="#6E6964" stroke={strokeCol} strokeWidth="1.5" />
              <rect x="19" y="-12" width="7" height="14" rx="3.5" fill="#6E6964" stroke={strokeCol} strokeWidth="1.5" />
            </g>
          )}
          {m.hat === 'camera' && (
            <g transform="translate(27, -34) rotate(-6)">
              <rect x="-10" y="-14" width="20" height="26" rx="3.5" fill="#3D3B39" stroke={strokeCol} strokeWidth="2" />
              <rect x="-7" y="-10" width="14" height="17" rx="1.5" fill="#9BC6FF" opacity="0.92" />
              <circle cx="0" cy="-2" r="14" fill="#9BC6FF" opacity="0.18" />
            </g>
          )}
        </g>
      );
    };

    const selectedChar = selectedCharacterId ? charById.get(selectedCharacterId) || null : null;
    const selectedSlot = selectedChar ? stageLayout.slotsByCharId[selectedChar.id] || null : null;
    const selectedAccent =
      selectedChar && accentMode === 'bauhaus-tri' && selectedChar.trackId
        ? tracks.find((t) => t.id === selectedChar.trackId)?.color || theme.primary
        : theme.primary;
    const selectedFeetY = selectedSlot
      ? selectedSlot.y + (selectedChar?.instrumentType === 'drums' ? 72 : 68) * selectedSlot.scale
      : 0;
    const selectedPoolRx = selectedSlot
      ? (selectedChar?.instrumentType === 'drums' ? 118 : 68) * selectedSlot.scale
      : 68;
    const selectedPoolRy = selectedSlot
      ? (selectedChar?.instrumentType === 'drums' ? 24 : 16) * selectedSlot.scale
      : 16;

    const lampY = stageLayout.rowCount === 4 ? 14 : 42;
    const lampXs = compactMode ? [310, 540, 770] : [220, 540, 860];
    const horizonY = stageLayout.stageHorizonY;
    const emblemX = compactMode ? 204 : 30;
    const emblemY = stageLayout.rowCount === 4 ? 26 : 70;

    // Perspective-foreshortened floor song title (left 1/3 of stage, max 3 lines, 2/3 vertical scale)
    const [tvx, , tvw, tvh] = targetViewBox;
    const stageBaseAspect = tvw / Math.max(1, tvh);
    const visibleStageW =
      containerAspect > stageBaseAspect ? tvh * containerAspect : tvw;
    const visibleStageLeft =
      containerAspect > stageBaseAspect ? 540 - visibleStageW / 2 : tvx;
    const floorTitleMaxW = visibleStageW / 3;
    const floorTitleX = Number((visibleStageLeft + visibleStageW * 0.028).toFixed(1));
    const floorTitleY = horizonY + 14;
    const floorTitle = useMemo(
      () => buildFloorTitleLayout(songTitle, floorTitleMaxW),
      [songTitle, floorTitleMaxW]
    );

    return (
      <div
        ref={wrapRef}
        className="stage-svg-wrap"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onClickCapture={handleStageClickCapture}
      >
        {pinchZoomDisplay > 1.04 && (
          <div className="stage-zoom-badge transient" aria-hidden="true">
            {pinchZoomDisplay.toFixed(1)}×
          </div>
        )}

        {/* Theatrical Curved Bauhaus Stage Curtains (wider arc at bottom, narrower at top) */}
        {curtainPhase !== 'idle' && (
          <StageCurtains
            phase={curtainPhase}
            standby={curtainStandby}
            titleExiting={titleExiting}
            titleAnimKey={`${openingSeq}:${songTitle || ''}`}
            tapHint={curtainTapHint}
            accentPrimary={theme.primary}
            accentSecondary={theme.secondary}
            accentTertiary={theme.tertiary}
            songTitle={songTitle}
            onCurtainClick={onCurtainClick}
          />
        )}
        <svg
          ref={svgRef}
          viewBox={initialViewBoxRef.current.join(' ')}
          preserveAspectRatio="xMidYMax meet"
          shapeRendering={characters.length >= 10 ? 'optimizeSpeed' : 'geometricPrecision'}
          className="band-stage-svg"
          role="img"
          aria-label="Bauhaus MIDI Cat and Dog Band Stage"
          onClick={() => onSelectCharacter(null)}
        >
          <defs>
            {/* Full-bleed soft warm-gray theatrical backdrop (balanced, never harsh black) */}
            <linearGradient id="theaterWallGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7C7872" />
              <stop offset="55%" stopColor="#948E84" />
              <stop offset="100%" stopColor="#A69F93" />
            </linearGradient>

            {/* Bright warm stage spotlight pool behind performers */}
            <radialGradient id="stageHighlightPool" cx="50%" cy="54%" r="62%">
              <stop offset="0%" stopColor="#FFFDF7" stopOpacity="1" />
              <stop offset="56%" stopColor="#F9F2E4" stopOpacity="0.95" />
              <stop offset="84%" stopColor="#E4DAC9" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#8A847C" stopOpacity="0" />
            </radialGradient>

            {/* Tall, wide illuminated stage floor deck so ALL performers stand firmly ON stage */}
            <radialGradient id="stageDeckGrad" cx="50%" cy="48%" r="66%">
              <stop offset="0%" stopColor="#FCF7EC" />
              <stop offset="58%" stopColor="#F2E9D7" />
              <stop offset="88%" stopColor="#CFC5B4" />
              <stop offset="100%" stopColor="#999186" />
            </radialGradient>

            {/* Overhead volumetric spotlight cones (feathered outer + warm inner core + lens halo) */}
            <linearGradient id="beamWarmGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFDF5" stopOpacity="0.62" />
              <stop offset="35%" stopColor="#FFF7DF" stopOpacity="0.28" />
              <stop offset="72%" stopColor="#FFF4D8" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#FFF4D8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="beamCoreGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
              <stop offset="40%" stopColor="#FFFBEB" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFBEB" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="beamAccentGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.tertiary} stopOpacity="0.42" />
              <stop offset="38%" stopColor={theme.primary} stopOpacity="0.18" />
              <stop offset="76%" stopColor={theme.primary} stopOpacity="0.05" />
              <stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </linearGradient>
            <radialGradient id="lampHaloGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFDF4" stopOpacity="0.95" />
              <stop offset="38%" stopColor="#FFEFC4" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FFEFC4" stopOpacity="0" />
            </radialGradient>

            {/* Soft low-light warm-gray audience pit below stage */}
            <linearGradient id="audiencePitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6A6661" />
              <stop offset="40%" stopColor="#5B5853" />
              <stop offset="100%" stopColor="#4A4743" />
            </linearGradient>

            {/* Footlight glow along stage front edge */}
            <linearGradient id="footlightGlow" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#868077" />
              <stop offset="18%" stopColor="#E9D8B8" />
              <stop offset="50%" stopColor="#FFFBF0" />
              <stop offset="82%" stopColor="#E9D8B8" />
              <stop offset="100%" stopColor="#868077" />
            </linearGradient>

            {/* Gentle gray shadow veil over audience bottom for depth */}
            <linearGradient id="audienceDimVeil" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B3835" stopOpacity="0.04" />
              <stop offset="60%" stopColor="#3B3835" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#2F2D2A" stopOpacity="0.34" />
            </linearGradient>

            {/* Selected Performer Theatrical Follow-Spotlight */}
            <linearGradient id="selectSpotlightCone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFDF2" stopOpacity="0.72" />
              <stop offset="45%" stopColor="#FFF6D6" stopOpacity="0.44" />
              <stop offset="85%" stopColor={selectedAccent} stopOpacity="0.18" />
              <stop offset="100%" stopColor={selectedAccent} stopOpacity="0.04" />
            </linearGradient>
            <radialGradient id="selectSpotlightPool" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFDF5" stopOpacity="0.95" />
              <stop offset="62%" stopColor="#FFF1C2" stopOpacity="0.55" />
              <stop offset="88%" stopColor={selectedAccent} stopOpacity="0.24" />
              <stop offset="100%" stopColor={selectedAccent} stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* === FULL-BLEED THEATER WALL (extends far beyond 0..1080 so zero blank margins) === */}
          <rect x="-900" y="-420" width="2880" height="900" fill="url(#theaterWallGrad)" />

          {/* Subtle architectural Bauhaus wall geometry */}
          <path d="M -260,-80 L 340,-80 A 380,380 0 0 1 -260,360 Z" fill="#8C867D" opacity="0.45" />
          <rect x="800" y="-120" width="560" height="580" fill="#888279" opacity="0.38" />

          {/* === BRIGHT CENTER STAGE HIGHLIGHT POOL === */}
          <ellipse cx="540" cy="285" rx="760" ry="330" fill="url(#stageHighlightPool)" />

          {/* === WIDE, TALL ILLUMINATED STAGE FLOOR DECK (adapts to 3 or 4 rows so everyone stands ON stage) === */}
          <rect x="-900" y={horizonY} width="2880" height={458 - horizonY} fill="url(#stageDeckGrad)" />
          {/* Crisp stage rear horizon line + subtle perspective baseboard */}
          <line x1="-900" y1={horizonY} x2="1980" y2={horizonY} stroke="#BDB29F" strokeWidth="1.6" opacity="0.8" />
          <line x1="-900" y1={horizonY + 6} x2="1980" y2={horizonY + 6} stroke="#FFFBF0" strokeWidth="1.2" opacity="0.55" />

          {/* === BPM-SYNCED BAUHAUS KINETIC BACKDROP (themed color blocks, rings & geometric lines) === */}
          <g className="bauhaus-kinetic-backdrop" pointerEvents="none">
            {/* Subtle structural center hairline */}
            <line x1="540" y1="-200" x2="540" y2="456" stroke="#DBD1BD" strokeWidth="1.4" opacity="0.32" />

            {/* Sweeping Kandinsky diagonal rhythm lines (4-beat phrase glide) */}
            <g ref={bgDiagLinesRef} opacity="0.32">
              <line x1="155" y1="26" x2="430" y2="215" stroke={theme.primary} strokeWidth="2.4" opacity="0.65" />
              <line x1="175" y1="16" x2="450" y2="205" stroke="#171717" strokeWidth="1.2" opacity="0.35" />
              <line x1="925" y1="26" x2="650" y2="215" stroke={theme.secondary} strokeWidth="2.4" opacity="0.65" />
              <line x1="905" y1="16" x2="630" y2="205" stroke="#171717" strokeWidth="1.2" opacity="0.35" />
              <circle cx="318" cy="138" r="5" fill={theme.tertiary} stroke="#171717" strokeWidth="1.4" opacity="0.85" />
              <circle cx="762" cy="138" r="5" fill={theme.primary} stroke="#171717" strokeWidth="1.4" opacity="0.85" />
            </g>

            {/* Center kinetic Bauhaus concentric ring & orbital dot (rotates + pulses on beat) */}
            <g ref={bgRingRef} transform="translate(540, 232)">
              <circle
                cx="0"
                cy="0"
                r="168"
                fill="none"
                stroke={theme.primary}
                strokeWidth="3"
                strokeDasharray="124 32 48 28"
                opacity="0.28"
              />
              <circle
                cx="0"
                cy="0"
                r="134"
                fill="none"
                stroke={theme.secondary}
                strokeWidth="2"
                strokeDasharray="88 42 22 36"
                opacity="0.24"
              />
              <circle
                cx="0"
                cy="0"
                r="98"
                fill="none"
                stroke={theme.tertiary}
                strokeWidth="1.6"
                strokeDasharray="44 26"
                opacity="0.28"
              />
              <circle cx="168" cy="0" r="6.5" fill={theme.primary} stroke="#171717" strokeWidth="1.5" opacity="0.58" />
              <rect x="-174" y="-5.5" width="11" height="11" fill={theme.tertiary} stroke="#171717" strokeWidth="1.4" opacity="0.55" />
            </g>

            {/* Left Bauhaus geometric composition (square + circle + crosshair, 2-beat groove) */}
            <g ref={bgLeftBlockRef} transform="translate(248, 116)">
              <rect
                x="-26"
                y="-24"
                width="44"
                height="44"
                fill={theme.primary}
                stroke="#171717"
                strokeWidth="1.6"
                opacity="0.24"
              />
              <circle cx="18" cy="14" r="19" fill={theme.tertiary} opacity="0.3" />
              <line x1="-42" y1="6" x2="48" y2="6" stroke="#171717" strokeWidth="1.4" opacity="0.22" />
              <line x1="-4" y1="-36" x2="-4" y2="38" stroke="#171717" strokeWidth="1.4" opacity="0.22" />
            </g>

            {/* Right Bauhaus geometric composition (triangle + parallel bars + dot, counter-phase) */}
            <g ref={bgRightGeoRef} transform="translate(832, 118)">
              <polygon
                points="0,-28 28,22 -28,22"
                fill={theme.secondary}
                stroke="#171717"
                strokeWidth="1.6"
                opacity="0.24"
              />
              <rect x="-34" y="28" width="68" height="4.5" fill={theme.primary} opacity="0.32" />
              <rect x="-24" y="36" width="48" height="3" fill="#171717" opacity="0.2" />
              <circle cx="24" cy="-16" r="8" fill={theme.tertiary} stroke="#171717" strokeWidth="1.4" opacity="0.46" />
            </g>

            {/* 5 Architectural Horizon Rhythm Bars rising from stage horizon line */}
            {BG_BAR_XS.map((bx, i) => {
              const barColor =
                i % 3 === 0 ? theme.primary : i % 3 === 1 ? theme.tertiary : theme.secondary;
              return (
                <rect
                  key={bx}
                  ref={(el) => {
                    bgBarRefs.current[i] = el;
                  }}
                  x="-11"
                  y="-64"
                  width="22"
                  height="64"
                  fill={barColor}
                  stroke="#171717"
                  strokeWidth="1.2"
                  opacity={i === 2 ? 0.24 : 0.2}
                  transform={`translate(${bx}, ${horizonY}) scale(1, 0.52)`}
                />
              );
            })}

            {/* Widescreen flanking Bauhaus wing accents (desktop visual balance) */}
            <g ref={bgOuterLeftRef} transform="translate(74, 204)">
              <path
                d="M -38,-48 L 16,-48 A 48,48 0 0 1 16,48 L -38,48 Z"
                fill={theme.secondary}
                opacity="0.22"
              />
              <line x1="-22" y1="-64" x2="-22" y2="68" stroke={theme.primary} strokeWidth="2.4" opacity="0.32" />
              <circle cx="16" cy="-48" r="7" fill={theme.tertiary} opacity="0.44" />
            </g>
            <g ref={bgOuterRightRef} transform="translate(1006, 198)">
              <rect
                x="-24"
                y="-52"
                width="48"
                height="96"
                fill={theme.primary}
                opacity="0.2"
              />
              <circle cx="-18" cy="36" r="22" fill={theme.tertiary} opacity="0.26" />
              <line x1="28" y1="-66" x2="28" y2="64" stroke={theme.secondary} strokeWidth="2.4" opacity="0.32" />
            </g>
          </g>

          {/* Bauhaus Primary Corner Emblem on Stage Backdrop (follows active theme palette) */}
          <rect x={emblemX} y={emblemY} width="14" height="14" rx="2" fill={theme.primary} />
          <circle cx={emblemX + 28} cy={emblemY + 7} r="7" fill={theme.secondary} />
          <polygon points={`${emblemX + 48},${emblemY} ${emblemX + 57},${emblemY + 14} ${emblemX + 39},${emblemY + 14}`} fill={theme.tertiary} />

          {/* === PERSPECTIVE-SQUASHED (2/3 HEIGHT) STAGE FLOOR SONG TITLE (upper-left <= 1/3 width, max 3 lines) === */}
          {floorTitle.lines.length > 0 && (
            <g
              className="stage-floor-title"
              transform={`translate(${floorTitleX}, ${floorTitleY}) scale(1, 0.667)`}
              pointerEvents="none"
            >
              <text
                x="0"
                y="0"
                fill="#171717"
                fillOpacity="0.13"
                fontFamily="'Jost', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif"
                fontWeight="800"
                fontSize={floorTitle.fontSize}
                letterSpacing="0.06em"
                dominantBaseline="hanging"
              >
                {floorTitle.lines.map((line, idx) => (
                  <tspan
                    key={idx}
                    x="0"
                    dy={idx === 0 ? 0 : floorTitle.lineHeight}
                  >
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          )}

          {/* === LAYERED VOLUMETRIC OVERHEAD SPOTLIGHT BEAMS (angled toward center stage) === */}
          <g
            ref={(el) => {
              spotlightRefs.current[0] = el;
            }}
            opacity="0.22"
            pointerEvents="none"
          >
            <polygon
              points={`${lampXs[0] - 11},${lampY + 9} ${lampXs[0] + 15},${lampY + 6} ${lampXs[0] + 310},456 ${lampXs[0] - 130},456`}
              fill="url(#beamAccentGrad)"
            />
            <polygon
              points={`${lampXs[0] - 6},${lampY + 9} ${lampXs[0] + 10},${lampY + 7} ${lampXs[0] + 195},456 ${lampXs[0] - 35},456`}
              fill="url(#beamCoreGrad)"
              opacity="0.52"
            />
          </g>
          <g
            ref={(el) => {
              spotlightRefs.current[1] = el;
            }}
            opacity="0.28"
            pointerEvents="none"
          >
            <polygon
              points={`${lampXs[1] - 16},${lampY + 8} ${lampXs[1] + 16},${lampY + 8} ${lampXs[1] + 320},456 ${lampXs[1] - 320},456`}
              fill="url(#beamWarmGrad)"
            />
            <polygon
              points={`${lampXs[1] - 9},${lampY + 8} ${lampXs[1] + 9},${lampY + 8} ${lampXs[1] + 165},456 ${lampXs[1] - 165},456`}
              fill="url(#beamCoreGrad)"
              opacity="0.65"
            />
          </g>
          <g
            ref={(el) => {
              spotlightRefs.current[2] = el;
            }}
            opacity="0.22"
            pointerEvents="none"
          >
            <polygon
              points={`${lampXs[2] - 15},${lampY + 6} ${lampXs[2] + 11},${lampY + 9} ${lampXs[2] + 130},456 ${lampXs[2] - 310},456`}
              fill="url(#beamAccentGrad)"
            />
            <polygon
              points={`${lampXs[2] - 10},${lampY + 7} ${lampXs[2] + 6},${lampY + 9} ${lampXs[2] + 35},456 ${lampXs[2] - 195},456`}
              fill="url(#beamCoreGrad)"
              opacity="0.52"
            />
          </g>

          {/* === ARCHITECTURAL THEATER TRUSS RAIL & 3 SCULPTED BAUHAUS SPOTLIGHTS === */}
          <g className="stage-lighting-rig" pointerEvents="none">
            <rect x="-900" y={lampY - 17} width="2880" height="4.5" fill="#2A2825" opacity="0.72" />
            <line x1="-900" y1={lampY - 13} x2="1980" y2={lampY - 13} stroke="#6E6A63" strokeWidth="0.9" opacity="0.45" />
            {lampXs.map((lx, idx) => {
              const tilt = idx === 0 ? -12 : idx === 2 ? 12 : 0;
              return (
                <g key={lx} transform={`translate(${lx}, ${lampY})`}>
                  {/* Hanging stem & yoke bracket */}
                  <rect x="-3" y="-16" width="6" height="9" fill="#2B2926" stroke="#171717" strokeWidth="1" />
                  <path
                    d="M -13,-8 L -13,-2 Q 0,3 13,-2 L 13,-8"
                    fill="none"
                    stroke="#3C3935"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  {/* Sculpted angled spotlight can + glowing warm lens & halo */}
                  <g transform={`rotate(${tilt})`}>
                    <circle cx="0" cy="10" r="26" fill="url(#lampHaloGrad)" opacity="0.72" />
                    <path
                      d="M -11,-9 L 11,-9 L 17,7 L -17,7 Z"
                      fill="#2B2926"
                      stroke="#171717"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M -8,-7 L -2,-7 L -5,5 L -12,5 Z"
                      fill="#5A554E"
                      opacity="0.48"
                    />
                    {/* Crisp theme accent ring on lamp hood */}
                    <line
                      x1="-15"
                      y1="4.5"
                      x2="15"
                      y2="4.5"
                      stroke={idx === 1 ? '#FFE7A3' : theme.tertiary}
                      strokeWidth="1.8"
                      opacity="0.78"
                    />
                    {/* Glowing spotlight lens */}
                    <ellipse cx="0" cy="7.5" rx="13.5" ry="3.2" fill="#FFFDF4" />
                    <ellipse cx="0" cy="7.5" rx="8.5" ry="1.8" fill="#FFFFFF" />
                  </g>
                </g>
              );
            })}
          </g>

          {/* Dynamic Back-Row Risers (rendered only for multi-row bands) */}
          {stageLayout.risers.map((riser, idx) => (
            <g key={idx}>
              <rect
                x={riser.x}
                y={riser.y}
                width={riser.width}
                height="13"
                rx="6.5"
                fill="#E3D7C0"
                stroke="#171717"
                strokeWidth="1.8"
              />
              <line
                x1={riser.x + 12}
                y1={riser.y + 3.5}
                x2={riser.x + riser.width - 12}
                y2={riser.y + 3.5}
                stroke="#FFFBF0"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>
          ))}

          {/* === SELECTED PERFORMER FLOOR SPOTLIGHT POOL (under feet) === */}
          {selectedSlot && (
            <g className="selection-spotlight-floor" pointerEvents="none">
              {/* Soft subtle stage dim so spotlighted performer stands out cleanly */}
              <rect x="-900" y="-420" width="2880" height="876" fill="#2E2B27" opacity="0.14" />
              {/* Radiant floor pool beneath selected performer */}
              <ellipse
                cx={selectedSlot.x}
                cy={selectedFeetY}
                rx={selectedPoolRx * 1.18}
                ry={selectedPoolRy * 1.25}
                fill="url(#selectSpotlightPool)"
              />
              <ellipse
                cx={selectedSlot.x}
                cy={selectedFeetY}
                rx={selectedPoolRx * 0.86}
                ry={selectedPoolRy * 0.85}
                fill="none"
                stroke={selectedAccent}
                strokeWidth="2"
                opacity="0.55"
              />
            </g>
          )}

          {/* === DYNAMIC MODULAR BAUHAUS CAT & DOG PERFORMERS (1..16) === */}
          {orderedChars.map((char) => {
            const slot = stageLayout.slotsByCharId[char.id];
            if (!slot) return null;
            const charAccent =
              accentMode === 'bauhaus-tri' && char.trackId
                ? tracks.find((t) => t.id === char.trackId)?.color || theme.primary
                : theme.primary;

            return (
              <BauhausCharacterSvg
                key={char.id}
                character={char}
                slot={slot}
                isSelected={char.id === selectedCharacterId}
                accentColor={charAccent}
                onSelect={onSelectCharacter}
                registerRefs={registerRefs}
              />
            );
          })}

          {/* === SELECTED PERFORMER OVERHEAD SPOTLIGHT BEAM (volumetric cone) === */}
          {selectedSlot && (
            <g className="selection-spotlight-beam" pointerEvents="none">
              <polygon
                points={`${selectedSlot.x - 24},${lampY - 4} ${selectedSlot.x + 24},${lampY - 4} ${selectedSlot.x + selectedPoolRx},${selectedFeetY} ${selectedSlot.x - selectedPoolRx},${selectedFeetY}`}
                fill="url(#selectSpotlightCone)"
              />
              {/* Crisp lamp flare at top of spotlight */}
              <ellipse cx={selectedSlot.x} cy={lampY + 2} rx="18" ry="4" fill="#FFFDF2" opacity="0.92" />
            </g>
          )}

          {/* === STAGE FRONT EDGE & FOOTLIGHT LIP === */}
          <rect x="-900" y="454" width="2880" height="7" fill="url(#footlightGlow)" />
          <line x1="-900" y1="454" x2="1980" y2="454" stroke="#171717" strokeWidth="1.8" />

          {/* === DIM LOW-LIGHT AUDIENCE PIT BELOW STAGE === */}
          <rect x="-900" y="461" width="2880" height="580" fill="url(#audiencePitGrad)" />

          {/* Soft footlight spill onto top edge of audience pit */}
          <ellipse cx="540" cy="466" rx="490" ry="20" fill="#FFECC4" opacity="0.11" />

          {/* === 3-LAYER UNALIGNED CROWD IN 6 BPM-SYNCED WAVE CLUSTERS === */}
          <g className="stage-audience">
            {/* Solid dark-gray crowd-body base band so zero empty gap ever peeks at bottom */}
            <rect x="-900" y="556" width="2880" height="480" fill="#4B4844" />
            {AUDIENCE_CLUSTERS.map((cluster, cIdx) => (
              <g
                key={cluster.key}
                ref={(el) => {
                  audienceClusterRefs.current[cIdx] = el;
                }}
              >
                {cluster.members.map(({ m, origIdx }) => renderAudienceMember(m, origIdx))}
              </g>
            ))}
          </g>

          {/* Subtle low-light shadow veil over audience bottom for concert-hall depth */}
          <rect
            x="-900"
            y="468"
            width="2880"
            height="570"
            fill="url(#audienceDimVeil)"
            pointerEvents="none"
          />
        </svg>
      </div>
    );
  }
));

BandStage.displayName = 'BandStage';
