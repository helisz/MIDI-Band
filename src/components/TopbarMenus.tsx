import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FolderSync, Music2, Sparkles, Upload } from 'lucide-react';
import { LibrarySongItem, SoundbankStyle } from '../types/music';
import { SOUNDBANK_STYLES } from '../config/defaults';

function formatShortDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '--:--';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface SongPickerMenuProps {
  songs: LibrarySongItem[];
  selectedSongId: string;
  isScanning: boolean;
  onSelectSong: (song: LibrarySongItem) => void;
  onRescanFolder: () => void;
  onImportClick: () => void;
}

export const SongPickerMenu: React.FC<SongPickerMenuProps> = ({
  songs,
  selectedSongId,
  isScanning,
  onSelectSong,
  onRescanFolder,
  onImportClick,
}) => {
  const [open, setOpen] = useState(false);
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
        title={activeSong ? `${activeSong.title}` : '选择 MIDI 曲目'}
      >
        <Music2 size={14} className="trigger-icon" />
        <span className="trigger-label">
          {activeSong ? activeSong.title : '正在扫描 MIDI 目录...'}
        </span>
        {activeSong?.trackCount !== undefined && (
          <span className="trigger-badge">{activeSong.trackCount}轨</span>
        )}
        <ChevronDown size={14} className={`trigger-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div className="dropdown-popover song-popover" role="listbox" aria-label="MIDI 曲目列表">
          <div className="dropdown-header">
            <span className="dropdown-header-title">
              MIDI 曲库 · {songs.length} 首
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
                title="重新扫描 midi 文件夹（已解析文件不重复解析）"
              >
                <FolderSync size={12} className={isScanning ? 'spin-icon' : ''} />
                <span>{isScanning ? '扫描中' : '扫描目录'}</span>
              </button>
              <button
                type="button"
                className="dropdown-mini-btn"
                onClick={() => {
                  setOpen(false);
                  onImportClick();
                }}
                title="从电脑或手机导入本地 .mid 文件"
              >
                <Upload size={12} />
                <span>导入</span>
              </button>
            </div>
          </div>

          <div className="dropdown-list">
            {songs.length === 0 && (
              <div className="dropdown-empty">未在 midi 目录找到 .mid 文件</div>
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
                  <div className="option-main">
                    <div className="option-title-row">
                      <span className="option-title">{item.title}</span>
                      {item.source === 'uploaded' && (
                        <span className="option-tag">本地</span>
                      )}
                    </div>
                    <div className="option-meta">
                      {item.status === 'ready' && item.trackCount !== undefined ? (
                        <>
                          <span>{item.trackCount} 轨</span>
                          <span>·</span>
                          <span>{item.bpm ?? '--'} BPM</span>
                          <span>·</span>
                          <span>{formatShortDuration(item.duration)}</span>
                        </>
                      ) : item.status === 'parsing' ? (
                        <span>正在解析 MIDI...</span>
                      ) : item.status === 'error' ? (
                        <span className="meta-error">解析失败，点击重试</span>
                      ) : (
                        <span>待解析</span>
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

interface SoundbankMenuProps {
  soundbank: SoundbankStyle;
  onChangeSoundbank: (style: SoundbankStyle) => void;
}

export const SoundbankMenu: React.FC<SoundbankMenuProps> = ({
  soundbank,
  onChangeSoundbank,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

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

  const current = SOUNDBANK_STYLES[soundbank];

  return (
    <div ref={rootRef} className={`custom-dropdown soundbank-dropdown ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="dropdown-trigger soundbank-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`整体 MIDI 音色：${current.label}`}
      >
        <Sparkles size={13} className="trigger-icon" />
        <span className="trigger-label">{current.shortLabel}</span>
        <ChevronDown size={13} className={`trigger-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div
          className="dropdown-popover soundbank-popover"
          role="listbox"
          aria-label="整体 MIDI 音色风格"
        >
          <div className="dropdown-header">
            <span className="dropdown-header-title">整体 MIDI 音色风格</span>
          </div>
          <div className="dropdown-list">
            {(Object.keys(SOUNDBANK_STYLES) as SoundbankStyle[]).map((key) => {
              const sb = SOUNDBANK_STYLES[key];
              const isSelected = key === soundbank;
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`dropdown-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onChangeSoundbank(key);
                    setOpen(false);
                  }}
                >
                  <div className="option-main">
                    <div className="option-title">{sb.label}</div>
                    <div className="option-meta option-desc">{sb.description}</div>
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
  songs: LibrarySongItem[];
  selectedSongId: string;
  soundbank: SoundbankStyle;
  isScanning: boolean;
  isCloudMode?: boolean;
  onOpenLibraryModal?: () => void;
  onSelectSong: (song: LibrarySongItem) => void;
  onChangeSoundbank: (style: SoundbankStyle) => void;
  onRescanFolder: () => void;
  onImportClick: () => void;
  onClose: () => void;
}

