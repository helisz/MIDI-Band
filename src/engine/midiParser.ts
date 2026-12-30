import { Midi } from '@tonejs/midi';
import {
  CharacterConfig,
  CharacterLookPref,
  DrumLane,
  InstrumentType,
  MidiNoteEvent,
  ParsedSong,
  SynthPreset,
  TempoEvent,
  TimeSigEvent,
  TrackConfig,
} from '../types/music';
import {
  BAUHAUS_TRACK_COLORS,
  CHARACTER_ROSTER,
  MAX_STAGE_CHARACTERS,
} from '../config/defaults';

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return `${NOTE_NAMES[pc]}${octave}`;
}

export function midiToPitchClass(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12];
}

/**
 * Map General MIDI Percussion key numbers (Channel 10 / index 9) to 5 drum lanes.
 */
export function mapMidiToDrumLane(midi: number): DrumLane {
  if (midi === 35 || midi === 36) return 'KK';
  if (midi === 37 || midi === 38 || midi === 39 || midi === 40) return 'SN';
  if (
    midi === 41 ||
    midi === 43 ||
    midi === 45 ||
    midi === 47 ||
    midi === 48 ||
    midi === 50 ||
    (midi >= 60 && midi <= 68)
  ) {
    return 'TM';
  }
  if (midi === 42 || midi === 44 || midi === 46 || midi === 54 || midi === 69 || midi === 70) {
    return 'HH';
  }
  // Crash, ride, splash, cowbell, china, triangle -> CY
  return 'CY';
}

function inferByKeywords(
  text: string,
  avgMidi: number
): { synthPreset: SynthPreset; instrumentType: InstrumentType } | null {
  const combined = text.toLowerCase();

  if (
    combined.includes('vocal') ||
    combined.includes('voice') ||
    combined.includes('choir') ||
    combined.includes('singer') ||
    combined.includes('melody') ||
    combined.includes('lyric') ||
    combined.includes('aah') ||
    combined.includes('ooh')
  ) {
    return { synthPreset: 'vocal', instrumentType: 'vocal' };
  }
  if (combined.includes('cello') || combined.includes('contrabass') || combined.includes('double bass')) {
    return { synthPreset: 'strings', instrumentType: 'cello' };
  }
  if (combined.includes('violin') || combined.includes('viola') || combined.includes('fiddle')) {
    return { synthPreset: 'strings', instrumentType: 'violin' };
  }
  if (combined.includes('harp') || combined.includes('koto') || combined.includes('guzheng')) {
    return { synthPreset: 'harp', instrumentType: 'harp' };
  }
  if (combined.includes('sax')) {
    return { synthPreset: 'brass', instrumentType: 'sax' };
  }
  if (
    combined.includes('flute') ||
    combined.includes('piccolo') ||
    combined.includes('clarinet') ||
    combined.includes('oboe') ||
    combined.includes('bassoon') ||
    combined.includes('recorder') ||
    combined.includes('whistle') ||
    combined.includes('pipe') ||
    combined.includes('woodwind') ||
    combined.includes('reed')
  ) {
    return { synthPreset: 'woodwind', instrumentType: 'woodwind' };
  }
  if (combined.includes('bass') || combined.includes('tuba')) {
    return { synthPreset: 'bass', instrumentType: 'bass' };
  }
  if (
    combined.includes('guitar') ||
    combined.includes('gitaar') ||
    combined.includes('banjo') ||
    combined.includes('ukulele') ||
    combined.includes('mandolin')
  ) {
    return { synthPreset: 'guitar', instrumentType: 'guitar' };
  }
  if (
    combined.includes('tambourine') ||
    combined.includes('shaker') ||
    combined.includes('conga') ||
    combined.includes('bongo') ||
    combined.includes('timpani') ||
    combined.includes('taiko') ||
    combined.includes('perc')
  ) {
    return { synthPreset: 'vibraphone', instrumentType: 'percussion' };
  }
  if (
    combined.includes('vibe') ||
    combined.includes('vibraphone') ||
    combined.includes('marimba') ||
    combined.includes('celesta') ||
    combined.includes('xylophone') ||
    combined.includes('glockenspiel') ||
    combined.includes('chromatic percussion')
  ) {
    return { synthPreset: 'vibraphone', instrumentType: 'vibraphone' };
  }
  if (
    combined.includes('brass') ||
    combined.includes('trumpet') ||
    combined.includes('trombone') ||
    combined.includes('horn')
  ) {
    return { synthPreset: 'brass', instrumentType: 'brass' };
  }
  if (
    combined.includes('synth') ||
    combined.includes('lead') ||
    combined.includes('pad') ||
    combined.includes('arp') ||
    combined.includes('saw') ||
    combined.includes('square') ||
    combined.includes('dj')
  ) {
    return { synthPreset: 'synth', instrumentType: 'synth' };
  }
  if (combined.includes('electric piano') || combined.includes('rhodes') || combined.includes('wurli') || combined.includes('clav')) {
    return { synthPreset: 'epiano', instrumentType: 'epiano' };
  }
  if (combined.includes('organ') || combined.includes('accordion') || combined.includes('harpsichord')) {
    return { synthPreset: 'organ', instrumentType: 'keys' };
  }
  if (combined.includes('string') || combined.includes('ensemble') || combined.includes('orchestra')) {
    return {
      synthPreset: 'strings',
      instrumentType: avgMidi < 54 ? 'cello' : 'violin',
    };
  }
  if (combined.includes('piano') || combined.includes('key')) {
    return { synthPreset: 'piano', instrumentType: avgMidi < 56 ? 'keys' : 'epiano' };
  }

  return null;
}

