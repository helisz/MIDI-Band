import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderPlus,
  GalleryHorizontal,
  List,
  MoreHorizontal,
  Music2,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LibrarySongItem, MidiFolderItem } from '../types/music';
import { BAUHAUS_TRACK_COLORS } from '../config/defaults';
import { Language, TRANSLATIONS } from '../i18n/translations';
import { usePresence } from '../hooks/usePresence';
import { PasscodeDialog } from './PasscodeDialog';
import { PixelMidiIcon } from './PixelMidiIcon';

type LibraryViewMode = 'list' | 'carousel';

const VIEW_MODE_KEY = 'bauhaus-midi-library-view-v1';
const MARQUEE_GAP_PX = 36;
const MARQUEE_SPEED_PX_PER_SEC = 34;

/**
 * Displays a filename in normal body text. If the text exceeds its container width,
 * scrolls smoothly leftward at a constant linear speed (seamless loop).
 */
const MarqueeTitle: React.FC<{ text: string; className?: string }> = React.memo(
  ({ text, className = '' }) => {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const measureRef = useRef<HTMLSpanElement | null>(null);
    const [overflowPx, setOverflowPx] = useState<number>(0);

    useEffect(() => {
      const wrap = wrapRef.current;
      const measure = measureRef.current;
      if (!wrap || !measure) return;

      const check = () => {
        const textW = Math.ceil(measure.getBoundingClientRect().width);
        const wrapW = Math.floor(wrap.clientWidth);
        if (wrapW > 0 && textW > wrapW + 2) {
          setOverflowPx(textW + MARQUEE_GAP_PX);
        } else {
          setOverflowPx(0);
        }
      };

      check();
      const ro = new ResizeObserver(check);
      ro.observe(wrap);
      return () => ro.disconnect();
    }, [text]);

    const isScrolling = overflowPx > 0;
    const durationSec = isScrolling
      ? Math.max(4, overflowPx / MARQUEE_SPEED_PX_PER_SEC)
      : 0;

    return (
      <div
        ref={wrapRef}
        className={`marquee-title ${isScrolling ? 'is-scrolling' : ''} ${className}`}
        title={text}
      >
        <div
          className="marquee-track"
          style={
            isScrolling
              ? ({
                  '--marquee-shift': `-${overflowPx}px`,
                  '--marquee-dur': `${durationSec.toFixed(2)}s`,
                  '--marquee-gap': `${MARQUEE_GAP_PX}px`,
                } as React.CSSProperties)
              : undefined
          }
        >
          <span ref={measureRef} className="marquee-copy">
            {text}
          </span>
          {isScrolling && (
            <span className="marquee-copy" aria-hidden="true">
              {text}
            </span>
          )}
        </div>
      </div>
    );
  }
);

function formatShortDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getCoverAccent(seedStr: string): { bg: string; fg: string; alt: string } {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const bg = BAUHAUS_TRACK_COLORS[hash % BAUHAUS_TRACK_COLORS.length];
  const alt = BAUHAUS_TRACK_COLORS[(hash + 2) % BAUHAUS_TRACK_COLORS.length];
  return { bg, alt, fg: '#FAF7F0' };
}

interface CarouselEntry {
  kind: 'folder' | 'song';
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  folder?: MidiFolderItem;
  song?: LibrarySongItem;
}

interface MidiLibraryModalProps {
  open: boolean;
  lang: Language;
  isCloudMode: boolean;
  folders: MidiFolderItem[];
  songs: LibrarySongItem[];
  selectedSongId: string;
  loading: boolean;
  uploading: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onSelectSong: (song: LibrarySongItem) => void;
  onCreateFolder: (name: string, parentPath: string) => Promise<void>;
  onUploadFiles: (files: FileList | File[], folderPath: string) => Promise<void>;
  onDeleteFolder: (folder: MidiFolderItem) => Promise<void>;
  onDeleteSong: (song: LibrarySongItem) => Promise<void>;
}

