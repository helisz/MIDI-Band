import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  CharacterConfig,
  DrumLane,
  MidiNoteEvent,
  ParsedSong,
  PlaybackSnapshot,
  RollViewMode,
  ThemeAccentMode,
  TrackConfig,
} from '../types/music';
import { ACCENT_THEMES, COAT_STYLES } from '../config/defaults';
import { midiToPitchClass } from '../engine/midiParser';

interface GeometricSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  shape: 0 | 1; // 0 = square, 1 = diamond/circle (fast, zero save/restore)
  color: string;
  life: number;
  maxLife: number;
}

export interface PianoRollHandle {
  drawFrame: (snapshot: PlaybackSnapshot, dt: number) => void;
  clearParticles: () => void;
}

interface PianoRollCanvasProps {
  song: ParsedSong | null;
  tracks: TrackConfig[];
  characters: CharacterConfig[];
  selectedCharacterId: string | null;
  viewMode: RollViewMode;
  accentMode: ThemeAccentMode;
  autoFitRange: boolean;
  zoom: number;
  titleHint?: string;
  instrumentLabels?: Record<string, string>;
  onSelectCharacter?: (id: string | null) => void;
  onSeek: (seconds: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
}

const DRUM_LANES: DrumLane[] = ['KK', 'SN', 'TM', 'HH', 'CY'];
const DRUM_LANE_INDEX: Record<DrumLane, number> = { KK: 0, SN: 1, TM: 2, HH: 3, CY: 4 };
const BASE_PIXELS_PER_SECOND = 155;
const PLAYHEAD_RATIO = 0.28;
const ROLL_GUTTER_WIDTH = 74;
const OCTAVE_LABEL_X = 24;
const ACTIVE_TEXT_RIGHT_X = 55;
const POINTER_START_X = 59;
const TOP_HEADER_HEIGHT = 20;
const DRUM_AREA_HEIGHT_FULL = 86;
const DRUM_AREA_HEIGHT_DENSE = 60;
const MIN_DENSE_ROW_HEIGHT = 3.5;
const MIN_LANE_HEIGHT = 34;
const MAX_SPARKS = 56;

function findFirstIndexByTime<T extends { time: number }>(arr: T[], targetTime: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].time < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function drawMiniAnimalBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  species: 'cat' | 'dog',
  coatColor: string,
  accentColor: string,
  active: boolean
) {
  const r = 7.2;
  ctx.fillStyle = coatColor;
  ctx.strokeStyle = active ? accentColor : '#171717';
  ctx.lineWidth = active ? 1.8 : 1.3;

  // Ears
  if (species === 'cat') {
    ctx.beginPath();
    ctx.moveTo(cx - 6.2, cy - 2.5);
    ctx.lineTo(cx - 5.2, cy - 9.2);
    ctx.lineTo(cx - 1.2, cy - 5.4);
    ctx.moveTo(cx + 6.2, cy - 2.5);
    ctx.lineTo(cx + 5.2, cy - 9.2);
    ctx.lineTo(cx + 1.2, cy - 5.4);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.roundRect(cx - 8.6, cy - 5.2, 3.6, 8.2, 1.8);
    ctx.roundRect(cx + 5.0, cy - 5.2, 3.6, 8.2, 1.8);
    ctx.fill();
    ctx.stroke();
  }

  // Head circle
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Minimalist Bauhaus eyes
  ctx.fillStyle = '#171717';
  ctx.fillRect(cx - 3.2, cy - 1.4, 1.8, 1.8);
  ctx.fillRect(cx + 1.4, cy - 1.4, 1.8, 1.8);
}

