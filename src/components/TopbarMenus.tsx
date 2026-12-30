import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FolderOpen, Music2, RefreshCw, Upload } from 'lucide-react';
import { LibrarySongItem } from '../types/music';
import { BAUHAUS_TRACK_COLORS } from '../config/defaults';
import { Language, TRANSLATIONS } from '../i18n/translations';
import { usePresence } from '../hooks/usePresence';
import { PixelMidiIcon } from './PixelMidiIcon';

function formatShortDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getSongTileColor(seedStr: string): string {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return BAUHAUS_TRACK_COLORS[hash % BAUHAUS_TRACK_COLORS.length];
}

interface SongPickerMenuProps {
  lang: Language;
  songs: LibrarySongItem[];
  selectedSongId: string;
  isScanning: boolean;
  onSelectSong: (song: LibrarySongItem) => void;
  onRescanFolder: () => void;
  onImportClick: () => void;
}

export const SongPickerMenu: React.FC<SongPickerMenuProps> = ({
  lang,
  songs,
  selectedSongId,
  isScanning,
  onSelectSong,
  onRescanFolder,
  onImportClick,
}) => {
  const t = TRANSLATIONS[lang];
  const [open, setOpen] = useState(false);
  const { mounted: menuMounted, phase: menuPhase } = usePresence(open, 180);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const activeSong = songs.find((s) => s.id === selectedSongId) || songs[0];

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`custom-dropdown song-dropdown ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="dropdown-trigger song-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={activeSong ? activeSong.title : t.selectCloudSong}
      >
        <Music2 size={14} className="trigger-icon" />
        <span className="trigger-label">
          {activeSong ? activeSong.title : t.scanningMidi}
        </span>
        {activeSong?.trackCount !== undefined && (
          <span className="trigger-badge">{t.tracksUnit(activeSong.trackCount)}</span>
        )}
        <ChevronDown size={14} className={`trigger-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {menuMounted && (
        <div
          className={`dropdown-popover song-popover phase-${menuPhase}`}
          role="listbox"
          aria-label={t.songsBtn}
        >
          <div className="dropdown-header">
            <span className="dropdown-header-title">
              {t.playHistoryTitle} · {songs.length}
            </span>
            <div className="dropdown-header-actions">
              <button
                type="button"
                className="dropdown-mini-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRescanFolder();
                }}
                disabled={isScanning}
                title={t.refreshCloudBtn}
                aria-label={t.refreshCloudBtn}
              >
                <RefreshCw size={12} className={isScanning ? 'spin-icon' : ''} />
              </button>
              <button
                type="button"
                className="dropdown-mini-btn"
                onClick={() => {
                  setOpen(false);
                  onImportClick();
                }}
              >
                <Upload size={12} />
                <span>{t.importBtn}</span>
              </button>
            </div>
          </div>

          <div className="dropdown-list">
            {songs.length === 0 && (
              <div className="dropdown-empty">{t.noHistoryHint}</div>
            )}
            {songs.map((item) => {
              const isSelected = item.id === selectedSongId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`dropdown-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectSong(item);
                    setOpen(false);
                  }}
                >
                  <PixelMidiIcon
                    bgColor={getSongTileColor(item.id)}
                    size={34}
                    selected={isSelected}
                  />
                  <div className="option-main">
                    <div className="option-title-row">
                      <span className="option-title">{item.title}</span>
                      {item.source === 'uploaded' && (
                        <span className="option-tag">{t.localTag}</span>
                      )}
                    </div>
                    <div className="option-meta">
                      {item.status === 'ready' && item.trackCount !== undefined ? (
                        <>
                          <span>{t.tracksUnit(item.trackCount)}</span>
                          <span>·</span>
                          <span>{item.bpm ?? '--'} BPM</span>
                          <span>·</span>
                          <span>{formatShortDuration(item.duration)}</span>
                        </>
                      ) : item.status === 'parsing' ? (
                        <span>{t.parsingShort}</span>
                      ) : item.status === 'error' ? (
                        <span className="meta-error">{t.parseRetry}</span>
                      ) : (
                        <span>{t.pendingParse}</span>
                      )}
                    </div>
                  </div>
                  <span className="option-check">
                    {isSelected && <Check size={15} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface MobileTopbarPanelProps {
  open: boolean;
  lang: Language;
  songs: LibrarySongItem[];
  selectedSongId: string;
  isScanning: boolean;
  isCloudMode?: boolean;
  onOpenLibraryModal?: () => void;
  onSelectSong: (song: LibrarySongItem) => void;
  onRescanFolder: () => void;
  onImportClick: () => void;
  onClose: () => void;
}

/**
 * Clean single-layer Songs menu for mobile topbar (Soundbank removed; enlarged Refresh & Folder actions).
 */
export const MobileTopbarPanel: React.FC<MobileTopbarPanelProps> = ({
  open,
  lang,
  songs,
  selectedSongId,
  isScanning,
  isCloudMode = false,
  onOpenLibraryModal,
  onSelectSong,
  onRescanFolder,
  onImportClick,
  onClose,
}) => {
  const { mounted, phase } = usePresence(open, 200);
  if (!mounted) return null;

  const t = TRANSLATIONS[lang];

  return (
    <div className={`mobile-menu-panel phase-${phase}`} role="dialog" aria-label={t.songsBtn}>
      {/* Header Strip: Play History Count + Import Action */}
      <div className="mobile-panel-head">
        <div className="mobile-panel-title-bar">
          <Music2 size={14} className="trigger-icon" />
          <span>
            {t.playHistoryTitle} ({songs.length})
          </span>
        </div>

        <button
          type="button"
          className="mobile-panel-import-btn"
          onClick={() => {
            onClose();
            onImportClick();
          }}
        >
          <Upload size={14} />
          <span>{t.importBtn}</span>
        </button>
      </div>

      {/* Scrollable Play History List (newest -> oldest, max 20) */}
      <div className="mobile-panel-list" role="listbox" aria-label={t.playHistoryTitle}>
        {songs.length === 0 && (
          <div className="dropdown-empty">{t.noHistoryHint}</div>
        )}
        {songs.map((item) => {
          const isSelected = item.id === selectedSongId;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`dropdown-option ${isSelected ? 'selected' : ''}`}
              onClick={() => {
                onSelectSong(item);
                onClose();
              }}
            >
              <PixelMidiIcon
                bgColor={getSongTileColor(item.id)}
                size={34}
                selected={isSelected}
              />
              <div className="option-main">
                <div className="option-title-row">
                  <span className="option-title">{item.title}</span>
                  {item.source === 'uploaded' && (
                    <span className="option-tag">{t.localTag}</span>
                  )}
                </div>
                <div className="option-meta">
                  {item.status === 'ready' && item.trackCount !== undefined ? (
                    <>
                      <span>{t.tracksUnit(item.trackCount)}</span>
                      <span>·</span>
                      <span>{item.bpm ?? '--'} BPM</span>
                      <span>·</span>
                      <span>{formatShortDuration(item.duration)}</span>
                    </>
                  ) : item.status === 'parsing' ? (
                    <span>{t.parsingShort}</span>
                  ) : item.status === 'error' ? (
                    <span className="meta-error">{t.parseRetry}</span>
                  ) : (
                    <span>{t.pendingParse}</span>
                  )}
                </div>
              </div>
              <span className="option-check">
                {isSelected && <Check size={15} />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Enlarged Bottom Action Buttons (Icon-only Refresh + Full-width Cloud Album) */}
      <div className="mobile-panel-footer enlarged">
        <button
          type="button"
          className="mobile-footer-action-btn icon-only"
          onClick={onRescanFolder}
          disabled={isScanning}
          title={isCloudMode ? t.refreshCloudBtn : t.rescanBtn}
          aria-label={isCloudMode ? t.refreshCloudBtn : t.rescanBtn}
        >
          <RefreshCw size={17} className={isScanning ? 'spin-icon' : ''} />
        </button>
        {onOpenLibraryModal ? (
          <button
            type="button"
            className="mobile-footer-action-btn primary"
            onClick={onOpenLibraryModal}
          >
            <FolderOpen size={16} />
            <span>{t.foldersCarouselBtn}</span>
          </button>
        ) : (
          <span className="mobile-panel-hint">{t.autoCacheHint}</span>
        )}
      </div>
    </div>
  );
};
