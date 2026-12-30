import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Upload,
  Music,
  SlidersHorizontal,
  ChevronDown,
  ZoomIn,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  AccessoryType,
  AudioPlaybackMode,
  CharacterConfig,
  CharacterLookPref,
  CoatPalette,
  EyeStyle,
  LibrarySongItem,
  MidiFolderItem,
  OutfitStyle,
  ParsedSong,
  RollViewMode,
  SoundbankStyle,
  Species,
  ThemeAccentMode,
  TrackConfig,
} from './types/music';
import {
  ACCENT_THEMES,
  COAT_STYLES,
  SOUNDBANK_STYLES,
} from './config/defaults';
import {
  autoAssignCharactersToSong,
  buildCharactersForSong,
  parseMidiBuffer,
} from './engine/midiParser';
import {
  fetchMidiFolderManifest,
  getMemoryCachedSong,
  loadOrParseLibrarySong,
  storeCustomParsedSong,
} from './engine/midiLibrary';
import {
  createSupabaseFolder,
  deleteSupabaseFolder,
  deleteSupabaseMidiFile,
  fetchSupabaseLibrary,
  isSupportedAudioFileName,
  normalizeTrackStem,
  uploadAudioCompanionToSupabase,
  uploadMidiToSupabase,
} from './engine/supabaseMidiLibrary';
import { isSupabaseConfigured } from './lib/supabase';
import { MidiAudioEngine } from './engine/audioEngine';
import {
  BandStage,
  BandStageHandle,
  CURTAIN_HOLD_MS,
  CURTAIN_OPEN_MS,
  POST_CURTAIN_PLAY_DELAY_MS,
  STANDBY_TITLE_LEAD_MS,
} from './components/BandStage';
import {
  PianoRollCanvas,
  PianoRollHandle,
} from './components/PianoRollCanvas';
import { ConfigPanel } from './components/ConfigPanel';
import { MobileTopbarPanel, SongPickerMenu } from './components/TopbarMenus';
import { MidiLibraryModal } from './components/MidiLibraryModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { usePresence } from './hooks/usePresence';
import {
  Language,
  loadSavedLanguage,
  saveLanguage,
  TRANSLATIONS,
} from './i18n/translations';

const STORAGE_KEY_LOOKS = 'bauhaus-midi-band-looks-v2';
const STORAGE_KEY_ACCENT = 'bauhaus-midi-band-accent-v1';
const STORAGE_KEY_SOUNDBANK = 'bauhaus-midi-band-soundbank-v1';
const STORAGE_KEY_ROLL_VIEW = 'bauhaus-midi-band-roll-view-v1';

function loadSavedRollView(): RollViewMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ROLL_VIEW);
    if (raw === 'lanes' || raw === 'roll') return raw;
  } catch {
    // ignore
  }
  return 'lanes';
}
const STORAGE_KEY_LAST_SONG = 'bauhaus-midi-band-last-song-v1';
const STORAGE_KEY_HISTORY = 'bauhaus-midi-band-history-v1';
const STORAGE_KEY_ROLL_ZOOM = 'bauhaus-midi-band-roll-zoom-v1';
const MAX_PLAY_HISTORY = 20;

function loadSavedRollZoom(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ROLL_ZOOM);
    if (raw) {
      const n = parseFloat(raw);
      if (Number.isFinite(n)) {
        return Math.max(0.08, Math.min(3.0, Number(n.toFixed(3))));
      }
    }
  } catch {
    // ignore
  }
  return 1.0;
}

function loadSavedHistoryIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_PLAY_HISTORY);
    }
  } catch {
    // ignore
  }
  return [];
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/**
 * Computes an adaptive Band/Roll height ratio based on the song's performer count
 * so solos/trios give more room to the Roll while big 12–16 piece orchestras get a taller stage.
 */
function getAdaptiveStageRatio(performerCount: number, isMobile: boolean): number {
  if (isMobile) {
    if (performerCount <= 1) return 0.38;
    if (performerCount <= 3) return 0.42;
    if (performerCount <= 6) return 0.47;
    if (performerCount <= 11) return 0.52;
    return 0.58;
  }
  if (performerCount <= 1) return 0.44;
  if (performerCount <= 3) return 0.48;
  if (performerCount <= 6) return 0.52;
  if (performerCount <= 11) return 0.56;
  return 0.6;
}

function loadSavedLookPrefs(): Record<number, CharacterLookPref> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOOKS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<number, CharacterLookPref>;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function loadSavedAccent(): ThemeAccentMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ACCENT) as ThemeAccentMode | null;
    if (raw && raw in ACCENT_THEMES) return raw;
  } catch {
    // ignore
  }
  return 'vermilion';
}

function loadSavedSoundbank(): SoundbankStyle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SOUNDBANK) as SoundbankStyle | null;
    if (raw && raw in SOUNDBANK_STYLES) return raw;
  } catch {
    // ignore
  }
  return 'auto-band';
}

function loadSavedLastSongId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY_LAST_SONG);
  } catch {
    return null;
  }
}

