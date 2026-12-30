import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderPlus,
  GalleryHorizontal,
  List,
  Music2,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LibrarySongItem, MidiFolderItem } from '../types/music';
import { BAUHAUS_TRACK_COLORS } from '../config/defaults';
import { PasscodeDialog } from './PasscodeDialog';

type LibraryViewMode = 'list' | 'carousel';

const VIEW_MODE_KEY = 'bauhaus-midi-library-view-v1';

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
      setPendingDelete(null);
    }
  }, [open]);

  // Reset to root if currentPath no longer exists after deletion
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
      subtitle: '文件夹',
      meta: `${f.songCount} 首 MIDI`,
      folder: f,
    }));
    const songItems: CarouselEntry[] = visibleSongs.map((s) => ({
      kind: 'song',
      id: `song-${s.id}`,
      title: s.title,
      subtitle: s.source === 'supabase' ? '云端 MIDI' : '本地 MIDI',
      meta:
        s.trackCount !== undefined
          ? `${s.trackCount} 轨 · ${s.bpm ?? '--'} BPM · ${formatShortDuration(s.duration)}`
          : '',
      song: s,
    }));
    return [...folderItems, ...songItems];
  }, [visibleFolders, visibleSongs]);

  useEffect(() => {
    setCarouselIdx((idx) => {
      if (carouselEntries.length === 0) return 0;
      return Math.max(0, Math.min(carouselEntries.length - 1, idx));
    });
  }, [carouselEntries.length, currentPath]);

  if (!open) return null;

  const navigateToPath = (nextPath: string) => {
    setCurrentPath(nextPath);
    setCarouselIdx(0);
    setCreatingFolder(false);
    setFolderErr('');
  };

  const navigateUp = () => {
    const idx = currentPath.lastIndexOf('/');
    navigateToPath(idx === -1 ? '' : currentPath.slice(0, idx));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setFolderErr('请输入文件夹名称');
      return;
    }
    setFolderErr('');
    try {
      await onCreateFolder(trimmed, currentPath);
      setNewFolderName('');
      setCreatingFolder(false);
    } catch (err) {
      setFolderErr(err instanceof Error ? err.message : '创建失败');
    }
  };

  const handleStep = (delta: number) => {
    if (carouselEntries.length === 0) return;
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
    <nav className={`library-breadcrumb ${className}`} aria-label="目录路径">
      <button
        type="button"
        className={`crumb-btn ${pathSegments.length === 0 ? 'active' : ''}`}
        onClick={() => navigateToPath('')}
      >
        {isCloudMode ? '云端曲库' : '本地曲库'}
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
      className="modal-backdrop library-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="MIDI 云端曲库"
      onClick={onClose}
    >
      <div className="library-modal" onClick={(e) => e.stopPropagation()}>
        {/* === MODAL HEADER: Title + View Toggle + Close === */}
        <div className="library-head">
          {renderBreadcrumb('library-head-crumb')}

          <div className="library-head-actions">
            <div className="view-toggle-group" role="group" aria-label="切换浏览视图">
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="列表视图"
              >
                <List size={14} />
                <span className="hide-xs">列表</span>
              </button>
              <button
                type="button"
                className={`view-toggle-btn ${viewMode === 'carousel' ? 'active' : ''}`}
                onClick={() => setViewMode('carousel')}
                title="轮播视图"
              >
                <GalleryHorizontal size={14} />
                <span className="hide-xs">轮播</span>
              </button>
            </div>

            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="关闭曲库"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* === ACTION TOOLBAR === */}
        <div className="library-toolbar">
          <div className="library-toolbar-left">
            {currentPath !== '' && (
              <button
                type="button"
                className="lib-action-btn"
                onClick={navigateUp}
              >
                <ChevronLeft size={14} />
                <span>返回上级</span>
              </button>
            )}

            {isCloudMode && (
              <button
                type="button"
                className="lib-action-btn"
                onClick={() => {
                  setCreatingFolder((v) => !v);
                  setFolderErr('');
                  window.setTimeout(() => folderInputRef.current?.focus(), 40);
                }}
              >
                <FolderPlus size={14} />
                <span>新建文件夹</span>
              </button>
            )}

            <button
              type="button"
              className="lib-action-btn primary"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              <Upload size={14} />
              <span>
                {uploading
                  ? '正在上传...'
                  : currentFolderName
                    ? '上传到此目录'
                    : '上传 MIDI'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mid,.midi"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onUploadFiles(e.target.files, currentPath);
                }
                e.target.value = '';
              }}
            />
          </div>

          <div className="library-toolbar-right">
            <span className="lib-count-badge">
              {visibleFolders.length > 0 ? `${visibleFolders.length} 文件夹 · ` : ''}
              {visibleSongs.length} 首 MIDI
            </span>
            <button
              type="button"
              className="lib-icon-btn"
              onClick={onRefresh}
              disabled={loading}
              title="刷新曲库"
              aria-label="刷新曲库"
            >
              <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            </button>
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
                  ? `在「${currentFolderName}」下新建子文件夹`
                  : '输入文件夹名称（例如：Classic、Jazz）'
              }
              maxLength={40}
              value={newFolderName}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (folderErr) setFolderErr('');
              }}
            />
            <button type="submit" className="lib-action-btn primary">
              创建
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
              取消
            </button>
            {folderErr && <span className="create-folder-err">{folderErr}</span>}
          </form>
        )}

        {errorMsg && <div className="lib-error-bar">{errorMsg}</div>}

        {/* === CONTENT BODY (LIST OR CAROUSEL) === */}
        <div className="library-body">
          {/* Dedicated clickable Breadcrumb bar inside both List and Carousel views */}
          <div className="lib-view-breadcrumb-row">
            {renderBreadcrumb('view-inline-crumb')}
          </div>

          {loading && carouselEntries.length === 0 ? (
            <div className="lib-empty-state">
              <RefreshCw size={24} className="spin-icon" />
              <p>正在加载云端曲库...</p>
            </div>
          ) : carouselEntries.length === 0 ? (
            <div className="lib-empty-state">
              <Music2 size={32} />
              <h4>
                {currentFolderName ? `「${currentFolderName}」还是空的` : '曲库暂时为空'}
              </h4>
              <p>点击上方「上传 MIDI」添加 .mid 文件，或新建子文件夹分类整理。</p>
            </div>
          ) : viewMode === 'list' ? (
            /* ===== LIST VIEW ===== */
            <div className="lib-list-scroll">
              {visibleFolders.length > 0 && (
                <div className="lib-folder-grid">
                  {visibleFolders.map((folder) => {
                    const accent = getCoverAccent(folder.path);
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
                          <div className="lib-folder-meta">{folder.songCount} 首 MIDI</div>
                        </div>
                        {isCloudMode && (
                          <button
                            type="button"
                            className="lib-delete-btn"
                            title="删除文件夹（需口令）"
                            aria-label={`删除文件夹 ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingDelete({ kind: 'folder', folder });
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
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
                    return (
                      <div
                        key={item.id}
                        className={`lib-song-row ${isPlayingItem ? 'selected' : ''}`}
                        onClick={() => {
                          onSelectSong(item);
                          onClose();
                        }}
                      >
                        <span
                          className="lib-song-swatch"
                          style={{ background: isPlayingItem ? '#FAF7F0' : accent.bg }}
                        />
                        <div className="lib-song-main">
                          <div className="lib-song-title">{item.title}</div>
                          {item.trackCount !== undefined && (
                            <div className="lib-song-meta">
                              {`${item.trackCount} 轨 · ${item.bpm ?? '--'} BPM · ${formatShortDuration(item.duration)}`}
                            </div>
                          )}
                        </div>
                        <div className="lib-song-actions">
                          <span className="lib-play-hint">
                            <Play size={12} />
                          </span>
                          {item.source === 'supabase' && (
                            <button
                              type="button"
                              className="lib-delete-btn"
                              title="删除 MIDI（需口令）"
                              aria-label={`删除 ${item.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingDelete({ kind: 'song', song: item });
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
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
            <div className="lib-carousel-stage">
              <button
                type="button"
                className="carousel-nav-btn left"
                onClick={() => handleStep(-1)}
                disabled={carouselIdx === 0}
                aria-label="上一项"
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
                              <Music2 size={32} color="#FAF7F0" strokeWidth={2.2} />
                            )}
                          </div>
                          {isCloudMode && isCenter && (
                            <button
                              type="button"
                              className="carousel-delete-btn"
                              title="删除（需口令）"
                              aria-label={`删除 ${entry.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (entry.kind === 'folder' && entry.folder) {
                                  setPendingDelete({ kind: 'folder', folder: entry.folder });
                                } else if (entry.kind === 'song' && entry.song) {
                                  setPendingDelete({ kind: 'song', song: entry.song });
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>

                        <div className="carousel-card-body">
                          <span className="carousel-kind-tag">{entry.subtitle}</span>
                          <h4 className="carousel-card-title">{entry.title}</h4>
                          {entry.meta && <p className="carousel-card-meta">{entry.meta}</p>}
                          {isCenter && (
                            <div className="carousel-cta">
                              {entry.kind === 'folder' ? '打开文件夹 →' : '▶ 上台演奏'}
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
                aria-label="下一项"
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
                      aria-label={`切换到第 ${idx + 1} 项`}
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
        title={pendingDelete?.kind === 'folder' ? '删除文件夹确认' : '删除 MIDI 确认'}
        description={
          pendingDelete?.kind === 'folder'
            ? `确定要删除文件夹「${pendingDelete.folder.path}」吗？其中的子文件夹与 ${pendingDelete.folder.songCount} 首 MIDI 也会被一并删除，此操作不可撤销。`
            : pendingDelete?.kind === 'song'
              ? `确定要从云端永久删除「${pendingDelete.song.title}」吗？`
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
