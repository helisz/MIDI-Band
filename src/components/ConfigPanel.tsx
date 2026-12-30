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
  AudioPlaybackMode,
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
  SOUNDBANK_STYLES,
} from '../config/defaults';
import { midiToNoteName } from '../engine/midiParser';
import { Language, TRANSLATIONS } from '../i18n/translations';
import { BauhausHeadSvg } from './BauhausCharacterSvg';
import { LanguageMenu } from './LanguageMenu';

interface ConfigPanelProps {
  isOpen: boolean;
  lang: Language;
  onClose: () => void;
  onChangeLang: (lang: Language) => void;
  tracks: TrackConfig[];
  characters: CharacterConfig[];
  selectedCharacterId: string | null;
  accentMode: ThemeAccentMode;
  soundbank: SoundbankStyle;
  hasOriginalAudio: boolean;
  audioPlaybackMode: AudioPlaybackMode;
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
  onChangeAudioPlaybackMode: (mode: AudioPlaybackMode) => void;
  onToggleAutoFitRange: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onChangeMasterVolume: (vol: number) => void;
}

const SYNTH_KEYS: SynthPreset[] = [
  'piano',
  'epiano',
  'brass',
  'woodwind',
  'strings',
  'guitar',
  'bass',
  'harp',
  'vocal',
  'synth',
  'vibraphone',
  'organ',
  'drums',
];

const INSTRUMENT_KEYS: InstrumentType[] = [
  'violin',
  'cello',
  'guitar',
  'bass',
  'vocal',
  'brass',
  'sax',
  'woodwind',
  'keys',
  'epiano',
  'synth',
  'vibraphone',
  'harp',
  'percussion',
  'drums',
];

const EYE_KEYS: EyeStyle[] = ['dot', 'focused', 'half-moon', 'glasses', 'shades'];

const ACCESSORY_KEYS: AccessoryType[] = [
  'none',
  'beret',
  'top-hat',
  'beanie',
  'headphones',
  'visor',
  'bowtie',
  'scarf',
  'crown',
  'flower',
];

