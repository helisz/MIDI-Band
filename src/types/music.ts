export type DrumLane = 'KK' | 'SN' | 'TM' | 'HH' | 'CY';

export type InstrumentType =
  | 'brass'
  | 'keys'
  | 'epiano'
  | 'bass'
  | 'vibraphone'
  | 'drums'
  | 'violin'
  | 'cello'
  | 'guitar'
  | 'vocal'
  | 'sax'
  | 'woodwind'
  | 'synth'
  | 'harp'
  | 'percussion';

export type SynthPreset =
  | 'brass'
  | 'piano'
  | 'epiano'
  | 'bass'
  | 'vibraphone'
  | 'guitar'
  | 'strings'
  | 'organ'
  | 'woodwind'
  | 'synth'
  | 'harp'
  | 'vocal'
  | 'drums';

export type Species = 'cat' | 'dog';

export type CoatPalette =
  | 'bauhaus-ivory'
  | 'ink-tuxedo'
  | 'vermilion-tabby'
  | 'cobalt-spot'
  | 'ochre-shiba'
  | 'arch-slate';

export type EyeStyle = 'dot' | 'shades' | 'glasses' | 'half-moon' | 'focused';

export type AccessoryType =
  | 'none'
  | 'beret'
  | 'top-hat'
  | 'beanie'
  | 'bowtie'
  | 'headphones'
  | 'visor'
  | 'scarf'
  | 'crown'
  | 'flower';

export type OutfitStyle = 'sweater' | 'overalls' | 'cardigan' | 'stripes';

export type ThemeAccentMode = 'vermilion' | 'cobalt' | 'ochre' | 'bauhaus-tri';

export type SoundbankStyle =
  | 'auto-band'
  | 'lofi-jazz'
  | 'chiptune'
  | 'synthwave'
  | 'music-box'
  | 'chamber';

export type AudioPlaybackMode = 'original' | 'midi';

export type RollViewMode = 'lanes' | 'roll';

export interface MidiNoteEvent {
  id: number;
  trackId: string;
  time: number;
  duration: number;
  endTime: number;
  midi: number;
  name: string;
  velocity: number;
  isDrum: boolean;
  drumLane?: DrumLane;
}

export interface TempoEvent {
  ticks: number;
  time: number;
  bpm: number;
}

export interface TimeSigEvent {
  ticks: number;
  time: number;
  numerator: number;
  denominator: number;
}

export interface TrackConfig {
  id: string;
  originalIndex: number;
  name: string;
  instrumentName: string;
  family: string;
  channel: number;
  isDrum: boolean;
  noteCount: number;
  minMidi: number;
  maxMidi: number;
  muted: boolean;
  solo: boolean;
  volume: number; // 0..1.2
  pan: number; // -1..1
  synthPreset: SynthPreset;
  instrumentType: InstrumentType;
  color: string;
}

export interface CharacterConfig {
  id: string;
  name: string;
  slotIndex: number; // 0..15
  species: Species;
  coat: CoatPalette;
  eyeStyle: EyeStyle;
  accessory: AccessoryType;
  outfit?: OutfitStyle;
  trackId: string | null;
  instrumentType: InstrumentType;
  pitchMin: number | null;
  pitchMax: number | null;
}

export interface CharacterLookPref {
  name: string;
  species: Species;
  coat: CoatPalette;
  eyeStyle: EyeStyle;
  accessory: AccessoryType;
  outfit?: OutfitStyle;
}

export interface ParsedSong {
  id: string;
  title: string;
  fileName: string;
  duration: number;
  ppq: number;
  initialBpm: number;
  initialTimeSig: [number, number];
  tempos: TempoEvent[];
  timeSignatures: TimeSigEvent[];
  tracks: TrackConfig[];
  notes: MidiNoteEvent[]; // sorted by time ascending
  totalNotes: number;
  minMelodicMidi: number;
  maxMelodicMidi: number;
}

export interface CharacterLiveState {
  active: boolean;
  intensity: number; // 0..1
  latestMidi: number | null;
  latestNoteName: string | null;
  normalizedPitch: number; // 0..1
  lastTriggerTime: number;
  triggerCount: number;
  drumTriggers: Record<DrumLane, number>; // timestamp of last trigger
}

export interface PlaybackSnapshot {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  bar: number;
  beat: number;
  beatPhase: number; // 0..1
  totalBeats: number; // continuous musical beat counter across tempo changes
  bpm: number;
  effectiveBpm: number; // bpm * playbackRate
  timeSig: [number, number];
  activeNotes: MidiNoteEvent[];
  activeMelodicMidis: Set<number>;
  activeDrumLanes: Set<DrumLane>;
  characterStates: Record<string, CharacterLiveState>;
}

export interface BuiltinSongMeta {
  id: string;
  title: string;
  subtitle: string;
  url: string;
}

export interface MidiFolderItem {
  id: string;
  name: string;
  path: string; // full relative Storage path, e.g. "Classic/Vivaldi"
  parentPath: string; // "" for root, "Classic" for "Classic/Vivaldi"
  sortOrder: number;
  createdAt: string;
  songCount: number; // total MIDI count inside this folder (recursive)
}

export interface LibrarySongItem {
  id: string;
  fileName: string;
  title: string;
  url: string;
  cacheKey: string;
  size: number;
  mtimeMs: number;
  source: 'folder' | 'uploaded' | 'supabase';
  folderId?: string | null;
  folderPath?: string; // "" for root, "Classic/Vivaldi" for nested files
  storagePath?: string;
  audioUrl?: string; // paired companion audio (.mp3/.m4a/.wav/.ogg)
  audioFileName?: string;
  audioStoragePath?: string;
  hasOriginalAudio?: boolean;
  status: 'idle' | 'parsing' | 'ready' | 'error';
  trackCount?: number;
  bpm?: number;
  duration?: number;
  timeSig?: [number, number];
}
