import * as Tone from 'tone';
import {
  AudioPlaybackMode,
  CharacterConfig,
  CharacterLiveState,
  DrumLane,
  MidiNoteEvent,
  ParsedSong,
  PlaybackSnapshot,
  SoundbankStyle,
  SynthPreset,
  TrackConfig,
} from '../types/music';
import { getMusicalPosition } from './midiParser';

interface TrackSynthRig {
  preset: SynthPreset;
  soundbank: SoundbankStyle;
  denseMode: boolean;
  polyLimit: number;
  channel: Tone.Channel;
  extraNodes?: Tone.ToneAudioNode[];
  poly?: Tone.PolySynth;
  drumKit?: {
    kick: Tone.MembraneSynth;
    snareNoise: Tone.NoiseSynth;
    snareTone: Tone.MembraneSynth;
    tom: Tone.MembraneSynth;
    hihat: Tone.NoiseSynth;
    cymbal: Tone.NoiseSynth;
  };
}

/**
 * Sample-accurate Audio + Playback Clock Engine.
 * Uses Web Audio AudioContext.currentTime as the single master clock for both
 * lookahead note scheduling and 60fps visual frame snapshots (zero drift).
 */
export class MidiAudioEngine {
  private song: ParsedSong | null = null;
  private tracks: TrackConfig[] = [];
  private trackMap: Map<string, TrackConfig> = new Map();
  private trackIndexMap: Map<string, number> = new Map();
  private anySolo = false;
  private maxNoteLookbackSec = 6.0;
  private rigs: Map<string, TrackSynthRig> = new Map();

  // Reusable per-frame scratch buffers to eliminate 60fps GC pauses on long/dense songs
  private scratchActiveNotes: MidiNoteEvent[] = [];
  private scratchActiveMelodicMidis: Set<number> = new Set();
  private scratchActiveDrumLanes: Set<DrumLane> = new Set();
  private scratchActiveByTrack: Map<string, MidiNoteEvent[]> = new Map();
  private scratchCharStates: Record<string, CharacterLiveState> = {};
  private ensembleBusGain: Tone.Gain | null = null;
  private masterHighpass: Tone.Filter | null = null;
  private masterCompressor: Tone.Compressor | null = null;
  private masterGain: Tone.Gain | null = null;
  private masterLimiter: Tone.Limiter | null = null;

  private isPlaying = false;
  private isInitialized = false;
  private startAudioTime = 0;
  private pausedTime = 0;
  private playbackRate = 1;
  private loop = true;
  private masterVolume = 0.82;
  private soundbank: SoundbankStyle = 'auto-band';

  // Optional paired original audio (.mp3/.m4a/.wav/.ogg) synced to MIDI animation clock
  private backingAudioEl: HTMLAudioElement | null = null;
  private backingAudioUrl: string | null = null;
  private audioPlaybackMode: AudioPlaybackMode = 'original';
  private lastBackingTime = 0;

  private schedulerTimer: number | null = null;
  private nextNoteIndex = 0;
  private readonly lookaheadSec = 0.16;
  private readonly scheduleIntervalMs = 25;
  private recentNoteTriggers: Map<string, number> = new Map();

  // Cached paused snapshot to avoid per-frame allocations & binary search when idle
  private cachedPausedSnapshot: PlaybackSnapshot | null = null;
  private cachedPausedKey = '';

  // Persistent trigger memories for smooth decay animations
  private charTriggerMemory: Map<
    string,
    {
      lastTriggerTime: number;
      latestMidi: number | null;
      latestNoteName: string | null;
      triggerCount: number;
      drumTriggers: Record<DrumLane, number>;
    }
  > = new Map();

  private onEndedCallback: (() => void) | null = null;
  private onDurationChangeCallback: ((duration: number) => void) | null = null;
  private backingPrimed = false;

  public setOnEnded(cb: (() => void) | null) {
    this.onEndedCallback = cb;
  }

  public setOnDurationChange(cb: ((duration: number) => void) | null) {
    this.onDurationChangeCallback = cb;
  }

