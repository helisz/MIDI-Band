import { DrumLane } from '../types/music';

interface PooledRowFlash {
  active: boolean;
  y: number; // content-space top Y
  h: number;
  color: string;
  life: number;
  maxLife: number;
  intensity: number;
}

interface PooledBurst {
  active: boolean;
  x: number;
  y: number; // content-space center Y
  life: number;
  maxLife: number;
  scale: number;
  kind: 'melodic' | 'kick' | 'drum';
  color: string;
}

interface PooledSpark {
  active: boolean;
  x: number;
  y: number; // content-space Y
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

interface PendingHit {
  trackKey: string;
  x: number;
  y: number; // content-space center Y
  rowY: number; // content-space row/lane top Y
  rowH: number;
  velocity: number; // 0..1
  color: string;
  isDrum: boolean;
  drumLane?: DrumLane;
}

const MAX_ROW_FLASHES = 28;
const MAX_BURSTS = 48;
const MAX_SPARKS = 160;
const MAX_FULL_SPAWNS_PER_TRACK_PER_FRAME = 2;
const MAX_FULL_SPAWNS_GLOBAL_PER_FRAME = 6;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    }
  }
  return `rgba(224, 67, 40, ${alpha.toFixed(3)})`;
}

function createGlowSprite(colorHex: string, size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  // Tuned to stay luminous and punchy on warm Bauhaus paper (#F7F3EA) without washing out
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  grad.addColorStop(0.22, hexToRgba(colorHex, 0.88));
  grad.addColorStop(0.52, hexToRgba(colorHex, 0.3));
  grad.addColorStop(1, hexToRgba(colorHex, 0));

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * 4-Layer Zero-GC Lightweight Playhead Hit VFX Engine:
 *  L1: Row / Lane linear-gradient anchor flash (130-180ms)
 *  L2: Pre-rendered offscreen radial glow sprite (no shadowBlur!) + sustained long-note intersection glow
 *  L3: Expanding capsule (melodic) or circular shockwave (drums/kick) with (1-t)^2 alpha decay
 *  L4: Velocity-mapped directional vector streak sparks with air drag & gravity
 */
export class PlayheadVfxEngine {
  private spriteCache = new Map<string, HTMLCanvasElement>();

  private rowFlashes: PooledRowFlash[] = Array.from({ length: MAX_ROW_FLASHES }, () => ({
    active: false,
    y: 0,
    h: 0,
    color: '#E04328',
    life: 0,
    maxLife: 0.15,
    intensity: 1,
  }));
  private rowFlashCursor = 0;

  private bursts: PooledBurst[] = Array.from({ length: MAX_BURSTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.16,
    scale: 1,
    kind: 'melodic',
    color: '#E04328',
  }));
  private burstCursor = 0;

  private sparks: PooledSpark[] = Array.from({ length: MAX_SPARKS }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.25,
    color: '#E04328',
    width: 1.6,
  }));
  private sparkCursor = 0;

  private pendingHits: PendingHit[] = [];
  private trackFrameCounts = new Map<string, number>();

  private drumShakeLife = 0;
  private drumShakeMaxLife = 0.095;
  private drumShakeAmp = 0;

  private activeCount = 0;

  public clear(): void {
    for (let i = 0; i < MAX_ROW_FLASHES; i++) this.rowFlashes[i].active = false;
    for (let i = 0; i < MAX_BURSTS; i++) this.bursts[i].active = false;
    for (let i = 0; i < MAX_SPARKS; i++) this.sparks[i].active = false;
    this.pendingHits.length = 0;
    this.drumShakeLife = 0;
    this.drumShakeAmp = 0;
    this.activeCount = 0;
  }

  public hasActiveEffects(): boolean {
    return this.activeCount > 0 || this.drumShakeLife > 0;
  }

  public getDrumShakeOffsetY(dt: number): number {
    if (this.drumShakeLife <= 0) return 0;
    this.drumShakeLife = Math.max(0, this.drumShakeLife - dt);
    const t = this.drumShakeLife / this.drumShakeMaxLife;
    // Crisp 1-cycle damped vertical jolt (1-2px) on Kick hit
    return Math.sin(t * Math.PI * 2.5) * this.drumShakeAmp * t;
  }

  public beginFrame(): void {
    this.pendingHits.length = 0;
  }

  public queueHit(hit: PendingHit): void {
    this.pendingHits.push(hit);
  }

  /**
   * Throttles dense simultaneous chords on the same frame:
   *  - Keeps the top-velocity hits per track for full L2+L3+L4 burst+sparks
   *  - Remaining simultaneous hits still trigger crisp L1 Row Flash
   */
  public commitQueuedHits(reducedEffects = false): void {
    if (this.pendingHits.length === 0) return;

    // Sort highest velocity first so chords prioritize strongest accents
    if (this.pendingHits.length > 1) {
      this.pendingHits.sort((a, b) => b.velocity - a.velocity);
    }

    this.trackFrameCounts.clear();
    let globalFullSpawns = 0;

    for (let i = 0; i < this.pendingHits.length; i++) {
      const hit = this.pendingHits[i];
      const v = Math.max(0.15, Math.min(1, hit.velocity));

      // L1: Always trigger lightweight row/lane flash
      this.spawnRowFlash(hit.rowY, hit.rowH, hit.color, v);

      if (reducedEffects) continue;

      const trackUsed = this.trackFrameCounts.get(hit.trackKey) ?? 0;
      if (
        trackUsed >= MAX_FULL_SPAWNS_PER_TRACK_PER_FRAME ||
        globalFullSpawns >= MAX_FULL_SPAWNS_GLOBAL_PER_FRAME
      ) {
        continue;
      }

      this.trackFrameCounts.set(hit.trackKey, trackUsed + 1);
      globalFullSpawns++;

      this.spawnBurstAndSparks(hit.x, hit.y, v, hit.color, hit.isDrum, hit.drumLane);
    }

    this.pendingHits.length = 0;
  }

  private spawnRowFlash(rowY: number, rowH: number, color: string, velocity: number): void {
    const f = this.rowFlashes[this.rowFlashCursor];
    this.rowFlashCursor = (this.rowFlashCursor + 1) % MAX_ROW_FLASHES;
    f.active = true;
    f.y = rowY;
    f.h = rowH;
    f.color = color;
    f.life = 0;
    f.maxLife = 0.13 + velocity * 0.05; // 130-180ms
    f.intensity = 0.65 + velocity * 0.35;
    this.activeCount = Math.max(1, this.activeCount);
  }

  private spawnBurstAndSparks(
    x: number,
    y: number,
    velocity: number,
    color: string,
    isDrum: boolean,
    drumLane?: DrumLane
  ): void {
    const isKick = isDrum && drumLane === 'KK';
    const isHiHatOrCym = isDrum && (drumLane === 'HH' || drumLane === 'CY');

    // L2 + L3: Core flash + expanding shockwave
    const b = this.bursts[this.burstCursor];
    this.burstCursor = (this.burstCursor + 1) % MAX_BURSTS;
    b.active = true;
    b.x = x;
    b.y = y;
    b.life = 0;
    b.maxLife = isKick ? 0.23 : isDrum ? 0.18 : 0.16;
    b.scale = (isKick ? 1.05 : 0.72) + velocity * 0.68;
    b.kind = isKick ? 'kick' : isDrum ? 'drum' : 'melodic';
    b.color = color;

    if (isKick) {
      this.drumShakeLife = this.drumShakeMaxLife;
      this.drumShakeAmp = 1.2 + velocity * 0.9; // 1.2 - 2.1px micro-shake
    }

    // L4: Directional velocity-vector sparks
    const count = isKick
      ? 2
      : isHiHatOrCym
      ? Math.round(3 + velocity * 3)
      : Math.round(2 + velocity * 5);
    const speedBase = (isHiHatOrCym ? 105 : 88) + velocity * 135;

    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;

      let angle: number;
      if (isKick) {
        angle = Math.random() * Math.PI * 2;
      } else if (isHiHatOrCym) {
        // Wider high-frequency scatter
        angle = (Math.random() - 0.5) * 2.6;
      } else {
        // Forward / slightly up-right fan along scroll impact
        angle = (Math.random() - 0.55) * 1.65;
      }

      const speed = speedBase * (0.62 + Math.random() * 0.58);
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 2;
      s.y = y + (Math.random() - 0.5) * 2;
      s.vx = Math.cos(angle) * speed;
      s.vy = Math.sin(angle) * speed - (isKick ? 12 : 28);
      s.life = 0;
      s.maxLife = isHiHatOrCym
        ? 0.11 + Math.random() * 0.08
        : 0.19 + Math.random() * 0.14;
      s.color = color;
      s.width = isHiHatOrCym ? 1.25 : 1.55 + velocity * 0.55;
    }

    this.activeCount = Math.max(1, this.activeCount);
  }

  private getGlowSprite(colorHex: string): HTMLCanvasElement {
    let sprite = this.spriteCache.get(colorHex);
    if (!sprite) {
      sprite = createGlowSprite(colorHex, 64);
      this.spriteCache.set(colorHex, sprite);
    }
    return sprite;
  }

  /**
   * L1: Renders row/lane anchor flashes cleanly behind the notes.
   */
  public drawRowFlashes(
    ctx: CanvasRenderingContext2D,
    rollX: number,
    rollW: number,
    playheadX: number,
    scrollY: number,
    rawDt: number
  ): void {
    const dt = Math.min(rawDt, 0.033);
    const flashLeft = Math.max(rollX, playheadX - 36);
    const flashRight = Math.min(rollX + rollW, playheadX + Math.min(220, rollW * 0.42));
    const flashSpan = Math.max(16, flashRight - flashLeft);

    for (let i = 0; i < MAX_ROW_FLASHES; i++) {
      const f = this.rowFlashes[i];
      if (!f.active) continue;
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.active = false;
        continue;
      }

      const t = f.life / f.maxLife;
      const alpha = (1 - t) * (1 - t) * 0.24 * f.intensity;
      const drawY = f.y - scrollY;

      const grad = ctx.createLinearGradient(flashLeft, 0, flashRight, 0);
      const stopMid = Math.max(0.05, Math.min(0.45, (playheadX - flashLeft) / flashSpan));
      grad.addColorStop(0, hexToRgba(f.color, 0));
      grad.addColorStop(stopMid, hexToRgba(f.color, alpha));
      grad.addColorStop(1, hexToRgba(f.color, 0));

      ctx.fillStyle = grad;
      ctx.fillRect(flashLeft, drawY, flashSpan, f.h);
    }
  }

  /**
   * L2 (sustained): Draws subtle compact intersection glow where long active notes cross playhead.
   */
  public drawSustainedIntersections(
    ctx: CanvasRenderingContext2D,
    playheadX: number,
    activeNotes: Array<{ y: number; h: number; color: string }>
  ): void {
    const cap = Math.min(activeNotes.length, 16);
    for (let i = 0; i < cap; i++) {
      const a = activeNotes[i];
      const sprite = this.getGlowSprite(a.color);
      const size = Math.max(18, Math.min(28, a.h * 3.4));
      ctx.globalAlpha = 0.62;
      ctx.drawImage(
        sprite,
        playheadX - size * 0.5,
        a.y + a.h * 0.5 - size * 0.5,
        size,
        size
      );
    }
    ctx.globalAlpha = 1;
  }

  /**
   * L2 (onset core) + L3 (shockwave) + L4 (directional vector streak sparks).
   */
  public drawBurstsAndSparks(
    ctx: CanvasRenderingContext2D,
    scrollY: number,
    rawDt: number
  ): void {
    const dt = Math.min(rawDt, 0.033);
    let alive = 0;

    // Count remaining active row flashes too
    for (let i = 0; i < MAX_ROW_FLASHES; i++) {
      if (this.rowFlashes[i].active) alive++;
    }

    ctx.save();

    // L2 + L3: Core Flash Sprite & Expanding Capsule / Circle Shockwave
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;
      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        continue;
      }
      alive++;

      const t = b.life / b.maxLife;
      const alpha = (1 - t) * (1 - t); // quadratic decay for crisp finish
      const drawY = b.y - scrollY;

      // L2: Fast-contracting pre-rendered glow core (peaks in first 60-100ms)
      if (t < 0.72) {
        const coreT = t / 0.72;
        const glowSize = (b.kind === 'kick' ? 54 : 38) * b.scale * (1 - coreT * 0.55);
        ctx.globalAlpha = (1 - coreT) * 0.92;
        const sprite = this.getGlowSprite(b.color);
        ctx.drawImage(
          sprite,
          b.x - glowSize * 0.5,
          drawY - glowSize * 0.5,
          glowSize,
          glowSize
        );
      }

      // L3: Expanding shockwave (capsule for melodic, circle for drums/kick)
      ctx.globalAlpha = alpha * (b.kind === 'kick' ? 0.85 : 0.72);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = (b.kind === 'kick' ? 2.2 : 1.6) * (1 - t * 0.45);

      if (b.kind === 'melodic') {
        const rw = (10 + t * 26) * b.scale;
        const rh = (5 + t * 11) * b.scale;
        ctx.beginPath();
        ctx.roundRect(b.x - rw * 0.5, drawY - rh * 0.5, rw, rh, rh * 0.5);
        ctx.stroke();
      } else {
        const radius = 5 + t * (b.kind === 'kick' ? 28 : 18) * b.scale;
        ctx.beginPath();
        ctx.arc(b.x, drawY, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // L4: Directional velocity-vector streak sparks (with bright tip glint on early life)
    ctx.lineCap = 'round';
    const drag = Math.pow(0.91, dt * 60);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }
      alive++;

      const t = s.life / s.maxLife;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= drag;
      s.vy += 260 * dt;

      const drawY = s.y - scrollY;
      const tailX = s.x - s.vx * 0.036;
      const tailY = drawY - s.vy * 0.036;

      ctx.globalAlpha = Math.max(0, (1 - t) * 0.95);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * (1 - t * 0.35);
      ctx.beginPath();
      ctx.moveTo(s.x, drawY);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      // Hot bright spark tip during initial burst
      if (t < 0.45) {
        ctx.globalAlpha = (1 - t / 0.45) * 0.9;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(s.x - 1, drawY - 1, 2, 2);
      }
    }

    ctx.restore();
    this.activeCount = alive;
  }
}
