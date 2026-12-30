import * as Tone from 'tone';
import {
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
  private rigs: Map<string, TrackSynthRig> = new Map();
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

  private schedulerTimer: number | null = null;
  private nextNoteIndex = 0;
  private readonly lookaheadSec = 0.14;
  private readonly scheduleIntervalMs = 25;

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

  public setOnEnded(cb: (() => void) | null) {
    this.onEndedCallback = cb;
  }

  public async ensureAudioReady(): Promise<void> {
    await Tone.start();
    const ctx = Tone.getContext();
    if (ctx.state !== 'running') {
      await ctx.resume();
    }
    if (!this.isInitialized) {
      this.masterLimiter = new Tone.Limiter(-2).toDestination();
      this.masterGain = new Tone.Gain(this.masterVolume).connect(this.masterLimiter);
      this.isInitialized = true;
      if (this.tracks.length > 0) {
        this.rebuildRigs();
      }
    }
  }

  public loadSong(song: ParsedSong, tracks: TrackConfig[]) {
    this.pause();
    this.song = song;
    this.pausedTime = 0;
    this.nextNoteIndex = 0;
    this.charTriggerMemory.clear();
    this.setTracks(tracks);
  }

  public setTracks(tracks: TrackConfig[]) {
    this.tracks = tracks;
    this.trackMap.clear();
    for (const t of tracks) {
      this.trackMap.set(t.id, t);
    }
    if (this.isInitialized) {
      this.syncRigs();
    }
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.2, vol));
    if (this.masterGain) {
      this.masterGain.gain.rampTo(this.masterVolume, 0.04);
    }
  }

  public setLoop(loop: boolean) {
    this.loop = loop;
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
    if (this.isPlaying) {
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
    await this.ensureAudioReady();
    if (this.isPlaying) return;

    if (this.pausedTime >= this.song.duration - 0.05) {
      this.pausedTime = 0;
      this.charTriggerMemory.clear();
    }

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
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.releaseAllVoices();
  }

  public stop(): void {
    this.pause();
    this.pausedTime = 0;
    this.nextNoteIndex = 0;
    this.charTriggerMemory.clear();
  }

  public seek(seconds: number): void {
    if (!this.song) return;
    const target = Math.max(0, Math.min(this.song.duration, seconds));
    this.releaseAllVoices();
    this.pausedTime = target;
    this.nextNoteIndex = this.findFirstNoteIndexAtOrAfter(target);
    this.charTriggerMemory.clear();
    if (this.isPlaying) {
      this.startAudioTime = this.getAudioContextTime() - target / this.playbackRate;
      this.scheduleBatch();
    }
  }

  public dispose(): void {
    this.pause();
    this.disposeRigs();
    this.masterGain?.dispose();
    this.masterLimiter?.dispose();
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
    const anySolo = this.tracks.some((t) => t.solo);
    if (anySolo) return track.solo && !track.muted;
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
      } else {
        this.pause();
        this.pausedTime = this.song.duration;
        this.onEndedCallback?.();
        return;
      }
    }

    const windowEndSongTime = currentSongTime + this.lookaheadSec * this.playbackRate;
    const notes = this.song.notes;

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

      const scheduleAt = Math.max(
        nowAudio + 0.005,
        this.startAudioTime + note.time / this.playbackRate
      );
      const dur = Math.max(0.05, Math.min(3.5, note.duration / this.playbackRate));
      const vel = Math.max(0.1, Math.min(1, note.velocity * 0.85));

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
          rig.drumKit.kick.triggerAttackRelease('C1', '8n', time, velocity);
        } else if (lane === 'SN') {
          rig.drumKit.snareNoise.triggerAttackRelease('16n', time, velocity * 0.65);
          rig.drumKit.snareTone.triggerAttackRelease('D2', '16n', time, velocity * 0.5);
        } else if (lane === 'TM') {
          const tomPitch = note.midi >= 47 ? 'G2' : note.midi >= 43 ? 'D2' : 'A1';
          rig.drumKit.tom.triggerAttackRelease(tomPitch, '8n', time, velocity * 0.8);
        } else if (lane === 'HH') {
          rig.drumKit.hihat.triggerAttackRelease('32n', time, velocity * 0.35);
        } else {
          rig.drumKit.cymbal.triggerAttackRelease('4n', time, velocity * 0.32);
        }
        return;
      }

      if (rig.poly) {
        const freq = Tone.Frequency(note.midi, 'midi').toFrequency();
        rig.poly.triggerAttackRelease(freq, duration, time, velocity * 0.65);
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

    for (const track of this.tracks) {
      const existing = this.rigs.get(track.id);
      if (!existing || existing.preset !== track.synthPreset || existing.soundbank !== this.soundbank) {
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
    const dest = this.masterGain || Tone.getDestination();
    const db = track.volume <= 0.001 ? -Infinity : Tone.gainToDb(track.volume);
    const channel = new Tone.Channel({ volume: db, pan: track.pan }).connect(dest);
    const extraNodes: Tone.ToneAudioNode[] = [];
    const sb = this.soundbank;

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
          attack: 0.002,
          decay: isSynth ? 0.36 : isLofi ? 0.18 : 0.24,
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
          attack: 0.001,
          decay: isChip ? 0.09 : isLofi ? 0.09 : 0.13,
          sustain: 0,
        },
      }).connect(snareFilter);

      const snareTone = new Tone.MembraneSynth({
        pitchDecay: 0.02,
        octaves: isBox ? 1.5 : 2,
        oscillator: { type: isChip ? 'triangle' : 'sine' },
        envelope: { attack: 0.001, decay: 0.085, sustain: 0, release: 0.04 },
      }).connect(channel);

      const tom = new Tone.MembraneSynth({
        pitchDecay: 0.05,
        octaves: 3,
        oscillator: { type: isChip ? 'triangle' : 'sine' },
        envelope: { attack: 0.002, decay: isBox ? 0.12 : 0.2, sustain: 0.01, release: 0.1 },
      }).connect(channel);

      const hhFilter = new Tone.Filter(isLofi ? 5200 : 7200, 'highpass').connect(channel);
      extraNodes.push(hhFilter);
      const hihat = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: isChip ? 0.03 : 0.045, sustain: 0 },
      }).connect(hhFilter);

      const cyFilter = new Tone.Filter(isLofi ? 3600 : 4800, 'bandpass').connect(channel);
      extraNodes.push(cyFilter);
      const cymbal = new Tone.NoiseSynth({
        noise: { type: isChip ? 'white' : 'pink' },
        envelope: { attack: 0.005, decay: isLofi ? 0.3 : 0.45, sustain: 0 },
      }).connect(cyFilter);

      return {
        preset: 'drums',
        soundbank: sb,
        channel,
        extraNodes,
        drumKit: { kick, snareNoise, snareTone, tom, hihat, cymbal },
      };
    }

    let poly: Tone.PolySynth;
    const isBassTrack = track.synthPreset === 'bass' || track.instrumentType === 'bass';

    if (sb === 'chiptune') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: isBassTrack ? 'triangle' : 'square' },
        envelope: {
          attack: 0.003,
          decay: 0.18,
          sustain: isBassTrack ? 0.55 : 0.32,
          release: 0.08,
        },
      });
      const lp = new Tone.Filter(isBassTrack ? 1200 : 3800, 'lowpass').connect(channel);
      extraNodes.push(lp);
      poly.connect(lp);
      poly.maxPolyphony = 12;
      return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
    }

    if (sb === 'lofi-jazz') {
      poly = isBassTrack
        ? new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.012, decay: 0.28, sustain: 0.42, release: 0.22 },
          })
        : new Tone.PolySynth(Tone.FMSynth, {
            harmonicity: 1.5,
            modulationIndex: 1.4,
            oscillator: { type: 'sine' },
            modulation: { type: 'sine' },
            envelope: { attack: 0.015, decay: 0.5, sustain: 0.3, release: 0.45 },
          });
      const warmLp = new Tone.Filter(isBassTrack ? 650 : 1450, 'lowpass').connect(channel);
      extraNodes.push(warmLp);
      poly.connect(warmLp);
      poly.maxPolyphony = 12;
      return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
    }

    if (sb === 'synthwave') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: isBassTrack
          ? { type: 'sawtooth' }
          : { type: 'fatsawtooth', count: 3, spread: 24 },
        envelope: {
          attack: isBassTrack ? 0.006 : 0.025,
          decay: 0.26,
          sustain: 0.56,
          release: 0.32,
        },
      });
      const synthLp = new Tone.Filter({
        frequency: isBassTrack ? 720 : 2400,
        type: 'lowpass',
        Q: 2.2,
      }).connect(channel);
      extraNodes.push(synthLp);
      poly.connect(synthLp);
      poly.maxPolyphony = 10;
      return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
    }

    if (sb === 'music-box') {
      poly = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: isBassTrack ? 2 : 5,
        modulationIndex: isBassTrack ? 1.1 : 2.6,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: {
          attack: 0.002,
          decay: isBassTrack ? 0.45 : 0.68,
          sustain: 0.04,
          release: 0.72,
        },
      }).connect(channel);
      poly.maxPolyphony = 14;
      return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
    }

    if (sb === 'chamber') {
      poly = new Tone.PolySynth(Tone.Synth, {
        oscillator: isBassTrack
          ? { type: 'triangle4' }
          : { type: 'fatsawtooth', count: 2, spread: 16 },
        envelope: {
          attack: isBassTrack ? 0.04 : 0.11,
          decay: 0.3,
          sustain: 0.68,
          release: 0.42,
        },
      });
      const chamberLp = new Tone.Filter(isBassTrack ? 900 : 1550, 'lowpass').connect(channel);
      extraNodes.push(chamberLp);
      poly.connect(chamberLp);
      poly.maxPolyphony = 12;
      return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
    }

    // Default: 'auto-band' per-track instrument presets
    switch (track.synthPreset) {
      case 'bass':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle8' },
          envelope: { attack: 0.008, decay: 0.22, sustain: 0.45, release: 0.18 },
        }).connect(channel);
        poly.maxPolyphony = 6;
        break;
      case 'brass':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
          envelope: { attack: 0.035, decay: 0.18, sustain: 0.62, release: 0.18 },
        });
        {
          const lp = new Tone.Filter(2100, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = 10;
        break;
      case 'epiano':
        poly = new Tone.PolySynth(Tone.FMSynth, {
          harmonicity: 2,
          modulationIndex: 2.2,
          oscillator: { type: 'sine' },
          modulation: { type: 'triangle' },
          envelope: { attack: 0.005, decay: 0.45, sustain: 0.25, release: 0.4 },
          modulationEnvelope: { attack: 0.005, decay: 0.25, sustain: 0.1, release: 0.2 },
        }).connect(channel);
        poly.maxPolyphony = 14;
        break;
      case 'vibraphone':
        poly = new Tone.PolySynth(Tone.FMSynth, {
          harmonicity: 4,
          modulationIndex: 1.4,
          oscillator: { type: 'sine' },
          modulation: { type: 'sine' },
          envelope: { attack: 0.004, decay: 0.65, sustain: 0.15, release: 0.75 },
        }).connect(channel);
        poly.maxPolyphony = 12;
        break;
      case 'guitar':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle' },
          envelope: { attack: 0.004, decay: 0.28, sustain: 0.12, release: 0.22 },
        }).connect(channel);
        poly.maxPolyphony = 10;
        break;
      case 'strings':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fatsawtooth', count: 2, spread: 22 },
          envelope: { attack: 0.14, decay: 0.3, sustain: 0.65, release: 0.45 },
        });
        {
          const lp = new Tone.Filter(1600, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = 12;
        break;
      case 'organ':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'sine4' },
          envelope: { attack: 0.015, decay: 0.1, sustain: 0.75, release: 0.12 },
        }).connect(channel);
        poly.maxPolyphony = 12;
        break;
      case 'woodwind':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'sine2' },
          envelope: { attack: 0.045, decay: 0.18, sustain: 0.68, release: 0.22 },
        });
        {
          const lp = new Tone.Filter(2600, 'lowpass').connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = 10;
        break;
      case 'synth':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fatsawtooth', count: 3, spread: 20 },
          envelope: { attack: 0.018, decay: 0.24, sustain: 0.55, release: 0.28 },
        });
        {
          const lp = new Tone.Filter({ frequency: 2300, type: 'lowpass', Q: 1.8 }).connect(channel);
          extraNodes.push(lp);
          poly.connect(lp);
        }
        poly.maxPolyphony = 12;
        break;
      case 'harp':
        poly = new Tone.PolySynth(Tone.FMSynth, {
          harmonicity: 3,
          modulationIndex: 1.2,
          oscillator: { type: 'triangle' },
          modulation: { type: 'sine' },
          envelope: { attack: 0.003, decay: 0.6, sustain: 0.08, release: 0.75 },
        }).connect(channel);
        poly.maxPolyphony = 14;
        break;
      case 'vocal':
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'fatsine', count: 3, spread: 16 },
          envelope: { attack: 0.09, decay: 0.25, sustain: 0.7, release: 0.36 },
        });
        {
          const bp = new Tone.Filter({ frequency: 1350, type: 'lowpass', Q: 1.2 }).connect(channel);
          extraNodes.push(bp);
          poly.connect(bp);
        }
        poly.maxPolyphony = 12;
        break;
      case 'piano':
      default:
        poly = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle4' },
          envelope: { attack: 0.005, decay: 0.38, sustain: 0.22, release: 0.35 },
        }).connect(channel);
        poly.maxPolyphony = 16;
        break;
    }

    return { preset: track.synthPreset, soundbank: sb, channel, extraNodes, poly };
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
    const emptySnapshot: PlaybackSnapshot = {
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

    if (!this.song) return emptySnapshot;

    const currentTime = this.getCurrentTime();
    const pos = getMusicalPosition(this.song, currentTime);
    const songSecPerBeat = 60 / Math.max(30, pos.bpm);
    const drumVisualWindow = Math.max(0.08, Math.min(0.22, songSecPerBeat * 0.28));
    const notes = this.song.notes;

    // Binary search for notes starting <= currentTime, then scan backwards up to max 6s sustain window
    const activeNotes: MidiNoteEvent[] = [];
    const activeMelodicMidis = new Set<number>();
    const activeDrumLanes = new Set<DrumLane>();
    const activeByTrack = new Map<string, MidiNoteEvent[]>();

    const upperIdx = this.findFirstNoteIndexAtOrAfter(currentTime + 0.001);
    const lookbackCutoff = currentTime - 6.0;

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

    const characterStates: Record<string, CharacterLiveState> = {};

    for (const char of characters) {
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

      const trackNotes = char.trackId ? activeByTrack.get(char.trackId) || [] : [];
      const matchingNotes = trackNotes.filter((n) => {
        if (n.isDrum) return true;
        if (char.pitchMin !== null && n.midi < char.pitchMin) return false;
        if (char.pitchMax !== null && n.midi > char.pitchMax) return false;
        return true;
      });

      const active = matchingNotes.length > 0;
      let intensity = 0;

      if (active) {
        // Pick most recently started note for pitch & label
        let latest = matchingNotes[0];
        for (const n of matchingNotes) {
          if (n.time > latest.time) latest = n;
          if (n.isDrum && n.drumLane) {
            if (n.time > mem.drumTriggers[n.drumLane]) {
              mem.drumTriggers[n.drumLane] = n.time;
            }
          }
        }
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

      characterStates[char.id] = {
        active,
        intensity,
        latestMidi: mem.latestMidi,
        latestNoteName: mem.latestNoteName,
        normalizedPitch,
        lastTriggerTime: mem.lastTriggerTime,
        triggerCount: mem.triggerCount,
        drumTriggers: { ...mem.drumTriggers },
      };
    }

    return {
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
  }
}