  private getOrCreateBackingAudio(): HTMLAudioElement {
    if (!this.backingAudioEl) {
      const el = new Audio();
      el.preload = 'auto';
      const pitchEl = el as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitchEl) pitchEl.preservesPitch = true;
      if ('webkitPreservesPitch' in pitchEl) pitchEl.webkitPreservesPitch = true;
      el.onloadedmetadata = () => {
        if (
          this.backingAudioUrl &&
          this.song &&
          Number.isFinite(el.duration) &&
          el.duration > this.song.duration + 0.15
        ) {
          this.song.duration = el.duration;
          this.cachedPausedSnapshot = null;
          this.onDurationChangeCallback?.(el.duration);
        }
      };
      el.onended = () => {
        if (!this.loop && this.isUsingOriginalAudio() && this.isPlaying) {
          this.isPlaying = false;
          this.pausedTime = this.song?.duration ?? el.duration ?? 0;
          this.onEndedCallback?.();
        }
      };
      this.backingAudioEl = el;
    }
    return this.backingAudioEl;
  }

  /**
   * Unlocks the persistent HTMLAudioElement inside a synchronous user click/tap
   * gesture so delayed playback after async MIDI fetch + 3s theatrical curtain
   * hold is never blocked by Chrome/Safari autoplay policies.
   */
  public primeBackingAudio(): void {
    if (this.backingPrimed || this.isPlaying) return;
    const el = this.getOrCreateBackingAudio();
    if (!el.src) {
      // Tiny silent WAV data URI to unlock the reusable element on Welcome Start
      el.src =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    }
    const prevMuted = el.muted;
    const prevVol = el.volume;
    el.muted = true;
    el.volume = 0;
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (!this.isPlaying) {
          el.pause();
          try {
            el.currentTime = this.pausedTime;
          } catch {
            // ignore before metadata
          }
        }
        el.muted = prevMuted;
        el.volume = Math.max(0, Math.min(1, prevVol));
        this.backingPrimed = true;
      }).catch(() => {
        el.muted = prevMuted;
        el.volume = Math.max(0, Math.min(1, prevVol));
      });
    } else {
      el.muted = prevMuted;
      el.volume = Math.max(0, Math.min(1, prevVol));
    }
  }

  public async ensureAudioReady(): Promise<void> {
    if (!this.isInitialized) {
      try {
        // Use 'balanced' buffer latency instead of 'interactive' to prevent audio-thread underrun crackles on 8-16 track ensembles
        if (Tone.getContext().rawContext.state === 'suspended') {
          Tone.setContext(new Tone.Context({ latencyHint: 'balanced', lookAhead: 0.06 }));
        }
      } catch {
        // Keep existing context if swapping is unsupported
      }
    }
    await Tone.start();
    const ctx = Tone.getContext();
    if (ctx.state !== 'running') {
      await ctx.resume();
    }
    if (!this.isInitialized) {
      // Studio mix bus: Ensemble Headroom Gain -> 32Hz HPF -> Soft-Knee Bus Compressor -> Master Volume -> Brickwall Safety Limiter
      this.masterLimiter = new Tone.Limiter(-1.5).toDestination();
      this.masterGain = new Tone.Gain(this.masterVolume).connect(this.masterLimiter);
      this.masterCompressor = new Tone.Compressor({
        threshold: -14,
        ratio: 3.8,
        attack: 0.015,
        release: 0.18,
        knee: 14,
      }).connect(this.masterGain);
      this.masterHighpass = new Tone.Filter(32, 'highpass').connect(this.masterCompressor);
      this.ensembleBusGain = new Tone.Gain(this.computeEnsembleGain()).connect(this.masterHighpass);

      this.isInitialized = true;
      if (this.tracks.length > 0) {
        this.rebuildRigs();
      }
    }
  }

  private getAudibleTrackCount(): number {
    if (this.tracks.length === 0) return 1;
    let count = 0;
    for (const t of this.tracks) {
      if (this.isTrackAudible(t)) count++;
    }
    return Math.max(1, count);
  }

  private computeEnsembleGain(): number {
    const n = this.getAudibleTrackCount();
    // Auto-headroom scaling (~1 / N^0.56): 1 track -> 1.0, 4 -> 0.46, 8 -> 0.31, 12 -> 0.25, 16 -> 0.21
    // Combined with the soft-knee bus compressor, keeps big ensembles loud, punchy, and distortion-free.
    return Math.max(0.18, Math.min(1.0, 1 / Math.pow(n, 0.56)));
  }

  private updateEnsembleHeadroom() {
    if (this.ensembleBusGain) {
      this.ensembleBusGain.gain.rampTo(this.computeEnsembleGain(), 0.08);
    }
  }

  private getPolyphonyLimit(baseMax: number): number {
    const n = this.tracks.length;
    if (n >= 13) return Math.min(baseMax, 5);
    if (n >= 9) return Math.min(baseMax, 6);
    if (n >= 6) return Math.min(baseMax, 8);
    return Math.min(baseMax, 12);
  }

  private isUsingOriginalAudio(): boolean {
    return Boolean(
      this.backingAudioUrl &&
        this.backingAudioEl &&
        this.audioPlaybackMode === 'original'
    );
  }

  private resetBackingAudio() {
    if (this.backingAudioEl) {
      try {
        this.backingAudioEl.pause();
      } catch {
        // ignore
      }
    }
    this.backingAudioUrl = null;
    this.lastBackingTime = 0;
  }

  private disposeBackingAudio() {
    if (this.backingAudioEl) {
      try {
        this.backingAudioEl.pause();
        this.backingAudioEl.onended = null;
        this.backingAudioEl.onloadedmetadata = null;
        this.backingAudioEl.removeAttribute('src');
        this.backingAudioEl.load();
      } catch {
        // ignore
      }
      this.backingAudioEl = null;
    }
    this.backingAudioUrl = null;
    this.backingPrimed = false;
    this.lastBackingTime = 0;
  }

  public hasOriginalAudio(): boolean {
    return Boolean(this.backingAudioUrl);
  }

  public getAudioPlaybackMode(): AudioPlaybackMode {
    return this.hasOriginalAudio() ? this.audioPlaybackMode : 'midi';
  }

  public setAudioPlaybackMode(mode: AudioPlaybackMode) {
    const resolved: AudioPlaybackMode = this.hasOriginalAudio() ? mode : 'midi';
    if (resolved === this.audioPlaybackMode) return;

    const nowTime = this.getCurrentTime();
    const wasPlaying = this.isPlaying;

    if (wasPlaying) {
      if (this.isUsingOriginalAudio() && this.backingAudioEl) {
        this.backingAudioEl.pause();
      } else {
        if (this.schedulerTimer !== null) {
          window.clearInterval(this.schedulerTimer);
          this.schedulerTimer = null;
        }
        this.recentNoteTriggers.clear();
        this.releaseAllVoices();
      }
    }

    this.audioPlaybackMode = resolved;
    this.pausedTime = nowTime;
    this.cachedPausedSnapshot = null;

    if (wasPlaying && this.song) {
      if (this.isUsingOriginalAudio() && this.backingAudioEl) {
        try {
          this.backingAudioEl.currentTime = nowTime;
        } catch {
          // ignore if metadata not yet ready
        }
        this.lastBackingTime = nowTime;
        this.backingAudioEl.loop = this.loop;
        this.backingAudioEl.playbackRate = this.playbackRate;
        this.backingAudioEl.volume = Math.max(0, Math.min(1, this.masterVolume));
        void this.backingAudioEl.play().catch(() => {
          // ignore autoplay error
        });
      } else {
        void this.ensureAudioReady().then(() => {
          if (!this.isPlaying || this.isUsingOriginalAudio()) return;
          this.startAudioTime = this.getAudioContextTime() - nowTime / this.playbackRate;
          this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(nowTime);
          this.scheduleBatch();
          if (this.schedulerTimer !== null) {
            window.clearInterval(this.schedulerTimer);
          }
          this.schedulerTimer = window.setInterval(
            () => this.scheduleBatch(),
            this.scheduleIntervalMs
          );
        });
      }
    }
  }

  public loadSong(
    song: ParsedSong,
    tracks: TrackConfig[],
    backingAudioUrl?: string | null
  ) {
    this.pause();
    this.resetBackingAudio();
    this.song = song;
    this.pausedTime = 0;
    this.nextNoteIndex = 0;
    this.charTriggerMemory.clear();
    this.recentNoteTriggers.clear();
    this.cachedPausedSnapshot = null;
    // Precompute tightest safe sustain lookback window (avoids scanning 6s backwards on dense staccato pieces)
    let maxDur = 1.2;
    for (let i = 0; i < song.notes.length; i++) {
      const d = song.notes[i].duration;
      if (d > maxDur) maxDur = d;
      if (maxDur >= 6.0) {
        maxDur = 6.0;
        break;
      }
    }
    this.maxNoteLookbackSec = Math.min(6.0, maxDur + 0.25);
    this.setTracks(tracks);

    if (backingAudioUrl) {
      const el = this.getOrCreateBackingAudio();
      el.src = backingAudioUrl;
      el.loop = this.loop;
      el.playbackRate = this.playbackRate;
      el.volume = Math.max(0, Math.min(1, this.masterVolume));
      el.load();
      this.backingAudioUrl = backingAudioUrl;
      this.audioPlaybackMode = 'original';
    } else {
      this.audioPlaybackMode = 'midi';
    }
  }

  public setTracks(tracks: TrackConfig[]) {
    this.tracks = tracks;
    this.cachedPausedSnapshot = null;
    this.trackMap.clear();
    this.trackIndexMap.clear();
    this.anySolo = false;
    tracks.forEach((t, idx) => {
      this.trackMap.set(t.id, t);
      this.trackIndexMap.set(t.id, idx);
      if (t.solo) this.anySolo = true;
    });
    if (this.isInitialized) {
      this.syncRigs();
      this.updateEnsembleHeadroom();
    }
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.2, vol));
    if (this.masterGain) {
      this.masterGain.gain.rampTo(this.masterVolume, 0.04);
    }
    if (this.backingAudioEl) {
      this.backingAudioEl.volume = Math.max(0, Math.min(1, this.masterVolume));
    }
  }

  public setLoop(loop: boolean) {
    this.loop = loop;
    if (this.backingAudioEl) {
      this.backingAudioEl.loop = loop;
    }
  }

  public setSoundbank(style: SoundbankStyle) {
    if (this.soundbank === style) return;
    this.soundbank = style;
    if (this.isInitialized && this.tracks.length > 0) {
      this.releaseAllVoices();
      this.rebuildRigs();
    }
  }

  public getSoundbank(): SoundbankStyle {
    return this.soundbank;
  }

  public setPlaybackRate(rate: number) {
    const clamped = Math.max(0.5, Math.min(1.75, rate));
    if (clamped === this.playbackRate) return;
    const nowTime = this.getCurrentTime();
    this.playbackRate = clamped;
    if (this.backingAudioEl) {
      this.backingAudioEl.playbackRate = clamped;
    }
    if (this.isPlaying && !this.isUsingOriginalAudio()) {
      this.startAudioTime = this.getAudioContextTime() - nowTime / this.playbackRate;
    }
  }

  public getPlaybackRate(): number {
    return this.playbackRate;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private getAudioContextTime(): number {
    return Tone.getContext().rawContext.currentTime;
  }

  public getCurrentTime(): number {
    if (!this.song) return 0;
    if (!this.isPlaying) {
      return Math.max(0, Math.min(this.song.duration, this.pausedTime));
    }
    if (this.isUsingOriginalAudio() && this.backingAudioEl) {
      const t = this.backingAudioEl.currentTime;
      if (Number.isFinite(t)) {
        if (t < this.lastBackingTime - 1.0) {
          this.charTriggerMemory.clear();
        }
        this.lastBackingTime = t;
        return Math.max(0, Math.min(this.song.duration, t));
      }
      return Math.max(0, Math.min(this.song.duration, this.pausedTime));
    }
    const elapsed = (this.getAudioContextTime() - this.startAudioTime) * this.playbackRate;
    if (elapsed >= this.song.duration) {
      if (this.loop) {
        const wrapped = elapsed % this.song.duration;
        this.startAudioTime = this.getAudioContextTime() - wrapped / this.playbackRate;
        this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(wrapped);
        this.charTriggerMemory.clear();
        return wrapped;
      }
      return this.song.duration;
    }
    return Math.max(0, elapsed);
  }

  public async play(): Promise<void> {
    if (!this.song) return;
    if (this.isPlaying) return;

    if (this.pausedTime >= this.song.duration - 0.05) {
      this.pausedTime = 0;
      this.charTriggerMemory.clear();
    }

    if (this.isUsingOriginalAudio() && this.backingAudioEl) {
      const el = this.backingAudioEl;
      el.muted = false;
      el.loop = this.loop;
      el.playbackRate = this.playbackRate;
      el.volume = Math.max(0, Math.min(1, this.masterVolume));
      try {
        if (Math.abs(el.currentTime - this.pausedTime) > 0.08) {
          el.currentTime = this.pausedTime;
        }
      } catch {
        // ignore if metadata not yet ready
      }
      this.lastBackingTime = this.pausedTime;
      this.isPlaying = true;
      try {
        await el.play();
        this.backingPrimed = true;
      } catch {
        this.isPlaying = false;
      }
      return;
    }

    await this.ensureAudioReady();
    if (this.isPlaying) return;

    this.startAudioTime = this.getAudioContextTime() - this.pausedTime / this.playbackRate;
    this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(this.pausedTime);
    this.isPlaying = true;

    this.scheduleBatch();
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
    }
    this.schedulerTimer = window.setInterval(() => this.scheduleBatch(), this.scheduleIntervalMs);
  }

  public pause(): void {
    if (this.isPlaying) {
      this.pausedTime = this.getCurrentTime();
    }
    this.isPlaying = false;
    if (this.backingAudioEl) {
      try {
        this.backingAudioEl.pause();
      } catch {
        // ignore
      }
    }
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.recentNoteTriggers.clear();
    this.releaseAllVoices();
  }

  public stop(): void {
    this.pause();
    this.pausedTime = 0;
    this.lastBackingTime = 0;
    this.nextNoteIndex = 0;
    if (this.backingAudioEl) {
      try {
        this.backingAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
    }
    this.charTriggerMemory.clear();
    this.recentNoteTriggers.clear();
  }

  public seek(seconds: number): void {
    if (!this.song) return;
    const target = Math.max(0, Math.min(this.song.duration, seconds));
    this.releaseAllVoices();
    this.pausedTime = target;
    this.lastBackingTime = target;
    this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(target);
    this.charTriggerMemory.clear();
    this.recentNoteTriggers.clear();
    if (this.backingAudioEl) {
      try {
        this.backingAudioEl.currentTime = target;
      } catch {
        // ignore
      }
    }
    if (this.isPlaying && !this.isUsingOriginalAudio()) {
      this.startAudioTime = this.getAudioContextTime() - target / this.playbackRate;
      this.scheduleBatch();
    }
  }

  public dispose(): void {
    this.pause();
    this.disposeBackingAudio();
    this.disposeRigs();
    this.ensembleBusGain?.dispose();
    this.masterHighpass?.dispose();
    this.masterCompressor?.dispose();
    this.masterGain?.dispose();
    this.masterLimiter?.dispose();
    this.ensembleBusGain = null;
    this.masterHighpass = null;
    this.masterCompressor = null;
    this.masterGain = null;
    this.masterLimiter = null;
    this.isInitialized = false;
  }

  private findFirstNoteIndexAtOrAfter(time: number): number {
    if (!this.song) return 0;
    const notes = this.song.notes;
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (notes[mid].time < time) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  private isTrackAudible(track: TrackConfig): boolean {
    if (this.anySolo) return track.solo && !track.muted;
    return !track.muted;
  }

  private scheduleBatch(): void {
    if (!this.isPlaying || !this.song) return;

    const nowAudio = this.getAudioContextTime();
    const currentSongTime = (nowAudio - this.startAudioTime) * this.playbackRate;

    if (currentSongTime >= this.song.duration) {
      if (this.loop) {
        const wrapped = currentSongTime % this.song.duration;
        this.startAudioTime = nowAudio - wrapped / this.playbackRate;
        this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(wrapped);
        this.charTriggerMemory.clear();
        this.recentNoteTriggers.clear();
      } else {
        this.pause();
        this.pausedTime = this.song.duration;
        this.onEndedCallback?.();
        return;
      }
    }

    const windowEndSongTime = currentSongTime + this.lookaheadSec * this.playbackRate;
    const notes = this.song.notes;
    const audibleCount = this.getAudibleTrackCount();

    // Periodically prune old dedup entries so the map stays tiny
    if (this.recentNoteTriggers.size > 256) {
      for (const [k, ts] of this.recentNoteTriggers.entries()) {
        if (nowAudio - ts > 0.2) this.recentNoteTriggers.delete(k);
      }
    }

    while (this.nextNoteIndex < notes.length) {
      const note = notes[this.nextNoteIndex];
      if (note.time > windowEndSongTime) break;
      this.nextNoteIndex++;

      // Skip stale notes that are more than 60ms behind
      if (note.time < currentSongTime - 0.06) continue;

      const track = this.trackMap.get(note.trackId);
      if (!track || !this.isTrackAudible(track)) continue;

      const rig = this.rigs.get(note.trackId);
      if (!rig) continue;

      // Subtle sub-3ms per-track phase decorrelation for large bands (prevents Beat-1 coherent peak stacking)
      const trackIdx = this.trackIndexMap.get(note.trackId) ?? 0;
      const phaseOffset = audibleCount >= 6 ? (trackIdx % 8) * 0.0004 : 0;

      const scheduleAt = Math.max(
        nowAudio + 0.008,
        this.startAudioTime + note.time / this.playbackRate + phaseOffset
      );

      // Deduplicate identical pitch re-triggers within 22ms on the same track (prevents voice pops & doubling)
      const dedupKey = `${note.trackId}:${note.isDrum ? note.drumLane || note.midi : note.midi}`;
      const prevTs = this.recentNoteTriggers.get(dedupKey);
      if (prevTs !== undefined && Math.abs(scheduleAt - prevTs) < 0.022) {
        continue;
      }
      this.recentNoteTriggers.set(dedupKey, scheduleAt);

      const dur = Math.max(0.05, Math.min(3.0, note.duration / this.playbackRate));
      const vel = Math.max(0.08, Math.min(0.95, note.velocity * 0.8));

      this.triggerNoteOnRig(rig, note, scheduleAt, dur, vel);
    }
  }

  private triggerNoteOnRig(
    rig: TrackSynthRig,
    note: MidiNoteEvent,
    time: number,
    duration: number,
    velocity: number
  ) {
    try {
      if (rig.drumKit && note.isDrum) {
        const lane = note.drumLane || 'KK';
        if (lane === 'KK') {
          rig.drumKit.kick.triggerAttackRelease('C1', '8n', time, velocity * 0.85);
        } else if (lane === 'SN') {
          rig.drumKit.snareNoise.triggerAttackRelease('16n', time, velocity * 0.58);
          rig.drumKit.snareTone.triggerAttackRelease('D2', '16n', time, velocity * 0.44);
        } else if (lane === 'TM') {
          const tomPitch = note.midi >= 47 ? 'G2' : note.midi >= 43 ? 'D2' : 'A1';
          rig.drumKit.tom.triggerAttackRelease(tomPitch, '8n', time, velocity * 0.7);
        } else if (lane === 'HH') {
          rig.drumKit.hihat.triggerAttackRelease('32n', time, velocity * 0.3);
        } else {
          rig.drumKit.cymbal.triggerAttackRelease('4n', time, velocity * 0.28);
        }
        return;
      }

      if (rig.poly) {
        const freq = Tone.Frequency(note.midi, 'midi').toFrequency();
        rig.poly.triggerAttackRelease(freq, duration, time, velocity * 0.58);
      }
    } catch {
      // Safeguard against overlapping voice scheduling edge cases in Web Audio
    }
  }

  private releaseAllVoices() {
    for (const rig of this.rigs.values()) {
      try {
        rig.poly?.releaseAll();
      } catch {
        // ignore
      }
    }
  }

  private rebuildRigs() {
    this.disposeRigs();
    for (const track of this.tracks) {
      this.rigs.set(track.id, this.createRigForTrack(track));
    }
  }

  private syncRigs() {
    const activeIds = new Set(this.tracks.map((t) => t.id));
    for (const [id, rig] of this.rigs.entries()) {
      if (!activeIds.has(id)) {
        this.disposeSingleRig(rig);
        this.rigs.delete(id);
      }
    }

    const denseMode = this.tracks.length >= 7;
    const targetPolyLimit = this.getPolyphonyLimit(12);

    for (const track of this.tracks) {
      const existing = this.rigs.get(track.id);
      if (
        !existing ||
        existing.preset !== track.synthPreset ||
        existing.soundbank !== this.soundbank ||
        existing.denseMode !== denseMode ||
        existing.polyLimit !== targetPolyLimit
      ) {
        if (existing) this.disposeSingleRig(existing);
        this.rigs.set(track.id, this.createRigForTrack(track));
      } else {
        const db = track.volume <= 0.001 ? -Infinity : Tone.gainToDb(track.volume);
        existing.channel.volume.rampTo(db, 0.04);
        existing.channel.pan.rampTo(track.pan, 0.04);
      }
    }
  }

  private createRigForTrack(track: TrackConfig): TrackSynthRig {
    const dest = this.ensembleBusGain || this.masterGain || Tone.getDestination();
    const db = track.volume <= 0.001 ? -Infinity : Tone.gainToDb(track.volume);
    const channel = new Tone.Channel({ volume: db, pan: track.pan }).connect(dest);
    const extraNodes: Tone.ToneAudioNode[] = [];
    const sb = this.soundbank;
    const denseMode = this.tracks.length >= 7;
    const polyLimit = this.getPolyphonyLimit(12);

    if (track.synthPreset === 'drums') {
      const isChip = sb === 'chiptune';
      const isLofi = sb === 'lofi-jazz';
      const isSynth = sb === 'synthwave';
      const isBox = sb === 'music-box';

      const kick = new Tone.MembraneSynth({
        pitchDecay: isSynth ? 0.08 : isChip ? 0.03 : 0.045,
        octaves: isSynth ? 7 : isBox ? 3 : 5.5,
        oscillator: { type: isChip ? 'square' : 'sine' },
        envelope: {
          attack: 0.003,
          decay: isSynth ? 0.34 : isLofi ? 0.18 : 0.22,
          sustain: 0.01,
          release: 0.12,
        },
      }).connect(channel);

      const snareFilter = new Tone.Filter(
        isLofi ? 1200 : isChip ? 2400 : 1800,
        isLofi ? 'bandpass' : 'highpass'
      ).connect(channel);
      extraNodes.push(snareFilter);

      const snareNoise = new Tone.NoiseSynth({
        noise: { type: isLofi ? 'pink' : 'white' },
        envelope: {
          attack: 0.002,
          decay: isChip ? 0.09 : isLofi ? 0.09 : 0.13,
          sustain: 0,
        },
      }).connect(snareFilter);

      const snareTone = new Tone.MembraneSynth({
        pitchDecay: 0.02,
        octaves: isBox ? 1.5 : 2,
        oscillator: { type: isChip ? 'triangle' : 'sine' },
        envelope: { attack: 0.002, decay: 0.085, sustain: 0, release: 0.05 },
      }).connect(channel);

      const tom = new Tone.MembraneSynth({
        pitchDecay: 0.05,
        octaves: 3,
        oscillator: { type: isChip ? 'triangle' : 'sine' },
        envelope: { attack: 0.003, decay: isBox ? 0.12 : 0.2, sustain: 0.01, release: 0.1 },
      }).connect(channel);

      const hhFilter = new Tone.Filter(isLofi ? 5200 : 7200, 'highpass').connect(channel);
      extraNodes.push(hhFilter);
      const hihat = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.002, decay: isChip ? 0.03 : 0.045, sustain: 0 },
      }).connect(hhFilter);

      const cyFilter = new Tone.Filter(isLofi ? 3600 : 4800, 'bandpass').connect(channel);
      extraNodes.push(cyFilter);
      const cymbal = new Tone.NoiseSynth({
        noise: { type: isChip ? 'white' : 'pink' },
        envelope: { attack: 0.006, decay: isLofi ? 0.28 : 0.42, sustain: 0 },
      }).connect(cyFilter);

      return {
        preset: 'drums',
        soundbank: sb,
        denseMode,
        polyLimit,
        channel,
        extraNodes,
        drumKit: { kick, snareNoise, snareTone, tom, hihat, cymbal },
      };
    }

    let poly: Tone.PolySynth;
    const isBassTrack = track.synthPreset === 'bass' || track.instrumentType === 'bass';

    if (sb === 'chiptune') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: isBassTrack ? 'triangle' : 'square4' },
        envelope: {
          attack: 0.008,
          decay: 0.18,
          sustain: isBassTrack ? 0.52 : 0.3,
          release: 0.08,
        },
      });
      const lp = new Tone.Filter(isBassTrack ? 1200 : 3400, 'lowpass').connect(channel);
      extraNodes.push(lp);
      poly.connect(lp);
      poly.maxPolyphony = polyLimit;
      return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
    }

    if (sb === 'lofi-jazz') {
      poly = isBassTrack || denseMode
        ? new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: isBassTrack ? 'sine' : 'triangle4' },
            envelope: { attack: 0.014, decay: 0.32, sustain: 0.36, release: 0.24 },
          })
        : new Tone.PolySynth(Tone.FMSynth, {
            harmonicity: 1.5,
            modulationIndex: 1.4,
            oscillator: { type: 'sine' },
            modulation: { type: 'sine' },
            envelope: { attack: 0.015, decay: 0.48, sustain: 0.28, release: 0.36 },
          });
      const warmLp = new Tone.Filter(isBassTrack ? 650 : 1450, 'lowpass').connect(channel);
      extraNodes.push(warmLp);
      poly.connect(warmLp);
      poly.maxPolyphony = polyLimit;
      return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
    }

    if (sb === 'synthwave') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: isBassTrack
          ? { type: 'sawtooth6' }
          : denseMode
          ? { type: 'sawtooth8' }
          : { type: 'fatsawtooth', count: 2, spread: 20 },
        envelope: {
          attack: isBassTrack ? 0.01 : 0.025,
          decay: 0.26,
          sustain: 0.52,
          release: 0.26,
        },
      });
      const synthLp = new Tone.Filter({
        frequency: isBassTrack ? 720 : 2200,
        type: 'lowpass',
        Q: 1.6,
      }).connect(channel);
      extraNodes.push(synthLp);
      poly.connect(synthLp);
      poly.maxPolyphony = polyLimit;
      return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
    }

    if (sb === 'music-box') {
      poly = denseMode
        ? new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine4' },
            envelope: { attack: 0.008, decay: 0.45, sustain: 0.04, release: 0.42 },
          }).connect(channel)
        : new Tone.PolySynth(Tone.FMSynth, {
            harmonicity: isBassTrack ? 2 : 5,
            modulationIndex: isBassTrack ? 1.1 : 2.2,
            oscillator: { type: 'sine' },
            modulation: { type: 'sine' },
            envelope: {
              attack: 0.008,
              decay: isBassTrack ? 0.42 : 0.6,
              sustain: 0.04,
              release: 0.5,
            },
          }).connect(channel);
      poly.maxPolyphony = polyLimit;
      return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
    }

    if (sb === 'chamber') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: isBassTrack
          ? { type: 'triangle4' }
          : denseMode
          ? { type: 'sawtooth6' }
          : { type: 'fatsawtooth', count: 2, spread: 14 },
        envelope: {
          attack: isBassTrack ? 0.04 : 0.1,
          decay: 0.3,
          sustain: 0.62,
          release: 0.34,
        },
      });
      const chamberLp = new Tone.Filter(isBassTrack ? 900 : 1500, 'lowpass').connect(channel);
      extraNodes.push(chamberLp);
      poly.connect(chamberLp);
      poly.maxPolyphony = polyLimit;
      return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
    }

    // Default: 'auto-band' per-track instrument presets (automatically switches to single-oscillator band-limited waves on 7+ track orchestras to eliminate CPU underruns & phase clipping)
    switch (track.synthPreset) {
      case 'bass':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle6' },
          envelope: { attack: 0.01, decay: 0.22, sustain: 0.44, release: 0.16 },
        }).connect(channel);
        poly.maxPolyphony = Math.min(polyLimit, 5);
        break;
      case 'brass':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: denseMode
            ? { type: 'sawtooth6' }
            : { type: 'fatsawtooth', count: 2, spread: 12 },
          envelope: { attack: 0.035, decay: 0.18, sustain: 0.58, release: 0.18 },
        });
        {
          const lp = new Tone.Filter(2000, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = polyLimit;
        break;
      case 'epiano':
        poly = denseMode
          ? new Tone.PolySynth(Tone.Synth, {
              oscillator: { type: 'sine4' },
              envelope: { attack: 0.009, decay: 0.42, sustain: 0.24, release: 0.3 },
            }).connect(channel)
          : new Tone.PolySynth(Tone.FMSynth, {
              harmonicity: 2,
              modulationIndex: 2.0,
              oscillator: { type: 'sine' },
              modulation: { type: 'triangle' },
              envelope: { attack: 0.008, decay: 0.44, sustain: 0.24, release: 0.34 },
              modulationEnvelope: { attack: 0.008, decay: 0.24, sustain: 0.1, release: 0.2 },
            }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
      case 'vibraphone':
        poly = denseMode
          ? new Tone.PolySynth(Tone.Synth, {
              oscillator: { type: 'sine3' },
              envelope: { attack: 0.008, decay: 0.55, sustain: 0.14, release: 0.45 },
            }).connect(channel)
          : new Tone.PolySynth(Tone.FMSynth, {
              harmonicity: 4,
              modulationIndex: 1.3,
              oscillator: { type: 'sine' },
              modulation: { type: 'sine' },
              envelope: { attack: 0.008, decay: 0.6, sustain: 0.14, release: 0.55 },
            }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
      case 'guitar':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle4' },
          envelope: { attack: 0.008, decay: 0.28, sustain: 0.12, release: 0.2 },
        }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
      case 'strings':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: denseMode
            ? { type: 'sawtooth6' }
            : { type: 'fatsawtooth', count: 2, spread: 18 },
          envelope: { attack: 0.12, decay: 0.28, sustain: 0.6, release: 0.34 },
        });
        {
          const lp = new Tone.Filter(1550, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = polyLimit;
        break;
      case 'organ':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'sine4' },
          envelope: { attack: 0.015, decay: 0.1, sustain: 0.68, release: 0.12 },
        }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
      case 'woodwind':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'sine2' },
          envelope: { attack: 0.04, decay: 0.18, sustain: 0.62, release: 0.2 },
        });
        {
          const lp = new Tone.Filter(2400, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = polyLimit;
        break;
      case 'synth':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: denseMode
            ? { type: 'sawtooth8' }
            : { type: 'fatsawtooth', count: 2, spread: 16 },
          envelope: { attack: 0.018, decay: 0.24, sustain: 0.52, release: 0.24 },
        });
        {
          const lp = new Tone.Filter({ frequency: 2100, type: 'lowpass', Q: 1.4 }).connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = polyLimit;
        break;
      case 'harp':
        poly = denseMode
          ? new Tone.PolySynth(Tone.Synth, {
              oscillator: { type: 'triangle4' },
              envelope: { attack: 0.008, decay: 0.5, sustain: 0.08, release: 0.45 },
            }).connect(channel)
          : new Tone.PolySynth(Tone.FMSynth, {
              harmonicity: 3,
              modulationIndex: 1.1,
              oscillator: { type: 'triangle' },
              modulation: { type: 'sine' },
              envelope: { attack: 0.008, decay: 0.55, sustain: 0.08, release: 0.52 },
            }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
      case 'vocal':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: denseMode
            ? { type: 'sine3' }
            : { type: 'fatsine', count: 2, spread: 14 },
          envelope: { attack: 0.085, decay: 0.24, sustain: 0.64, release: 0.3 },
        });
        {
          const bp = new Tone.Filter({ frequency: 1350, type: 'lowpass', Q: 1.1 }).connect(channel);
          extraNodes.push(bp);
          poly.connect(bp);
        }
        poly.maxPolyphony = polyLimit;
        break;
      case 'piano':
      default:
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle4' },
          envelope: { attack: 0.008, decay: 0.36, sustain: 0.22, release: 0.28 },
        }).connect(channel);
        poly.maxPolyphony = polyLimit;
        break;
    }

    return { preset: track.synthPreset, soundbank: sb, denseMode, polyLimit, channel, extraNodes, poly };
  }

  private disposeSingleRig(rig: TrackSynthRig) {
    try {
      rig.poly?.dispose();
      if (rig.drumKit) {
        rig.drumKit.kick.dispose();
        rig.drumKit.snareNoise.dispose();
        rig.drumKit.snareTone.dispose();
        rig.drumKit.tom.dispose();
        rig.drumKit.hihat.dispose();
        rig.drumKit.cymbal.dispose();
      }
      rig.extraNodes?.forEach((node) => node.dispose());
      rig.channel.dispose();
    } catch {
      // ignore disposal errors
    }
  }

  private disposeRigs() {
    for (const rig of this.rigs.values()) {
      this.disposeSingleRig(rig);
    }
    this.rigs.clear();
  }

  /**
   * Computes a lightweight 60fps snapshot of all currently active notes and
   * per-character animation states using binary search over the sorted note array.
   */
  public getPlaybackSnapshot(characters: CharacterConfig[]): PlaybackSnapshot {
    if (!this.song) {
      return {
        currentTime: 0,
        duration: 1,
        isPlaying: false,
        bar: 1,
        beat: 1,
        beatPhase: 0,
        totalBeats: 0,
        bpm: 120,
        effectiveBpm: 120 * this.playbackRate,
        timeSig: [4, 4],
        activeNotes: [],
        activeMelodicMidis: new Set(),
        activeDrumLanes: new Set(),
        characterStates: {},
      };
    }

    if (!this.isPlaying) {
      const cacheKey = `${this.song.id}:${this.pausedTime.toFixed(4)}:${this.playbackRate}:${characters.length}:${this.tracks.length}`;
      if (this.cachedPausedSnapshot && this.cachedPausedKey === cacheKey) {
        return this.cachedPausedSnapshot;
      }
      this.cachedPausedKey = cacheKey;
    } else {
      this.cachedPausedSnapshot = null;
    }

    const currentTime = this.getCurrentTime();
    const pos = getMusicalPosition(this.song, currentTime);
    const songSecPerBeat = 60 / Math.max(30, pos.bpm);
    const drumVisualWindow = Math.max(0.08, Math.min(0.22, songSecPerBeat * 0.28));
    const notes = this.song.notes;

    // Reuse pre-allocated scratch buffers (zero per-frame Set/Map/Array GC churn!)
    const activeNotes = this.scratchActiveNotes;
    activeNotes.length = 0;
    const activeMelodicMidis = this.scratchActiveMelodicMidis;
    activeMelodicMidis.clear();
    const activeDrumLanes = this.scratchActiveDrumLanes;
    activeDrumLanes.clear();
    const activeByTrack = this.scratchActiveByTrack;
    for (const arr of activeByTrack.values()) {
      arr.length = 0;
    }

    const upperIdx = this.findFirstNoteIndexAtOrAfter(currentTime + 0.001);
    const lookbackCutoff = currentTime - this.maxNoteLookbackSec;

    for (let i = upperIdx - 1; i >= 0; i--) {
      const n = notes[i];
      if (n.time < lookbackCutoff) break;
      // For drums, give a BPM-proportional visual hit window so fast beats snap and slow beats linger
      const visualEnd = n.isDrum ? Math.max(n.endTime, n.time + drumVisualWindow) : n.endTime;
      if (n.time <= currentTime && visualEnd >= currentTime) {
        const track = this.trackMap.get(n.trackId);
        if (!track || !this.isTrackAudible(track)) continue;

        activeNotes.push(n);
        if (n.isDrum && n.drumLane) {
          activeDrumLanes.add(n.drumLane);
        } else {
          activeMelodicMidis.add(n.midi);
        }
        let arr = activeByTrack.get(n.trackId);
        if (!arr) {
          arr = [];
          activeByTrack.set(n.trackId, arr);
        }
        arr.push(n);
      }
    }

    const characterStates = this.scratchCharStates;

    for (let cIdx = 0; cIdx < characters.length; cIdx++) {
      const char = characters[cIdx];
      let mem = this.charTriggerMemory.get(char.id);
      if (!mem) {
        mem = {
          lastTriggerTime: -10,
          latestMidi: null,
          latestNoteName: null,
          triggerCount: 0,
          drumTriggers: { KK: -10, SN: -10, TM: -10, HH: -10, CY: -10 },
        };
        this.charTriggerMemory.set(char.id, mem);
      }

      const trackNotes = char.trackId ? activeByTrack.get(char.trackId) : undefined;
      let latest: MidiNoteEvent | null = null;

      if (trackNotes && trackNotes.length > 0) {
        const pMin = char.pitchMin;
        const pMax = char.pitchMax;
        for (let k = 0; k < trackNotes.length; k++) {
          const n = trackNotes[k];
          if (!n.isDrum) {
            if (pMin !== null && n.midi < pMin) continue;
            if (pMax !== null && n.midi > pMax) continue;
          } else if (n.drumLane && n.time > mem.drumTriggers[n.drumLane]) {
            mem.drumTriggers[n.drumLane] = n.time;
          }
          if (!latest || n.time > latest.time) {
            latest = n;
          }
        }
      }

      const active = latest !== null;
      let intensity = 0;

      if (latest) {
        if (latest.time > mem.lastTriggerTime + 0.005) {
          mem.lastTriggerTime = latest.time;
          mem.latestMidi = latest.midi;
          mem.latestNoteName = latest.name;
          mem.triggerCount += 1;
        }
        const ageBeats = Math.max(0, currentTime - latest.time) / songSecPerBeat;
        intensity = Math.max(0.35, Math.min(1, latest.velocity * Math.exp(-ageBeats * 1.15) + 0.25));
      } else {
        const sinceLast = currentTime - mem.lastTriggerTime;
        const releaseWindow = Math.max(0.12, Math.min(0.45, songSecPerBeat * 0.55));
        if (sinceLast >= 0 && sinceLast < releaseWindow) {
          intensity = Math.max(0, (1 - sinceLast / releaseWindow) * 0.35);
        }
      }

      const boundTrack = char.trackId ? this.trackMap.get(char.trackId) : undefined;
      const minM = char.pitchMin ?? boundTrack?.minMidi ?? 48;
      const maxM = char.pitchMax ?? boundTrack?.maxMidi ?? 72;
      const span = Math.max(1, maxM - minM);
      const normalizedPitch =
        mem.latestMidi !== null
          ? Math.max(0, Math.min(1, (mem.latestMidi - minM) / span))
          : 0.5;

      let stateObj = characterStates[char.id];
      if (!stateObj) {
        stateObj = {
          active,
          intensity,
          latestMidi: mem.latestMidi,
          latestNoteName: mem.latestNoteName,
          normalizedPitch,
          lastTriggerTime: mem.lastTriggerTime,
          triggerCount: mem.triggerCount,
          drumTriggers: mem.drumTriggers,
        };
        characterStates[char.id] = stateObj;
      } else {
        stateObj.active = active;
        stateObj.intensity = intensity;
        stateObj.latestMidi = mem.latestMidi;
        stateObj.latestNoteName = mem.latestNoteName;
        stateObj.normalizedPitch = normalizedPitch;
        stateObj.lastTriggerTime = mem.lastTriggerTime;
        stateObj.triggerCount = mem.triggerCount;
        stateObj.drumTriggers = mem.drumTriggers;
      }
    }

    const snapshot: PlaybackSnapshot = {
      currentTime,
      duration: this.song.duration,
      isPlaying: this.isPlaying,
      bar: pos.bar,
      beat: pos.beat,
      beatPhase: pos.beatPhase,
      totalBeats: pos.totalBeats,
      bpm: pos.bpm,
      effectiveBpm: pos.bpm * this.playbackRate,
      timeSig: pos.timeSig,
      activeNotes,
      activeMelodicMidis,
      activeDrumLanes,
      characterStates,
    };
    if (!this.isPlaying) {
      this.cachedPausedSnapshot = snapshot;
    }
    return snapshot;
  }
}
