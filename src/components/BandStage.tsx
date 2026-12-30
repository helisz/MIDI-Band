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

export const BandStage = forwardRef<BandStageHandle, BandStageProps>(
  ({ characters, tracks, selectedCharacterId, accentMode, onSelectCharacter }, ref) => {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const domMapRef = useRef<Map<string, CharacterDomRefs>>(new Map());
    const audienceRefs = useRef<Array<SVGGElement | null>>([]);
    const spotlightRefs = useRef<Array<SVGPolygonElement | null>>([]);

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
    const currentViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
    const targetViewBoxRef = useRef<ViewBoxTuple>(targetViewBox);
    targetViewBoxRef.current = targetViewBox;

    const charsRef = useRef(characters);
    const tracksRef = useRef(tracks);
    const accentRef = useRef(accentMode);
    const slotsRef = useRef<Record<string, StageSlotLayout>>(stageLayout.slotsByCharId);

    charsRef.current = characters;
    tracksRef.current = tracks;
    accentRef.current = accentMode;
    slotsRef.current = stageLayout.slotsByCharId;

    const registerRefs = useCallback((id: string, refs: CharacterDomRefs) => {
      domMapRef.current.set(id, refs);
    }, []);

    const getAccentForChar = useCallback((char: CharacterConfig) => {
      const theme = ACCENT_THEMES[accentRef.current];
      if (accentRef.current === 'bauhaus-tri' && char.trackId) {
        const track = tracksRef.current.find((t) => t.id === char.trackId);
        if (track) return track.color;
      }
      return theme.primary;
    }, []);

    useImperativeHandle(ref, () => ({
      updateFrame: (snapshot: PlaybackSnapshot) => {
        // 0. Smooth cinematic camera zoom (zooms in for solo/small combos, pulls back for big bands)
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
            svgRef.current.setAttribute(
              'viewBox',
              `${cur[0].toFixed(1)} ${cur[1].toFixed(1)} ${cur[2].toFixed(1)} ${cur[3].toFixed(1)}`
            );
          } else if (diff > 0) {
            currentViewBoxRef.current = [...tgt] as ViewBoxTuple;
            svgRef.current.setAttribute('viewBox', tgt.join(' '));
          }
        }

        const t = snapshot.currentTime;
        const beats = snapshot.totalBeats;
        const songSecPerBeat = 60 / Math.max(30, snapshot.bpm);
        const bpmScale = Math.max(0.55, Math.min(1.6, snapshot.effectiveBpm / 120));
        const nowPerf = performance.now() * 0.001;
        const beatBounce = snapshot.isPlaying
          ? Math.pow(Math.max(0, Math.cos(snapshot.beatPhase * Math.PI * 2)), 2)
          : 0;

        // 1. Overhead stage spotlight beams pulse warmly on beat
        for (let i = 0; i < spotlightRefs.current.length; i++) {
          const beam = spotlightRefs.current[i];
          if (!beam) continue;
          const baseOp = i === 1 ? 0.24 : 0.16;
          const op = snapshot.isPlaying ? baseOp + beatBounce * 0.11 : baseOp;
          beam.setAttribute('opacity', op.toFixed(3));
        }

        // 2. Unaligned, lively audience bobbing & swaying strictly synced to current BPM & playbackRate
        const crowdEnergy = Math.max(0.7, Math.min(1.25, snapshot.effectiveBpm / 115));
        for (let i = 0; i < AUDIENCE_MEMBERS.length; i++) {
          const g = audienceRefs.current[i];
          if (!g) continue;
          const m = AUDIENCE_MEMBERS[i];
          // Continuous beat-locked bounce (1 bounce per beat, slight per-person phase offset)
          const beatCycle = ((beats + m.phase * 0.45) % 1 + 1) % 1;
          const bobShape = Math.pow(Math.sin(beatCycle * Math.PI), 1.35);
          const bob = snapshot.isPlaying
            ? bobShape * -m.bounceAmp * crowdEnergy
            : Math.sin(nowPerf * (1.2 + m.phase) * bpmScale + i * 1.7) * -1.4;
          // 1 full left-right sway every 2 beats (strictly locked to BPM)
          const sway = snapshot.isPlaying
            ? Math.sin((beats + m.phase * 1.6) * Math.PI) * m.swayAmp * (0.85 + 0.15 * crowdEnergy)
            : Math.sin(nowPerf * 0.85 * bpmScale + i) * 1.1;
          const rot = m.tilt + sway;
          g.setAttribute(
            'transform',
            `translate(${m.x}, ${(m.baseY + bob).toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${m.scale})`
          );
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
          const charBounce = snapshot.isPlaying
            ? Math.pow(Math.max(0, Math.cos(charBeat * Math.PI * 2)), 2)
            : 0;
          const idleY = snapshot.isPlaying
            ? -charBounce * (2.2 + groovePhase * 2.4)
            : Math.sin(nowPerf * 1.4 * bpmScale + groovePhase * 6.28) * -1.0;
          const idleSway = snapshot.isPlaying
            ? Math.sin(beats * Math.PI + groovePhase * 6.28) * (1.8 + groovePhase * 1.6)
            : Math.sin(nowPerf * 0.95 * bpmScale + groovePhase * 6.28) * 0.9;

          // Tail wags once per beat idle, twice per beat (eighth-note) while playing
          const tailFreq = active ? 2.0 : 1.0;
          const tailWag = snapshot.isPlaying
            ? Math.sin(beats * Math.PI * 2 * tailFreq + char.slotIndex) * (active ? 16 : 7)
            : Math.sin(nowPerf * 1.9 * bpmScale + char.slotIndex) * 2.8;
          if (dom.tailG) {
            dom.tailG.setAttribute(
              'transform',
              `translate(-25, 22) rotate(${tailWag.toFixed(1)})`
            );
          }

          // Floating borderless theme-colored note text (duration scales cleanly with BPM!)
          if (dom.noteBadgeG && dom.noteBadgeText && char.instrumentType !== 'drums') {
            const since = t - (state?.lastTriggerTime ?? -10);
            if (state?.latestNoteName && since >= 0 && since < noteFloatDur) {
              const progress = since / noteFloatDur;
              const fade = progress < 0.24 ? 1 : Math.max(0, 1 - (progress - 0.24) / 0.76);
              const floatY = -86 - progress * 20;
              dom.noteBadgeG.setAttribute('opacity', fade.toFixed(2));
              dom.noteBadgeG.setAttribute('transform', `translate(0, ${floatY.toFixed(1)})`);
              dom.noteBadgeText.setAttribute('fill', accent);
              if (dom.noteBadgeText.textContent !== state.latestNoteName) {
                dom.noteBadgeText.textContent = state.latestNoteName;
              }
            } else {
              dom.noteBadgeG.setAttribute('opacity', '0');
            }
          }

          // Instrument-specific kinetic transforms (combining baseTilt + organic sway)
          if (char.instrumentType === 'brass') {
            const lean = baseTilt + (active ? -7.5 * intensity : idleSway);
            const lift = active ? -4.5 * intensity : idleY;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${lift.toFixed(1)}) rotate(${lean.toFixed(1)})`
            );
            const bellScale = active ? 1 + 0.1 * intensity : 1;
            dom.instrumentBodyG?.setAttribute(
              'transform',
              `translate(22, -28) rotate(-14) scale(${bellScale.toFixed(3)})`
            );
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#E8E1D1');
            dom.soundWavesG?.setAttribute('opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'keys' || char.instrumentType === 'epiano' || char.instrumentType === 'vibraphone') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const headNod = active ? 4 * intensity : idleY;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY * 0.7).toFixed(1)}) rotate(${(baseTilt * 0.5 + idleSway * 0.55).toFixed(1)})`
            );
            dom.headG?.setAttribute(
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
              dom.leftPawG.setAttribute('transform', `translate(${lx.toFixed(1)}, ${(baseY + lTap).toFixed(1)})`);
              dom.rightPawG.setAttribute('transform', `translate(${rx.toFixed(1)}, ${(baseY + rTap).toFixed(1)})`);
            }

            if (dom.keyHighlight) {
              dom.keyHighlight.setAttribute('x', (targetX - 7).toFixed(1));
              dom.keyHighlight.setAttribute('fill', accent);
              dom.keyHighlight.setAttribute('opacity', active ? '0.92' : '0');
            }
          } else if (char.instrumentType === 'synth') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const headBounce = active ? 5.5 * intensity : idleY;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${(baseTilt * 0.6 + idleSway * 0.9).toFixed(1)})`
            );
            dom.headG?.setAttribute(
              'transform',
              `translate(0, ${(-34 + headBounce * 0.55).toFixed(1)}) rotate(${((pitchNorm - 0.5) * 14).toFixed(1)})`
            );
            // Snap launchpad column (-30, -14, 2, 18)
            const padCols = [-30, -14, 2, 18];
            const colIdx = Math.min(3, Math.floor(pitchNorm * 4));
            const padX = padCols[colIdx];
            const altHand = (state?.triggerCount ?? 0) % 2 === 0;
            const tapY = active ? 4.5 * intensity : 0;
            if (dom.leftPawG && dom.rightPawG) {
              dom.leftPawG.setAttribute('transform', `translate(${Math.min(padX + 4, -8).toFixed(1)}, ${(altHand ? tapY : 0).toFixed(1)})`);
              dom.rightPawG.setAttribute('transform', `translate(${Math.max(padX + 8, 8).toFixed(1)}, ${(!altHand ? tapY : 0).toFixed(1)})`);
            }
            if (dom.keyHighlight) {
              dom.keyHighlight.setAttribute('x', String(padX));
              dom.keyHighlight.setAttribute('fill', accent);
              dom.keyHighlight.setAttribute('opacity', active ? '0.94' : '0');
            }
          } else if (char.instrumentType === 'harp') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const stringX = -14 + pitchNorm * 30;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY * 0.7).toFixed(1)}) rotate(${(baseTilt + idleSway * 0.8 + (active ? 2.5 : 0)).toFixed(1)})`
            );
            if (dom.leftPawG && dom.rightPawG) {
              // Flowing arpeggio glissando locked to 1.5 cycles per beat
              const gliss = active ? Math.sin(beats * Math.PI * 3 + groovePhase * 3) * 5.5 : 0;
              dom.leftPawG.setAttribute('transform', `translate(${(stringX - 6).toFixed(1)}, ${(2 + gliss).toFixed(1)})`);
              dom.rightPawG.setAttribute('transform', `translate(${(stringX + 6).toFixed(1)}, ${(12 - gliss).toFixed(1)})`);
            }
            if (dom.keyHighlight) {
              dom.keyHighlight.setAttribute('x', (stringX - 2).toFixed(1));
              dom.keyHighlight.setAttribute('fill', accent);
              dom.keyHighlight.setAttribute('opacity', active ? '0.88' : '0');
            }
          } else if (char.instrumentType === 'violin') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            // Bowing locked strictly to musical BPM: lyrical half-note strokes on low/mid, brisk quarter-note strokes on high notes
            const bowCyclesPerBeat = 0.5 + pitchNorm * 0.75;
            const bowStroke = active
              ? Math.sin(beats * Math.PI * 2 * bowCyclesPerBeat + groovePhase * 6) * 16 * (0.55 + 0.45 * intensity)
              : 0;
            const lean = baseTilt + (active ? -3.5 * intensity + Math.sin(beats * Math.PI) * 2.2 : idleSway * 0.7);
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${lean.toFixed(1)})`
            );
            dom.headG?.setAttribute(
              'transform',
              `translate(0, -34) rotate(${(active ? -8 - intensity * 4 : -3).toFixed(1)})`
            );
            const bx = -6 + bowStroke * Math.cos(0.84);
            const by = -6 + bowStroke * Math.sin(0.84);
            dom.bowG?.setAttribute(
              'transform',
              `translate(${bx.toFixed(1)}, ${by.toFixed(1)}) rotate(${(48 + bowStroke * 0.25).toFixed(1)})`
            );
            dom.leftPawG?.setAttribute('transform', `translate(${(-34 + pitchNorm * 16).toFixed(1)}, 3)`);
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#C96F36');
          } else if (char.instrumentType === 'cello') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            // Broad cello bowing locked to musical BPM (0.35..0.8 cycles per beat)
            const celloCyclesPerBeat = 0.35 + pitchNorm * 0.45;
            const bowStroke = active
              ? Math.sin(beats * Math.PI * 2 * celloCyclesPerBeat + groovePhase * 6) * 22 * (0.55 + 0.45 * intensity)
              : 0;
            const breathe = active ? -3 * intensity : idleY;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${breathe.toFixed(1)}) rotate(${(baseTilt + (active ? 3 * intensity : idleSway * 0.6)).toFixed(1)})`
            );
            dom.headG?.setAttribute(
              'transform',
              `translate(0, -34) rotate(${(active ? 7 * intensity : 2).toFixed(1)})`
            );
            const pulse = active ? 1 + 0.035 * intensity : 1;
            dom.instrumentBodyG?.setAttribute('transform', `scale(${pulse.toFixed(3)})`);
            dom.bowG?.setAttribute(
              'transform',
              `translate(${(8 + bowStroke).toFixed(1)}, ${(17 + bowStroke * -0.14).toFixed(1)}) rotate(${(-8 + bowStroke * 0.15).toFixed(1)})`
            );
            dom.leftPawG?.setAttribute('transform', `translate(-8, ${(-34 + pitchNorm * 26).toFixed(1)})`);
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#C46630');
          } else if (char.instrumentType === 'guitar') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const pulse = active ? 1 + 0.055 * intensity : 1;
            const grooveRot = baseTilt + (active ? -4.5 * intensity + Math.sin(beats * Math.PI) * 2.4 : idleSway);
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY - (active ? 3 * intensity : 0)).toFixed(1)}) rotate(${grooveRot.toFixed(1)})`
            );
            dom.instrumentBodyG?.setAttribute(
              'transform',
              `translate(6, 13) scale(${pulse.toFixed(3)})`
            );
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#D97A42');
            const neckDist = 14 + pitchNorm * 36;
            dom.leftPawG?.setAttribute(
              'transform',
              `translate(${(neckDist * Math.cos(-0.38)).toFixed(1)}, ${(neckDist * Math.sin(-0.38)).toFixed(1)})`
            );
            // Rhythmic eighth-note guitar strumming locked to BPM
            const strumArc = active ? Math.sin(beats * Math.PI * 4 + (state?.triggerCount ?? 0) * 1.1) * 7 * intensity : 0;
            dom.rightPawG?.setAttribute('transform', `translate(${(-8 + strumArc * 0.35).toFixed(1)}, ${(12 + strumArc).toFixed(1)})`);
          } else if (char.instrumentType === 'vocal') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const singLift = active ? -4.5 * intensity : idleY;
            const headTilt = active ? -5 - pitchNorm * 7 : idleSway * 0.7;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${singLift.toFixed(1)}) rotate(${(baseTilt + (active ? -2.5 * intensity : idleSway * 0.8)).toFixed(1)})`
            );
            dom.headG?.setAttribute('transform', `translate(0, -34) rotate(${headTilt.toFixed(1)})`);
            if (dom.vocalMouth) {
              const openRy = active ? 2.6 + intensity * 3.8 : 0.2;
              dom.vocalMouth.setAttribute('ry', openRy.toFixed(2));
              dom.vocalMouth.setAttribute('opacity', active ? '0.95' : '0');
            }
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#EAE4D7');
            dom.soundWavesG?.setAttribute('opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'sax') {
            const lean = baseTilt + (active ? -9.5 * intensity : idleSway);
            const lift = active ? -4.5 * intensity : idleY;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${lift.toFixed(1)}) rotate(${lean.toFixed(1)})`
            );
            const bellScale = active ? 1 + 0.08 * intensity : 1;
            dom.instrumentBodyG?.setAttribute(
              'transform',
              `translate(8, -20) scale(${bellScale.toFixed(3)})`
            );
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#E5B031');
            dom.soundWavesG?.setAttribute('opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'woodwind') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const sway = baseTilt + (active ? Math.sin(beats * Math.PI) * 4.5 * intensity : idleSway);
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${(idleY - (active ? 2.5 * intensity : 0)).toFixed(1)}) rotate(${sway.toFixed(1)})`
            );
            const flutter = active ? Math.sin(beats * Math.PI * 8) * 2.2 : 0;
            dom.leftPawG?.setAttribute('transform', `translate(18, ${(4 + flutter).toFixed(1)})`);
            dom.rightPawG?.setAttribute('transform', `translate(44, ${(4 - flutter + (pitchNorm - 0.5) * 2).toFixed(1)})`);
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#E8EDF2');
            dom.soundWavesG?.setAttribute('opacity', active ? (0.4 + intensity * 0.6).toFixed(2) : '0');
          } else if (char.instrumentType === 'percussion') {
            const bounce = active ? -5.5 * intensity : idleY;
            // Eighth-note tambourine & maraca shake strictly synced to BPM
            const shakeL = active ? Math.sin(beats * Math.PI * 4) * 24 * intensity : 0;
            const shakeR = active ? Math.cos(beats * Math.PI * 4) * 22 * intensity : 0;
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${bounce.toFixed(1)}) rotate(${(baseTilt + idleSway * 1.1).toFixed(1)})`
            );
            dom.leftPawG?.setAttribute('transform', `translate(-32, -4) rotate(${shakeL.toFixed(1)})`);
            dom.rightPawG?.setAttribute('transform', `translate(34, -6) rotate(${shakeR.toFixed(1)})`);
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#E8DFCE');
            dom.soundWavesG?.setAttribute('opacity', active ? (0.45 + intensity * 0.55).toFixed(2) : '0');
          } else if (char.instrumentType === 'bass') {
            const pitchNorm = state?.normalizedPitch ?? 0.5;
            const pulse = active ? 1 + 0.055 * intensity : 1;
            const grooveRot = baseTilt + (active ? -3.5 * intensity : idleSway * 1.1);
            dom.torsoG?.setAttribute(
              'transform',
              `translate(0, ${idleY.toFixed(1)}) rotate(${grooveRot.toFixed(1)})`
            );
            dom.instrumentBodyG?.setAttribute(
              'transform',
              `translate(8, 12) scale(${pulse.toFixed(3)})`
            );
            dom.instrumentAccent?.setAttribute('fill', active ? accent : '#DDD6C7');
            const neckDist = 18 + pitchNorm * 40;
            const fx = neckDist * Math.cos(-0.49);
            const fy = neckDist * Math.sin(-0.49);
            dom.leftPawG?.setAttribute('transform', `translate(${fx.toFixed(1)}, ${fy.toFixed(1)})`);
            const pluckY = active ? 14 + Math.sin(beats * Math.PI * 4) * 3.5 : 14;
            dom.rightPawG?.setAttribute('transform', `translate(-14, ${pluckY.toFixed(1)})`);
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
            dom.torsoG?.setAttribute('transform', `translate(0, ${bounce.toFixed(1)}) rotate(${rock.toFixed(1)})`);

            const kickScale = 1 + kkPulse * 0.1;
            dom.kickDrumG?.setAttribute('transform', `translate(0, 32) scale(${kickScale.toFixed(3)})`);
            if (dom.kickFace && dom.kickPawG) {
              dom.kickFace.setAttribute('fill', kkPulse > 0.15 ? accent : '#FAF6EE');
              dom.kickPawG.setAttribute('fill', kkPulse > 0.15 ? '#FAF6EE' : accent);
            }

            dom.snareG?.setAttribute('transform', `translate(-62, ${(20 + snPulse * 3.5).toFixed(1)})`);
            dom.snareFace?.setAttribute('fill', snPulse > 0.15 ? accent : '#FAF6EE');

            dom.tomG?.setAttribute('transform', `translate(-22, ${(-4 + tmPulse * 3.5).toFixed(1)})`);
            dom.tomFace?.setAttribute('fill', tmPulse > 0.15 ? accent : '#DDD6C7');

            dom.hhG?.setAttribute('transform', `translate(-78, -14) rotate(${(hhPulse * -10).toFixed(1)})`);
            dom.cyG?.setAttribute('transform', `translate(80, -24) rotate(${(Math.sin(beats * Math.PI * 8) * cyPulse * 14).toFixed(1)})`);

            const leftAngle = -(snPulse * 28 + hhPulse * 22 + tmPulse * 18);
            const rightAngle = cyPulse * 30 + tmPulse * 20 + kkPulse * 10;
            dom.leftStickG?.setAttribute('transform', `translate(-26, -12) rotate(${leftAngle.toFixed(1)})`);
            dom.rightStickG?.setAttribute('transform', `translate(26, -12) rotate(${rightAngle.toFixed(1)})`);

            if (dom.bubbleG && dom.bubbleText) {
              const sinceKick = t - dtMap.KK;
              if (sinceKick >= 0 && sinceKick < bubbleDur) {
                const progress = sinceKick / bubbleDur;
                const op = Math.max(0, 1 - progress);
                const lift = -78 - progress * 14;
                dom.bubbleG.setAttribute('opacity', op.toFixed(2));
                dom.bubbleG.setAttribute('transform', `translate(56, ${lift.toFixed(1)})`);
                const words = char.species === 'cat' ? CAT_SOUNDS : DOG_SOUNDS;
                const word = words[Math.floor(Math.abs(dtMap.KK * 10)) % words.length];
                if (dom.bubbleText.textContent !== word) {
                  dom.bubbleText.textContent = word;
                }
              } else {
                dom.bubbleG.setAttribute('opacity', '0');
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
          ref={(el) => {
            audienceRefs.current[i] = el;
          }}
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

    return (
      <div ref={wrapRef} className="stage-svg-wrap">
        <svg
          ref={svgRef}
          viewBox={targetViewBox.join(' ')}
          preserveAspectRatio="xMidYMax meet"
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

            {/* Overhead volumetric spotlight cones */}
            <linearGradient id="beamWarmGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFDF2" stopOpacity="0.72" />
              <stop offset="65%" stopColor="#FFF4D8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFF4D8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="beamAccentGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.tertiary} stopOpacity="0.34" />
              <stop offset="65%" stopColor={theme.primary} stopOpacity="0.1" />
              <stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
            </linearGradient>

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

          {/* Crisp Bauhaus backdrop graphics inside the lit zone */}
          <circle cx="540" cy="260" r="172" fill="none" stroke="#DFD5C2" strokeWidth="2" opacity="0.65" />
          <line x1="540" y1="-200" x2="540" y2="456" stroke="#DBD1BD" strokeWidth="1.4" opacity="0.32" />

          {/* Bauhaus Primary Corner Emblem on Stage Backdrop */}
          <rect x={emblemX} y={emblemY} width="14" height="14" rx="2" fill="#E04328" />
          <circle cx={emblemX + 28} cy={emblemY + 7} r="7" fill="#1B4FA0" />
          <polygon points={`${emblemX + 48},${emblemY} ${emblemX + 57},${emblemY + 14} ${emblemX + 39},${emblemY + 14}`} fill="#DFA31A" />

          {/* Stage Overhead Truss Lamps (snug above performers with reduced top gap) */}
          {lampXs.map((lx) => (
            <g key={lx} transform={`translate(${lx}, ${lampY})`}>
              <rect x="-24" y="-8" width="48" height="12" rx="4" fill="#46433F" stroke="#6E6A64" strokeWidth="1.4" />
              <ellipse cx="0" cy="5" rx="14" ry="2.8" fill="#FFF9E6" />
            </g>
          ))}

          {/* Volumetric Overhead Spotlight Beams */}
          <polygon
            ref={(el) => {
              spotlightRefs.current[0] = el;
            }}
            points={`${lampXs[0] - 16},${lampY + 6} ${lampXs[0] + 16},${lampY + 6} ${lampXs[0] + 220},456 ${lampXs[0] - 200},456`}
            fill="url(#beamAccentGrad)"
            opacity="0.14"
          />
          <polygon
            ref={(el) => {
              spotlightRefs.current[1] = el;
            }}
            points={`${lampXs[1] - 24},${lampY + 6} ${lampXs[1] + 24},${lampY + 6} ${lampXs[1] + 300},456 ${lampXs[1] - 300},456`}
            fill="url(#beamWarmGrad)"
            opacity="0.22"
          />
          <polygon
            ref={(el) => {
              spotlightRefs.current[2] = el;
            }}
            points={`${lampXs[2] - 16},${lampY + 6} ${lampXs[2] + 16},${lampY + 6} ${lampXs[2] + 200},456 ${lampXs[2] - 220},456`}
            fill="url(#beamAccentGrad)"
            opacity="0.14"
          />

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

          {/* === 2-LAYER UNALIGNED, LIVELY CROWD WITH FULL BODIES IN LOW LIGHT === */}
          <g className="stage-audience">
            {/* Solid dark-gray crowd-body base band so zero empty gap ever peeks at bottom */}
            <rect x="-900" y="556" width="2880" height="480" fill="#4B4844" />
            {AUDIENCE_MEMBERS.map((m, i) => renderAudienceMember(m, i))}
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
);

BandStage.displayName = 'BandStage';