function inferByGmProgram(
  program: number,
  avgMidi: number
): { synthPreset: SynthPreset; instrumentType: InstrumentType } | null {
  if (program < 0 || program > 127) return null;

  // 0..3 Acoustic Piano, 4..5 Electric Piano, 6..7 Harpsichord/Clavinet
  if (program >= 0 && program <= 3) {
    return { synthPreset: 'piano', instrumentType: avgMidi < 56 ? 'keys' : 'epiano' };
  }
  if (program === 4 || program === 5) return { synthPreset: 'epiano', instrumentType: 'epiano' };
  if (program === 6 || program === 7) return { synthPreset: 'epiano', instrumentType: 'keys' };

  // 8..15 Chromatic Percussion
  if (program >= 8 && program <= 15) return { synthPreset: 'vibraphone', instrumentType: 'vibraphone' };

  // 16..23 Organ & Accordion
  if (program >= 16 && program <= 23) return { synthPreset: 'organ', instrumentType: 'keys' };

  // 24..31 Guitar
  if (program >= 24 && program <= 31) return { synthPreset: 'guitar', instrumentType: 'guitar' };

  // 32..39 Bass
  if (program >= 32 && program <= 39) return { synthPreset: 'bass', instrumentType: 'bass' };

  // 40..45 Bowed Strings
  if (program === 40 || program === 41) return { synthPreset: 'strings', instrumentType: 'violin' };
  if (program === 42 || program === 43) return { synthPreset: 'strings', instrumentType: 'cello' };
  if (program === 44 || program === 45) {
    return { synthPreset: 'strings', instrumentType: avgMidi < 54 ? 'cello' : 'violin' };
  }

  // 46 Harp, 47 Timpani
  if (program === 46) return { synthPreset: 'harp', instrumentType: 'harp' };
  if (program === 47) return { synthPreset: 'vibraphone', instrumentType: 'percussion' };

  // 48..51 String Ensembles
  if (program >= 48 && program <= 51) {
    return { synthPreset: 'strings', instrumentType: avgMidi < 54 ? 'cello' : 'violin' };
  }

  // 52..54 Choir & Voice
  if (program >= 52 && program <= 54) return { synthPreset: 'vocal', instrumentType: 'vocal' };

  // 55..63 Brass
  if (program >= 55 && program <= 63) return { synthPreset: 'brass', instrumentType: 'brass' };

  // 64..67 Saxophone
  if (program >= 64 && program <= 67) return { synthPreset: 'brass', instrumentType: 'sax' };

  // 68..79 Woodwinds & Pipes
  if (program >= 68 && program <= 79) return { synthPreset: 'woodwind', instrumentType: 'woodwind' };

  // 80..103 Synth Lead, Pad & FX
  if (program >= 80 && program <= 103) return { synthPreset: 'synth', instrumentType: 'synth' };

  // 104..111 Ethnic
  if (program === 104 || program === 105 || program === 106) return { synthPreset: 'guitar', instrumentType: 'guitar' };
  if (program === 107) return { synthPreset: 'harp', instrumentType: 'harp' };
  if (program === 108) return { synthPreset: 'vibraphone', instrumentType: 'vibraphone' };
  if (program === 110) return { synthPreset: 'strings', instrumentType: 'violin' };
  if (program === 109 || program === 111) return { synthPreset: 'woodwind', instrumentType: 'woodwind' };

  // 112..119 Percussive
  if (program >= 112 && program <= 119) return { synthPreset: 'vibraphone', instrumentType: 'percussion' };

  return null;
}