export function App() {
  const engineRef = useRef<MidiAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MidiAudioEngine();
  }

  const stageRef = useRef<BandStageHandle | null>(null);
  const rollRef = useRef<PianoRollHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Direct DOM refs for 60fps HUD telemetry (zero React re-renders!)
  const hudTimeRef = useRef<HTMLSpanElement | null>(null);
  const hudBpmRef = useRef<HTMLSpanElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);

  const [song, setSong] = useState<ParsedSong | null>(null);
  const [libraryFolders, setLibraryFolders] = useState<MidiFolderItem[]>([]);
  const [librarySongs, setLibrarySongs] = useState<LibrarySongItem[]>([]);
  const [selectedSongId, setSelectedSongId] = useState<string>('');
  const [playHistoryIds, setPlayHistoryIds] = useState<string[]>(loadSavedHistoryIds);
  const [isScanningLibrary, setIsScanningLibrary] = useState<boolean>(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [isUploadingToCloud, setIsUploadingToCloud] = useState<boolean>(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<TrackConfig[]>([]);
  const [lookPrefs, setLookPrefs] = useState<Record<number, CharacterLookPref>>(loadSavedLookPrefs);
  const [characters, setCharacters] = useState<CharacterConfig[]>([]);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingText, setLoadingText] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 980 : true
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const topToolbarRef = useRef<HTMLElement | null>(null);
  const [stageRatio, setStageRatio] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 980 ? 0.5 : 0.56
  );
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const panelsContainerRef = useRef<HTMLDivElement | null>(null);

  const [accentMode, setAccentMode] = useState<ThemeAccentMode>(loadSavedAccent);
  const [soundbank, setSoundbank] = useState<SoundbankStyle>(loadSavedSoundbank);
  const [hasOriginalAudio, setHasOriginalAudio] = useState<boolean>(false);
  const [audioPlaybackMode, setAudioPlaybackMode] = useState<AudioPlaybackMode>('original');
  const [lang, setLang] = useState<Language>(loadSavedLanguage);
  const [showWelcome, setShowWelcome] = useState<boolean>(true);
  const showWelcomeRef = useRef<boolean>(showWelcome);
  showWelcomeRef.current = showWelcome;
  const [openingSeq, setOpeningSeq] = useState<number>(0);
  const [curtainStandby, setCurtainStandby] = useState<boolean>(false);
  const curtainStandbyRef = useRef<boolean>(curtainStandby);
  curtainStandbyRef.current = curtainStandby;
  const [showSongsGuide, setShowSongsGuide] = useState<boolean>(false);
  const guidePresence = usePresence(showSongsGuide && !showWelcome, 200);
  const [autoFocusEnabled, setAutoFocusEnabled] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [toastOpen, setToastOpen] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const toastPresence = usePresence(toastOpen, 220);
  const drawerBackdropPresence = usePresence(drawerOpen, 220);
  const [autoFitRange, setAutoFitRange] = useState(true);
  const [rollZoom, setRollZoom] = useState<number>(loadSavedRollZoom);
  const [rollViewMode, setRollViewMode] = useState<RollViewMode>(loadSavedRollView);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [loop, setLoop] = useState(true);
  const [masterVolume, setMasterVolume] = useState(0.82);
  const pendingAutoPlayTimerRef = useRef<number | null>(null);

  const cancelPendingAutoPlay = useCallback(() => {
    if (pendingAutoPlayTimerRef.current !== null) {
      window.clearTimeout(pendingAutoPlayTimerRef.current);
      pendingAutoPlayTimerRef.current = null;
    }
  }, []);

  const t = TRANSLATIONS[lang];
  const langRef = useRef<Language>(lang);
  langRef.current = lang;

  const charactersRef = useRef(characters);
  charactersRef.current = characters;
  const lookPrefsRef = useRef(lookPrefs);
  lookPrefsRef.current = lookPrefs;

  // Sync language preference to localStorage & document metadata
  useEffect(() => {
    saveLanguage(lang);
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = TRANSLATIONS[lang].docTitle;
  }, [lang]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      cancelPendingAutoPlay();
    };
  }, [cancelPendingAutoPlay]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ROLL_ZOOM, String(rollZoom));
    } catch {
      // ignore
    }
  }, [rollZoom]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ROLL_VIEW, rollViewMode);
    } catch {
      // ignore
    }
  }, [rollViewMode]);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    setToastOpen(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastOpen(false);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  const handleToggleAutoFocus = useCallback(() => {
    setAutoFocusEnabled((prev) => {
      const next = !prev;
      const dict = TRANSLATIONS[langRef.current];
      showToast(next ? dict.focusToastOn : dict.focusToastOff);
      return next;
    });
  }, [showToast]);

  // Persist play history (newest first, deduped, capped at 20)
  const recordPlayHistory = useCallback((songId: string) => {
    if (!songId) return;
    setPlayHistoryIds((prev) => {
      const next = [songId, ...prev.filter((id) => id !== songId)].slice(0, MAX_PLAY_HISTORY);
      try {
        localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleStartFromWelcome = useCallback(() => {
    cancelPendingAutoPlay();
    setShowWelcome(false);
    // Unlock Web Audio & persistent HTMLAudioElement cleanly inside the user gesture
    void engineRef.current?.ensureAudioReady();
    engineRef.current?.primeBackingAudio();

    // Check if there is a recent song (either already loaded, in play history, or last saved)
    const recentId = playHistoryIds[0] || loadSavedLastSongId();
    const hasRecentLoaded = Boolean(
      song || (recentId && librarySongs.some((s) => s.id === recentId))
    );

    if (hasRecentLoaded || (isScanningLibrary && Boolean(recentId))) {
      // Enter paused with closed curtain + song title; user can tap curtain or Play to start
      engineRef.current?.pause();
      setIsPlaying(false);
      setCurtainStandby(true);
      setShowSongsGuide(false);
    } else {
      // No recent song -> show onboarding guide bubble pointing to Songs button
      setCurtainStandby(false);
      setShowSongsGuide(true);
    }
  }, [cancelPendingAutoPlay, isScanningLibrary, librarySongs, playHistoryIds, song]);

  const startFromStandbyCurtain = useCallback(() => {
    if (!song || !engineRef.current) return;
    cancelPendingAutoPlay();
    setCurtainStandby(false);
    setShowSongsGuide(false);
    void engineRef.current.ensureAudioReady();
    engineRef.current.primeBackingAudio();
    if (selectedSongId) {
      recordPlayHistory(selectedSongId);
    }
    // Fade title out briefly, then open curtain and start playback 1s after curtain finishes opening
    pendingAutoPlayTimerRef.current = window.setTimeout(() => {
      pendingAutoPlayTimerRef.current = null;
      if (!engineRef.current || showWelcomeRef.current) return;
      void engineRef.current.play().then(() => {
        setIsPlaying(engineRef.current?.getIsPlaying() ?? false);
      });
    }, STANDBY_TITLE_LEAD_MS + CURTAIN_OPEN_MS + POST_CURTAIN_PLAY_DELAY_MS);
  }, [cancelPendingAutoPlay, recordPlayHistory, selectedSongId, song]);

  // Automatically purge song IDs that no longer exist in the cloud library (persisted to localStorage)
  const prunePlayHistory = useCallback((validIds: Set<string>) => {
    setPlayHistoryIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      if (next.length === prev.length) return prev;
      try {
        localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const historySongs = useMemo(() => {
    const byId = new Map<string, LibrarySongItem>();
    for (const s of librarySongs) byId.set(s.id, s);
    return playHistoryIds
      .map((id) => byId.get(id))
      .filter((s): s is LibrarySongItem => Boolean(s))
      .slice(0, MAX_PLAY_HISTORY);
  }, [librarySongs, playHistoryIds]);

  // Persist customized look preferences & accent mode to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LOOKS, JSON.stringify(lookPrefs));
    } catch {
      // ignore
    }
  }, [lookPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ACCENT, accentMode);
    } catch {
      // ignore
    }
  }, [accentMode]);

  useEffect(() => {
    engineRef.current?.setSoundbank(soundbank);
    try {
      localStorage.setItem(STORAGE_KEY_SOUNDBANK, soundbank);
    } catch {
      // ignore
    }
  }, [soundbank]);

  const handleChangeAudioPlaybackMode = useCallback(
    (mode: AudioPlaybackMode) => {
      if (!engineRef.current?.hasOriginalAudio()) return;
      engineRef.current.setAudioPlaybackMode(mode);
      setAudioPlaybackMode(mode);
      const dict = TRANSLATIONS[langRef.current];
      showToast(mode === 'original' ? dict.audioModeOriginalHint : dict.audioModeMidiHint);
    },
    [showToast]
  );

  const applyParsedSong = useCallback(
    (parsed: ParsedSong, autoPlay = false, backingAudioUrl?: string | null) => {
      cancelPendingAutoPlay();
      setSong(parsed);
      setTracks(parsed.tracks);
      setIsPlaying(false);
      setErrorMsg(null);
      const nextChars = buildCharactersForSong(parsed, lookPrefsRef.current);
      setCharacters(nextChars);
      setSelectedCharacterId((prevId) =>
        prevId && nextChars.some((c) => c.id === prevId) ? prevId : null
      );
      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 980;
      setStageRatio(getAdaptiveStageRatio(nextChars.length, isMobile));
      engineRef.current?.loadSong(parsed, parsed.tracks, backingAudioUrl);
      setHasOriginalAudio(Boolean(backingAudioUrl));
      setAudioPlaybackMode(backingAudioUrl ? 'original' : 'midi');
      rollRef.current?.clearParticles();

      if (autoPlay) {
        setCurtainStandby(false);
        setShowSongsGuide(false);
      }

      const willShowCurtain = !showWelcomeRef.current && (autoPlay || !curtainStandbyRef.current);
      if (willShowCurtain && autoPlay) {
        setOpeningSeq((n) => n + 1);
      }

      if (autoPlay && engineRef.current) {
        // Pre-unlock both Web Audio and paired HTMLAudioElement inside the click gesture,
        // then play 1s after curtains finish opening
        void engineRef.current.ensureAudioReady();
        engineRef.current.primeBackingAudio();
        const delayMs = willShowCurtain
          ? CURTAIN_HOLD_MS + CURTAIN_OPEN_MS + POST_CURTAIN_PLAY_DELAY_MS
          : 0;
        pendingAutoPlayTimerRef.current = window.setTimeout(() => {
          pendingAutoPlayTimerRef.current = null;
          if (!engineRef.current || showWelcomeRef.current) return;
          void engineRef.current.play().then(() => {
            setIsPlaying(engineRef.current?.getIsPlaying() ?? false);
          });
        }, delayMs);
      }
    },
    [cancelPendingAutoPlay]
  );

  const updateSongItemMeta = useCallback(
    (itemId: string, patch: Partial<LibrarySongItem>) => {
      setLibrarySongs((prev) =>
        prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const selectLibrarySong = useCallback(
    async (item: LibrarySongItem, autoPlay = false) => {
      if (autoPlay) {
        // Unlock audio element synchronously on click before any async MIDI fetch
        engineRef.current?.primeBackingAudio();
      }
      setSelectedSongId(item.id);
      if (autoPlay) {
        recordPlayHistory(item.id);
      }
      if (item.source === 'folder' || item.source === 'supabase') {
        try {
          localStorage.setItem(STORAGE_KEY_LAST_SONG, item.id);
        } catch {
          // ignore
        }
      }
      setErrorMsg(null);

      // Fast path: already in memory cache -> zero loading banner, instant switch!
      const cached = getMemoryCachedSong(item.cacheKey);
      if (cached) {
        updateSongItemMeta(item.id, {
          status: 'ready',
          trackCount: cached.tracks.length,
          bpm: Math.round(cached.initialBpm),
          duration: cached.duration,
          timeSig: cached.initialTimeSig,
        });
        applyParsedSong(cached, autoPlay, item.audioUrl);
        return;
      }

      setLoadingText(TRANSLATIONS[langRef.current].loadingMidi(item.title));
      updateSongItemMeta(item.id, { status: 'parsing' });
      try {
        const parsed = await loadOrParseLibrarySong(item);
        updateSongItemMeta(item.id, {
          status: 'ready',
          trackCount: parsed.tracks.length,
          bpm: Math.round(parsed.initialBpm),
          duration: parsed.duration,
          timeSig: parsed.initialTimeSig,
        });
        applyParsedSong(parsed, autoPlay, item.audioUrl);
      } catch (err) {
        updateSongItemMeta(item.id, { status: 'error' });
        setErrorMsg(
          TRANSLATIONS[langRef.current].loadMidiFail(
            err instanceof Error ? err.message : String(err)
          )
        );
      } finally {
        setLoadingText('');
      }
    },
    [applyParsedSong, recordPlayHistory, updateSongItemMeta]
  );

  const scanAndHydrateLibrary = useCallback(
    async (autoLoadFirst: boolean) => {
      setIsScanningLibrary(true);
      setLibraryError(null);
      try {
        // Primary: Supabase Cloud MIDI Library (1-level folders + metadata)
        if (isSupabaseConfigured) {
          const { folders, songs } = await fetchSupabaseLibrary();
          setLibraryFolders(folders);
          setLibrarySongs((prev) => {
            const uploaded = prev.filter((p) => p.source === 'uploaded');
            const validIds = new Set<string>([
              ...songs.map((s) => s.id),
              ...uploaded.map((u) => u.id),
            ]);
            prunePlayHistory(validIds);
            return [...songs, ...uploaded];
          });

          if (autoLoadFirst && songs.length > 0) {
            const recentId = loadSavedHistoryIds()[0] || loadSavedLastSongId();
            const recentSong = recentId ? songs.find((d) => d.id === recentId) : undefined;
            if (recentSong) {
              await selectLibrarySong(recentSong, false);
              if (!showWelcomeRef.current) {
                setCurtainStandby(true);
                setShowSongsGuide(false);
              }
            } else {
              setLoadingText('');
              if (!showWelcomeRef.current) {
                setCurtainStandby(false);
                setShowSongsGuide(true);
              }
            }
          } else {
            setLoadingText('');
            if (autoLoadFirst && !showWelcomeRef.current) {
              setCurtainStandby(false);
              setShowSongsGuide(true);
            }
          }
          return;
        }

        // Fallback: local midi_files/ manifest when Supabase env vars are not set
        const discovered = await fetchMidiFolderManifest();

        setLibrarySongs((prev) => {
          const uploaded = prev.filter((p) => p.source === 'uploaded');
          const prevByKey = new Map(prev.map((p) => [p.cacheKey, p]));
          const mergedFolder = discovered.map((d) => {
            const existing = prevByKey.get(d.cacheKey);
            return existing && existing.status === 'ready'
              ? { ...d, ...existing, title: d.title, url: d.url }
              : d;
          });
          return [...mergedFolder, ...uploaded];
        });

        let firstToLoad: LibrarySongItem | undefined;
        if (autoLoadFirst && discovered.length > 0) {
          const recentId = loadSavedHistoryIds()[0] || loadSavedLastSongId();
          firstToLoad = recentId ? discovered.find((d) => d.id === recentId) : undefined;
          if (firstToLoad) {
            await selectLibrarySong(firstToLoad, false);
          }
        }

        for (const item of discovered) {
          if (firstToLoad && item.id === firstToLoad.id) continue;
          try {
            const parsed = await loadOrParseLibrarySong(item);
            updateSongItemMeta(item.id, {
              status: 'ready',
              trackCount: parsed.tracks.length,
              bpm: Math.round(parsed.initialBpm),
              duration: parsed.duration,
              timeSig: parsed.initialTimeSig,
            });
          } catch {
            updateSongItemMeta(item.id, { status: 'error' });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setLibraryError(msg);
      } finally {
        setIsScanningLibrary(false);
      }
    },
    [prunePlayHistory, selectLibrarySong, updateSongItemMeta]
  );

  const handleCreateCloudFolder = useCallback(async (name: string, parentPath: string) => {
    setLibraryError(null);
    const created = await createSupabaseFolder(name, parentPath);
    setLibraryFolders((prev) => {
      if (prev.some((f) => f.path === created.path)) return prev;
      return [...prev, created].sort((a, b) =>
        a.path.localeCompare(b.path, undefined, { sensitivity: 'base' })
      );
    });
  }, []);

  const handleUploadFilesToLibrary = useCallback(
    async (files: FileList | File[], folderPath: string) => {
      const allFiles = Array.from(files);
      const midiFiles = allFiles.filter((f) => /\.mid(i)?$/i.test(f.name));
      const audioFiles = allFiles.filter((f) => isSupportedAudioFileName(f.name));

      if (midiFiles.length === 0 && audioFiles.length === 0) {
        setLibraryError(TRANSLATIONS[langRef.current].selectMidiOrAudioFilesErr);
        return;
      }
      setLibraryError(null);
      setIsUploadingToCloud(true);
      try {
        // 1. Upload companion original audio files (.mp3/.wav/.m4a/.ogg) first
        const uploadedAudioByStem = new Map<
          string,
          { publicUrl: string; storagePath: string; fileName: string }
        >();
        for (const af of audioFiles) {
          const uploaded = await uploadAudioCompanionToSupabase(af, folderPath);
          uploadedAudioByStem.set(normalizeTrackStem(af.name), uploaded);
        }

        // 2. Upload MIDI files and pair with any matching audio in this batch
        let lastUploaded: { item: LibrarySongItem; parsed: ParsedSong } | null = null;
        for (const file of midiFiles) {
          const res = await uploadMidiToSupabase(file, folderPath);
          const matchedAudio = uploadedAudioByStem.get(normalizeTrackStem(file.name));
          if (matchedAudio) {
            res.item.audioUrl = matchedAudio.publicUrl;
            res.item.audioStoragePath = matchedAudio.storagePath;
            res.item.audioFileName = matchedAudio.fileName;
            res.item.hasOriginalAudio = true;
          }
          lastUploaded = res;
          setLibrarySongs((prev) => [res.item, ...prev]);
          if (folderPath) {
            setLibraryFolders((prev) =>
              prev.map((f) =>
                folderPath === f.path || folderPath.startsWith(`${f.path}/`)
                  ? { ...f, songCount: f.songCount + 1 }
                  : f
              )
            );
          }
        }

        // 3. Pair uploaded audio files with already-existing MIDI tracks in the same folder
        if (uploadedAudioByStem.size > 0) {
          let pairedExistingCount = 0;
          setLibrarySongs((prev) =>
            prev.map((existing) => {
              if ((existing.folderPath || '') !== folderPath) return existing;
              const matched = uploadedAudioByStem.get(normalizeTrackStem(existing.fileName));
              if (!matched) return existing;
              pairedExistingCount++;
              return {
                ...existing,
                audioUrl: matched.publicUrl,
                audioStoragePath: matched.storagePath,
                audioFileName: matched.fileName,
                hasOriginalAudio: true,
              };
            })
          );
          if (pairedExistingCount > 0 && midiFiles.length === 0) {
            showToast(TRANSLATIONS[langRef.current].attachedAudioToast);
          }
        }

        if (lastUploaded && !song) {
          setSelectedSongId(lastUploaded.item.id);
          applyParsedSong(lastUploaded.parsed, false, lastUploaded.item.audioUrl);
        }
      } catch (err) {
        setLibraryError(
          err instanceof Error ? err.message : TRANSLATIONS[langRef.current].uploadFailed
        );
      } finally {
        setIsUploadingToCloud(false);
      }
    },
    [applyParsedSong, showToast, song]
  );

  const handleDeleteCloudFolder = useCallback(async (folder: MidiFolderItem) => {
    setLibraryError(null);
    await deleteSupabaseFolder(folder);
    const prefixSlash = `${folder.path}/`;
    setLibraryFolders((prev) =>
      prev.filter((f) => f.path !== folder.path && !f.path.startsWith(prefixSlash))
    );
    setLibrarySongs((prev) => {
      const remaining = prev.filter(
        (s) =>
          (s.folderPath || '') !== folder.path &&
          !(s.folderPath || '').startsWith(prefixSlash)
      );
      prunePlayHistory(new Set(remaining.map((s) => s.id)));
      return remaining;
    });
  }, [prunePlayHistory]);

  const handleDeleteCloudSong = useCallback(
    async (target: LibrarySongItem) => {
      setLibraryError(null);
      await deleteSupabaseMidiFile(target);
      setLibrarySongs((prev) => {
        const remaining = prev.filter((s) => s.id !== target.id);
        prunePlayHistory(new Set(remaining.map((s) => s.id)));
        return remaining;
      });
      const fp = target.folderPath || '';
      if (fp) {
        setLibraryFolders((prev) =>
          prev.map((f) =>
            fp === f.path || fp.startsWith(`${f.path}/`)
              ? { ...f, songCount: Math.max(0, f.songCount - 1) }
              : f
          )
        );
      }
      if (selectedSongId === target.id) {
        setSelectedSongId('');
      }
    },
    [prunePlayHistory, selectedSongId]
  );

  // Auto-discover MIDI folder on mount & pre-populate cache
  useEffect(() => {
    void scanAndHydrateLibrary(true);
    const eng = engineRef.current;
    eng?.setOnEnded(() => setIsPlaying(false));
    eng?.setOnDurationChange((nextDuration) => {
      setSong((prev) => (prev ? { ...prev, duration: Math.max(prev.duration, nextDuration) } : prev));
    });
    return () => {
      eng?.dispose();
    };
  }, [scanAndHydrateLibrary]);

  // Keep engine synced with tracks state
  useEffect(() => {
    engineRef.current?.setTracks(tracks);
  }, [tracks]);

  // Master 60fps animation loop driven by single Web Audio master clock
  useEffect(() => {
    let rafId = 0;
    let lastPerf = performance.now();
    let lastHudTimeText = '';
    let lastHudBpmText = '';
    let lastProgressRatio = -1;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      const engine = engineRef.current;
      if (engine) {
        const snapshot = engine.getPlaybackSnapshot(charactersRef.current);

        // Update Canvas Piano Roll & SVG Stage in exact lockstep (both early-exit at 0% cost when paused & settled)
        rollRef.current?.drawFrame(snapshot, dt);
        stageRef.current?.updateFrame(snapshot);

        // Update HUD telemetry directly on DOM nodes ONLY when values actually change (zero layout reflow!)
        if (hudTimeRef.current) {
          const nextTime = formatTimecode(snapshot.currentTime);
          if (nextTime !== lastHudTimeText) {
            lastHudTimeText = nextTime;
            hudTimeRef.current.textContent = nextTime;
          }
        }
        if (hudBpmRef.current) {
          const nextBpm = `${Math.round(snapshot.bpm * engine.getPlaybackRate())} bpm`;
          if (nextBpm !== lastHudBpmText) {
            lastHudBpmText = nextBpm;
            hudBpmRef.current.textContent = nextBpm;
          }
        }
        if (progressFillRef.current) {
          const ratio =
            snapshot.duration > 0
              ? Math.max(0, Math.min(1, snapshot.currentTime / snapshot.duration))
              : 0;
          if (Math.abs(ratio - lastProgressRatio) > 0.0004) {
            lastProgressRatio = ratio;
            progressFillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Transport controls
  const togglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !song) return;
    if (curtainStandbyRef.current) {
      startFromStandbyCurtain();
      return;
    }
    cancelPendingAutoPlay();
    if (engine.getIsPlaying()) {
      engine.pause();
      setIsPlaying(false);
    } else {
      await engine.play();
      setIsPlaying(true);
      if (selectedSongId) {
        recordPlayHistory(selectedSongId);
      }
    }
  }, [song, selectedSongId, recordPlayHistory, cancelPendingAutoPlay, startFromStandbyCurtain]);

  const handleStop = useCallback(() => {
    cancelPendingAutoPlay();
    engineRef.current?.stop();
    rollRef.current?.clearParticles();
    setIsPlaying(false);
  }, [cancelPendingAutoPlay]);

  const wasPlayingBeforeScrubRef = useRef(false);

  const handleSeek = useCallback((seconds: number) => {
    engineRef.current?.seek(seconds);
  }, []);

  const handleRollScrubStart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getIsPlaying()) {
      wasPlayingBeforeScrubRef.current = true;
      engine.pause();
    } else {
      wasPlayingBeforeScrubRef.current = false;
    }
  }, []);

  const handleRollScrubEnd = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !song) return;
    if (wasPlayingBeforeScrubRef.current) {
      wasPlayingBeforeScrubRef.current = false;
      void engine.play();
      setIsPlaying(true);
    }
  }, [song]);

  // Close mobile topbar dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (topToolbarRef.current && topToolbarRef.current.contains(target)) return;
      setMobileMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  // Keyboard shortcut: Space to Play/Pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  // Handle local .mid (optionally paired with .mp3/.wav/.m4a) file import or drag-and-drop
  const handleLocalFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const arr = Array.from(fileList);
      const midiFile = arr.find((f) => /\.mid(i)?$/i.test(f.name));
      const audioFile = arr.find((f) => isSupportedAudioFileName(f.name));

      // Allow dropping an MP3 onto an already-loaded song for instant local original-audio preview
      if (!midiFile && audioFile && song) {
        const blobUrl = URL.createObjectURL(audioFile);
        applyParsedSong(song, false, blobUrl);
        showToast(TRANSLATIONS[langRef.current].attachedAudioToast);
        return;
      }

      if (!midiFile) {
        setErrorMsg(TRANSLATIONS[langRef.current].invalidMidiErr);
        return;
      }

      const audioBlobUrl = audioFile ? URL.createObjectURL(audioFile) : undefined;
      const cacheKey = `upload:${midiFile.name}:${midiFile.size}:${midiFile.lastModified}`;
      const existingCached = getMemoryCachedSong(cacheKey);
      const itemId = `upload-${midiFile.name}-${midiFile.size}`;

      if (existingCached) {
        setSelectedSongId(itemId);
        applyParsedSong(existingCached, false, audioBlobUrl);
        return;
      }

      setLoadingText(TRANSLATIONS[langRef.current].parsingMidi(midiFile.name));
      try {
        const buf = await midiFile.arrayBuffer();
        const parsed = parseMidiBuffer(buf, midiFile.name, itemId);
        storeCustomParsedSong(cacheKey, parsed);

        const newItem: LibrarySongItem = {
          id: itemId,
          fileName: midiFile.name,
          title: parsed.title,
          url: '',
          audioUrl: audioBlobUrl,
          audioFileName: audioFile?.name,
          hasOriginalAudio: Boolean(audioBlobUrl),
          cacheKey,
          size: midiFile.size,
          mtimeMs: midiFile.lastModified,
          source: 'uploaded',
          status: 'ready',
          trackCount: parsed.tracks.length,
          bpm: Math.round(parsed.initialBpm),
          duration: parsed.duration,
          timeSig: parsed.initialTimeSig,
        };
        setLibrarySongs((prev) => {
          const filtered = prev.filter((x) => x.id !== itemId);
          return [...filtered, newItem];
        });
        setSelectedSongId(itemId);
        recordPlayHistory(itemId);
        applyParsedSong(parsed, false, audioBlobUrl);
      } catch (err) {
        setErrorMsg(
          TRANSLATIONS[langRef.current].parseMidiFail(
            err instanceof Error ? err.message : String(err)
          )
        );
      } finally {
        setLoadingText('');
      }
    },
    [applyParsedSong, recordPlayHistory, showToast, song]
  );

  // Config callbacks
  const handleUpdateTrack = useCallback((trackId: string, patch: Partial<TrackConfig>) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t))
    );
  }, []);

  const handleUpdateCharacter = useCallback(
    (charId: string, patch: Partial<CharacterConfig>) => {
      setCharacters((prev) => {
        const next = prev.map((c) => (c.id === charId ? { ...c, ...patch } : c));
        const updated = next.find((c) => c.id === charId);
        if (
          updated &&
          ('name' in patch ||
            'species' in patch ||
            'coat' in patch ||
            'eyeStyle' in patch ||
            'accessory' in patch ||
            'outfit' in patch)
        ) {
          setLookPrefs((prefs) => ({
            ...prefs,
            [updated.slotIndex]: {
              name: updated.name,
              species: updated.species,
              coat: updated.coat,
              eyeStyle: updated.eyeStyle,
              accessory: updated.accessory,
              outfit: updated.outfit,
            },
          }));
        }
        return next;
      });
    },
    []
  );

  const handleAutoAssign = useCallback(() => {
    if (!song) return;
    setCharacters((prev) => autoAssignCharactersToSong(prev, song));
  }, [song]);

  const handleRandomizeLooks = useCallback(() => {
    const coats = Object.keys(COAT_STYLES) as CoatPalette[];
    const eyes: EyeStyle[] = ['dot', 'shades', 'glasses', 'half-moon', 'focused'];
    const accs: AccessoryType[] = [
      'none',
      'beret',
      'top-hat',
      'beanie',
      'bowtie',
      'headphones',
      'visor',
      'scarf',
      'crown',
      'flower',
    ];
    const outfits: OutfitStyle[] = ['sweater', 'overalls', 'cardigan', 'stripes'];
    const speciesList: Species[] = ['cat', 'dog'];
    setCharacters((prev) => {
      const next = prev.map((c) => ({
        ...c,
        species: speciesList[Math.floor(Math.random() * speciesList.length)],
        coat: coats[Math.floor(Math.random() * coats.length)],
        eyeStyle: eyes[Math.floor(Math.random() * eyes.length)],
        accessory: accs[Math.floor(Math.random() * accs.length)],
        outfit: outfits[Math.floor(Math.random() * outfits.length)],
      }));
      setLookPrefs((prefs) => {
        const merged = { ...prefs };
        for (const ch of next) {
          merged[ch.slotIndex] = {
            name: ch.name,
            species: ch.species,
            coat: ch.coat,
            eyeStyle: ch.eyeStyle,
            accessory: ch.accessory,
            outfit: ch.outfit,
          };
        }
        return merged;
      });
      return next;
    });
  }, []);

  const handleResetCharacters = useCallback(() => {
    setLookPrefs({});
    if (song) {
      const fresh = buildCharactersForSong(song, {});
      setCharacters(fresh);
      setSelectedCharacterId(null);
    }
  }, [song]);

  const handleSplitterPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsResizingSplit(true);
  }, []);

  const handleSplitterPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isResizingSplit || !panelsContainerRef.current) return;
      const rect = panelsContainerRef.current.getBoundingClientRect();
      if (rect.height <= 0) return;
      const nextRatio = Math.max(0.24, Math.min(0.78, (e.clientY - rect.top) / rect.height));
      setStageRatio(nextRatio);
    },
    [isResizingSplit]
  );

  const handleSplitterPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isResizingSplit) return;
    setIsResizingSplit(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, [isResizingSplit]);

  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);

  const handleSelectStageCharacter = useCallback((id: string | null) => {
    setSelectedCharacterId(id);
    if (id && window.innerWidth > 980) {
      setDrawerOpen(true);
    }
  }, []);

  const handleToggleAutoFitRange = useCallback(() => {
    setAutoFitRange((v) => !v);
  }, []);

  const handleChangePlaybackRate = useCallback((rate: number) => {
    setPlaybackRate(rate);
    engineRef.current?.setPlaybackRate(rate);
  }, []);

  const handleToggleLoop = useCallback(() => {
    setLoop((prev) => {
      const next = !prev;
      engineRef.current?.setLoop(next);
      return next;
    });
  }, []);

  const handleChangeMasterVolume = useCallback((vol: number) => {
    setMasterVolume(vol);
    engineRef.current?.setMasterVolume(vol);
  }, []);

  const accentColor = ACCENT_THEMES[accentMode].primary;

  return (
    <div
      className="app-shell"
      style={{ '--accent': accentColor } as React.CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          void handleLocalFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Welcome Poster Overlay (smooth enter/exit transition) */}
      <WelcomeScreen
        open={showWelcome}
        lang={lang}
        accentMode={accentMode}
        onChangeLang={setLang}
        onStart={handleStartFromWelcome}
      />

      {/* Floating Focus Toggle Toast (smooth enter/exit transition) */}
      {toastPresence.mounted && (
        <div
          className={`bauhaus-toast phase-${toastPresence.phase}`}
          role="status"
          aria-live="polite"
        >
          {autoFocusEnabled ? <Eye size={14} /> : <EyeOff size={14} />}
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Drag & Drop Fullscreen Overlay */}
      {isDraggingFile && (
        <div className="drop-overlay">
          <div className="drop-box">
            <Music size={36} />
            <h2>{t.dropTitle}</h2>
            <p>{t.dropSubtitle}</p>
          </div>
        </div>
      )}

      {/* Top Bauhaus Toolbar */}
      <header ref={topToolbarRef} className="top-toolbar">
        <button
          type="button"
          className="brand-block brand-home-btn"
          onClick={() => {
            cancelPendingAutoPlay();
            setCurtainStandby(false);
            setShowSongsGuide(false);
            setMobileMenuOpen(false);
            setShowWelcome(true);
          }}
          title="BAUHAUS BAND"
          aria-label="BAUHAUS BAND"
        >
          <div className="bauhaus-logo" aria-hidden="true">
            <span className="b-sq" />
            <span className="b-ci" />
            <span className="b-tr" />
          </div>
          <div className="brand-text">
            <h1 className="brand-title">
              <span>BAUHAUS</span>
              <span>BAND</span>
            </h1>
          </div>
        </button>

        {/* Desktop inline song picker (Soundbank lives inside Studio -> Tracks, zero duplication) */}
        <div className="toolbar-controls">
          {isSupabaseConfigured ? (
            <button
              type="button"
              className="dropdown-trigger song-dropdown-btn"
              onClick={() => {
                setShowSongsGuide(false);
                setLibraryModalOpen(true);
              }}
              title={t.openCloudLibraryTitle}
            >
              <Music size={14} className="trigger-icon" />
              <span className="trigger-label">
                {librarySongs.find((s) => s.id === selectedSongId)?.title ||
                  (librarySongs.length > 0 ? t.selectCloudSong : t.openLibraryToUpload)}
              </span>
              <span className="trigger-badge">
                {t.folderSongBadge(libraryFolders.length, librarySongs.length)}
              </span>
            </button>
          ) : (
            <SongPickerMenu
              lang={lang}
              songs={historySongs}
              selectedSongId={selectedSongId}
              isScanning={isScanningLibrary}
              onSelectSong={(item) => void selectLibrarySong(item, true)}
              onRescanFolder={() => void scanAndHydrateLibrary(false)}
              onImportClick={() => fileInputRef.current?.click()}
            />
          )}
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className={`transport-btn mobile-menu-toggle ${mobileMenuOpen ? 'active-toggle' : ''}`}
            onClick={() => {
              setShowSongsGuide(false);
              setMobileMenuOpen((v) => !v);
            }}
            aria-expanded={mobileMenuOpen}
            aria-label={t.songsBtn}
          >
            <Music size={14} />
            <span>{t.songsBtn}</span>
            <ChevronDown size={14} className={`trigger-chevron ${mobileMenuOpen ? 'rotated' : ''}`} />
          </button>

          <button
            className="transport-btn desktop-import-btn"
            onClick={() => fileInputRef.current?.click()}
            title={t.importLocalTitle}
          >
            <Upload size={15} />
            <span className="hide-sm">{t.importBtn}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mid,.midi,.mp3,.m4a,.wav,.ogg,.aac"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleLocalFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <button
            className={`transport-btn icon-only-btn drawer-toggle ${drawerOpen ? 'active-toggle' : ''}`}
            onClick={() => {
              setMobileMenuOpen(false);
              setDrawerOpen((v) => !v);
            }}
            title={drawerOpen ? t.collapseConfigTitle : t.expandConfigTitle}
            aria-label={drawerOpen ? t.collapseBtn : t.configBtn}
          >
            <SlidersHorizontal size={16} />
          </button>
        </div>

        {/* Mobile single-layer Songs Dropdown Panel (play history, newest first, max 20) */}
        <MobileTopbarPanel
          open={mobileMenuOpen}
          lang={lang}
          songs={historySongs}
          selectedSongId={selectedSongId}
          isScanning={isScanningLibrary}
          isCloudMode={isSupabaseConfigured}
          onOpenLibraryModal={() => {
            setMobileMenuOpen(false);
            setLibraryModalOpen(true);
          }}
          onSelectSong={(item) => void selectLibrarySong(item, true)}
          onRescanFolder={() => void scanAndHydrateLibrary(false)}
          onImportClick={() => fileInputRef.current?.click()}
          onClose={() => setMobileMenuOpen(false)}
        />
        {/* Onboarding Guide Bubble pointing to Songs button when no recent song exists */}
        {guidePresence.mounted && (
          <div
            className={`songs-guide-bubble phase-${guidePresence.phase}`}
            role="status"
            onClick={() => {
              setShowSongsGuide(false);
              if (window.innerWidth <= 980) {
                setMobileMenuOpen(true);
              } else if (isSupabaseConfigured) {
                setLibraryModalOpen(true);
              }
            }}
          >
            <span className="songs-guide-arrow" aria-hidden="true" />
            <span className="songs-guide-text">{t.songsGuideBubble}</span>
            <button
              type="button"
              className="songs-guide-close"
              aria-label={t.cancelBtn}
              onClick={(e) => {
                e.stopPropagation();
                setShowSongsGuide(false);
              }}
            >
              ×
            </button>
          </div>
        )}
      </header>

      {/* Main Content Grid: Vertical Bauhaus Poster Stage + Studio Drawer */}
      <main className={`workspace-grid ${drawerOpen ? 'drawer-open' : 'drawer-closed'}`}>
        <section className="poster-column">
          {errorMsg && <div className="error-banner">{errorMsg}</div>}
          {loadingText && <div className="loading-banner">{loadingText}</div>}

          {/* === LAYER 1 & 2: RESIZABLE BAND STAGE + UNIFIED ROLL TRANSPORT DECK === */}
          <div ref={panelsContainerRef} className="panels-split-area">
            {/* === LAYER 2: UPPER BAND STAGE === */}
            <div
              className="framed-panel stage-panel"
              style={{ flex: `${stageRatio} 1 0%` }}
            >
              <div className="frame-label-bar">
                <div className="frame-label-left">
                  <span className="frame-tag">{t.stageTag}</span>
                </div>

                {/* Smart Focus Camera Toggle (Eye icon + Bauhaus switch, default ON) */}
                <div className="stage-focus-control" title={t.focusTooltip}>
                  {autoFocusEnabled ? (
                    <Eye size={13} className="focus-eye-icon on" aria-hidden="true" />
                  ) : (
                    <EyeOff size={13} className="focus-eye-icon off" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoFocusEnabled}
                    aria-label={t.focusTooltip}
                    className={`bauhaus-toggle ${autoFocusEnabled ? 'on' : 'off'}`}
                    onClick={handleToggleAutoFocus}
                  >
                    <span className="bauhaus-toggle-thumb" />
                  </button>
                </div>
              </div>
              <BandStage
                ref={stageRef}
                characters={characters}
                tracks={tracks}
                selectedCharacterId={selectedCharacterId}
                accentMode={accentMode}
                autoFocusEnabled={autoFocusEnabled}
                openingSeq={openingSeq}
                curtainStandby={curtainStandby}
                curtainTapHint={t.curtainTapToPlay}
                songTitle={song?.title}
                onCurtainClick={startFromStandbyCurtain}
                onSelectCharacter={handleSelectStageCharacter}
              />
            </div>

            {/* Unobtrusive 100px vertical drag handle between Band and Roll */}
            <div
              className={`panel-splitter ${isResizingSplit ? 'dragging' : ''}`}
              role="separator"
              aria-orientation="horizontal"
              aria-label={t.splitterAria}
              title={t.splitterTitle}
              onPointerDown={handleSplitterPointerDown}
              onPointerMove={handleSplitterPointerMove}
              onPointerUp={handleSplitterPointerUp}
              onPointerCancel={handleSplitterPointerUp}
            >
              <span className="panel-splitter-bar" />
            </div>

            {/* === LAYER 2: LOWER PIANO ROLL & UNIFIED 2-ROW TRANSPORT DECK === */}
            <div
              className="framed-panel roll-panel"
              style={{ flex: `${1 - stageRatio} 1 0%` }}
            >
              {/* Row 1: Full-width clickable Progress Bar */}
              <div
                className="progress-track roll-progress-track"
                onClick={(e) => {
                  if (!song) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  handleSeek(ratio * song.duration);
                }}
                title={t.progressTitle}
              >
                <div ref={progressFillRef} className="progress-fill" />
              </div>

              {/* Row 2: Play/Stop + Time / BPM & Info + Horizontal Zoom Slider */}
              <div className="roll-transport-bar">
                <div className="roll-transport-left">
                  <button
                    className={`roll-ctrl-btn primary ${isPlaying ? 'playing' : ''}`}
                    onClick={() => void togglePlay()}
                    disabled={!song}
                    title={t.playPauseTitle}
                    aria-label={isPlaying ? t.pauseAria : t.playAria}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  </button>

                  <button
                    className="roll-ctrl-btn"
                    onClick={handleStop}
                    disabled={!song}
                    title={t.stopTitle}
                    aria-label={t.stopAria}
                  >
                    <Square size={11} />
                  </button>

                  <span className="hud-time roll-time">
                    <span ref={hudTimeRef} className="roll-time-current">
                      00:00.00
                    </span>
                    <span className="roll-time-total">
                      {' / '}
                      {formatTimecode(song?.duration ?? 0)}
                    </span>
                  </span>

                  <div className="roll-info-meta">
                    <span className="hud-sep">·</span>
                    <span ref={hudBpmRef} className="hud-mono">
                      {song ? `${Math.round(song.initialBpm)} bpm` : '-- bpm'}
                    </span>
                    <span className="hud-sep">·</span>
                    <span className="hud-mono">
                      {song ? `${song.initialTimeSig[0]}/${song.initialTimeSig[1]}` : '4/4'}
                    </span>
                    <span className="hud-sep hide-md">·</span>
                    <span className="hud-mono hide-md">{t.tracksUnit(tracks.length)}</span>
                  </div>

                  {hasOriginalAudio && (
                    <button
                      type="button"
                      className={`roll-audio-mode-btn ${audioPlaybackMode === 'original' ? 'is-original' : ''}`}
                      onClick={() =>
                        handleChangeAudioPlaybackMode(
                          audioPlaybackMode === 'original' ? 'midi' : 'original'
                        )
                      }
                      title={t.audioModeToggleTitle}
                    >
                      {audioPlaybackMode === 'original'
                        ? t.audioModeOriginalShort
                        : t.audioModeMidiShort}
                    </button>
                  )}
                </div>

                {/* Right controls: [Lanes | Roll] View Switcher + Horizontal Zoom Slider */}
                <div className="roll-transport-right">
                  <div
                    className="roll-view-switch"
                    role="group"
                    aria-label={t.rollViewToggleTitle}
                    title={t.rollViewToggleTitle}
                  >
                    <button
                      type="button"
                      className={`roll-view-btn ${rollViewMode === 'lanes' ? 'active' : ''}`}
                      onClick={() => setRollViewMode('lanes')}
                    >
                      {t.rollViewLanes}
                    </button>
                    <button
                      type="button"
                      className={`roll-view-btn ${rollViewMode === 'roll' ? 'active' : ''}`}
                      onClick={() => setRollViewMode('roll')}
                    >
                      {t.rollViewPitch}
                    </button>
                  </div>

                  <div
                    className="roll-header-zoom"
                    title={t.zoomWrapTitle}
                  >
                    <button
                      type="button"
                      className="roll-zoom-icon-btn"
                      onClick={() => setRollZoom(1.0)}
                      aria-label={t.zoomResetAria}
                      title={t.zoomResetTitle}
                    >
                      <ZoomIn size={14} />
                    </button>
                    <input
                      type="range"
                      className="roll-header-slider"
                      min={0}
                      max={100}
                      step={0.5}
                      value={Math.max(
                        0,
                        Math.min(100, (Math.log(rollZoom / 0.08) / Math.log(3.0 / 0.08)) * 100)
                      )}
                      onChange={(e) => {
                        const pos = parseFloat(e.target.value);
                        const nextZoom = 0.08 * Math.pow(3.0 / 0.08, pos / 100);
                        setRollZoom(Number(nextZoom.toFixed(3)));
                      }}
                      aria-label={t.zoomSliderAria}
                    />
                  </div>
                </div>
              </div>
              <PianoRollCanvas
                ref={rollRef}
                song={song}
                tracks={tracks}
                characters={characters}
                selectedCharacterId={selectedCharacterId}
                viewMode={rollViewMode}
                accentMode={accentMode}
                autoFitRange={autoFitRange}
                zoom={rollZoom}
                titleHint={t.rollCanvasTitle}
                instrumentLabels={t.instruments}
                onSelectCharacter={handleSelectStageCharacter}
                onSeek={handleSeek}
                onScrubStart={handleRollScrubStart}
                onScrubEnd={handleRollScrubEnd}
              />
            </div>
          </div>
        </section>

        {/* Mobile slide-out backdrop (smooth fade enter/exit) */}
        {drawerBackdropPresence.mounted && (
          <div
            className={`mobile-drawer-backdrop phase-${drawerBackdropPresence.phase}`}
            onClick={handleCloseDrawer}
            aria-hidden="true"
          />
        )}

        <ConfigPanel
          isOpen={drawerOpen}
          lang={lang}
          onClose={handleCloseDrawer}
          onChangeLang={setLang}
          tracks={tracks}
          characters={characters}
          selectedCharacterId={selectedCharacterId}
          accentMode={accentMode}
          soundbank={soundbank}
          hasOriginalAudio={hasOriginalAudio}
          audioPlaybackMode={audioPlaybackMode}
          autoFitRange={autoFitRange}
          playbackRate={playbackRate}
          loop={loop}
          masterVolume={masterVolume}
          onSelectCharacter={setSelectedCharacterId}
          onUpdateTrack={handleUpdateTrack}
          onUpdateCharacter={handleUpdateCharacter}
          onAutoAssign={handleAutoAssign}
          onRandomizeLooks={handleRandomizeLooks}
          onResetCharacters={handleResetCharacters}
          onChangeAccentMode={setAccentMode}
          onChangeSoundbank={setSoundbank}
          onChangeAudioPlaybackMode={handleChangeAudioPlaybackMode}
          onToggleAutoFitRange={handleToggleAutoFitRange}
          onChangePlaybackRate={handleChangePlaybackRate}
          onToggleLoop={handleToggleLoop}
          onChangeMasterVolume={handleChangeMasterVolume}
        />
      </main>

      {/* Supabase Cloud MIDI Library Browser */}
      <MidiLibraryModal
        open={libraryModalOpen}
        lang={lang}
        isCloudMode={isSupabaseConfigured}
        folders={libraryFolders}
        songs={librarySongs}
        selectedSongId={selectedSongId}
        loading={isScanningLibrary}
        uploading={isUploadingToCloud}
        errorMsg={libraryError}
        onClose={() => setLibraryModalOpen(false)}
        onRefresh={() => void scanAndHydrateLibrary(false)}
        onSelectSong={(item) => void selectLibrarySong(item, true)}
        onCreateFolder={handleCreateCloudFolder}
        onUploadFiles={handleUploadFilesToLibrary}
        onDeleteFolder={handleDeleteCloudFolder}
        onDeleteSong={handleDeleteCloudSong}
      />
    </div>
  );
}

export default App;