export const ConfigPanel: React.FC<ConfigPanelProps> = React.memo(({
  isOpen,
  lang,
  onClose,
  onChangeLang,
  tracks,
  characters,
  selectedCharacterId,
  accentMode,
  soundbank,
  hasOriginalAudio,
  audioPlaybackMode,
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
  onChangeAudioPlaybackMode,
  onToggleAutoFitRange,
  onChangePlaybackRate,
  onToggleLoop,
  onChangeMasterVolume,
}) => {
  const t = TRANSLATIONS[lang];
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
      {/* Drawer top bar (resizable drag handle on mobile; language dropdown left of X close on both desktop & mobile) */}
      <div
        className="mobile-drawer-head"
        onPointerDown={handleSheetDragStart}
        onPointerMove={handleSheetDragMove}
        onPointerUp={handleSheetDragEnd}
        onPointerCancel={handleSheetDragEnd}
        title={t.dragResizeConfigTitle}
      >
        <span className="mobile-drawer-title">{t.configTitle}</span>
        <div className="drawer-head-right">
          <LanguageMenu
            lang={lang}
            onChangeLang={onChangeLang}
            variant="drawer"
            ariaLabel={t.languageSettingLabel}
          />
          <button
            type="button"
            className="mobile-drawer-close"
            onClick={onClose}
            aria-label={t.closeConfigAria}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Bauhaus Tab Strip */}
      <div className="config-tabs">
        <button
          className={`config-tab ${tab === 'band' ? 'active' : ''}`}
          onClick={() => setTab('band')}
        >
          <Users size={14} />
          <span>{t.tabBand}</span>
        </button>
        <button
          className={`config-tab ${tab === 'tracks' ? 'active' : ''}`}
          onClick={() => setTab('tracks')}
        >
          <Sliders size={14} />
          <span>{t.tabTracks(tracks.length)}</span>
        </button>
        <button
          className={`config-tab ${tab === 'theme' ? 'active' : ''}`}
          onClick={() => setTab('theme')}
        >
          <Palette size={14} />
          <span>{t.tabTheater}</span>
        </button>
      </div>

      {/* === TAB 1: CHARACTER CONFIGURATOR === */}
      {tab === 'band' && activeEditChar && (
        <div key="tab-band" className="config-body tab-panel-anim">
          {/* Dynamic Stage Selector Matrix (1..16 performers) */}
          <div className="section-head">
            <span className="section-label">{t.onStageCount(characters.length)}</span>
            <div className="mini-actions">
              <button
                className="icon-chip"
                onClick={onAutoAssign}
                title={t.autoAssignTitle}
              >
                <Wand2 size={12} /> {t.autoAssignBtn}
              </button>
              <button
                className="icon-chip"
                onClick={onRandomizeLooks}
                title={t.randomizeTitle}
              >
                <Shuffle size={12} /> {t.randomizeBtn}
              </button>
              <button
                className="icon-chip"
                onClick={onResetCharacters}
                title={t.resetBandTitle}
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>

          <div className="slot-grid">
            {orderedChars.map((ch) => {
              const slot = stageLayout.slotsByCharId[ch.id];
              const boundTrack = tracks.find((tr) => tr.id === ch.trackId);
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
                    {ch.species === 'cat' ? t.speciesCatShort : t.speciesDogShort} ·{' '}
                    {boundTrack ? boundTrack.name : t.unboundTrack}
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
                {t.instruments[activeEditChar.instrumentType]}
                {!selectedCharacterId && t.notSpotlighted}
              </div>
              <input
                type="text"
                className="bauhaus-input"
                value={activeEditChar.name}
                maxLength={14}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, { name: e.target.value })
                }
                aria-label={t.charNameAria}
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
                    {sp === 'cat' ? t.speciesCatBtn : t.speciesDogBtn}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Coat Palette Swatches */}
          <div className="field-block">
            <label className="field-label">{t.coatPaletteLabel}</label>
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
                    <span className="swatch-text">{t.coats[coatKey]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Eye & Accessory */}
          <div className="field-row-2">
            <div className="field-block">
              <label className="field-label">{t.eyeStyleLabel}</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.eyeStyle}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    eyeStyle: e.target.value as EyeStyle,
                  })
                }
              >
                {EYE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t.eyes[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-block">
              <label className="field-label">{t.accessoryLabel}</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.accessory}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    accessory: e.target.value as AccessoryType,
                  })
                }
              >
                {ACCESSORY_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t.accessories[key]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Instrument & Track Binding */}
          <div className="field-row-2">
            <div className="field-block">
              <label className="field-label">{t.instrumentLabel}</label>
              <select
                className="bauhaus-select"
                value={activeEditChar.instrumentType}
                onChange={(e) =>
                  onUpdateCharacter(activeEditChar.id, {
                    instrumentType: e.target.value as InstrumentType,
                  })
                }
              >
                {INSTRUMENT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t.instruments[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-block">
              <label className="field-label">{t.bindTrackLabel}</label>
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
                <option value="">{t.unboundOption}</option>
                {tracks.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.isDrum ? t.drumPrefix : ''}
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
                <label className="field-label">{t.pitchSplitLabel}</label>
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
                    {t.clearRangeBtn}
                  </button>
                )}
              </div>
              <div className="pitch-split-row">
                <div className="pitch-box">
                  <span>{t.minMidiLabel}</span>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    placeholder={t.unlimitedPlaceholder}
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
                  <span>{t.maxMidiLabel}</span>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    placeholder={t.unlimitedPlaceholder}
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

      {/* === TAB 2: TRACK MIXER & GLOBAL SOUNDBANK === */}
      {tab === 'tracks' && (
        <div key="tab-tracks" className="config-body track-list tab-panel-anim">
          {/* Original Audio vs MIDI Synth Selector (visible when paired MP3 exists) */}
          {hasOriginalAudio && (
            <div className="field-block audio-source-block">
              <div className="field-label-row">
                <label className="field-label">{t.audioModeLabel}</label>
                <span className="soundbank-hint">
                  {audioPlaybackMode === 'original'
                    ? t.audioModeOriginalShort
                    : t.audioModeMidiShort}
                </span>
              </div>
              <div className="segmented-pair">
                <button
                  type="button"
                  className={`seg-btn ${audioPlaybackMode === 'original' ? 'active' : ''}`}
                  onClick={() => onChangeAudioPlaybackMode('original')}
                >
                  {t.audioModeOriginal}
                </button>
                <button
                  type="button"
                  className={`seg-btn ${audioPlaybackMode === 'midi' ? 'active' : ''}`}
                  onClick={() => onChangeAudioPlaybackMode('midi')}
                >
                  {t.audioModeMidi}
                </button>
              </div>
              <div className="audio-source-note">
                {audioPlaybackMode === 'original'
                  ? t.audioModeOriginalHint
                  : t.audioModeMidiHint}
              </div>
            </div>
          )}

          {/* Global Soundbank Card Selector */}
          <div className="field-block">
            <div className="field-label-row">
              <label className="field-label">{t.globalSoundbankLabel}</label>
              <span className="soundbank-hint">
                {soundbank === 'auto-band' ? t.soundbankHintAuto : t.soundbankHintOverride}
              </span>
            </div>
            <div className="soundbank-grid">
              {(Object.keys(SOUNDBANK_STYLES) as SoundbankStyle[]).map((key) => {
                const sb = t.soundbanks[key];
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

          {tracks.length === 0 && (
            <div className="empty-hint">{t.loadMidiFirstHint}</div>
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
                          ? t.drumChannelSub
                          : `CH ${tr.channel + 1} · ${midiToNoteName(tr.minMidi)}–${midiToNoteName(tr.maxMidi)}`}{' '}
                        · {tr.noteCount} {t.notesWord}
                      </div>
                    </div>
                  </div>
                  <div className="track-ms-btns">
                    <button
                      className={`ms-btn mute ${tr.muted ? 'active' : ''}`}
                      onClick={() => onUpdateTrack(tr.id, { muted: !tr.muted })}
                      title={t.muteTitle}
                    >
                      M
                    </button>
                    <button
                      className={`ms-btn solo ${tr.solo ? 'active' : ''}`}
                      onClick={() => onUpdateTrack(tr.id, { solo: !tr.solo })}
                      title={t.soloTitle}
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
                    aria-label={tr.name}
                  >
                    {SYNTH_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {t.synths[key]}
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
        <div key="tab-theme" className="config-body tab-panel-anim">
          <div className="field-block">
            <label className="field-label">{t.accentThemeLabel}</label>
            <div className="theme-grid">
              {(Object.keys(ACCENT_THEMES) as ThemeAccentMode[]).map((mode) => {
                const th = ACCENT_THEMES[mode];
                return (
                  <button
                    key={mode}
                    className={`theme-card ${accentMode === mode ? 'active' : ''}`}
                    onClick={() => onChangeAccentMode(mode)}
                  >
                    <span className="theme-dots">
                      <span style={{ background: th.primary }} />
                      <span style={{ background: th.secondary }} />
                      <span style={{ background: th.tertiary }} />
                    </span>
                    <span>{t.themes[mode]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-block">
            <label className="field-label">{t.rollRangeLabel}</label>
            <div className="segmented-pair">
              <button
                className={`seg-btn ${!autoFitRange ? 'active' : ''}`}
                onClick={() => autoFitRange && onToggleAutoFitRange()}
              >
                {t.rollRangeClassic}
              </button>
              <button
                className={`seg-btn ${autoFitRange ? 'active' : ''}`}
                onClick={() => !autoFitRange && onToggleAutoFitRange()}
              >
                {t.rollRangeAuto}
              </button>
            </div>
          </div>

          <div className="field-block">
            <label className="field-label">{t.playbackSpeedLabel(playbackRate.toFixed(2))}</label>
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
                {t.masterVolumeLabel(Math.round(masterVolume * 100))}
              </label>
              <label className="toggle-inline">
                <input type="checkbox" checked={loop} onChange={onToggleLoop} />
                <span>{t.loopLabel}</span>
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
            <strong>{t.aboutBoxTitle}</strong>
            <p>{t.aboutBoxDesc}</p>
          </div>
        </div>
      )}
    </aside>
  );
});

ConfigPanel.displayName = 'ConfigPanel';
