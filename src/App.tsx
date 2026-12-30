import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Upload,
  PanelRightOpen,
  PanelRightClose,
  Music,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';
import {
  AccessoryType,
  CharacterConfig,
  CharacterLookPref,
  CoatPalette,
  EyeStyle,
  LibrarySongItem,
  OutfitStyle,
  ParsedSong,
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
import { MidiAudioEngine } from './engine/audioEngine';
import { BandStage, BandStageHandle } from './components/BandStage';
import {
  PianoRollCanvas,
  PianoRollHandle,
} from './components/PianoRollCanvas';
import { ConfigPanel } from './components/ConfigPanel';
import { MobileTopbarPanel, SongPickerMenu, SoundbankMenu } from './components/TopbarMenus';

const STORAGE_KEY_LOOKS = 'bauhaus-midi-band-looks-v2';
const STORAGE_KEY_ACCENT = 'bauhaus-midi-band-accent-v1';
const STORAGE_KEY_SOUNDBANK = 'bauhaus-midi-band-soundbank-v1';
const STORAGE_KEY_LAST_SONG = 'bauhaus-midi-band-last-song-v1';

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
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
  const [librarySongs, setLibrarySongs] = useState<LibrarySongItem[]>([]);
  const [selectedSongId, setSelectedSongId] = useState<string>('');
  const [isScanningLibrary, setIsScanningLibrary] = useState<boolean>(false);
  const [tracks, setTracks] = useState<TrackConfig[]>([]);
  const [lookPrefs, setLookPrefs] = useState<Record<number, CharacterLookPref>>(loadSavedLookPrefs);
  const [characters, setCharacters] = useState<CharacterConfig[]>([]);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingText, setLoadingText] = useState<string>('正在加载 MIDI...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 980 : true
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const topToolbarRef = useRef<HTMLElement | null>(null);
  const [stageRatio, setStageRatio] = useState(0.56);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const panelsContainerRef = useRef<HTMLDivElement | null>(null);

  const [accentMode, setAccentMode] = useState<ThemeAccentMode>(loadSavedAccent);
  const [soundbank, setSoundbank] = useState<SoundbankStyle>(loadSavedSoundbank);
  const [autoFitRange, setAutoFitRange] = useState(true);
  const [rollZoom, setRollZoom] = useState(1.0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [loop, setLoop] = useState(true);
  const [masterVolume, setMasterVolume] = useState(0.82);

  const charactersRef = useRef(characters);
  charactersRef.current = characters;
  const lookPrefsRef = useRef(lookPrefs);
  lookPrefsRef.current = lookPrefs;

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

  const applyParsedSong = useCallback((parsed: ParsedSong) => {
    setSong(parsed);
    setTracks(parsed.tracks);
    setIsPlaying(false);
    setErrorMsg(null);
    const nextChars = buildCharactersForSong(parsed, lookPrefsRef.current);
    setCharacters(nextChars);
    setSelectedCharacterId((prevId) =>
      prevId && nextChars.some((c) => c.id === prevId) ? prevId : null
    );
    engineRef.current?.loadSong(parsed, parsed.tracks);
    rollRef.current?.clearParticles();
  }, []);

  const updateSongItemMeta = useCallback(
    (itemId: string, patch: Partial<LibrarySongItem>) => {
      setLibrarySongs((prev) =>
        prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const selectLibrarySong = useCallback(
    async (item: LibrarySongItem) => {
      setSelectedSongId(item.id);
      if (item.source === 'folder') {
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
        applyParsedSong(cached);
        return;
      }

      setLoadingText(`正在加载 ${item.title}...`);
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
        applyParsedSong(parsed);
      } catch (err) {
        updateSongItemMeta(item.id, { status: 'error' });
        setErrorMsg(`无法加载 MIDI 文件：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setLoadingText('');
      }
    },
    [applyParsedSong, updateSongItemMeta]
  );

  const scanAndHydrateLibrary = useCallback(
    async (autoLoadFirst: boolean) => {
      setIsScanningLibrary(true);
      try {
        const discovered = await fetchMidiFolderManifest();

        // Merge with any previously uploaded local files and already-ready metadata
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

        // Restore last selected song if it still exists in folder; otherwise default to the first song
        let firstToLoad: LibrarySongItem | undefined;
        if (autoLoadFirst && discovered.length > 0) {
          const savedSongId = loadSavedLastSongId();
          firstToLoad =
            (savedSongId ? discovered.find((d) => d.id === savedSongId) : undefined) ||
            discovered[0];
          await selectLibrarySong(firstToLoad);
        }

        // Background-parse remaining uncached folder MIDI files sequentially (never re-parsing cached ones!)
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
      } finally {
        setIsScanningLibrary(false);
      }
    },
    [selectLibrarySong, updateSongItemMeta]
  );

  // Auto-discover MIDI folder on mount & pre-populate cache
  useEffect(() => {
    void scanAndHydrateLibrary(true);
    const eng = engineRef.current;
    eng?.setOnEnded(() => setIsPlaying(false));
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

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      const engine = engineRef.current;
      if (engine) {
        const snapshot = engine.getPlaybackSnapshot(charactersRef.current);

        // Update Canvas Piano Roll & SVG Stage in exact lockstep
        rollRef.current?.drawFrame(snapshot, dt);
        stageRef.current?.updateFrame(snapshot);

        // Update HUD telemetry directly on DOM nodes
        if (hudTimeRef.current) {
          hudTimeRef.current.textContent = formatTimecode(snapshot.currentTime);
        }
        if (hudBpmRef.current) {
          hudBpmRef.current.textContent = `${Math.round(snapshot.bpm * engine.getPlaybackRate())} bpm`;
        }
        if (progressFillRef.current) {
          const pct = snapshot.duration > 0 ? (snapshot.currentTime / snapshot.duration) * 100 : 0;
          progressFillRef.current.style.width = `${Math.max(0, Math.min(100, pct))}%`;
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
    if (engine.getIsPlaying()) {
      engine.pause();
      setIsPlaying(false);
    } else {
      await engine.play();
      setIsPlaying(true);
    }
  }, [song]);

  const handleStop = useCallback(() => {
    engineRef.current?.stop();
    rollRef.current?.clearParticles();
    setIsPlaying(false);
  }, []);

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

  // Handle local .mid file upload or drag-and-drop (with cache reuse!)
  const handleMidiFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.mid') && !file.name.toLowerCase().endsWith('.midi')) {
        setErrorMsg('请上传 .mid 或 .midi 格式的乐谱文件');
        return;
      }
      const cacheKey = `upload:${file.name}:${file.size}:${file.lastModified}`;
      const existingCached = getMemoryCachedSong(cacheKey);
      const itemId = `upload-${file.name}-${file.size}`;

      if (existingCached) {
        setSelectedSongId(itemId);
        applyParsedSong(existingCached);
        return;
      }

      setLoadingText(`正在解析 ${file.name}...`);
      try {
        const buf = await file.arrayBuffer();
        const parsed = parseMidiBuffer(buf, file.name, itemId);
        storeCustomParsedSong(cacheKey, parsed);

        const newItem: LibrarySongItem = {
          id: itemId,
          fileName: file.name,
          title: parsed.title,
          url: '',
          cacheKey,
          size: file.size,
          mtimeMs: file.lastModified,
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
        applyParsedSong(parsed);
      } catch (err) {
        setErrorMsg(`MIDI 解析失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setLoadingText('');
      }
    },
    [applyParsedSong]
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

  const catCount = characters.filter((c) => c.species === 'cat').length;
  const dogCount = characters.length - catCount;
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
        const file = e.dataTransfer.files?.[0];
        if (file) void handleMidiFile(file);
      }}
    >
      {/* Drag & Drop Fullscreen Overlay */}
      {isDraggingFile && (
        <div className="drop-overlay">
          <div className="drop-box">
            <Music size={36} />
            <h2>松开即可导入 MIDI 乐谱</h2>
            <p>自动解析多音轨、鼓组并驱动包豪斯猫狗乐队</p>
          </div>
        </div>
      )}

      {/* Top Bauhaus Toolbar (Desktop 1-row / Mobile Logo + Dropdown + Config) */}
      <header ref={topToolbarRef} className="top-toolbar">
        <div className="brand-block">
          <div className="bauhaus-logo" aria-hidden="true">
            <span className="b-sq" />
            <span className="b-ci" />
            <span className="b-tr" />
          </div>
          <div className="brand-text">
            <h1 className="brand-title">BAUHAUS BAND</h1>
          </div>
        </div>

        {/* Desktop inline controls (hidden on <= 980px, replaced by single-layer MobileTopbarPanel) */}
        <div className="toolbar-controls">
          <SongPickerMenu
            songs={librarySongs}
            selectedSongId={selectedSongId}
            isScanning={isScanningLibrary}
            onSelectSong={(item) => void selectLibrarySong(item)}
            onRescanFolder={() => void scanAndHydrateLibrary(false)}
            onImportClick={() => fileInputRef.current?.click()}
          />

          <SoundbankMenu
            soundbank={soundbank}
            onChangeSoundbank={setSoundbank}
          />
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className={`transport-btn mobile-menu-toggle ${mobileMenuOpen ? 'active-toggle' : ''}`}
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label="展开曲目与音色菜单"
          >
            <Music size={14} />
            <span>菜单</span>
            <ChevronDown size={14} className={`trigger-chevron ${mobileMenuOpen ? 'rotated' : ''}`} />
          </button>

          <button
            className="transport-btn desktop-import-btn"
            onClick={() => fileInputRef.current?.click()}
            title="上传本地 .mid 文件"
          >
            <Upload size={15} />
            <span className="hide-sm">导入</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mid,.midi"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleMidiFile(f);
              e.target.value = '';
            }}
          />

          <button
            className={`transport-btn drawer-toggle ${drawerOpen ? 'active-toggle' : ''}`}
            onClick={() => {
              setMobileMenuOpen(false);
              setDrawerOpen((v) => !v);
            }}
            title={drawerOpen ? '收起配置面板' : '展开音轨与角色配置'}
          >
            <span className="hide-sm-icon">
              {drawerOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </span>
            <span className="show-sm-icon">
              <SlidersHorizontal size={15} />
            </span>
            <span>{drawerOpen ? '收起' : '配置'}</span>
          </button>
        </div>

        {/* Mobile single-layer Tab Dropdown Panel (Plan A: Songs / Soundbank + Import, zero nesting) */}
        {mobileMenuOpen && (
          <MobileTopbarPanel
            songs={librarySongs}
            selectedSongId={selectedSongId}
            soundbank={soundbank}
            isScanning={isScanningLibrary}
            onSelectSong={(item) => void selectLibrarySong(item)}
            onChangeSoundbank={setSoundbank}
            onRescanFolder={() => void scanAndHydrateLibrary(false)}
            onImportClick={() => fileInputRef.current?.click()}
            onClose={() => setMobileMenuOpen(false)}
          />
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
                <span className="frame-tag">band</span>
                <span className="frame-meta">
                  {characters.length} on stage · {catCount} cats · {dogCount} dogs
                </span>
              </div>
              <BandStage
                ref={stageRef}
                characters={characters}
                tracks={tracks}
                selectedCharacterId={selectedCharacterId}
                accentMode={accentMode}
                onSelectCharacter={(id) => {
                  setSelectedCharacterId(id);
                  if (id && window.innerWidth > 980) {
                    setDrawerOpen(true);
                  }
                }}
              />
            </div>

            {/* Unobtrusive 100px vertical drag handle between Band and Roll */}
            <div
              className={`panel-splitter ${isResizingSplit ? 'dragging' : ''}`}
              role="separator"
              aria-orientation="horizontal"
              aria-label="上下拖动调整舞台与卷帘高度比例"
              title="上下拖动调整舞台与卷帘高度"
              onPointerDown={handleSplitterPointerDown}
              onPointerMove={handleSplitterPointerMove}
              onPointerUp={handleSplitterPointerUp}
              onPointerCancel={handleSplitterPointerUp}
            >
              <span className="panel-splitter-bar" />
            </div>

            {/* === LAYER 2: LOWER PIANO ROLL & UNIFIED 2-ROW TRANSPORT DECK (Plan A) === */}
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
                title="点击跳转进度"
              >
                <div ref={progressFillRef} className="progress-fill" />
              </div>

              {/* Row 2: Play/Stop + Bar.Beat / Time / BPM & Info + Horizontal Zoom Slider */}
              <div className="roll-transport-bar">
                <div className="roll-transport-left">
                  <button
                    className={`roll-ctrl-btn primary ${isPlaying ? 'playing' : ''}`}
                    onClick={() => void togglePlay()}
                    disabled={!song}
                    title="播放 / 暂停 (Space)"
                    aria-label={isPlaying ? '暂停' : '播放'}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  </button>

                  <button
                    className="roll-ctrl-btn"
                    onClick={handleStop}
                    disabled={!song}
                    title="停止并回到开头"
                    aria-label="停止"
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
                    <span className="hud-mono hide-md">{tracks.length}轨</span>
                  </div>
                </div>

                {/* Horizontal Timeline Zoom Slider (logarithmic 0.08x .. 3.0x) */}
                <div
                  className="roll-header-zoom"
                  title="水平缩放时间轴（高度不变，点击倍率重置 1.0x）"
                >
                  <button
                    type="button"
                    className="roll-zoom-step"
                    onClick={() =>
                      setRollZoom((z) => Math.max(0.08, Number((z * 0.72).toFixed(3))))
                    }
                    aria-label="缩小时间轴"
                    title="拉远时间轴"
                  >
                    −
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
                    aria-label="卷帘水平缩放比例"
                  />
                  <button
                    type="button"
                    className="roll-zoom-step"
                    onClick={() =>
                      setRollZoom((z) => Math.min(3.0, Number((z * 1.38).toFixed(3))))
                    }
                    aria-label="放大时间轴"
                    title="拉近时间轴"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="roll-zoom-readout"
                    onClick={() => setRollZoom(1.0)}
                    title="点击重置 1.0x"
                  >
                    {rollZoom < 0.995 ? `${rollZoom.toFixed(2)}x` : `${rollZoom.toFixed(1)}x`}
                  </button>
                </div>
              </div>
              <PianoRollCanvas
                ref={rollRef}
                song={song}
                tracks={tracks}
                accentMode={accentMode}
                autoFitRange={autoFitRange}
                zoom={rollZoom}
                onSeek={handleSeek}
                onScrubStart={handleRollScrubStart}
                onScrubEnd={handleRollScrubEnd}
              />
            </div>
          </div>
        </section>

        {/* Mobile slide-out backdrop (visible only on <= 980px when drawer is open) */}
        {drawerOpen && (
          <div
            className="mobile-drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
        )}

        <ConfigPanel
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          tracks={tracks}
          characters={characters}
          selectedCharacterId={selectedCharacterId}
          accentMode={accentMode}
          soundbank={soundbank}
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
          onToggleAutoFitRange={() => setAutoFitRange((v) => !v)}
          onChangePlaybackRate={(rate) => {
            setPlaybackRate(rate);
            engineRef.current?.setPlaybackRate(rate);
          }}
          onToggleLoop={() => {
            setLoop((prev) => {
              const next = !prev;
              engineRef.current?.setLoop(next);
              return next;
            });
          }}
          onChangeMasterVolume={(vol) => {
            setMasterVolume(vol);
            engineRef.current?.setMasterVolume(vol);
          }}
        />
      </main>
    </div>
  );
}

export default App;
