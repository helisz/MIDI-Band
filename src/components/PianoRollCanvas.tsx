import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  DrumLane,
  ParsedSong,
  PlaybackSnapshot,
  ThemeAccentMode,
  TrackConfig,
} from '../types/music';
import { ACCENT_THEMES } from '../config/defaults';
import { midiToPitchClass } from '../engine/midiParser';

interface GeometricSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  shape: 'square' | 'circle' | 'tri';
  color: string;
  life: number;
  maxLife: number;
  rotation: number;
  vRot: number;
}

export interface PianoRollHandle {
  drawFrame: (snapshot: PlaybackSnapshot, dt: number) => void;
  clearParticles: () => void;
}

interface PianoRollCanvasProps {
  song: ParsedSong | null;
  tracks: TrackConfig[];
  accentMode: ThemeAccentMode;
  autoFitRange: boolean;
  zoom: number;
  titleHint?: string;
  onSeek: (seconds: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
}

const DRUM_LANES: DrumLane[] = ['KK', 'SN', 'TM', 'HH', 'CY'];
const BASE_PIXELS_PER_SECOND = 155;
const PLAYHEAD_RATIO = 0.28;
const GUTTER_WIDTH = 74;
const OCTAVE_LABEL_X = 24;
const ACTIVE_TEXT_RIGHT_X = 55;
const POINTER_START_X = 59;
const TOP_HEADER_HEIGHT = 20;
const DRUM_AREA_HEIGHT_FULL = 86;
const DRUM_AREA_HEIGHT_DENSE = 60;
const MIN_DENSE_ROW_HEIGHT = 3.5;

export const PianoRollCanvas = React.memo(
  forwardRef<PianoRollHandle, PianoRollCanvasProps>(
    ({ song, tracks, accentMode, autoFitRange, zoom, titleHint, onSeek, onScrubStart, onScrubEnd }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const zoomRef = useRef<number>(zoom);
    zoomRef.current = zoom;

    const songRef = useRef(song);
    const tracksRef = useRef(tracks);
    const accentRef = useRef(accentMode);
    const autoFitRef = useRef(autoFitRange);

    songRef.current = song;
    tracksRef.current = tracks;
    accentRef.current = accentMode;
    autoFitRef.current = autoFitRange;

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
    const needsAutoScrollRef = useRef<boolean>(true);
    const lastScrollActiveRef = useRef<number>(0);

    // Mark roll dirty whenever reactive props change so paused view refreshes once
    useEffect(() => {
      dirtyRef.current = true;
    }, [song, tracks, accentMode, autoFitRange, zoom]);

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

    // Mouse wheel / trackpad vertical scrolling when roll content exceeds viewport height
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const onWheel = (e: WheelEvent) => {
        if (maxScrollYRef.current <= 0) return;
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

    // ResizeObserver for crisp Retina / HiDPI Canvas rendering
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(240, Math.floor(rect.width));
        const h = Math.max(90, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
          dirtyRef.current = true;
        }
      };

      syncSize();
      const observer = new ResizeObserver(syncSize);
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

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

        // Detect seek or loop jump to reset triggered spark history
        if (timeDelta > 0.35) {
          triggeredIdsRef.current.clear();
          sparksRef.current = [];
        }
        lastTimeRef.current = snapshot.currentTime;

        // Background
        ctx.fillStyle = '#F7F3EA';
        ctx.fillRect(0, 0, width, height);

        const rollX = GUTTER_WIDTH;
        const rollW = width - GUTTER_WIDTH;
        const playheadX = rollX + rollW * PLAYHEAD_RATIO;

        // Determine melodic MIDI pitch range
        let minPitch = 24; // C1
        let maxPitch = 84; // C6 (covers C1-C5 comfortably)
        if (autoFitRef.current && currentSong) {
          minPitch = Math.max(21, Math.floor((currentSong.minMelodicMidi - 3) / 12) * 12);
          maxPitch = Math.min(108, Math.ceil((currentSong.maxMelodicMidi + 4) / 12) * 12);
          if (maxPitch - minPitch < 24) {
            minPitch = Math.max(24, minPitch - 12);
            maxPitch = Math.min(96, maxPitch + 12);
          }
        }
        const pitchSpan = Math.max(12, maxPitch - minPitch);

        // Adaptive density:
        // - If content fits within the current dragged roll height, dynamically fill 100% of the panel (no scroll).
        // - As the roll shrinks, compress smoothly down to the densest readable spacing (3.5px/semitone + 60px drums).
        // - If even the densest layout exceeds the dragged height, lock at densest compression and enable vertical scroll.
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

        const contentTotalH = TOP_HEADER_HEIGHT + contentMelodicH + drumAreaH;
        const maxScrollY = Math.max(0, contentTotalH - height);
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

        const scrollY = Math.max(0, Math.min(maxScrollY, scrollYRef.current));
        scrollYRef.current = scrollY;

        const melodicTop = TOP_HEADER_HEIGHT - scrollY;
        const drumTop = melodicTop + contentMelodicH;

        const pitchToY = (midi: number) => {
          const clamped = Math.max(minPitch, Math.min(maxPitch, midi));
          return melodicTop + padTop + (maxPitch - clamped) * rowHeight;
        };

        // Clip scrollable roll body strictly below the sticky top bar-number header
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, TOP_HEADER_HEIGHT, width, Math.max(0, height - TOP_HEADER_HEIGHT));
        ctx.clip();

        // 1. Batched black-key bands & octave lines (single stroke path for all octave lines)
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

            // Short pointer line into active drum lane (no background box)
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

        // 3. Time-window bounds & Vertical bar gridlines (scaled by horizontal zoom)
        const pixelsPerSecond = BASE_PIXELS_PER_SECOND * Math.max(0.05, zoomRef.current);
        const timeLeft = snapshot.currentTime - (playheadX - rollX) / pixelsPerSecond;
        const timeRight = snapshot.currentTime + (width - playheadX) / pixelsPerSecond;

        ctx.save();
        ctx.beginPath();
        ctx.rect(rollX, TOP_HEADER_HEIGHT, rollW, Math.max(0, height - TOP_HEADER_HEIGHT));
        ctx.clip();

        // Adaptive bar number stride when zoomed far out so bar numbers never crowd/overlap
        const barLines = barLinesRef.current;
        const approxBarSec = barLines.length > 1 ? barLines[1].time - barLines[0].time : 2;
        const approxBarPx = approxBarSec * pixelsPerSecond;
        const barLabelStep =
          approxBarPx < 10 ? 8 : approxBarPx < 18 ? 4 : approxBarPx < 30 ? 2 : 1;

        // Batched major & minor vertical bar gridlines (2 strokes instead of dozens)
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
        ctx.beginPath();
        const minorXs: number[] = [];
        for (const bl of barLines) {
          if (bl.time < timeLeft - 0.5) continue;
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
          ctx.strokeStyle = 'rgba(23, 23, 23, 0.05)';
          ctx.beginPath();
          for (const x of minorXs) {
            ctx.moveTo(x, TOP_HEADER_HEIGHT);
            ctx.lineTo(x, height);
          }
          ctx.stroke();
        }

        // 4. Draw Notes (Binary search into visible window)
        if (currentSong && currentSong.notes.length > 0) {
          const notes = currentSong.notes;
          // Binary search for first note with time >= timeLeft - 5 (accounting for long sustain)
          let lo = 0;
          let hi = notes.length;
          const searchStart = timeLeft - 5;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (notes[mid].time < searchStart) lo = mid + 1;
            else hi = mid;
          }

          const noteBarH = Math.max(2.6, Math.min(9, rowHeight * 0.86));
          const drumBlockH = Math.max(6, drumLaneH * 0.62);

          for (let i = lo; i < notes.length; i++) {
            const n = notes[i];
            if (n.time > timeRight + 0.1) break;
            const visualEnd = n.isDrum ? Math.max(n.endTime, n.time + 0.08) : n.endTime;
            if (visualEnd < timeLeft) continue;

            const track = trackMap.get(n.trackId);
            const audible = isAudible(track);
            const x1 = playheadX + (n.time - snapshot.currentTime) * pixelsPerSecond;
            const x2 = playheadX + (visualEnd - snapshot.currentTime) * pixelsPerSecond;
            const minNoteW = zoomRef.current < 0.35 ? (n.isDrum ? 2.5 : 1.8) : (n.isDrum ? 6 : 4);
            const w = Math.max(minNoteW, x2 - x1);

            const isCrossing =
              audible &&
              n.time <= snapshot.currentTime &&
              (n.isDrum ? Math.max(n.endTime, n.time + 0.12) : n.endTime) >= snapshot.currentTime;
            const isPast = visualEnd < snapshot.currentTime;

            const activeColor =
              accentRef.current === 'bauhaus-tri' && track
                ? track.color
                : theme.primary;

            let y: number;
            let h: number;

            if (n.isDrum && n.drumLane) {
              const laneIdx = DRUM_LANES.indexOf(n.drumLane);
              y = drumTop + laneIdx * drumLaneH + (drumLaneH - drumBlockH) / 2;
              h = drumBlockH;
            } else {
              y = pitchToY(n.midi) - noteBarH / 2;
              h = noteBarH;
            }

            if (y + h < TOP_HEADER_HEIGHT || y > height) {
              // Still advance triggered spark set silently if crossing off-screen
              if (isCrossing && snapshot.isPlaying && !triggeredIdsRef.current.has(n.id)) {
                triggeredIdsRef.current.add(n.id);
              }
              continue;
            }

            if (!audible) {
              ctx.fillStyle = 'rgba(23, 23, 23, 0.1)';
            } else if (isCrossing) {
              ctx.fillStyle = activeColor;
            } else if (isPast) {
              ctx.fillStyle = 'rgba(23, 23, 23, 0.24)';
            } else {
              ctx.fillStyle = '#1B1A18';
            }

            ctx.fillRect(x1, y, w, h);

            if (isCrossing) {
              // Crisp Bauhaus white inner glint
              ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
              ctx.fillRect(x1, y, Math.min(w, 3), h);

              // Spawn geometric sparks in content-Y coordinates so they track vertical scrolling cleanly
              if (snapshot.isPlaying && !triggeredIdsRef.current.has(n.id)) {
                triggeredIdsRef.current.add(n.id);
                if (sparksRef.current.length < 180) {
                  const count = n.isDrum ? 5 : 4;
                  const shapes: GeometricSpark['shape'][] = ['square', 'circle', 'tri'];
                  for (let s = 0; s < count; s++) {
                    const angle = (Math.random() - 0.5) * Math.PI * 1.4;
                    const speed = 35 + Math.random() * 115;
                    const dir = Math.random() > 0.35 ? -1 : 1;
                    sparksRef.current.push({
                      x: playheadX + (Math.random() - 0.5) * 4,
                      y: y + h / 2 + scrollY,
                      vx: Math.cos(angle) * speed * dir,
                      vy: Math.sin(angle) * speed - 20,
                      size: 2.5 + Math.random() * 4.5,
                      shape: shapes[(n.id + s) % shapes.length],
                      color:
                        s % 3 === 0 && accentRef.current === 'bauhaus-tri'
                          ? '#DFA31A'
                          : activeColor,
                      life: 0,
                      maxLife: 0.26 + Math.random() * 0.26,
                      rotation: Math.random() * Math.PI,
                      vRot: (Math.random() - 0.5) * 10,
                    });
                  }
                }
              }
            }
          }
        }

        // 5. Update & draw Bauhaus geometric sparks
        const nextSparks: GeometricSpark[] = [];
        for (const p of sparksRef.current) {
          p.life += dt;
          if (p.life >= p.maxLife) continue;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 120 * dt;
          p.rotation += p.vRot * dt;

          const drawY = p.y - scrollY;
          const alpha = Math.max(0, 1 - p.life / p.maxLife);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, drawY);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;

          if (p.shape === 'square') {
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          } else if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(0, -p.size * 0.65);
            ctx.lineTo(p.size * 0.6, p.size * 0.55);
            ctx.lineTo(-p.size * 0.6, p.size * 0.55);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          nextSparks.push(p);
        }
        sparksRef.current = nextSparks;

