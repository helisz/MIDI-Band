import React, { useMemo, useState } from 'react';
import {
  Sliders,
  Users,
  Palette,
  Volume2,
  VolumeX,
  Shuffle,
  RotateCcw,
  Wand2,
  X,
} from 'lucide-react';
import {
  AccessoryType,
  CharacterConfig,
  CoatPalette,
  EyeStyle,
  InstrumentType,
  SoundbankStyle,
  Species,
  SynthPreset,
  ThemeAccentMode,
  TrackConfig,
} from '../types/music';
import {
  ACCENT_THEMES,
  COAT_STYLES,
  computeStageLayout,
  INSTRUMENT_ROLE_TITLES,
  SOUNDBANK_STYLES,
} from '../config/defaults';
import { midiToNoteName } from '../engine/midiParser';
import { BauhausHeadSvg } from './BauhausCharacterSvg';

interface ConfigPanelProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: TrackConfig[];
  characters: CharacterConfig[];
  selectedCharacterId: string | null;
  accentMode: ThemeAccentMode;
  soundbank: SoundbankStyle;
  autoFitRange: boolean;
  playbackRate: number;
  loop: boolean;
  masterVolume: number;
  onSelectCharacter: (id: string | null) => void;
  onUpdateTrack: (trackId: string, patch: Partial<TrackConfig>) => void;
  onUpdateCharacter: (charId: string, patch: Partial<CharacterConfig>) => void;
  onAutoAssign: () => void;
  onRandomizeLooks: () => void;
  onResetCharacters: () => void;
  onChangeAccentMode: (mode: ThemeAccentMode) => void;
  onChangeSoundbank: (style: SoundbankStyle) => void;
  onToggleAutoFitRange: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onChangeMasterVolume: (vol: number) => void;
}

const SYNTH_OPTIONS: Array<{ value: SynthPreset; label: string }> = [
  { value: 'piano', label: 'Acoustic Piano' },
  { value: 'epiano', label: 'Electric Piano' },
  { value: 'brass', label: 'Brass / Sax' },
  { value: 'woodwind', label: 'Woodwind / Flute' },
  { value: 'strings', label: 'Bowed Strings' },
  { value: 'guitar', label: 'Guitar' },
  { value: 'bass', label: 'Bass' },
  { value: 'harp', label: 'Concert Harp' },
  { value: 'vocal', label: 'Vocal / Choir' },
  { value: 'synth', label: 'Synth Lead / Pad' },
  { value: 'vibraphone', label: 'Vibraphone / Perc' },
  { value: 'organ', label: 'Organ' },
  { value: 'drums', label: 'Drum Kit' },
];

const INSTRUMENT_OPTIONS: Array<{ value: InstrumentType; label: string }> = [
  { value: 'violin', label: '小提琴 Violin' },
  { value: 'cello', label: '大提琴 Cello' },
  { value: 'guitar', label: '吉他 Guitar' },
  { value: 'bass', label: '贝斯 Bass' },
  { value: 'vocal', label: '主唱 / 人声 Vocal' },
  { value: 'brass', label: '铜管 Brass' },
  { value: 'sax', label: '萨克斯 Sax' },
  { value: 'woodwind', label: '长笛 / 木管 Woodwind' },
  { value: 'keys', label: '键盘 / 钢琴 Keys' },
  { value: 'epiano', label: '电钢琴 E-Piano' },
  { value: 'synth', label: '潮流合成垫 Synth' },
  { value: 'vibraphone', label: '颤音琴 Vibes' },
  { value: 'harp', label: '竖琴 Harp' },
  { value: 'percussion', label: '打击乐 / 铃鼓 Perc' },
  { value: 'drums', label: '架子鼓 Drums' },
];

const EYE_OPTIONS: Array<{ value: EyeStyle; label: string }> = [
  { value: 'dot', label: '圆点' },
  { value: 'focused', label: '专注眉' },
  { value: 'half-moon', label: '慵懒半眼' },
  { value: 'glasses', label: '包豪斯圆镜' },
  { value: 'shades', label: '墨镜' },
];