export const MidiLibraryModal: React.FC<MidiLibraryModalProps> = ({
  open,
  lang,
  isCloudMode,
  folders,
  songs,
  selectedSongId,
  loading,
  uploading,
  errorMsg,
  onClose,
  onRefresh,
  onSelectSong,
  onCreateFolder,
  onUploadFiles,
  onDeleteFolder,
  onDeleteSong,
}) => {
  const t = TRANSLATIONS[lang];
  const { mounted, phase } = usePresence(open, 220);

  const [viewMode, setViewMode] = useState<LibraryViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'list' || saved === 'carousel') return saved;
    } catch {
      // ignore
    }
    return 'carousel';
  });
  const [currentPath, setCurrentPath] = useState<string>('');
  const [carouselIdx, setCarouselIdx] = useState(0);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderErr, setFolderErr] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'folder'; folder: MidiFolderItem }
    | { kind: 'song'; song: LibrarySongItem }
    | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  useEffect(() => {
    if (!open) {
      setCreatingFolder(false);
      setNewFolderName('');
      setFolderErr('');
      setOpenMenuId(null);
      setPendingDelete(null);
    }
  }, [open]);

  // Close overflow "..." menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.lib-more-wrap')) return;
      setOpenMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuId]);

  // Reset to parent if currentPath no longer exists after deletion
  useEffect(() => {
    if (currentPath && !folders.some((f) => f.path === currentPath)) {
      const idx = currentPath.lastIndexOf('/');
      setCurrentPath(idx === -1 ? '' : currentPath.slice(0, idx));
    }
  }, [currentPath, folders]);

  const pathSegments = useMemo(
    () => (currentPath ? currentPath.split('/').filter(Boolean) : []),
    [currentPath]
  );

  const currentFolderName = pathSegments[pathSegments.length - 1] || '';

  const visibleFolders = useMemo(
    () => folders.filter((f) => f.parentPath === currentPath),
    [folders, currentPath]
  );

  const visibleSongs = useMemo(() => {
    if (!isCloudMode) return songs;
    return songs.filter((s) => (s.folderPath || '') === currentPath);
  }, [isCloudMode, songs, currentPath]);

  const carouselEntries = useMemo<CarouselEntry[]>(() => {
    const folderItems: CarouselEntry[] = visibleFolders.map((f) => ({
      kind: 'folder',
      id: `folder-${f.path}`,
      title: f.name,
      subtitle: t.folderKind,
      meta: t.midiCountLabel(f.songCount),
      folder: f,
    }));
    const songItems: CarouselEntry[] = visibleSongs.map((s) => ({
      kind: 'song',
      id: `song-${s.id}`,
      title: s.title,
      subtitle: s.source === 'supabase' ? t.cloudMidiKind : t.localMidiKind,
      meta:
        s.trackCount !== undefined
          ? `${t.tracksUnit(s.trackCount)} · ${s.bpm ?? '--'} BPM · ${formatShortDuration(s.duration)}`
          : '',
      song: s,
    }));
    return [...folderItems, ...songItems];
  }, [visibleFolders, visibleSongs, t]);

  useEffect(() => {
    setCarouselIdx((idx) => {
      if (carouselEntries.length === 0) return 0;
      return Math.max(0, Math.min(carouselEntries.length - 1, idx));
    });
  }, [carouselEntries.length, currentPath]);

  if (!mounted) return null;

  const navigateToPath = (nextPath: string) => {
    setCurrentPath(nextPath);
    setCarouselIdx(0);
    setCreatingFolder(false);
    setFolderErr('');
    setOpenMenuId(null);
  };

  const navigateUp = () => {
    const idx = currentPath.lastIndexOf('/');
    navigateToPath(idx === -1 ? '' : currentPath.slice(0, idx));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setFolderErr(t.enterFolderNameErr);
      return;
    }
    setFolderErr('');
    try {
      await onCreateFolder(trimmed, currentPath);
      setNewFolderName('');
      setCreatingFolder(false);
    } catch (err) {
      setFolderErr(err instanceof Error ? err.message : t.createFailedErr);
    }
  };

  const handleStep = (delta: number) => {
    if (carouselEntries.length === 0) return;
    setOpenMenuId(null);
    setCarouselIdx((prev) =>
      Math.max(0, Math.min(carouselEntries.length - 1, prev + delta))
    );
  };

  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
  };

  const handleCarouselPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (dx <= -42) handleStep(1);
    else if (dx >= 42) handleStep(-1);
  };

  const openEntry = (entry: CarouselEntry) => {
    if (entry.kind === 'folder' && entry.folder) {
      navigateToPath(entry.folder.path);
    } else if (entry.kind === 'song' && entry.song) {
      onSelectSong(entry.song);
      onClose();
    }
  };

  const renderBreadcrumb = (className = '') => (
    <nav className={`library-breadcrumb ${className}`} aria-label={t.cloudLibraryRoot}>
      <button
        type="button"
        className={`crumb-btn ${pathSegments.length === 0 ? 'active' : ''}`}
        onClick={() => navigateToPath('')}
      >
        {isCloudMode ? t.cloudLibraryRoot : t.localLibraryRoot}
      </button>
      {pathSegments.map((seg, idx) => {
        const segPath = pathSegments.slice(0, idx + 1).join('/');
        const isLast = idx === pathSegments.length - 1;
        return (
          <React.Fragment key={segPath}>
            <span className="crumb-sep">/</span>
            <button
              type="button"
              className={`crumb-btn ${isLast ? 'active' : ''}`}
              onClick={() => navigateToPath(segPath)}
            >
              {seg}
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );

  return (
    <div
      className={`modal-backdrop library-backdrop phase-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label={t.cloudLibraryRoot}
      onClick={onClose}
    >
      <div className={`library-modal phase-${phase}`} onClick={(e) => e.stopPropagation()}>
        {/* === MODAL HEADER: Breadcrumb + View Toggle + Close === */}
        <div className="library-head">
          {renderBreadcrumb('library-head-crumb')}

          <div className="library-head-actions">
            <div className="view-toggle-group" role="group" aria-label={t.listView}>
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => {
                  setOpenMenuId(null);
                  setViewMode('list');
                }}
                title={t.listView}
              >
                <List size={14} />
                <span className="hide-xs">{t.listView}</span>
              </button>
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'carousel' ? 'active' : ''}`}
                onClick={() => {
                  setOpenMenuId(null);
                  setViewMode('carousel');
                }}
                title={t.carouselView}
              >
                <GalleryHorizontal size={14} />
                <span className="hide-xs">{t.carouselView}</span>
              </button>
            </div>

            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label={t.closeLibrary}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* === ACTION TOOLBAR (Left: Back; Right: Upload + Refresh + "..." menu with New Folder) === */}
        <div className="library-toolbar">
          <div className="library-toolbar-left">
            {currentPath !== '' && (
              <button
                type="button"
                className="lib-action-btn"
                onClick={navigateUp}
              >
                <ChevronLeft size={14} />
                <span>{t.goUp}</span>
              </button>
            )}
          </div>

          <div className="library-toolbar-right">
            <button
              type="button"
              className="lib-action-btn primary"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              <Upload size={14} />
              <span>{uploading ? t.uploadingText : t.uploadShortBtn}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mid,.midi,.mp3,.m4a,.wav,.ogg,.aac"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onUploadFiles(e.target.files, currentPath);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              className="lib-icon-btn"
              onClick={onRefresh}
              disabled={loading}
              title={t.refreshCloudBtn}
              aria-label={t.refreshCloudBtn}
            >
              <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            </button>

            {isCloudMode && (
              <div className="lib-more-wrap">
                <button
                  type="button"
                  className={`lib-icon-btn lib-toolbar-more-btn ${openMenuId === 'toolbar:more' ? 'open' : ''}`}
                  aria-label={t.moreActionsAria}
                  aria-expanded={openMenuId === 'toolbar:more'}
                  onClick={() =>
                    setOpenMenuId(openMenuId === 'toolbar:more' ? null : 'toolbar:more')
                  }
                >
                  <MoreHorizontal size={15} />
                </button>
                {openMenuId === 'toolbar:more' && (
                  <div className="lib-more-popover" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="lib-more-item"
                      onClick={() => {
                        setOpenMenuId(null);
                        setCreatingFolder((v) => !v);
                        setFolderErr('');
                        window.setTimeout(() => folderInputRef.current?.focus(), 40);
                      }}
                    >
                      <FolderPlus size={14} />
                      <span>{t.newFolder}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Inline Create Folder Bar */}
        {creatingFolder && (
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="create-folder-bar">
            <input
              ref={folderInputRef}
              type="text"
              className="bauhaus-input"
              placeholder={
                currentFolderName
                  ? t.createFolderPlaceholderIn(currentFolderName)
                  : t.createFolderPlaceholderRoot
              }
              maxLength={40}
              value={newFolderName}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (folderErr) setFolderErr('');
              }}
            />
            <button type="submit" className="lib-action-btn primary">
              {t.createBtn}
            </button>
            <button
              type="button"
              className="lib-action-btn"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName('');
                setFolderErr('');
              }}
            >
              {t.cancelBtn}
            </button>
            {folderErr && <span className="create-folder-err">{folderErr}</span>}
          </form>
        )}

        {errorMsg && <div className="lib-error-bar">{errorMsg}</div>}

        {/* === CONTENT BODY (LIST OR CAROUSEL) === */}
        <div className="library-body">
          {loading && carouselEntries.length === 0 ? (
            <div className="lib-empty-state">
              <RefreshCw size={24} className="spin-icon" />
              <p>{t.loadingLibraryText}</p>
            </div>
          ) : carouselEntries.length === 0 ? (
            <div className="lib-empty-state">
              <Music2 size={32} />
              <h4>
                {currentFolderName ? t.emptyFolderTitle(currentFolderName) : t.emptyLibraryTitle}
              </h4>
              <p>{t.emptyLibraryDesc}</p>
            </div>
          ) : viewMode === 'list' ? (
            /* ===== LIST VIEW ===== */
            <div key={`list:${currentPath}`} className="lib-list-scroll view-swap-anim">
              {visibleFolders.length > 0 && (
                <div className="lib-folder-grid">
                  {visibleFolders.map((folder) => {
                    const accent = getCoverAccent(folder.path);
                    const menuKey = `folder:${folder.path}`;
                    const menuOpen = openMenuId === menuKey;
                    return (
                      <div
                        key={folder.path}
                        className="lib-folder-card"
                        onClick={() => navigateToPath(folder.path)}
                      >
                        <div className="lib-folder-icon" style={{ background: accent.bg }}>
                          <Folder size={20} color="#FAF7F0" />
                        </div>
                        <div className="lib-folder-info">
                          <div className="lib-folder-name">{folder.name}</div>
                          <div className="lib-folder-meta">{t.midiCountLabel(folder.songCount)}</div>
                        </div>
                        {isCloudMode && (
                          <div
                            className="lib-more-wrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={`lib-more-btn ${menuOpen ? 'open' : ''}`}
                              aria-label={t.moreActionsAria}
                              aria-expanded={menuOpen}
                              onClick={() => setOpenMenuId(menuOpen ? null : menuKey)}
                            >
                              <MoreHorizontal size={15} />
                            </button>
                            {menuOpen && (
                              <div className="lib-more-popover" role="menu">
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="lib-more-item danger"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setPendingDelete({ kind: 'folder', folder });
                                  }}
                                >
                                  <Trash2 size={13} />
                                  <span>{t.deleteAction}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {visibleSongs.length > 0 && (
                <div className="lib-song-list">
                  {visibleSongs.map((item) => {
                    const isPlayingItem = item.id === selectedSongId;
                    const accent = getCoverAccent(item.id);
                    const menuKey = `song:${item.id}`;
                    const menuOpen = openMenuId === menuKey;
                    return (
                      <div
                        key={item.id}
                        className={`lib-song-row ${isPlayingItem ? 'selected' : ''} ${menuOpen ? 'menu-open' : ''}`}
                        onClick={() => {
                          onSelectSong(item);
                          onClose();
                        }}
                      >
                        <PixelMidiIcon
                          bgColor={accent.bg}
                          size={38}
                          selected={isPlayingItem}
                        />
                        <div className="lib-song-main">
                          <div className="lib-song-title-row">
                            <MarqueeTitle text={item.title} className="lib-song-title" />
                            {item.hasOriginalAudio && (
                              <span className="orig-audio-badge">{t.originalAudioBadge}</span>
                            )}
                          </div>
                          {item.trackCount !== undefined && (
                            <div className="lib-song-meta">
                              {`${t.tracksUnit(item.trackCount)} · ${item.bpm ?? '--'} BPM · ${formatShortDuration(item.duration)}`}
                            </div>
                          )}
                        </div>
                        <div
                          className="lib-song-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="lib-play-hint"
                            aria-label={t.playAria}
                            onClick={() => {
                              onSelectSong(item);
                              onClose();
                            }}
                          >
                            <Play size={12} />
                          </button>
                          {item.source === 'supabase' && (
                            <div className="lib-more-wrap">
                              <button
                                type="button"
                                className={`lib-more-btn ${menuOpen ? 'open' : ''}`}
                                aria-label={t.moreActionsAria}
                                aria-expanded={menuOpen}
                                onClick={() => setOpenMenuId(menuOpen ? null : menuKey)}
                              >
                                <MoreHorizontal size={15} />
                              </button>
                              {menuOpen && (
                                <div className="lib-more-popover" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="lib-more-item danger"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setPendingDelete({ kind: 'song', song: item });
                                    }}
                                  >
                                    <Trash2 size={13} />
                                    <span>{t.deleteAction}</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* ===== BAUHAUS COVER-FLOW CAROUSEL VIEW ===== */
            <div key={`carousel:${currentPath}`} className="lib-carousel-stage view-swap-anim">
              <button
                type="button"
                className="carousel-nav-btn left"
                onClick={() => handleStep(-1)}
                disabled={carouselIdx === 0}
                aria-label={t.prevItemAria}
              >
                <ChevronLeft size={20} />
              </button>

              <div
                className="carousel-viewport"
                onPointerDown={handleCarouselPointerDown}
                onPointerUp={handleCarouselPointerUp}
              >
                <div className="carousel-track">
                  {carouselEntries.map((entry, idx) => {
                    const offset = idx - carouselIdx;
                    if (Math.abs(offset) > 2) return null;
                    const isCenter = offset === 0;
                    const accent = getCoverAccent(entry.id);
                    const translateX = offset * 195;
                    const scale = isCenter ? 1 : Math.abs(offset) === 1 ? 0.82 : 0.66;
                    const rotateDeg = offset * 3.5;
                    const opacity = isCenter ? 1 : Math.abs(offset) === 1 ? 0.72 : 0.36;
                    const zIndex = 10 - Math.abs(offset);
                    const menuKey = `carousel:${entry.id}`;
                    const menuOpen = openMenuId === menuKey;

                    return (
                      <div
                        key={entry.id}
                        className={`carousel-card ${isCenter ? 'is-center' : ''} ${entry.kind === 'folder' ? 'is-folder' : 'is-song'} ${entry.song?.id === selectedSongId ? 'is-playing-song' : ''}`}
                        style={{
                          transform: `translate(-50%, -50%) translateX(${translateX}px) scale(${scale}) rotate(${rotateDeg}deg)`,
                          opacity,
                          zIndex,
                        }}
                        onClick={() => {
                          if (isCenter) openEntry(entry);
                          else setCarouselIdx(idx);
                        }}
                      >
                        <div className="carousel-cover" style={{ background: accent.bg }}>
                          <span className="cc-circle" style={{ background: accent.alt }} />
                          <span className="cc-bar" />
                          <div className="carousel-cover-icon">
                            {entry.kind === 'folder' ? (
                              <Folder size={34} color="#FAF7F0" strokeWidth={2.2} />
                            ) : (
                              <PixelMidiIcon bgColor={accent.bg} size={52} />
                            )}
                          </div>
                          {isCloudMode && isCenter && (
                            <div
                              className="lib-more-wrap carousel-more-wrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="carousel-delete-btn"
                                aria-label={t.moreActionsAria}
                                aria-expanded={menuOpen}
                                onClick={() => setOpenMenuId(menuOpen ? null : menuKey)}
                              >
                                <MoreHorizontal size={15} />
                              </button>
                              {menuOpen && (
                                <div className="lib-more-popover" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="lib-more-item danger"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      if (entry.kind === 'folder' && entry.folder) {
                                        setPendingDelete({ kind: 'folder', folder: entry.folder });
                                      } else if (entry.kind === 'song' && entry.song) {
                                        setPendingDelete({ kind: 'song', song: entry.song });
                                      }
                                    }}
                                  >
                                    <Trash2 size={13} />
                                    <span>{t.deleteAction}</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="carousel-card-body">
                          <div className="carousel-tag-row">
                            <span className="carousel-kind-tag">{entry.subtitle}</span>
                            {entry.song?.hasOriginalAudio && (
                              <span className="orig-audio-badge">{t.originalAudioBadge}</span>
                            )}
                          </div>
                          {entry.kind === 'song' ? (
                            <MarqueeTitle text={entry.title} className="carousel-card-title is-song-filename" />
                          ) : (
                            <h4 className="carousel-card-title">{entry.title}</h4>
                          )}
                          {entry.meta && <p className="carousel-card-meta">{entry.meta}</p>}
                          {isCenter && (
                            <div className="carousel-cta">
                              {entry.kind === 'folder' ? t.openFolderCta : t.playOnStageCta}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className="carousel-nav-btn right"
                onClick={() => handleStep(1)}
                disabled={carouselIdx >= carouselEntries.length - 1}
                aria-label={t.nextItemAria}
              >
                <ChevronRight size={20} />
              </button>

              <div className="carousel-dots">
                {carouselEntries.length <= 14 ? (
                  carouselEntries.map((entry, idx) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={`carousel-dot ${idx === carouselIdx ? 'active' : ''}`}
                      onClick={() => setCarouselIdx(idx)}
                      aria-label={`${idx + 1}`}
                    />
                  ))
                ) : (
                  <span className="carousel-counter">
                    {carouselIdx + 1} / {carouselEntries.length}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4-Digit Hardcoded Passcode Guard (4515) */}
      <PasscodeDialog
        open={pendingDelete !== null}
        lang={lang}
        title={pendingDelete?.kind === 'folder' ? t.deleteFolderTitle : t.deleteSongTitle}
        description={
          pendingDelete?.kind === 'folder'
            ? t.deleteFolderDesc(pendingDelete.folder.path, pendingDelete.folder.songCount)
            : pendingDelete?.kind === 'song'
              ? t.deleteSongDesc(pendingDelete.song.title)
              : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'folder') {
            await onDeleteFolder(pendingDelete.folder);
          } else {
            await onDeleteSong(pendingDelete.song);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