        ctx.restore(); // end rollX body clip

        // 6. Left Gutter separator & non-overlapping active note callouts (inside scrollable body clip)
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

        // 7. Sticky Top Bar-Number Ruler Header (stays fixed while scrolling vertically)
        ctx.fillStyle = '#F7F3EA';
        ctx.fillRect(0, 0, width, TOP_HEADER_HEIGHT);
        ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, TOP_HEADER_HEIGHT);
        ctx.lineTo(width, TOP_HEADER_HEIGHT);
        ctx.stroke();

        ctx.save();
        ctx.beginPath();
        ctx.rect(rollX, 0, rollW, TOP_HEADER_HEIGHT);
        ctx.clip();
        for (const bl of barLines) {
          if (bl.time < timeLeft - 0.5) continue;
          if (bl.time > timeRight + 0.5) break;
          const x = playheadX + (bl.time - snapshot.currentTime) * pixelsPerSecond;
          const isMajorBar = (bl.bar - 1) % barLabelStep === 0;
          if (isMajorBar) {
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.18)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, 6);
            ctx.lineTo(x, TOP_HEADER_HEIGHT);
            ctx.stroke();

            ctx.fillStyle = '#757066';
            ctx.font = '700 10px "IBM Plex Mono", monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`${bl.bar}`, x + 4, 4);
          }
        }
        ctx.restore();

        // 8. Full-height Left Gutter separator & Crisp Black Playhead Line + Cap
        ctx.strokeStyle = 'rgba(23, 23, 23, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(GUTTER_WIDTH, 0);
        ctx.lineTo(GUTTER_WIDTH, height);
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

    // Dual-axis gesture: horizontal drag scrubs time (resumes on release); vertical drag scrolls pitch/drums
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
      // Dragging left pulls future notes toward playhead (advances time)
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
        // ignore if capture was already released
      }
      if (axis === 'horizontal') {
        onScrubEnd?.();
      }
    };

    return (
      <div
        ref={containerRef}
        className="roll-canvas-wrap"
        title={titleHint || 'Drag left/right to scrub, up/down to scroll pitch & drum lanes'}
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
));

PianoRollCanvas.displayName = 'PianoRollCanvas';