/**
 * Single-layer Bauhaus Tab Dropdown Panel for mobile topbar (Plan A: zero nested dropdowns).
 */
export const MobileTopbarPanel: React.FC<MobileTopbarPanelProps> = ({
  songs,
  selectedSongId,
  soundbank,
  isScanning,
  isCloudMode = false,
  onOpenLibraryModal,
  onSelectSong,
  onChangeSoundbank,
  onRescanFolder,
  onImportClick,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'songs' | 'soundbank'>('songs');

  return (
    <div className="mobile-menu-panel" role="dialog" aria-label="曲目与音色菜单">
      {/* Top Tab Strip + Import Action */}
      <div className="mobile-panel-head">
        <div className="mobile-panel-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'songs'}
            className={`mobile-panel-tab ${activeTab === 'songs' ? 'active' : ''}`}
            onClick={() => setActiveTab('songs')}
          >
            <Music2 size={13} />
            <span>曲目 ({songs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'soundbank'}
            className={`mobile-panel-tab ${activeTab === 'soundbank' ? 'active' : ''}`}
            onClick={() => setActiveTab('soundbank')}
          >
            <Sparkles size={13} />
            <span>音色</span>
          </button>
        </div>

        <button
          type="button"
          className="mobile-panel-import-btn"
          onClick={() => {
            onClose();
            onImportClick();
          }}
        >
          <Upload size={13} />
          <span>导入</span>
        </button>
      </div>

      {/* Tab 1: Flat Scrollable Song List */}
      {activeTab === 'songs' && (
        <>
          <div className="mobile-panel-list" role="listbox" aria-label="MIDI 曲目列表">
            {songs.length === 0 && (
              <div className="dropdown-empty">未在 midi 目录找到 .mid 文件</div>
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
                  <div className="option-main">
                    <div className="option-title-row">
                      <span className="option-title">{item.title}</span>
                      {item.source === 'uploaded' && (
                        <span className="option-tag">本地</span>
                      )}
                    </div>
                    <div className="option-meta">
                      {item.status === 'ready' && item.trackCount !== undefined ? (
                        <>
                          <span>{item.trackCount} 轨</span>
                          <span>·</span>
                          <span>{item.bpm ?? '--'} BPM</span>
                          <span>·</span>
                          <span>{formatShortDuration(item.duration)}</span>
                        </>
                      ) : item.status === 'parsing' ? (
                        <span>正在解析 MIDI...</span>
                      ) : item.status === 'error' ? (
                        <span className="meta-error">解析失败，点击重试</span>
                      ) : (
                        <span>待解析</span>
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

          <div className="mobile-panel-footer">
            <button
              type="button"
              className="dropdown-mini-btn"
              onClick={onRescanFolder}
              disabled={isScanning}
            >
              <FolderSync size={12} className={isScanning ? 'spin-icon' : ''} />
              <span>{isScanning ? '刷新中...' : isCloudMode ? '刷新云端' : '扫描目录'}</span>
            </button>
            {onOpenLibraryModal ? (
              <button
                type="button"
                className="dropdown-mini-btn"
                onClick={onOpenLibraryModal}
              >
                <span>文件夹 / 轮播 →</span>
              </button>
            ) : (
              <span className="mobile-panel-hint">已解析曲目自动缓存</span>
            )}
          </div>
        </>
      )}

      {/* Tab 2: Flat 2-Column Soundbank Grid */}
      {activeTab === 'soundbank' && (
        <div className="mobile-soundbank-grid" role="listbox" aria-label="整体 MIDI 音色风格">
          {(Object.keys(SOUNDBANK_STYLES) as SoundbankStyle[]).map((key) => {
            const sb = SOUNDBANK_STYLES[key];
            const isSelected = key === soundbank;
            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`mobile-sb-card ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onChangeSoundbank(key);
                  onClose();
                }}
              >
                <div className="mobile-sb-top">
                  <span className="mobile-sb-title">{sb.shortLabel}</span>
                  {isSelected && <Check size={13} />}
                </div>
                <span className="mobile-sb-desc">{sb.description}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