function inferSynthAndInstrument(
  program: number,
  family: string,
  instName: string,
  trackName: string,
  isDrum: boolean,
  avgMidi: number
): { synthPreset: SynthPreset; instrumentType: InstrumentType } {
  if (isDrum) {
    return { synthPreset: 'drums', instrumentType: 'drums' };
  }

  // If program === 0 (often default/unspecified in MIDI files), prefer explicit trackName hints first
  if (program === 0 && trackName.trim()) {
    const byTrackName = inferByKeywords(trackName, avgMidi);
    if (byTrackName) return byTrackName;
  }

  // Primary: Standard General MIDI Program Number (0..127)
  if (program > 0) {
    // Still allow explicit vocal/cello/violin trackName override on generic ensemble/piano patches
    if ((program >= 48 && program <= 51) || program === 0) {
      const byTrackName = inferByKeywords(trackName, avgMidi);
      if (byTrackName) return byTrackName;
    }
    const byProgram = inferByGmProgram(program, avgMidi);
    if (byProgram) return byProgram;
  }

  // Secondary: Combined keywords (family + instrumentName + trackName)
  const byKeywords = inferByKeywords(`${family} ${instName} ${trackName}`, avgMidi);
  if (byKeywords) return byKeywords;

  // Program 0 fallback if no keyword matched
  if (program === 0) {
    return { synthPreset: 'piano', instrumentType: avgMidi < 56 ? 'keys' : 'epiano' };
  }

  // Final pitch-based fallback
  if (avgMidi < 46) {
    return { synthPreset: 'bass', instrumentType: 'bass' };
  }
  return { synthPreset: 'piano', instrumentType: 'keys' };
}