export const PianoRollCanvas = React.memo(
  forwardRef<PianoRollHandle, PianoRollCanvasProps>(
    (
      {
        song,
        tracks,
        characters,
        selectedCharacterId,
        viewMode,
        accentMode,
        autoFitRange,
        zoom,
        titleHint,
        instrumentLabels,
        onSelectCharacter,
        onSeek,
        onScrubStart,
        onScrubEnd,
      },
      ref
    ) => {
      const containerRef = useRef<HTMLDivElement | null>(null);
      const canvasRef = useRef<HTMLCanvasElement | null>(null);

      const zoomRef = useRef<number>(zoom);
      zoomRef.current = zoom;

      const songRef = useRef(song);
      const tracksRef = useRef(tracks);
      const charsRef = useRef(characters);
      const selectedCharRef = useRef(selectedCharacterId);
      const viewModeRef = useRef(viewMode);
      const accentRef = useRef(accentMode);
      const autoFitRef = useRef(autoFitRange);
      const instrumentLabelsRef = useRef(instrumentLabels);

      songRef.current = song;
      tracksRef.current = tracks;
      charsRef.current = characters;
      selectedCharRef.current = selectedCharacterId;
      viewModeRef.current = viewMode;
      accentRef.current = accentMode;
      autoFitRef.current = autoFitRange;
      instrumentLabelsRef.current = instrumentLabels;

      const trackLookup = useMemo(() => {
        const map = new Map<string, TrackConfig>();
        let anySolo = false;
        for (const tr of tracks) {
          map.set(tr.id, tr);
          if (tr.solo) anySolo = true;
        }
        return { map, anySolo };
      }, [tracks]);
      const trackLookupRef = useRef(trackLookup);
      trackLookupRef.current = trackLookup;

      // Pre-index notes by trackId once per song for blazing-fast O(log N) per-lane rendering
      const songIndex = useMemo(() => {
        const byTrack = new Map<string, MidiNoteEvent[]>();
        const maxDurByTrack = new Map<string, number>();
        let globalMaxDur = 1.2;
        if (song) {
          for (let i = 0; i < song.notes.length; i++) {
            const n = song.notes[i];
            let arr = byTrack.get(n.trackId);
            if (!arr) {
              arr = [];
              byTrack.set(n.trackId, arr);
            }
            arr.push(n);
            const d = n.duration;
            if (d > globalMaxDur) globalMaxDur = Math.min(6.0, d);
            const prevD = maxDurByTrack.get(n.trackId) ?? 0.6;
            if (d > prevD) maxDurByTrack.set(n.trackId, Math.min(6.0, d));
          }
        }
        return { byTrack, maxDurByTrack, globalMaxDur };
      }, [song]);
      const songIndexRef = useRef(songIndex);
      songIndexRef.current = songIndex;

      // Pre-sorted performer list for Lanes view (matching stage slot order)
      const orderedChars = useMemo(
        () => [...characters].sort((a, b) => a.slotIndex - b.slotIndex),
        [characters]
      );
      const orderedCharsRef = useRef(orderedChars);
      orderedCharsRef.current = orderedChars;

      // Reusable flat coordinate batch buffers to eliminate per-frame allocations & fillStyle thrashing
      const batchMutedRef = useRef<number[]>([]);
      const batchPastRef = useRef<number[]>([]);
      const batchFutureRef = useRef<number[]>([]);
      const batchActiveRef = useRef<Array<{ x: number; y: number; w: number; h: number; color: string }>>([]);

      const sparksRef = useRef<GeometricSpark[]>([]);
      const triggeredIdsRef = useRef<Set<number>>(new Set());
      const lastTimeRef = useRef<number>(-1);
      const dirtyRef = useRef<boolean>(true);
      const isDraggingRef = useRef<boolean>(false);
      const dragAxisRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
      const dragStartXRef = useRef<number>(0);
      const dragStartYRef = useRef<number>(0);
      const dragStartSongTimeRef = useRef<number>(0);
      const dragStartScrollYRef = useRef<number>(0);
      const scrollYRef = useRef<number>(0);
      const maxScrollYRef = useRef<number>(0);
      const laneHeightRef = useRef<number>(48);
      const gutterWidthRef = useRef<number>(112);
      const needsAutoScrollRef = useRef<boolean>(true);
      const lastScrollActiveRef = useRef<number>(0);
      const canvasDprRef = useRef<number>(1);

      useEffect(() => {
        dirtyRef.current = true;
      }, [song, tracks, characters, selectedCharacterId, viewMode, accentMode, autoFitRange, zoom]);

      // Reset vertical scroll when switching view mode
      useEffect(() => {
        scrollYRef.current = 0;
        needsAutoScrollRef.current = true;
        dirtyRef.current = true;
      }, [viewMode]);

      // Precompute bar marker times whenever song changes
      const barLinesRef = useRef<Array<{ time: number; bar: number }>>([]);
      useEffect(() => {
        if (!song) {
          barLinesRef.current = [];
          return;
        }
        const lines: Array<{ time: number; bar: number }> = [];
        const bpm = song.initialBpm || 120;
        const [num, den] = song.initialTimeSig;
        const secPerBeat = (60 / bpm) * (4 / den);
        const secPerBar = secPerBeat * num;
        if (secPerBar > 0.05) {
          let bar = 1;
          for (let t = 0; t <= song.duration + secPerBar * 2; t += secPerBar) {
            lines.push({ time: t, bar });
            bar++;
          }
        }
        barLinesRef.current = lines;
        triggeredIdsRef.current.clear();
        sparksRef.current = [];
        scrollYRef.current = 0;
        needsAutoScrollRef.current = true;
      }, [song]);

      // Mouse wheel / trackpad vertical scrolling when content exceeds viewport height
      useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const onWheel = (e: WheelEvent) => {
          if (maxScrollYRef.current <= 0.5) return;
          if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
            e.preventDefault();
            scrollYRef.current = Math.max(
              0,
              Math.min(maxScrollYRef.current, scrollYRef.current + e.deltaY)
            );
            lastScrollActiveRef.current = performance.now();
            dirtyRef.current = true;
          }
        };
        container.addEventListener('wheel', onWheel, { passive: false });
        return () => container.removeEventListener('wheel', onWheel);
      }, []);

      // Resize observer with Retina DPR capping for buttery-smooth 60fps on big/dense canvases
      useEffect(() => {
        const container = containerRef.current;
        const canvas = canvasRef.current;
        if (!container || !canvas) return;

        const resize = () => {
          const rect = container.getBoundingClientRect();
          const area = rect.width * rect.height;
          const rawDpr = window.devicePixelRatio || 1;
          // Cap DPR at 1.5 on large Retina viewports (saves ~44% fill bandwidth while staying crisp)
          const dpr = area > 260000 ? Math.min(rawDpr, 1.5) : Math.min(rawDpr, 2);
          canvasDprRef.current = dpr;
          canvas.width = Math.max(1, Math.floor(rect.width * dpr));
          canvas.height = Math.max(1, Math.floor(rect.height * dpr));
          canvas.style.width = `${rect.width}px`;
          canvas.style.height = `${rect.height}px`;
          dirtyRef.current = true;
        };

        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(container);
        return () => observer.disconnect();
      }, []);

      useImperativeHandle(ref, () => ({
        clearParticles: () => {
          sparksRef.current = [];
          triggeredIdsRef.current.clear();
          dirtyRef.current = true;
        },
        drawFrame: (snapshot: PlaybackSnapshot, dt: number) => {
          const canvas = canvasRef.current;
          if (!canvas) return;

          // Zero-cost paused idle: skip full Canvas redraw when paused & nothing changed
          const timeDelta = Math.abs(snapshot.currentTime - lastTimeRef.current);
          const scrollHighlightActive =
            dragAxisRef.current === 'vertical' ||
            performance.now() - lastScrollActiveRef.current < 520;
          if (
            !snapshot.isPlaying &&
            !dirtyRef.current &&
            timeDelta < 0.0005 &&
            sparksRef.current.length === 0 &&
            !scrollHighlightActive
          ) {
            return;
          }
          dirtyRef.current = false;

          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          const dpr = canvasDprRef.current || 1;
          const width = canvas.width / dpr;
          const height = canvas.height / dpr;

          ctx.save();
          ctx.scale(dpr, dpr);

          const currentSong = songRef.current;
          const theme = ACCENT_THEMES[accentRef.current];
          const { map: trackMap, anySolo } = trackLookupRef.current;
          const isAudible = (t: TrackConfig | undefined) => {
            if (!t) return false;
            if (anySolo) return t.solo && !t.muted;
            return !t.muted;
          };

          // Keep triggeredIds bounded across long 20-minute songs
          if (timeDelta > 0.35 || triggeredIdsRef.current.size > 400) {
            triggeredIdsRef.current.clear();
            if (timeDelta > 0.35) sparksRef.current = [];
          }
          lastTimeRef.current = snapshot.currentTime;

          // Background
          ctx.fillStyle = '#F7F3EA';
          ctx.fillRect(0, 0, width, height);

          const mode = viewModeRef.current;
          const gutterW =
            mode === 'lanes' ? (width < 520 ? 92 : 118) : ROLL_GUTTER_WIDTH;
          gutterWidthRef.current = gutterW;

          const rollX = gutterW;
          const rollW = Math.max(1, width - gutterW);
          const playheadX = rollX + rollW * PLAYHEAD_RATIO;

          const pixelsPerSecond = BASE_PIXELS_PER_SECOND * Math.max(0.05, zoomRef.current);
          const timeLeft = snapshot.currentTime - (playheadX - rollX) / pixelsPerSecond;
          const timeRight = snapshot.currentTime + (width - playheadX) / pixelsPerSecond;

          // Binary search barLines ONCE for both gridlines and header ruler
          const barLines = barLinesRef.current;
          const firstBarIdx = findFirstIndexByTime(barLines, timeLeft - 0.5);
          const approxBarSec = barLines.length > 1 ? barLines[1].time - barLines[0].time : 2;
          const approxBarPx = approxBarSec * pixelsPerSecond;
          const barLabelStep =
            approxBarPx < 10 ? 8 : approxBarPx < 18 ? 4 : approxBarPx < 30 ? 2 : 1;

          const drawVerticalBarGrid = () => {
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.13)';
            ctx.beginPath();
            const minorXs: number[] = [];
            for (let b = firstBarIdx; b < barLines.length; b++) {
              const bl = barLines[b];
              if (bl.time > timeRight + 0.5) break;
              const x = playheadX + (bl.time - snapshot.currentTime) * pixelsPerSecond;
              if ((bl.bar - 1) % barLabelStep === 0) {
                ctx.moveTo(x, TOP_HEADER_HEIGHT);
                ctx.lineTo(x, height);
              } else {
                minorXs.push(x);
              }
            }
            ctx.stroke();

            if (minorXs.length > 0) {
              ctx.strokeStyle = 'rgba(23, 23, 23, 0.045)';
              ctx.beginPath();
              for (let i = 0; i < minorXs.length; i++) {
                const x = minorXs[i];
                ctx.moveTo(x, TOP_HEADER_HEIGHT);
                ctx.lineTo(x, height);
              }
              ctx.stroke();
            }
          };

          const flushBatchRects = (buf: number[], fillStyle: string) => {
            if (buf.length === 0) return;
            ctx.fillStyle = fillStyle;
            for (let i = 0; i < buf.length; i += 4) {
              ctx.fillRect(buf[i], buf[i + 1], buf[i + 2], buf[i + 3]);
            }
            buf.length = 0;
          };

          let contentTotalH = height;
          let maxScrollY = 0;
          let scrollY = 0;

          if (mode === 'lanes') {
            // =================================================================
            // MODE A (DEFAULT): PERFORMER LANES VIEW (1 horizontal lane / actor)
            // =================================================================
            const chars = orderedCharsRef.current;
            const laneCount = Math.max(1, chars.length);
            const bodyViewH = Math.max(40, height - TOP_HEADER_HEIGHT);
            const fittedLaneH = bodyViewH / laneCount;
            const laneH = Math.max(MIN_LANE_HEIGHT, fittedLaneH);
            laneHeightRef.current = laneH;

            contentTotalH = TOP_HEADER_HEIGHT + laneCount * laneH;
            maxScrollY = Math.max(0, contentTotalH - height);
            maxScrollYRef.current = maxScrollY;

            scrollY = Math.max(0, Math.min(maxScrollY, scrollYRef.current));
            scrollYRef.current = scrollY;

            // Clip scrollable lane body below top bar ruler
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, TOP_HEADER_HEIGHT, width, bodyViewH);
            ctx.clip();

            // 1. Lane zebra backgrounds, selection highlight & horizontal dividers (viewport-culled)
            const firstVisibleLane = Math.max(0, Math.floor(scrollY / laneH));
            const lastVisibleLane = Math.min(
              chars.length - 1,
              Math.ceil((scrollY + bodyViewH) / laneH)
            );

            for (let idx = firstVisibleLane; idx <= lastVisibleLane; idx++) {
              const char = chars[idx];
              const y = TOP_HEADER_HEIGHT + idx * laneH - scrollY;
              const isSelected = char.id === selectedCharRef.current;
              const cState = snapshot.characterStates[char.id];
              const isActive = Boolean(cState?.active && snapshot.isPlaying);

              if (isSelected) {
                ctx.fillStyle = 'rgba(224, 67, 40, 0.08)';
                ctx.fillRect(0, y, width, laneH);
              } else if (isActive) {
                ctx.fillStyle = 'rgba(23, 23, 23, 0.035)';
                ctx.fillRect(0, y, width, laneH);
              } else if (idx % 2 === 1) {
                ctx.fillStyle = '#F2ECE0';
                ctx.fillRect(0, y, width, laneH);
              }
            }

            // Batched lane horizontal separator lines
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let idx = firstVisibleLane; idx <= lastVisibleLane; idx++) {
              const yBot = TOP_HEADER_HEIGHT + (idx + 1) * laneH - scrollY;
              ctx.moveTo(0, yBot);
              ctx.lineTo(width, yBot);
            }
            ctx.stroke();

            // 2. Vertical bar gridlines & Batched notes per visible lane (zero offscreen work!)
            ctx.save();
            ctx.beginPath();
            ctx.rect(rollX, TOP_HEADER_HEIGHT, rollW, bodyViewH);
            ctx.clip();

            drawVerticalBarGrid();

            const { byTrack, maxDurByTrack } = songIndexRef.current;
            const mutedBuf = batchMutedRef.current;
            const pastBuf = batchPastRef.current;
            const futureBuf = batchFutureRef.current;
            const activeBuf = batchActiveRef.current;
            mutedBuf.length = 0;
            pastBuf.length = 0;
            futureBuf.length = 0;
            activeBuf.length = 0;

            const isZoomedOut = zoomRef.current < 0.35;
            const minNoteW = isZoomedOut ? 2.0 : 4.5;

            for (let idx = firstVisibleLane; idx <= lastVisibleLane; idx++) {
              const char = chars[idx];
              if (!char.trackId) continue;
              const trackNotes = byTrack.get(char.trackId);
              if (!trackNotes || trackNotes.length === 0) continue;

              const track = trackMap.get(char.trackId);
              const audible = isAudible(track);
              const laneY = TOP_HEADER_HEIGHT + idx * laneH - scrollY;
              const padY = Math.max(4, Math.min(8, laneH * 0.14));
              const innerH = Math.max(12, laneH - padY * 2);

              const laneColor =
                accentRef.current === 'bauhaus-tri' && track
                  ? track.color
                  : theme.primary;

              const minM = char.pitchMin ?? track?.minMidi ?? 48;
              const maxM = char.pitchMax ?? track?.maxMidi ?? 72;
              const spanM = Math.max(1, maxM - minM);
              const pMinFilter = char.pitchMin;
              const pMaxFilter = char.pitchMax;

              const maxDur = maxDurByTrack.get(char.trackId) ?? 1.5;
              const startIdx = findFirstIndexByTime(trackNotes, timeLeft - maxDur - 0.15);

              const noteH = Math.max(3.5, Math.min(7.5, innerH * 0.24));
              const drumSubH = innerH / 5;
              const drumNoteH = Math.max(2.6, drumSubH * 0.72);

              // Sub-pixel LOD deduplication when zoomed far out
              let lastQx = -9999;
              let lastQy = -9999;

              for (let i = startIdx; i < trackNotes.length; i++) {
                const n = trackNotes[i];
                if (n.time > timeRight + 0.1) break;
                const visualEnd = n.isDrum ? Math.max(n.endTime, n.time + 0.08) : n.endTime;
                if (visualEnd < timeLeft) continue;

                if (!n.isDrum) {
                  if (pMinFilter !== null && n.midi < pMinFilter) continue;
                  if (pMaxFilter !== null && n.midi > pMaxFilter) continue;
                }

                const x1 = playheadX + (n.time - snapshot.currentTime) * pixelsPerSecond;
                const x2 = playheadX + (visualEnd - snapshot.currentTime) * pixelsPerSecond;
                const w = Math.max(minNoteW, x2 - x1);

                let ny: number;
                let nh: number;
                if (n.isDrum && n.drumLane) {
                  const dIdx = DRUM_LANE_INDEX[n.drumLane];
                  ny = laneY + padY + dIdx * drumSubH + (drumSubH - drumNoteH) * 0.5;
                  nh = drumNoteH;
                } else {
                  const norm = Math.max(0, Math.min(1, (n.midi - minM) / spanM));
                  ny = laneY + padY + (1 - norm) * (innerH - noteH);
                  nh = noteH;
                }

                const isCrossing =
                  audible &&
                  n.time <= snapshot.currentTime &&
                  (n.isDrum ? Math.max(n.endTime, n.time + 0.12) : n.endTime) >= snapshot.currentTime;

                // Skip sub-pixel overdraw for non-active notes when zoomed way out
                if (isZoomedOut && !isCrossing && w <= 3) {
                  const qx = Math.round(x1 * 0.5);
                  const qy = Math.round(ny * 0.5);
                  if (qx === lastQx && qy === lastQy) continue;
                  lastQx = qx;
                  lastQy = qy;
                }

                if (!audible) {
                  mutedBuf.push(x1, ny, w, nh);
                } else if (isCrossing) {
                  activeBuf.push({ x: x1, y: ny, w, h: nh, color: laneColor });
                  if (snapshot.isPlaying && !triggeredIdsRef.current.has(n.id)) {
                    triggeredIdsRef.current.add(n.id);
                    if (sparksRef.current.length < MAX_SPARKS && !isZoomedOut) {
                      for (let s = 0; s < 2; s++) {
                        const angle = (Math.random() - 0.5) * Math.PI * 1.2;
                        const speed = 34 + Math.random() * 78;
                        sparksRef.current.push({
                          x: playheadX,
                          y: ny + nh * 0.5 + scrollY,
                          vx: Math.cos(angle) * speed * (s === 0 ? -1 : 1),
                          vy: Math.sin(angle) * speed - 12,
                          size: 3 + Math.random() * 2.5,
                          shape: s === 0 ? 0 : 1,
                          color: laneColor,
                          life: 0,
                          maxLife: 0.24 + Math.random() * 0.18,
                        });
                      }
                    }
                  }
                } else if (visualEnd < snapshot.currentTime) {
                  pastBuf.push(x1, ny, w, nh);
                } else {
                  futureBuf.push(x1, ny, w, nh);
                }
              }
            }

            // Flush all notes in just 3 batched fillStyle passes + active highlights!
            flushBatchRects(mutedBuf, 'rgba(23, 23, 23, 0.1)');
            flushBatchRects(pastBuf, 'rgba(23, 23, 23, 0.24)');
            flushBatchRects(futureBuf, '#1B1A18');

            for (let i = 0; i < activeBuf.length; i++) {
              const a = activeBuf[i];
              ctx.fillStyle = a.color;
              ctx.fillRect(a.x, a.y, a.w, a.h);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
              ctx.fillRect(a.x, a.y, Math.min(a.w, 2.5), a.h);
            }
            activeBuf.length = 0;

            // Fast lightweight geometric sparks (zero ctx.save/restore per particle)
            const sparks = sparksRef.current;
            let writeIdx = 0;
            for (let i = 0; i < sparks.length; i++) {
              const p = sparks[i];
              p.life += dt;
              if (p.life >= p.maxLife) continue;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.vy += 110 * dt;
              const drawY = p.y - scrollY;
              ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
              ctx.fillStyle = p.color;
              if (p.shape === 0) {
                ctx.fillRect(p.x - p.size * 0.5, drawY - p.size * 0.5, p.size, p.size);
              } else {
                ctx.beginPath();
                ctx.arc(p.x, drawY, p.size * 0.48, 0, Math.PI * 2);
                ctx.fill();
              }
              sparks[writeIdx++] = p;
            }
            sparks.length = writeIdx;
            ctx.globalAlpha = 1;

            ctx.restore(); // end rollX body clip

            // 3. Left Gutter: Performer Mini Cat/Dog Badge + Name + Instrument / Live Note
            const instMap = instrumentLabelsRef.current;
            const compactGutter = gutterW < 105;
            for (let idx = firstVisibleLane; idx <= lastVisibleLane; idx++) {
              const char = chars[idx];
              const y = TOP_HEADER_HEIGHT + idx * laneH - scrollY;
              const cy = y + laneH * 0.5;
              const track = char.trackId ? trackMap.get(char.trackId) : undefined;
              const audible = isAudible(track);
              const cState = snapshot.characterStates[char.id];
              const isActive = Boolean(cState?.active && audible);
              const isSelected = char.id === selectedCharRef.current;
              const laneColor =
                accentRef.current === 'bauhaus-tri' && track
                  ? track.color
                  : theme.primary;

              // Left color bar
              ctx.fillStyle = !audible
                ? 'rgba(23, 23, 23, 0.16)'
                : isActive || isSelected
                ? laneColor
                : 'rgba(23, 23, 23, 0.55)';
              ctx.fillRect(0, y + 1, isActive || isSelected ? 4.5 : 3, Math.max(1, laneH - 2));

              // Mini Bauhaus cat/dog head
              const coatStyle = COAT_STYLES[char.coat] || COAT_STYLES['bauhaus-ivory'];
              drawMiniAnimalBadge(
                ctx,
                17,
                cy + 1,
                char.species,
                coatStyle.body,
                laneColor,
                isActive || isSelected
              );

              // Performer Name + Instrument/Active Note
              const textX = 30;
              const maxTextW = gutterW - textX - 6;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';

              const showSubRow = laneH >= 38;
              ctx.font = `700 ${compactGutter ? 10 : 11}px "IBM Plex Mono", monospace`;
              ctx.fillStyle = !audible
                ? 'rgba(23, 23, 23, 0.35)'
                : isActive || isSelected
                ? laneColor
                : '#171717';

              const labelName =
                char.name.length > (compactGutter ? 7 : 10)
                  ? `${char.name.slice(0, compactGutter ? 6 : 9)}…`
                  : char.name;
              ctx.fillText(labelName, textX, showSubRow ? cy - 6 : cy, maxTextW);

              if (showSubRow) {
                ctx.font = `500 ${compactGutter ? 9 : 9.5}px "IBM Plex Mono", monospace`;
                const liveNote =
                  isActive && cState?.latestNoteName && char.instrumentType !== 'drums'
                    ? cState.latestNoteName
                    : null;
                const instText =
                  liveNote ||
                  (instMap && instMap[char.instrumentType]) ||
                  char.instrumentType;
                ctx.fillStyle = liveNote ? laneColor : '#6B665D';
                ctx.fillText(instText, textX, cy + 7.5, maxTextW);
              }
            }

            ctx.restore(); // end scrollable body clip
          } else {
            // =================================================================
            // MODE B: CLASSIC PIANO ROLL (Pitch-axis + bottom 5 drum lanes)
            // =================================================================
            let minPitch = 24;
            let maxPitch = 84;
            if (autoFitRef.current && currentSong) {
              minPitch = Math.max(21, Math.floor((currentSong.minMelodicMidi - 3) / 12) * 12);
              maxPitch = Math.min(108, Math.ceil((currentSong.maxMelodicMidi + 4) / 12) * 12);
              if (maxPitch - minPitch < 24) {
                minPitch = Math.max(24, minPitch - 12);
                maxPitch = Math.min(96, maxPitch + 12);
              }
            }
            const pitchSpan = Math.max(12, maxPitch - minPitch);

            const fitFullMelodicH = height - TOP_HEADER_HEIGHT - DRUM_AREA_HEIGHT_FULL;
            const isSpacious = fitFullMelodicH >= 18 + pitchSpan * 4.5;
            const drumAreaH = isSpacious
              ? DRUM_AREA_HEIGHT_FULL
              : Math.max(
                  DRUM_AREA_HEIGHT_DENSE,
                  Math.min(DRUM_AREA_HEIGHT_FULL, Math.round(height * 0.28))
                );
            const padTop = isSpacious ? 8 : 5;
            const padBottom = isSpacious ? 10 : 6;

            const minDenseMelodicH = padTop + padBottom + pitchSpan * MIN_DENSE_ROW_HEIGHT;
            const fitMelodicH = height - TOP_HEADER_HEIGHT - drumAreaH;
            const contentMelodicH = Math.max(fitMelodicH, minDenseMelodicH);
            const usableMelodicH = Math.max(42, contentMelodicH - padTop - padBottom);
            const rowHeight = usableMelodicH / pitchSpan;

            contentTotalH = TOP_HEADER_HEIGHT + contentMelodicH + drumAreaH;
            maxScrollY = Math.max(0, contentTotalH - height);
            maxScrollYRef.current = maxScrollY;

            if (needsAutoScrollRef.current && currentSong) {
              if (maxScrollY > 0 && currentSong.minMelodicMidi <= currentSong.maxMelodicMidi) {
                const midMidi = (currentSong.minMelodicMidi + currentSong.maxMelodicMidi) / 2;
                const midContentY = TOP_HEADER_HEIGHT + padTop + (maxPitch - midMidi) * rowHeight;
                const bodyViewportH = Math.max(40, height - TOP_HEADER_HEIGHT);
                scrollYRef.current = Math.max(
                  0,
                  Math.min(maxScrollY, midContentY - (TOP_HEADER_HEIGHT + bodyViewportH * 0.5))
                );
              } else {
                scrollYRef.current = 0;
              }
              needsAutoScrollRef.current = false;
            }

            scrollY = Math.max(0, Math.min(maxScrollY, scrollYRef.current));
            scrollYRef.current = scrollY;

            const melodicTop = TOP_HEADER_HEIGHT - scrollY;
            const drumTop = melodicTop + contentMelodicH;

            const pitchToY = (midi: number) => {
              const clamped = Math.max(minPitch, Math.min(maxPitch, midi));
              return melodicTop + padTop + (maxPitch - clamped) * rowHeight;
            };

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, TOP_HEADER_HEIGHT, width, Math.max(0, height - TOP_HEADER_HEIGHT));
            ctx.clip();

            // 1. Batched black-key bands & octave lines
            ctx.fillStyle = 'rgba(23, 23, 23, 0.032)';
            const octaveYs: Array<{ y: number; label: string }> = [];
            for (let m = minPitch; m <= maxPitch; m++) {
              const pc = m % 12;
              const y = pitchToY(m);
              if (y + rowHeight < TOP_HEADER_HEIGHT - 12 || y > height + 12) continue;
              if ((pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10) && m < maxPitch) {
                ctx.fillRect(rollX, y, rollW, rowHeight);
              }
              if (pc === 0) {
                octaveYs.push({ y, label: `C${Math.floor(m / 12) - 1}` });
              }
            }
            if (octaveYs.length > 0) {
              ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              for (const o of octaveYs) {
                ctx.moveTo(rollX, o.y);
                ctx.lineTo(width, o.y);
              }
              ctx.stroke();

              ctx.fillStyle = '#6B665D';
              ctx.font = '600 10px "IBM Plex Mono", monospace';
              ctx.textAlign = 'right';
              ctx.textBaseline = 'middle';
              for (const o of octaveYs) {
                ctx.fillText(o.label, OCTAVE_LABEL_X, o.y);
              }
            }

            // 2. Drum lane background & horizontal gridlines
            ctx.fillStyle = '#F0EBE0';
            ctx.fillRect(0, drumTop, width, drumAreaH);

            ctx.strokeStyle = '#171717';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(0, drumTop);
            ctx.lineTo(width, drumTop);
            ctx.stroke();

            const drumLaneH = drumAreaH / DRUM_LANES.length;
            DRUM_LANES.forEach((lane, idx) => {
              const y = drumTop + idx * drumLaneH;
              if (idx > 0) {
                ctx.strokeStyle = 'rgba(23, 23, 23, 0.09)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(rollX, y);
                ctx.lineTo(width, y);
                ctx.stroke();
              }

              const laneActive = snapshot.activeDrumLanes.has(lane);
              const centerY = y + drumLaneH / 2 + 0.5;
              ctx.font = '700 10px "IBM Plex Mono", monospace';
              ctx.textAlign = 'right';
              ctx.textBaseline = 'middle';

              if (laneActive) {
                ctx.fillStyle = theme.primary;
                ctx.fillText(lane, ACTIVE_TEXT_RIGHT_X, centerY);
                ctx.strokeStyle = theme.primary;
                ctx.lineWidth = 1.6;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(POINTER_START_X, centerY);
                ctx.lineTo(rollX - 2, centerY);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(rollX - 1.5, centerY, 2, 0, Math.PI * 2);
                ctx.fill();
              } else {
                ctx.fillStyle = '#5B574F';
                ctx.fillText(lane, ACTIVE_TEXT_RIGHT_X, centerY);
              }
            });

            // 3. Vertical bar gridlines & Batched Notes
            ctx.save();
            ctx.beginPath();
            ctx.rect(rollX, TOP_HEADER_HEIGHT, rollW, Math.max(0, height - TOP_HEADER_HEIGHT));
            ctx.clip();

            drawVerticalBarGrid();

            if (currentSong && currentSong.notes.length > 0) {
              const notes = currentSong.notes;
              const lo = findFirstIndexByTime(notes, timeLeft - songIndexRef.current.globalMaxDur - 0.15);
              const noteBarH = Math.max(2.6, Math.min(9, rowHeight * 0.86));
              const drumBlockH = Math.max(6, drumLaneH * 0.62);
              const isZoomedOut = zoomRef.current < 0.35;

              const mutedBuf = batchMutedRef.current;
              const pastBuf = batchPastRef.current;
              const futureBuf = batchFutureRef.current;
              const activeBuf = batchActiveRef.current;
              mutedBuf.length = 0;
              pastBuf.length = 0;
              futureBuf.length = 0;
              activeBuf.length = 0;

              let lastQx = -9999;
              let lastQy = -9999;

              for (let i = lo; i < notes.length; i++) {
                const n = notes[i];
                if (n.time > timeRight + 0.1) break;
                const visualEnd = n.isDrum ? Math.max(n.endTime, n.time + 0.08) : n.endTime;
                if (visualEnd < timeLeft) continue;

                const track = trackMap.get(n.trackId);
                const audible = isAudible(track);
                const x1 = playheadX + (n.time - snapshot.currentTime) * pixelsPerSecond;
                const x2 = playheadX + (visualEnd - snapshot.currentTime) * pixelsPerSecond;
                const minNoteW = isZoomedOut ? (n.isDrum ? 2.5 : 1.8) : (n.isDrum ? 6 : 4);
                const w = Math.max(minNoteW, x2 - x1);

                let y: number;
                let h: number;
                if (n.isDrum && n.drumLane) {
                  const laneIdx = DRUM_LANE_INDEX[n.drumLane];
                  y = drumTop + laneIdx * drumLaneH + (drumLaneH - drumBlockH) / 2;
                  h = drumBlockH;
                } else {
                  y = pitchToY(n.midi) - noteBarH / 2;
                  h = noteBarH;
                }

                if (y + h < TOP_HEADER_HEIGHT || y > height) continue;

                const isCrossing =
                  audible &&
                  n.time <= snapshot.currentTime &&
                  (n.isDrum ? Math.max(n.endTime, n.time + 0.12) : n.endTime) >= snapshot.currentTime;

                if (isZoomedOut && !isCrossing && w <= 3) {
                  const qx = Math.round(x1 * 0.5);
                  const qy = Math.round(y * 0.5);
                  if (qx === lastQx && qy === lastQy) continue;
                  lastQx = qx;
                  lastQy = qy;
                }

                if (!audible) {
                  mutedBuf.push(x1, y, w, h);
                } else if (isCrossing) {
                  const activeColor =
                    accentRef.current === 'bauhaus-tri' && track ? track.color : theme.primary;
                  activeBuf.push({ x: x1, y, w, h, color: activeColor });
                  if (snapshot.isPlaying && !triggeredIdsRef.current.has(n.id)) {
                    triggeredIdsRef.current.add(n.id);
                    if (sparksRef.current.length < MAX_SPARKS && !isZoomedOut) {
                      for (let s = 0; s < 2; s++) {
                        const angle = (Math.random() - 0.5) * Math.PI * 1.2;
                        const speed = 35 + Math.random() * 85;
                        sparksRef.current.push({
                          x: playheadX,
                          y: y + h * 0.5 + scrollY,
                          vx: Math.cos(angle) * speed * (s === 0 ? -1 : 1),
                          vy: Math.sin(angle) * speed - 14,
                          size: 3 + Math.random() * 2.5,
                          shape: s === 0 ? 0 : 1,
                          color: activeColor,
                          life: 0,
                          maxLife: 0.24 + Math.random() * 0.18,
                        });
                      }
                    }
                  }
                } else if (visualEnd < snapshot.currentTime) {
                  pastBuf.push(x1, y, w, h);
                } else {
                  futureBuf.push(x1, y, w, h);
                }
              }

              flushBatchRects(mutedBuf, 'rgba(23, 23, 23, 0.1)');
              flushBatchRects(pastBuf, 'rgba(23, 23, 23, 0.24)');
              flushBatchRects(futureBuf, '#1B1A18');

              for (let i = 0; i < activeBuf.length; i++) {
                const a = activeBuf[i];
                ctx.fillStyle = a.color;
                ctx.fillRect(a.x, a.y, a.w, a.h);
                ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                ctx.fillRect(a.x, a.y, Math.min(a.w, 2.5), a.h);
              }
              activeBuf.length = 0;
            }

            // Fast lightweight geometric sparks
            const sparks = sparksRef.current;
            let writeIdx = 0;
            for (let i = 0; i < sparks.length; i++) {
              const p = sparks[i];
              p.life += dt;
              if (p.life >= p.maxLife) continue;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.vy += 110 * dt;
              const drawY = p.y - scrollY;
              ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
              ctx.fillStyle = p.color;
              if (p.shape === 0) {
                ctx.fillRect(p.x - p.size * 0.5, drawY - p.size * 0.5, p.size, p.size);
              } else {
                ctx.beginPath();
                ctx.arc(p.x, drawY, p.size * 0.48, 0, Math.PI * 2);
                ctx.fill();
              }
              sparks[writeIdx++] = p;
            }
            sparks.length = writeIdx;
            ctx.globalAlpha = 1;

            ctx.restore(); // end rollX body clip

            // Left Gutter separator & non-overlapping active note callouts
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(OCTAVE_LABEL_X + 6, Math.max(TOP_HEADER_HEIGHT, melodicTop));
            ctx.lineTo(OCTAVE_LABEL_X + 6, Math.min(height, drumTop));
            ctx.stroke();

            if (snapshot.activeMelodicMidis.size > 0) {
              const midiColorMap = new Map<number, string>();
              for (const n of snapshot.activeNotes) {
                if (n.isDrum) continue;
                if (!midiColorMap.has(n.midi)) {
                  const tr = trackMap.get(n.trackId);
                  const col =
                    accentRef.current === 'bauhaus-tri' && tr ? tr.color : theme.primary;
                  midiColorMap.set(n.midi, col);
                }
              }

              const minY = Math.max(TOP_HEADER_HEIGHT + 7, melodicTop + 7);
              const maxY = Math.min(height - 7, drumTop - 7);

              const items = Array.from(snapshot.activeMelodicMidis)
                .map((midi) => ({
                  midi,
                  exactY: pitchToY(midi),
                  labelY: pitchToY(midi),
                  color: midiColorMap.get(midi) || theme.primary,
                }))
                .filter((item) => item.exactY >= minY - 4 && item.exactY <= maxY + 4)
                .sort((a, b) => a.exactY - b.exactY);

              const minGap = 11.5;
              for (let i = 1; i < items.length; i++) {
                if (items[i].labelY - items[i - 1].labelY < minGap) {
                  items[i].labelY = items[i - 1].labelY + minGap;
                }
              }
              if (items.length > 0 && items[items.length - 1].labelY > maxY) {
                items[items.length - 1].labelY = maxY;
                for (let i = items.length - 2; i >= 0; i--) {
                  if (items[i + 1].labelY - items[i].labelY < minGap) {
                    items[i].labelY = Math.max(minY, items[i + 1].labelY - minGap);
                  }
                }
              }

              ctx.font = '700 10px "IBM Plex Mono", monospace';
              ctx.textAlign = 'right';
              ctx.textBaseline = 'middle';
              ctx.lineCap = 'round';

              for (const item of items) {
                if (item.labelY < minY - 2 || item.labelY > maxY + 2) continue;
                ctx.fillStyle = item.color;
                ctx.fillText(midiToPitchClass(item.midi), ACTIVE_TEXT_RIGHT_X, item.labelY + 0.5);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(POINTER_START_X, item.labelY);
                ctx.lineTo(rollX - 2, item.exactY);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(rollX - 1.5, item.exactY, 2, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            ctx.restore(); // end scrollable body clip
          }

          // 7. Sticky Top Bar-Number Ruler Header (binary-searched!)
          ctx.fillStyle = '#F7F3EA';
          ctx.fillRect(0, 0, width, TOP_HEADER_HEIGHT);
          ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, TOP_HEADER_HEIGHT);
          ctx.lineTo(width, TOP_HEADER_HEIGHT);
          ctx.stroke();

          if (mode === 'lanes') {
            ctx.fillStyle = '#757066';
            ctx.font = '700 9.5px "IBM Plex Mono", monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(`CAST (${orderedCharsRef.current.length})`, 8, TOP_HEADER_HEIGHT * 0.5 + 0.5);
          }

          ctx.save();
          ctx.beginPath();
          ctx.rect(rollX, 0, rollW, TOP_HEADER_HEIGHT);
          ctx.clip();
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          for (let b = firstBarIdx; b < barLines.length; b++) {
            const bl = barLines[b];
            if (bl.time > timeRight + 0.5) break;
            if ((bl.bar - 1) % barLabelStep !== 0) continue;
            const x = playheadX + (bl.time - snapshot.currentTime) * pixelsPerSecond;
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.18)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, 6);
            ctx.lineTo(x, TOP_HEADER_HEIGHT);
            ctx.stroke();
            ctx.fillStyle = '#757066';
            ctx.fillText(`${bl.bar}`, x + 4, 4);
          }
          ctx.restore();

          // 8. Full-height Left Gutter separator & Crisp Black Playhead Line + Cap
          ctx.strokeStyle = 'rgba(23, 23, 23, 0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(gutterW, 0);
          ctx.lineTo(gutterW, height);
          ctx.stroke();

          ctx.strokeStyle = '#171717';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(playheadX, 0);
          ctx.lineTo(playheadX, height);
          ctx.stroke();

          ctx.fillStyle = theme.primary;
          ctx.beginPath();
          ctx.moveTo(playheadX - 6, 0);
          ctx.lineTo(playheadX + 6, 0);
          ctx.lineTo(playheadX, 9);
          ctx.closePath();
          ctx.fill();

          // 9. Subtle Bauhaus vertical scroll indicator when content is taller than viewport
          if (maxScrollY > 0.5) {
            const trackTop = TOP_HEADER_HEIGHT + 4;
            const trackH = Math.max(24, height - TOP_HEADER_HEIGHT - 8);
            const bodyContentH = contentTotalH - TOP_HEADER_HEIGHT;
            const bodyViewH = Math.max(20, height - TOP_HEADER_HEIGHT);
            const thumbH = Math.max(22, Math.min(trackH, (bodyViewH / bodyContentH) * trackH));
            const thumbY = trackTop + (scrollY / maxScrollY) * (trackH - thumbH);
            const isScrollingNow =
              dragAxisRef.current === 'vertical' ||
              performance.now() - lastScrollActiveRef.current < 450;

            ctx.fillStyle = 'rgba(23, 23, 23, 0.08)';
            ctx.fillRect(width - 6, trackTop, 4, trackH);
            ctx.fillStyle = isScrollingNow ? theme.primary : 'rgba(23, 23, 23, 0.34)';
            ctx.fillRect(width - 6, thumbY, 4, thumbH);
          }

          ctx.restore();
        },
      }));

      // Dual-axis gesture: horizontal drag scrubs time; vertical drag scrolls; tap left gutter in Lanes selects performer
      const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!song) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.setPointerCapture(e.pointerId);
        isDraggingRef.current = true;
        dragAxisRef.current = 'none';
        dragStartXRef.current = e.clientX;
        dragStartYRef.current = e.clientY;
        dragStartSongTimeRef.current = lastTimeRef.current;
        dragStartScrollYRef.current = scrollYRef.current;
      };

      const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDraggingRef.current || !song) return;
        const dx = e.clientX - dragStartXRef.current;
        const dy = e.clientY - dragStartYRef.current;

        if (dragAxisRef.current === 'none') {
          if (Math.hypot(dx, dy) < 5) return;
          if (maxScrollYRef.current > 0.5 && Math.abs(dy) > Math.abs(dx) * 1.1) {
            dragAxisRef.current = 'vertical';
            lastScrollActiveRef.current = performance.now();
          } else {
            dragAxisRef.current = 'horizontal';
            containerRef.current?.classList.add('is-grabbing');
            onScrubStart?.();
          }
        }

        if (dragAxisRef.current === 'vertical') {
          scrollYRef.current = Math.max(
            0,
            Math.min(maxScrollYRef.current, dragStartScrollYRef.current - dy)
          );
          lastScrollActiveRef.current = performance.now();
          dirtyRef.current = true;
          return;
        }

        const pps = BASE_PIXELS_PER_SECOND * Math.max(0.05, zoomRef.current);
        const nextTime = Math.max(
          0,
          Math.min(song.duration, dragStartSongTimeRef.current - dx / pps)
        );
        onSeek(nextTime);
      };

      const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDraggingRef.current) return;
        const axis = dragAxisRef.current;
        isDraggingRef.current = false;
        dragAxisRef.current = 'none';
        containerRef.current?.classList.remove('is-grabbing');
        try {
          canvasRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        if (axis === 'horizontal') {
          onScrubEnd?.();
        } else if (axis === 'none' && viewModeRef.current === 'lanes' && onSelectCharacter) {
          // Tap on left performer gutter toggles stage spotlight selection for that performer
          const canvas = canvasRef.current;
          if (canvas) {
            const rect = canvas.getBoundingClientRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            if (lx <= gutterWidthRef.current && ly >= TOP_HEADER_HEIGHT) {
              const laneIdx = Math.floor((ly - TOP_HEADER_HEIGHT + scrollYRef.current) / laneHeightRef.current);
              const targetChar = orderedCharsRef.current[laneIdx];
              if (targetChar) {
                onSelectCharacter(
                  selectedCharRef.current === targetChar.id ? null : targetChar.id
                );
              }
            }
          }
        }
      };

      return (
        <div
          ref={containerRef}
          className="roll-canvas-wrap"
          title={titleHint || 'Drag left/right to scrub, up/down to scroll lanes or pitch'}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>
      );
    }
  )
);

PianoRollCanvas.displayName = 'PianoRollCanvas';