const ACCESSORY_OPTIONS: Array<{ value: AccessoryType; label: string }> = [
  { value: 'none', label: '无配饰' },
  { value: 'beret', label: '贝雷帽' },
  { value: 'top-hat', label: '爵士礼帽' },
  { value: 'beanie', label: '针织冷帽' },
  { value: 'headphones', label: '监听耳机' },
  { value: 'visor', label: '圆顶鸭舌帽' },
  { value: 'bowtie', label: '蝴蝶领结' },
  { value: 'scarf', label: '流苏围巾' },
  { value: 'crown', label: '迷你爵士皇冠' },
  { value: 'flower', label: '包豪斯小花' },
];

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  isOpen,
  onClose,
  tracks,
  characters,
  selectedCharacterId,
  accentMode,
  soundbank,
  autoFitRange,
  playbackRate,
  loop,
  masterVolume,
  onSelectCharacter,
  onUpdateTrack,
  onUpdateCharacter,
  onAutoAssign,
  onRandomizeLooks,
  onResetCharacters,
  onChangeAccentMode,
  onChangeSoundbank,
  onToggleAutoFitRange,
  onChangePlaybackRate,
  onToggleLoop,
  onChangeMasterVolume,
}) => {
  const [tab, setTab] = useState<'tracks' | 'band' | 'theme'>('band');
  const [sheetHeightVh, setSheetHeightVh] = useState<number>(66.67);
  const sheetDragRef = React.useRef<{ startY: number; startVh: number } | null>(null);

  const handleSheetDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth > 980) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sheetDragRef.current = { startY: e.clientY, startVh: sheetHeightVh };
  };

  const handleSheetDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sheetDragRef.current) return;
    const dy = sheetDragRef.current.startY - e.clientY;
    const deltaVh = (dy / Math.max(320, window.innerHeight)) * 100;
    const nextVh = Math.max(34, Math.min(92, sheetDragRef.current.startVh + deltaVh));
    setSheetHeightVh(Number(nextVh.toFixed(1)));
  };

  const handleSheetDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sheetDragRef.current) return;
    sheetDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const stageLayout = useMemo(() => computeStageLayout(characters), [characters]);
  const orderedChars = useMemo(() => {
    const byId = new Map(characters.map((c) => [c.id, c]));
    return stageLayout.orderedCharIds
      .map((id) => byId.get(id))
      .filter((c): c is CharacterConfig => Boolean(c));
  }, [characters, stageLayout.orderedCharIds]);

  const selectedChar = selectedCharacterId
    ? characters.find((c) => c.id === selectedCharacterId) || null
    : null;
  const activeEditChar = selectedChar || orderedChars[0];
  const selectedSlot = activeEditChar
    ? stageLayout.slotsByCharId[activeEditChar.id]
    : undefined;
  const themeColor = ACCENT_THEMES[accentMode].primary;

  return (
    <aside
      className={`config-drawer ${isOpen ? 'open' : 'closed'}`}
      style={{ '--sheet-height': `${sheetHeightVh}dvh` } as React.CSSProperties}
    >
      {/* Mobile compact bottom-sheet drag header (height resizable!) */}
      <div
        className="mobile-drawer-head"
        onPointerDown={handleSheetDragStart}
        onPointerMove={handleSheetDragMove}
        onPointerUp={handleSheetDragEnd}
        onPointerCancel={handleSheetDragEnd}
        title="上下拖动调整配置窗口高度"
      >
        <span className="mobile-drawer-title">配置</span>
        <button
          type="button"
          className="mobile-drawer-close"
          onClick={onClose}
          aria-label="关闭配置菜单"
        >
          <X size={14} />
        </button>
      </div>

      {/* Bauhaus Tab Strip */}
      <div className="config-tabs">
        <button
          className={`config-tab ${tab === 'band' ? 'active' : ''}`}
          onClick={() => setTab('band')}
        >
          <Users size={14} />
          <span>角色工坊</span>
        </button>
        <button
          className={`config-tab ${tab === 'tracks' ? 'active' : ''}`}
          onClick={() => setTab('tracks')}
        >
          <Sliders size={14} />
          <span>音轨 ({tracks.length})</span>
        </button>
        <button
          className={`config-tab ${tab === 'theme' ? 'active' : ''}`}
          onClick={() => setTab('theme')}
        >
          <Palette size={14} />
          <span>剧场</span>
        </button>
      </div>

      {/* === TAB 1: CHARACTER CONFIGURATOR === */}
      {tab === 'band' && activeEditChar && (
        <div className="config-body">
          {/* Dynamic Stage Selector Matrix (1..16 performers) */}
          <div className="section-head">
            <span className="section-label">
              当前上场 {characters.length} 位乐手（上限 16）
            </span>
            <div className="mini-actions">
              <button
                className="icon-chip"
                onClick={onAutoAssign}
                title="按当前乐曲重新智能分配音轨"
              >
                <Wand2 size={12} /> 自动配轨
              </button>
              <button
                className="icon-chip"
                onClick={onRandomizeLooks}
                title="随机生成猫狗造型"
              >
                <Shuffle size={12} /> 换装
              </button>
              <button
                className="icon-chip"
                onClick={onResetCharacters}
                title="重置默认乐队"
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>

          <div className="slot-grid">
            {orderedChars.map((ch) => {
              const slot = stageLayout.slotsByCharId[ch.id];
              const boundTrack = tracks.find((t) => t.id === ch.trackId);
              const isSpotlighted = ch.id === selectedCharacterId;
              return (
                <button
                  key={ch.id}
                  className={`slot-pill ${isSpotlighted ? 'selected' : ''}`}
                  onClick={() => onSelectCharacter(isSpotlighted ? null : ch.id)}
                >
                  <span className="slot-code">{slot?.label ?? `#${ch.slotIndex + 1}`}</span>
                  <span className="slot-name">{ch.name}</span>
                  <span className="slot-meta">
                    {ch.species === 'cat' ? '猫' : '狗'} · {boundTrack ? boundTrack.name : '未绑'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Portrait Preview + Basic Identity */}
          <div className="char-preview-card">
            <svg viewBox="-46 -56 92 92" className="char-preview-svg">
              <rect x="-46" y="-56" width="92" height="92" fill="#F2ECE0" />
              <circle cx="0" cy="-4" r="34" fill="#E6DEC9" />
              <BauhausHeadSvg
                species={activeEditChar.species}
                coat={activeEditChar.coat}
                eyeStyle={activeEditChar.eyeStyle}
                accessory={activeEditChar.accessory}
                accentColor={themeColor}
              />
            </svg>
            <div className="char-preview-info">
              <div className="char-slot-tag">
                {selectedSlot?.label ?? `#${activeEditChar.slotIndex + 1}`} ·{' '}
                {selectedSlot?.roleTitle ?? INSTRUMENT_ROLE_TITLES[activeEditChar.instrumentType]}
                {!selectedCharacterId && ' (未聚光)'}
              </div>
              <input
                type="text"
                className="bauhaus-input"
                value={activeEditChar.name}
                maxLength={14}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, { name: e.target.value })
                }
                aria-label="角色名称"
              />
              <div className="segmented-pair">
                {(['cat', 'dog'] as Species[]).map((sp) => (
                  <button
                    key={sp}
                    className={`seg-btn ${activeEditChar.species === sp ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateCharacter(activeEditChar.id, { species: sp })
                    }
                  >
                    {sp === 'cat' ? '猫猫 Cat' : '狗狗 Dog'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Coat Palette Swatches */}
          <div className="field-block">
            <label className="field-label">毛色几何配色</label>
            <div className="swatch-grid">
              {(Object.keys(COAT_STYLES) as CoatPalette[]).map((coatKey) => {
                const style = COAT_STYLES[coatKey];
                return (
                  <button
                    key={coatKey}
                    className={`swatch-btn ${activeEditChar.coat === coatKey ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateCharacter(activeEditChar.id, { coat: coatKey })
                    }
                  >
                    <span className="swatch-duo">
                      <span style={{ background: style.body }} />
                      <span style={{ background: style.secondary }} />
                    </span>
                    <span className="swatch-text">{style.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Eye & Accessory */}
          <div className="field-row-2">
            <div className="field-block">
              <label className="field-label">眼型</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.eyeStyle}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    eyeStyle: e.target.value as EyeStyle,
                  })
                }
              >
                {EYE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-block">
              <label className="field-label">配饰</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.accessory}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    accessory: e.target.value as AccessoryType,
                  })
                }
              >
                {ACCESSORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Instrument & Track Binding */}
          <div className="field-row-2">
            <div className="field-block">
              <label className="field-label">演奏乐器模板</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.instrumentType}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    instrumentType: e.target.value as InstrumentType,
                  })
                }
              >
                {INSTRUMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-block">
              <label className="field-label">绑定 MIDI 音轨</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.trackId || ''}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    trackId: e.target.value || null,
                    pitchMin: null,
                    pitchMax: null,
                  })
                }
              >
                <option value="">（未绑定）</option>
                {tracks.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.isDrum ? '[鼓] ' : ''}
                    {tr.name} ({tr.noteCount})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Pitch Split Range */}
          {activeEditChar.instrumentType !== 'drums' && activeEditChar.trackId && (
            <div className="field-block">
              <div className="field-label-row">
                <label className="field-label">音域拆分过滤 (可选)</label>
                {(activeEditChar.pitchMin !== null || activeEditChar.pitchMax !== null) && (
                  <button
                    className="link-reset"
                    onClick={() =>
                      onUpdateCharacter(activeEditChar.id, {
                        pitchMin: null,
                        pitchMax: null,
                      })
                    }
                  >
                    清除范围
                  </button>
                )}
              </div>
              <div className="pitch-split-row">
                <div className="pitch-box">
                  <span>最低 MIDI</span>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    placeholder="不限"
                    className="bauhaus-input mono"
                    value={activeEditChar.pitchMin ?? ''}
                    onChange={(e) =>
                      onUpdateCharacter(activeEditChar.id, {
                        pitchMin: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                  />
                  <small>
                    {activeEditChar.pitchMin !== null
                      ? midiToNoteName(activeEditChar.pitchMin)
                      : 'ALL'}
                  </small>
                </div>
                <div className="pitch-box">
                  <span>最高 MIDI</span>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    placeholder="不限"
                    className="bauhaus-input mono"
                    value={activeEditChar.pitchMax ?? ''}
                    onChange={(e) =>
                      onUpdateCharacter(activeEditChar.id, {
                        pitchMax: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                  />
                  <small>
                    {activeEditChar.pitchMax !== null
                      ? midiToNoteName(activeEditChar.pitchMax)
                      : 'ALL'}
                  </small>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: TRACK MIXER & SYNTH CONFIGURATOR === */}
      {tab === 'tracks' && (
        <div className="config-body track-list">
          {/* Global Soundbank Quick Banner */}
          <div className="soundbank-banner">
            <div className="field-label-row">
              <label className="field-label">整体 MIDI 音色风格</label>
              <span className="soundbank-hint">
                {soundbank === 'auto-band' ? '单轨可独立微调' : '全局覆盖所有音轨'}
              </span>
            </div>
            <select
              className="bauhaus-select"
              value={soundbank}
              onChange={(e) => onChangeSoundbank(e.target.value as SoundbankStyle)}
            >
              {(Object.keys(SOUNDBANK_STYLES) as SoundbankStyle[]).map((key) => (
                <option key={key} value={key}>
                  {SOUNDBANK_STYLES[key].label}
                </option>
              ))}
            </select>
            <div className="soundbank-desc">{SOUNDBANK_STYLES[soundbank].description}</div>
          </div>

          {tracks.length === 0 && (
            <div className="empty-hint">请先加载一首 MIDI 乐曲</div>
          )}
          {tracks.map((tr) => {
            const boundChars = characters.filter((c) => c.trackId === tr.id);
            return (
              <div
                key={tr.id}
                className={`track-card ${tr.muted ? 'is-muted' : ''} ${tr.solo ? 'is-solo' : ''}`}
              >
                <div className="track-card-top">
                  <div className="track-title-wrap">
                    <span
                      className="track-swatch"
                      style={{ backgroundColor: tr.color }}
                    />
                    <div>
                      <div className="track-name">{tr.name}</div>
                      <div className="track-sub">
                        {tr.isDrum
                          ? 'CH 10 · 打击乐鼓组'
                          : `CH ${tr.channel + 1} · ${midiToNoteName(tr.minMidi)}–${midiToNoteName(tr.maxMidi)}`}{' '}
                        · {tr.noteCount} notes
                      </div>
                    </div>
                  </div>
                  <div className="track-ms-btns">
                    <button
                      className={`ms-btn mute ${tr.muted ? 'active' : ''}`}
                      onClick={() => onUpdateTrack(tr.id, { muted: !tr.muted })}
                      title="静音 Mute"
                    >
                      M
                    </button>
                    <button
                      className={`ms-btn solo ${tr.solo ? 'active' : ''}`}
                      onClick={() => onUpdateTrack(tr.id, { solo: !tr.solo })}
                      title="独奏 Solo"
                    >
                      S
                    </button>
                  </div>
                </div>

                <div className="track-controls-row">
                  <select
                    className="bauhaus-select compact"
                    value={tr.synthPreset}
                    onChange={(e) =>
                      onUpdateTrack(tr.id, {
                        synthPreset: e.target.value as SynthPreset,
                      })
                    }
                    aria-label={`${tr.name} 合成器音色`}
                  >
                    {SYNTH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div className="slider-inline">
                    {tr.muted || tr.volume === 0 ? (
                      <VolumeX size={13} />
                    ) : (
                      <Volume2 size={13} />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.02}
                      value={tr.volume}
                      onChange={(e) =>
                        onUpdateTrack(tr.id, { volume: parseFloat(e.target.value) })
                      }
                    />
                  </div>
                </div>

                {boundChars.length > 0 && (
                  <div className="track-bound-badges">
                    {boundChars.map((bc) => (
                      <button
                        key={bc.id}
                        className="bound-chip"
                        onClick={() => {
                          onSelectCharacter(bc.id);
                          setTab('band');
                        }}
                      >
                        {stageLayout.slotsByCharId[bc.id]?.label ?? `#${bc.slotIndex + 1}`} {bc.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* === TAB 3: BAUHAUS THEATER & PLAYBACK SETTINGS === */}
      {tab === 'theme' && (
        <div className="config-body">
          <div className="field-block">
            <label className="field-label">整体 MIDI 音色库 (Global Soundbank)</label>
            <div className="soundbank-grid">
              {(Object.keys(SOUNDBANK_STYLES) as SoundbankStyle[]).map((key) => {
                const sb = SOUNDBANK_STYLES[key];
                return (
                  <button
                    key={key}
                    className={`soundbank-card ${soundbank === key ? 'active' : ''}`}
                    onClick={() => onChangeSoundbank(key)}
                  >
                    <span className="soundbank-card-title">{sb.shortLabel}</span>
                    <span className="soundbank-card-sub">{sb.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-block">
            <label className="field-label">高亮主题色 (Stage & Roll)</label>
            <div className="theme-grid">
              {(Object.keys(ACCENT_THEMES) as ThemeAccentMode[]).map((mode) => {
                const t = ACCENT_THEMES[mode];
                return (
                  <button
                    key={mode}
                    className={`theme-card ${accentMode === mode ? 'active' : ''}`}
                    onClick={() => onChangeAccentMode(mode)}
                  >
                    <span className="theme-dots">
                      <span style={{ background: t.primary }} />
                      <span style={{ background: t.secondary }} />
                      <span style={{ background: t.tertiary }} />
                    </span>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-block">
            <label className="field-label">卷帘音域视图 (Piano Roll)</label>
            <div className="segmented-pair">
              <button
                className={`seg-btn ${!autoFitRange ? 'active' : ''}`}
                onClick={() => autoFitRange && onToggleAutoFitRange()}
              >
                经典 C1–C5
              </button>
              <button
                className={`seg-btn ${autoFitRange ? 'active' : ''}`}
                onClick={() => !autoFitRange && onToggleAutoFitRange()}
              >
                自动贴合乐曲
              </button>
            </div>
          </div>

          <div className="field-block">
            <label className="field-label">播放速度 ({playbackRate.toFixed(2)}x)</label>
            <div className="segmented-pair">
              {[0.75, 1.0, 1.25, 1.5].map((r) => (
                <button
                  key={r}
                  className={`seg-btn ${Math.abs(playbackRate - r) < 0.01 ? 'active' : ''}`}
                  onClick={() => onChangePlaybackRate(r)}
                >
                  {r}x
                </button>
              ))}
            </div>
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <label className="field-label">
                主音量 ({Math.round(masterVolume * 100)}%)
              </label>
              <label className="toggle-inline">
                <input type="checkbox" checked={loop} onChange={onToggleLoop} />
                <span>循环播放</span>
              </label>
            </div>
            <input
              type="range"
              className="full-slider"
              min={0}
              max={1.1}
              step={0.02}
              value={masterVolume}
              onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
            />
          </div>

          <div className="bauhaus-note-box">
            <strong>包豪斯几何猫狗乐队</strong>
            <p>
              音画时钟由 Web Audio <code>AudioContext.currentTime</code> 单一主时钟驱动。点击舞台上任意乐手即可实时换装、切换物种（猫/狗）或绑定任意 MIDI 音轨，所有造型偏好自动保存至本地 <code>localStorage</code>。
            </p>
          </div>
        </div>
      )}
    </aside>
  );
};