export function parseMidiBuffer(buffer: ArrayBuffer, fileName: string, songId?: string): ParsedSong {
  const midi = new Midi(buffer);
  const ppq = midi.header.ppq || 480;

  const tempos: TempoEvent[] =
    midi.header.tempos.length > 0
      ? midi.header.tempos.map((t) => ({
          ticks: t.ticks,
          time: midi.header.ticksToSeconds(t.ticks),
          bpm: Math.round(t.bpm * 10) / 10,
        }))
      : [{ ticks: 0, time: 0, bpm: 120 }];

  const timeSignatures: TimeSigEvent[] =
    midi.header.timeSignatures.length > 0
      ? midi.header.timeSignatures.map((ts) => ({
          ticks: ts.ticks,
          time: midi.header.ticksToSeconds(ts.ticks),
          numerator: ts.timeSignature[0] || 4,
          denominator: ts.timeSignature[1] || 4,
        }))
      : [{ ticks: 0, time: 0, numerator: 4, denominator: 4 }];

  const tracks: TrackConfig[] = [];
  const notes: MidiNoteEvent[] = [];
  let noteIdCounter = 1;
  let minMelodicMidi = 127;
  let maxMelodicMidi = 0;

  midi.tracks.forEach((track, idx) => {
    if (track.notes.length === 0) return;

    const isDrum =
      track.channel === 9 ||
      track.instrument.percussion ||
      track.instrument.family.toLowerCase().includes('drum') ||
      track.name.toLowerCase().includes('drum');

    let minMidi = 127;
    let maxMidi = 0;
    let sumMidi = 0;

    for (const n of track.notes) {
      if (n.midi < minMidi) minMidi = n.midi;
      if (n.midi > maxMidi) maxMidi = n.midi;
      sumMidi += n.midi;
      if (!isDrum) {
        if (n.midi < minMelodicMidi) minMelodicMidi = n.midi;
        if (n.midi > maxMelodicMidi) maxMelodicMidi = n.midi;
      }
    }

    const avgMidi = sumMidi / track.notes.length;
    const gmProgram = typeof track.instrument.number === 'number' ? track.instrument.number : 0;
    const { synthPreset, instrumentType } = inferSynthAndInstrument(
      gmProgram,
      track.instrument.family || '',
      track.instrument.name || '',
      track.name || '',
      isDrum,
      avgMidi
    );

    const trackId = `track-${tracks.length}`;
    const displayName =
      track.name?.trim() ||
      (track.instrument.name ? capitalizeWords(track.instrument.name) : `Track ${tracks.length + 1}`);

    const trackConfig: TrackConfig = {
      id: trackId,
      originalIndex: idx,
      name: displayName,
      instrumentName: track.instrument.name || (isDrum ? 'drum kit' : 'synth'),
      family: track.instrument.family || (isDrum ? 'drums' : 'keys'),
      channel: track.channel,
      isDrum,
      noteCount: track.notes.length,
      minMidi,
      maxMidi,
      muted: false,
      solo: false,
      volume: isDrum ? 0.85 : 0.72,
      pan: 0,
      synthPreset,
      instrumentType,
      color: BAUHAUS_TRACK_COLORS[tracks.length % BAUHAUS_TRACK_COLORS.length],
    };

    tracks.push(trackConfig);

    for (const n of track.notes) {
      const duration = Math.max(0.05, n.duration);
      const drumLane = isDrum ? mapMidiToDrumLane(n.midi) : undefined;
      notes.push({
        id: noteIdCounter++,
        trackId,
        time: n.time,
        duration,
        endTime: n.time + duration,
        midi: n.midi,
        name: isDrum ? drumLane! : midiToNoteName(n.midi),
        velocity: Math.max(0.15, Math.min(1, n.velocity || 0.75)),
        isDrum,
        drumLane,
      });
    }
  });

  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);

  if (minMelodicMidi > maxMelodicMidi) {
    minMelodicMidi = 36;
    maxMelodicMidi = 84;
  }

  const maxEnd = notes.reduce((acc, n) => Math.max(acc, n.endTime), 0);
  const duration = Math.max(midi.duration, maxEnd, 1);

  const cleanTitle = fileName
    .replace(/\.mid(i)?$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return {
    id: songId || `custom-${Date.now()}`,
    title: cleanTitle || 'Untitled MIDI',
    fileName,
    duration,
    ppq,
    initialBpm: tempos[0]?.bpm || 120,
    initialTimeSig: [timeSignatures[0]?.numerator || 4, timeSignatures[0]?.denominator || 4],
    tempos,
    timeSignatures,
    tracks,
    notes,
    totalNotes: notes.length,
    minMelodicMidi,
    maxMelodicMidi,
  };
}

