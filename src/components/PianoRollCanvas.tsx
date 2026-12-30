import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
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
const DRUM_AREA_HEIGHT = 86;

export const PianoRollCanvas = forwardRef<PianoRollHandle, PianoRollCanvasProps>(
  ({ song, tracks, accentMode, autoFitRange, zoom, onSeek, onScrubStart, onScrubEnd }, ref) => {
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

    const sparksRef = useRef<GeometricSpark[]>([]);
    const triggeredIdsRef = useRef<Set<number>>(new Set());
    const lastTimeRef = useRef<number>(0);
    const isDraggingRef = useRef<boolean>(false);
    const hasDraggedRef = useRef<boolean>(false);
    const dragStartXRef = useRef<number>(0);
    const dragStartSongTimeRef = useRef<number>(0);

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
    }, [song]);

    // ResizeObserver for crisp Retina / HiDPI Canvas rendering
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(220, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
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
      },
      drawFrame: (snapshot: PlaybackSnapshot, dt: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = canvas.width / dpr;
        const height = canvas.height / dpr;

        ctx.save();
        ctx.scale(dpr, dpr);

        const currentSong = songRef.current;
        const currentTracks = tracksRef.current;
        const theme = ACCENT_THEMES[accentRef.current];

        const trackMap = new Map<string, TrackConfig>();
        let anySolo = false;
        for (const t of currentTracks) {
          trackMap.set(t.id, t);
          if (t.solo) anySolo = true;
        }
        const isAudible = (t: TrackConfig | undefined) => {
          if (!t) return false;
          if (anySolo) return t.solo && !t.muted;
          return !t.muted;
        };

        // Detect seek or loop jump to reset triggered spark history
        if (Math.abs(snapshot.currentTime - lastTimeRef.current) > 0.35) {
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
        const melodicTop = TOP_HEADER_HEIGHT;
        const melodicHeight = Math.max(110, height - TOP_HEADER_HEIGHT - DRUM_AREA_HEIGHT);
        const drumTop = melodicTop + melodicHeight;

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
        const padTop = 8;
        const padBottom = 10;
        const usableMelodicH = Math.max(60, melodicHeight - padTop - padBottom);
        const rowHeight = usableMelodicH / pitchSpan;

        const pitchToY = (midi: number) => {
          const clamped = Math.max(minPitch, Math.min(maxPitch, midi));
          return melodicTop + padTop + (maxPitch - clamped) * rowHeight;
        };

        // 1. Subtle alternating black-key bands & octave lines
        for (let m = minPitch; m <= maxPitch; m++) {
          const pc = m % 12;
          const isBlackKey = pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
          const y = pitchToY(m);

          if (isBlackKey && m < maxPitch) {
            ctx.fillStyle = 'rgba(23, 23, 23, 0.032)';
            ctx.fillRect(rollX, y, rollW, rowHeight);
          }

          if (pc === 0) {
            ctx.strokeStyle = 'rgba(23, 23, 23, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(rollX, y);
            ctx.lineTo(width, y);
            ctx.stroke();

            // Octave label in far-left gutter column (never covered by active note callouts)
            const octave = Math.floor(m / 12) - 1;
            ctx.fillStyle = '#6B665D';
            ctx.font = '600 10px "Space Mono", monospace';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(`C${octave}`, OCTAVE_LABEL_X, y);
          }
        }

        // 2. Drum lane background & horizontal gridlines
        ctx.fillStyle = '#F0EBE0';
        ctx.fillRect(0, drumTop, width, DRUM_AREA_HEIGHT);

        ctx.strokeStyle = '#171717';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, drumTop);
        ctx.lineTo(width, drumTop);
        ctx.stroke();

        const drumLaneH = DRUM_AREA_HEIGHT / DRUM_LANES.length;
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
          ctx.font = '700 10px "Space Mono", monospace';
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
        ctx.rect(rollX, 0, rollW, height);
        ctx.clip();

        // Adaptive bar number stride when zoomed far out so bar numbers never crowd/overlap
        const barLines = barLinesRef.current;
        const approxBarSec = barLines.length > 1 ? barLines[1].time - barLines[0].time : 2;
        const approxBarPx = approxBarSec * pixelsPerSecond;
        const barLabelStep =
          approxBarPx < 10 ? 8 : approxBarPx < 18 ? 4 : approxBarPx < 30 ? 2 : 1;

        for (const bl of barLines) {
          if (bl.time < timeLeft - 0.5) continue;
          if (bl.time > timeRight + 0.5) break;
          const x = playheadX + (bl.time - snapshot.currentTime) * pixelsPerSecond;

          const isMajorBar = (bl.bar - 1) % barLabelStep === 0;
          ctx.strokeStyle = isMajorBar
            ? 'rgba(23, 23, 23, 0.14)'
            : 'rgba(23, 23, 23, 0.05)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, TOP_HEADER_HEIGHT - 14);
          ctx.lineTo(x, height);
          ctx.stroke();

          if (isMajorBar) {
            ctx.fillStyle = '#757066';
            ctx.font = '700 10px "Space Mono", monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`${bl.bar}`, x + 4, 4);
          }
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

          const noteBarH = Math.max(3.5, Math.min(9, rowHeight * 0.88));
          const drumBlockH = Math.max(7, drumLaneH * 0.62);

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

              // Spawn geometric sparks on first hit crossing playhead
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
                      y: y + h / 2,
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

          const alpha = Math.max(0, 1 - p.life / p.maxLife);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, p.y);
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

        // 6. Playhead vertical black line (crisp line only, no accent highlight band)
        ctx.strokeStyle = '#171717';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(playheadX, 0);
        ctx.lineTo(playheadX, height);
        ctx.stroke();

        // Small Bauhaus triangle cap at top of playhead
        ctx.fillStyle = theme.primary;
        ctx.beginPath();
        ctx.moveTo(playheadX - 6, 0);
        ctx.lineTo(playheadX + 6, 0);
        ctx.lineTo(playheadX, 9);
        ctx.closePath();
        ctx.fill();

        ctx.restore(); // end clip

        // 7. Left Gutter separator & non-overlapping active note callouts (highlight text + short pointer line)
        ctx.strokeStyle = 'rgba(23, 23, 23, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(GUTTER_WIDTH, 0);
        ctx.lineTo(GUTTER_WIDTH, height);
        ctx.stroke();

        // Subtle divider between octave scale column and active callout lane
        ctx.strokeStyle = 'rgba(23, 23, 23, 0.08)';
        ctx.beginPath();
        ctx.moveTo(OCTAVE_LABEL_X + 6, melodicTop);
        ctx.lineTo(OCTAVE_LABEL_X + 6, drumTop);
        ctx.stroke();

        if (snapshot.activeMelodicMidis.size > 0) {
          // Pick color per sounding pitch (supports bauhaus-tri track colors)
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

          const items = Array.from(snapshot.activeMelodicMidis)
            .map((midi) => ({
              midi,
              exactY: pitchToY(midi),
              labelY: pitchToY(midi),
              color: midiColorMap.get(midi) || theme.primary,
            }))
            .sort((a, b) => a.exactY - b.exactY);

          // Relax vertical positions so simultaneous chord notes never overlap text
          const minGap = 11.5;
          const minY = melodicTop + 7;
          const maxY = drumTop - 7;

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

          ctx.font = '700 10px "Space Mono", monospace';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.lineCap = 'round';

          for (const item of items) {
            if (item.labelY < minY - 2 || item.labelY > maxY + 2) continue;

            // Highlighted pitch label with NO background box
            ctx.fillStyle = item.color;
            ctx.fillText(midiToPitchClass(item.midi), ACTIVE_TEXT_RIGHT_X, item.labelY + 0.5);

            // Short pointer line pointing directly to the pitch track on the roll edge
            ctx.strokeStyle = item.color;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(POINTER_START_X, item.labelY);
            ctx.lineTo(rollX - 2, item.exactY);
            ctx.stroke();

            // Crisp anchor dot on the track boundary
            ctx.beginPath();
            ctx.arc(rollX - 1.5, item.exactY, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();
      },
    }));

    // Smooth drag/touch-only scrubbing on the Piano Roll (clicks do not jump; releases resume playback)
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!song) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);
      isDraggingRef.current = true;
      hasDraggedRef.current = false;
      dragStartXRef.current = e.clientX;
      dragStartSongTimeRef.current = lastTimeRef.current;
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDraggingRef.current || !song) return;
      const dx = e.clientX - dragStartXRef.current;
      if (!hasDraggedRef.current) {
        if (Math.abs(dx) < 4) return;
        hasDraggedRef.current = true;
        containerRef.current?.classList.add('is-grabbing');
        onScrubStart?.();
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
      const didDrag = hasDraggedRef.current;
      isDraggingRef.current = false;
      hasDraggedRef.current = false;
      containerRef.current?.classList.remove('is-grabbing');
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if capture was already released
      }
      if (didDrag) {
        onScrubEnd?.();
      }
    };

    return (
      <div
        ref={containerRef}
        className="roll-canvas-wrap"
        title="左右滑动或拖动卷帘可流畅定位，松手继续播放"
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
);

PianoRollCanvas.displayName = 'PianoRollCanvas';