function capitalizeWords(str: string): string {
  return str.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Compute accurate bar, beat, beatPhase (0..1), bpm, and timeSig at any second
 * respecting tempo & time signature maps.
 */
export function getMusicalPosition(
  song: ParsedSong,
  seconds: number
): {
  bar: number;
  beat: number;
  beatPhase: number;
  totalBeats: number;
  bpm: number;
  timeSig: [number, number];
} {
  const t = Math.max(0, seconds);
  const tempos = song.tempos;
  let totalQuarterBeats = 0;
  let currentBpm = tempos[0]?.bpm || 120;

  for (let i = 0; i < tempos.length; i++) {
    const segStart = tempos[i].time;
    const segEnd = i + 1 < tempos.length ? tempos[i + 1].time : Infinity;
    if (t >= segStart) {
      currentBpm = tempos[i].bpm;
      const dt = Math.min(t, segEnd) - segStart;
      totalQuarterBeats += (dt * tempos[i].bpm) / 60;
    } else {
      break;
    }
  }

  let activeTs = song.timeSignatures[0] || { numerator: 4, denominator: 4, time: 0, ticks: 0 };
  for (const ts of song.timeSignatures) {
    if (t >= ts.time) {
      activeTs = ts;
    } else {
      break;
    }
  }

  const beatsPerBar = activeTs.numerator;
  const beatUnitScale = activeTs.denominator / 4;
  const scaledBeats = totalQuarterBeats * beatUnitScale;
  const bar = Math.floor(scaledBeats / beatsPerBar) + 1;
  const beatInBar = Math.floor(scaledBeats % beatsPerBar) + 1;
  const beatPhase = scaledBeats - Math.floor(scaledBeats);

  return {
    bar,
    beat: beatInBar,
    beatPhase,
    totalBeats: scaledBeats,
    bpm: currentBpm,
    timeSig: [activeTs.numerator, activeTs.denominator],
  };
}

/**
 * Selects up to MAX_STAGE_CHARACTERS (16) MIDI tracks for on-stage performers.
 * Keeps drum tracks prioritized if a MIDI file exceeds the 16-performer cap,
 * then fills remaining slots with the most active tracks in original track order.
 */
function selectTracksForStage(tracks: TrackConfig[]): TrackConfig[] {
  if (tracks.length <= MAX_STAGE_CHARACTERS) {
    return tracks;
  }

  const drumTracks = tracks.filter((t) => t.isDrum);
  const melodicTracks = tracks
    .filter((t) => !t.isDrum)
    .sort((a, b) => b.noteCount - a.noteCount);

  const chosenIds = new Set<string>();
  for (const dt of drumTracks.slice(0, MAX_STAGE_CHARACTERS)) {
    chosenIds.add(dt.id);
  }
  for (const mt of melodicTracks) {
    if (chosenIds.size >= MAX_STAGE_CHARACTERS) break;
    chosenIds.add(mt.id);
  }

  return tracks.filter((t) => chosenIds.has(t.id));
}

/**
 * Dynamically builds 1 cat/dog performer per MIDI track (capped at 16),
 * preserving any user-customized appearance preferences per roster slot.
 */
export function buildCharactersForSong(
  song: ParsedSong,
  savedLookPrefs: Record<number, CharacterLookPref> = {}
): CharacterConfig[] {
  const activeTracks = selectTracksForStage(song.tracks);
  if (activeTracks.length === 0) return [];

  return activeTracks.map((track, idx) => {
    const base = CHARACTER_ROSTER[idx % CHARACTER_ROSTER.length];
    const saved = savedLookPrefs[idx];
    return {
      id: `char-${idx}`,
      name: saved?.name ?? base.name,
      slotIndex: idx,
      species: saved?.species ?? base.species,
      coat: saved?.coat ?? base.coat,
      eyeStyle: saved?.eyeStyle ?? base.eyeStyle,
      accessory: saved?.accessory ?? base.accessory,
      outfit: saved?.outfit ?? base.outfit ?? 'sweater',
      trackId: track.id,
      instrumentType: track.instrumentType,
      pitchMin: null,
      pitchMax: null,
    };
  });
}

/**
 * Re-assigns existing performers cleanly 1-to-1 to the current song's tracks
 * while preserving each performer's customized look.
 */
export function autoAssignCharactersToSong(
  characters: CharacterConfig[],
  song: ParsedSong
): CharacterConfig[] {
  const lookPrefs: Record<number, CharacterLookPref> = {};
  characters.forEach((c, idx) => {
    lookPrefs[idx] = {
      name: c.name,
      species: c.species,
      coat: c.coat,
      eyeStyle: c.eyeStyle,
      accessory: c.accessory,
      outfit: c.outfit,
    };
  });
  return buildCharactersForSong(song, lookPrefs);
}
