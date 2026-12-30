import {
  AccessoryType,
  CoatPalette,
  EyeStyle,
  InstrumentType,
  SoundbankStyle,
  SynthPreset,
  ThemeAccentMode,
} from '../types/music';

export type Language = 'en' | 'zh';

export const STORAGE_KEY_LANG = 'bauhaus-midi-band-lang-v1';

export function loadSavedLanguage(): Language {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LANG);
    if (raw === 'en' || raw === 'zh') return raw;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY_LANG, lang);
  } catch {
    // ignore storage errors
  }
}

export interface TranslationDict {
  docTitle: string;
  // Welcome Screen
  welcomeEyebrow: string;
  welcomeHeadline1: string;
  welcomeHeadline2: string;
  welcomeSub: string;
  welcomeFeature1: string;
  welcomeFeature2: string;
  welcomeFeature3: string;
  welcomeStartBtn: string;
  welcomeLangLabel: string;
  // Topbar
  selectCloudSong: string;
  openLibraryToUpload: string;
  openCloudLibraryTitle: string;
  songsBtn: string;
  importBtn: string;
  importLocalTitle: string;
  configBtn: string;
  collapseBtn: string;
  expandConfigTitle: string;
  collapseConfigTitle: string;
  tracksUnit: (n: number) => string;
  folderSongBadge: (folders: number, songs: number) => string;
  // Stage & Focus
  stageTag: string;
  stageMeta: (total: number, cats: number, dogs: number) => string;
  focusLabel: string;
  focusTooltip: string;
  focusToastOn: string;
  focusToastOff: string;
  curtainTapToPlay: string;
  songsGuideBubble: string;
  splitterAria: string;
  splitterTitle: string;
  // Roll & Transport
  playPauseTitle: string;
  playAria: string;
  pauseAria: string;
  stopTitle: string;
  stopAria: string;
  progressTitle: string;
  zoomWrapTitle: string;
  zoomResetAria: string;
  zoomResetTitle: string;
  zoomSliderAria: string;
  rollCanvasTitle: string;
  rollViewLanes: string;
  rollViewPitch: string;
  rollViewToggleTitle: string;
  lanesEmptyHint: string;
  // Drag-Drop & Status
  dropTitle: string;
  dropSubtitle: string;
  invalidMidiErr: string;
  loadingMidi: (name: string) => string;
  parsingMidi: (name: string) => string;
  loadMidiFail: (msg: string) => string;
  parseMidiFail: (msg: string) => string;
  selectMidiFilesErr: string;
  uploadFailed: string;
  // Menus
  scanningMidi: string;
  midiLibraryHeader: (n: number) => string;
  rescanBtn: string;
  scanningBtn: string;
  refreshCloudBtn: string;
  refreshingBtn: string;
  foldersCarouselBtn: string;
  playHistoryTitle: string;
  noHistoryHint: string;
  noMidiFound: string;
  localTag: string;
  parsingShort: string;
  parseRetry: string;
  pendingParse: string;
  autoCacheHint: string;
  // Library Modal
  cloudLibraryRoot: string;
  localLibraryRoot: string;
  listView: string;
  carouselView: string;
  closeLibrary: string;
  goUp: string;
  newFolder: string;
  uploadShortBtn: string;
  uploadMidiToFolder: string;
  uploadingText: string;
  folderCountBadge: (folders: number, songs: number) => string;
  createFolderPlaceholderIn: (name: string) => string;
  createFolderPlaceholderRoot: string;
  createBtn: string;
  cancelBtn: string;
  enterFolderNameErr: string;
  createFailedErr: string;
  loadingLibraryText: string;
  emptyFolderTitle: (name: string) => string;
  emptyLibraryTitle: string;
  emptyLibraryDesc: string;
  folderKind: string;
  cloudMidiKind: string;
  localMidiKind: string;
  midiCountLabel: (n: number) => string;
  moreActionsAria: string;
  deleteAction: string;
  deleteFolderTitle: string;
  deleteSongTitle: string;
  deleteFolderDesc: (path: string, count: number) => string;
  deleteSongDesc: (title: string) => string;
  openFolderCta: string;
  playOnStageCta: string;
  prevItemAria: string;
  nextItemAria: string;
  // Passcode Dialog
  passcodePlaceholder: string;
  passcodeConfirmDelete: string;
  passcodeDeleting: string;
  passcodeWrong: string;
  passcodeFail: string;
  // Config Panel
  configTitle: string;
  closeConfigAria: string;
  dragResizeConfigTitle: string;
  tabBand: string;
  tabTracks: (n: number) => string;
  tabTheater: string;
  onStageCount: (n: number) => string;
  autoAssignBtn: string;
  autoAssignTitle: string;
  randomizeBtn: string;
  randomizeTitle: string;
  resetBandTitle: string;
  speciesCatShort: string;
  speciesDogShort: string;
  speciesCatBtn: string;
  speciesDogBtn: string;
  unboundTrack: string;
  notSpotlighted: string;
  charNameAria: string;
  coatPaletteLabel: string;
  eyeStyleLabel: string;
  accessoryLabel: string;
  instrumentLabel: string;
  bindTrackLabel: string;
  unboundOption: string;
  drumPrefix: string;
  pitchSplitLabel: string;
  clearRangeBtn: string;
  minMidiLabel: string;
  maxMidiLabel: string;
  unlimitedPlaceholder: string;
  globalSoundbankLabel: string;
  soundbankHintAuto: string;
  soundbankHintOverride: string;
  audioModeLabel: string;
  audioModeOriginal: string;
  audioModeMidi: string;
  audioModeOriginalShort: string;
  audioModeMidiShort: string;
  audioModeOriginalHint: string;
  audioModeMidiHint: string;
  originalAudioBadge: string;
  audioModeToggleTitle: string;
  selectMidiOrAudioFilesErr: string;
  attachedAudioToast: string;
  loadMidiFirstHint: string;
  drumChannelSub: string;
  notesWord: string;
  muteTitle: string;
  soloTitle: string;
  accentThemeLabel: string;
  rollRangeLabel: string;
  rollRangeClassic: string;
  rollRangeAuto: string;
  playbackSpeedLabel: (rate: string) => string;
  masterVolumeLabel: (pct: number) => string;
  loopLabel: string;
  languageSettingLabel: string;
  aboutBoxTitle: string;
  aboutBoxDesc: string;
  // Option Maps
  soundbanks: Record<SoundbankStyle, { label: string; shortLabel: string; description: string }>;
  themes: Record<ThemeAccentMode, string>;
  coats: Record<CoatPalette, string>;
  instruments: Record<InstrumentType, string>;
  synths: Record<SynthPreset, string>;
  eyes: Record<EyeStyle, string>;
  accessories: Record<AccessoryType, string>;
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  en: {
    docTitle: 'BAUHAUS BAND · Geometric Cat & Dog MIDI Ensemble',
    welcomeEyebrow: 'Love from MacMac',
    welcomeHeadline1: 'BAUHAUS',
    welcomeHeadline2: 'BAND',
    welcomeSub:
      'A modernist geometric ensemble of cats and dogs performing your MIDI scores in real time, synced to a live interactive Piano Roll.',
    welcomeFeature1: '1–16 Adaptive Performers',
    welcomeFeature2: 'Smart BPM Camera & Piano Roll',
    welcomeFeature3: 'Cloud MIDI Library',
    welcomeStartBtn: 'Start',
    welcomeLangLabel: 'Language',
    selectCloudSong: 'Select Cloud Track',
    openLibraryToUpload: 'Open Library to Upload',
    openCloudLibraryTitle: 'Open Cloud MIDI Library (Folders / List / Carousel)',
    songsBtn: 'Songs',
    importBtn: 'Import',
    importLocalTitle: 'Import local .mid file',
    configBtn: 'Studio',
    collapseBtn: 'Hide',
    expandConfigTitle: 'Open tracks & character studio',
    collapseConfigTitle: 'Collapse studio panel',
    tracksUnit: (n) => `${n} trk`,
    folderSongBadge: (f, s) => (f > 0 ? `${f} dir · ${s} mid` : `${s} mid`),
    stageTag: 'band',
    stageMeta: (total, cats, dogs) => `${total} on stage · ${cats} cats · ${dogs} dogs`,
    focusLabel: 'Focus',
    focusTooltip: 'Toggle smart camera focus on active performers (up to 2.4×)',
    focusToastOn: 'Smart Focus ON · Smoothly follows active players (up to 2.4×)',
    focusToastOff: 'Smart Focus OFF · Full stage overview',
    curtainTapToPlay: '▶ TAP CURTAIN TO PLAY',
    songsGuideBubble: 'Tap Songs to pick a MIDI track and start the show',
    splitterAria: 'Drag vertically to resize Stage and Piano Roll',
    splitterTitle: 'Drag up or down to resize Stage & Roll',
    playPauseTitle: 'Play / Pause (Space)',
    playAria: 'Play',
    pauseAria: 'Pause',
    stopTitle: 'Stop & return to start',
    stopAria: 'Stop',
    progressTitle: 'Click to seek',
    zoomWrapTitle: 'Horizontal timeline zoom (click icon to reset 1.0×)',
    zoomResetAria: 'Reset timeline zoom',
    zoomResetTitle: 'Click to reset 1.0×',
    zoomSliderAria: 'Piano roll horizontal zoom',
    rollCanvasTitle: 'Drag left/right to scrub, up/down to scroll lanes or pitch',
    rollViewLanes: 'Lanes',
    rollViewPitch: 'Roll',
    rollViewToggleTitle: 'Switch between Performer Lanes view and Piano Roll pitch view',
    lanesEmptyHint: 'Load a MIDI or MP3 track to view performer lanes',
    dropTitle: 'Drop MIDI File to Perform',
    dropSubtitle: 'Automatically maps tracks & drums to the Bauhaus cat & dog ensemble',
    invalidMidiErr: 'Please upload a .mid or .midi file',
    loadingMidi: (name) => `Loading ${name}...`,
    parsingMidi: (name) => `Parsing ${name}...`,
    loadMidiFail: (msg) => `Failed to load MIDI: ${msg}`,
    parseMidiFail: (msg) => `Failed to parse MIDI: ${msg}`,
    selectMidiFilesErr: 'Please select .mid or .midi files',
    uploadFailed: 'Upload failed',
    scanningMidi: 'Scanning MIDI folder...',
    midiLibraryHeader: (n) => `MIDI Library · ${n} tracks`,
    rescanBtn: 'Rescan',
    scanningBtn: 'Scanning',
    refreshCloudBtn: 'Refresh Cloud',
    refreshingBtn: 'Refreshing...',
    foldersCarouselBtn: 'Cloud Album',
    playHistoryTitle: 'Recent History',
    noHistoryHint: 'No play history yet',
    noMidiFound: 'No .mid files found',
    localTag: 'Local',
    parsingShort: 'Parsing MIDI...',
    parseRetry: 'Parse failed — tap to retry',
    pendingParse: 'Pending',
    autoCacheHint: 'Parsed tracks cached automatically',
    cloudLibraryRoot: 'Cloud Album',
    localLibraryRoot: 'Local Library',
    listView: 'List',
    carouselView: 'Carousel',
    closeLibrary: 'Close library',
    goUp: 'Back',
    newFolder: 'New Folder',
    uploadShortBtn: 'Upload',
    uploadMidiToFolder: 'Upload .mid files to this folder',
    uploadingText: 'Uploading...',
    folderCountBadge: (f, s) =>
      f > 0 ? `${f} folders · ${s} MIDI` : `${s} MIDI`,
    createFolderPlaceholderIn: (name) => `New subfolder inside "${name}"`,
    createFolderPlaceholderRoot: 'Folder name (e.g. Classic, Jazz)',
    createBtn: 'Create',
    cancelBtn: 'Cancel',
    enterFolderNameErr: 'Please enter a folder name',
    createFailedErr: 'Create failed',
    loadingLibraryText: 'Loading cloud library...',
    emptyFolderTitle: (name) => `"${name}" is empty`,
    emptyLibraryTitle: 'Library is empty',
    emptyLibraryDesc: 'Upload .mid files above or create folders to organize your repertoire.',
    folderKind: 'Folder',
    cloudMidiKind: 'Cloud MIDI',
    localMidiKind: 'Local MIDI',
    midiCountLabel: (n) => `${n} MIDI`,
    moreActionsAria: 'More actions',
    deleteAction: 'Delete',
    deleteFolderTitle: 'Delete Folder',
    deleteSongTitle: 'Delete MIDI',
    deleteFolderDesc: (path, count) =>
      `Delete folder "${path}" along with all subfolders and ${count} MIDI file(s)? This cannot be undone.`,
    deleteSongDesc: (title) =>
      `Permanently delete "${title}" from the cloud library?`,
    openFolderCta: 'Open Folder →',
    playOnStageCta: '▶ Perform',
    prevItemAria: 'Previous item',
    nextItemAria: 'Next item',
    passcodePlaceholder: 'Enter 4-digit passcode',
    passcodeConfirmDelete: 'Confirm Delete',
    passcodeDeleting: 'Deleting...',
    passcodeWrong: 'Incorrect passcode. Please enter the 4-digit code.',
    passcodeFail: 'Operation failed. Please try again.',
    configTitle: 'Studio',
    closeConfigAria: 'Close studio panel',
    dragResizeConfigTitle: 'Drag vertically to resize panel height',
    tabBand: 'Cast',
    tabTracks: (n) => `Tracks (${n})`,
    tabTheater: 'Theater',
    onStageCount: (n) => `${n} performers on stage (max 16)`,
    autoAssignBtn: 'Auto-Map',
    autoAssignTitle: 'Smartly map tracks to performers',
    randomizeBtn: 'Shuffle',
    randomizeTitle: 'Randomize outfits & looks',
    resetBandTitle: 'Reset default band',
    speciesCatShort: 'Cat',
    speciesDogShort: 'Dog',
    speciesCatBtn: 'Cat',
    speciesDogBtn: 'Dog',
    unboundTrack: 'Unbound',
    notSpotlighted: ' (unfocused)',
    charNameAria: 'Performer name',
    coatPaletteLabel: 'Geometric Coat Palette',
    eyeStyleLabel: 'Eyes',
    accessoryLabel: 'Accessory',
    instrumentLabel: 'Instrument Template',
    bindTrackLabel: 'Bound MIDI Track',
    unboundOption: '(Unbound)',
    drumPrefix: '[Drums] ',
    pitchSplitLabel: 'Pitch Split Filter (Optional)',
    clearRangeBtn: 'Clear',
    minMidiLabel: 'Min MIDI',
    maxMidiLabel: 'Max MIDI',
    unlimitedPlaceholder: 'Any',
    globalSoundbankLabel: 'Global MIDI Soundbank',
    soundbankHintAuto: 'Per-track synth active',
    soundbankHintOverride: 'Overrides all tracks',
    audioModeLabel: 'Audio Source',
    audioModeOriginal: 'Original MP3',
    audioModeMidi: 'MIDI Synth',
    audioModeOriginalShort: 'MP3',
    audioModeMidiShort: 'MIDI',
    audioModeOriginalHint: 'Playing original audio synced to MIDI band animation',
    audioModeMidiHint: 'Playing synthesized MIDI soundbank',
    originalAudioBadge: 'MP3',
    audioModeToggleTitle: 'Switch between Original MP3 audio and MIDI Synth',
    selectMidiOrAudioFilesErr:
      'Please select .mid files (optionally paired with matching .mp3/.wav/.m4a audio).',
    attachedAudioToast: 'Original audio paired to matching MIDI track',
    loadMidiFirstHint: 'Load a MIDI score first',
    drumChannelSub: 'CH 10 · Percussion Kit',
    notesWord: 'notes',
    muteTitle: 'Mute',
    soloTitle: 'Solo',
    accentThemeLabel: 'Stage & Roll Accent Theme',
    rollRangeLabel: 'Piano Roll Pitch Range',
    rollRangeClassic: 'Classic C1–C5',
    rollRangeAuto: 'Auto-Fit Score',
    playbackSpeedLabel: (r) => `Playback Tempo (${r}×)`,
    masterVolumeLabel: (p) => `Master Volume (${p}%)`,
    loopLabel: 'Loop',
    languageSettingLabel: 'Interface Language',
    aboutBoxTitle: 'BAUHAUS BAND',
    aboutBoxDesc:
      'Audio and stage animations share a single Web Audio master clock. Tap any performer on stage to customize their species, coat, outfit, or MIDI track binding.',
    soundbanks: {
      'auto-band': {
        label: 'Auto Band',
        shortLabel: 'Auto Band',
        description: 'Matches each track to brass, piano, strings, bass, vibes & jazz drums',
      },
      'lofi-jazz': {
        label: 'Lo-Fi Jazz',
        shortLabel: 'Lo-Fi Jazz',
        description: 'Warm low-pass filtering, silky e-piano & brushed vinyl kit',
      },
      chiptune: {
        label: '8-Bit Chiptune',
        shortLabel: '8-Bit Chip',
        description: 'Crisp pulse/triangle waves and retro pixel percussion',
      },
      synthwave: {
        label: 'Synthwave',
        shortLabel: 'Synthwave',
        description: 'Wide analog sawtooth pads and punchy electronic 808 drums',
      },
      'music-box': {
        label: 'Music Box',
        shortLabel: 'Music Box',
        description: 'Crystalline celesta & chime tones with playful light decay',
      },
      chamber: {
        label: 'Chamber Orchestra',
        shortLabel: 'Chamber',
        description: 'Soft-attack bowed strings, pipe organ & warm woodwinds',
      },
    },
    themes: {
      vermilion: 'Bauhaus Vermilion',
      cobalt: 'Klein Cobalt',
      ochre: 'Bauhaus Ochre',
      'bauhaus-tri': 'Primary Triad',
    },
    coats: {
      'bauhaus-ivory': 'Ivory Mono',
      'ink-tuxedo': 'Ink Tuxedo',
      'vermilion-tabby': 'Terracotta Tabby',
      'cobalt-spot': 'Cobalt Spot',
      'ochre-shiba': 'Ochre Gold',
      'arch-slate': 'Slate Gray',
    },
    instruments: {
      violin: 'Violin / Strings',
      cello: 'Cello / Low Strings',
      guitar: 'Guitar',
      bass: 'Bass',
      vocal: 'Vocal / Choir',
      brass: 'Brass / Horn',
      sax: 'Saxophone',
      woodwind: 'Flute / Woodwind',
      keys: 'Piano / Keys',
      epiano: 'Electric Piano',
      synth: 'Synth Pad / DJ',
      vibraphone: 'Vibraphone',
      harp: 'Concert Harp',
      percussion: 'Percussion',
      drums: 'Drum Kit',
    },
    synths: {
      piano: 'Acoustic Piano',
      epiano: 'Electric Piano',
      brass: 'Brass / Sax',
      woodwind: 'Woodwind / Flute',
      strings: 'Bowed Strings',
      guitar: 'Guitar',
      bass: 'Bass',
      harp: 'Concert Harp',
      vocal: 'Vocal / Choir',
      synth: 'Synth Lead / Pad',
      vibraphone: 'Vibraphone / Perc',
      organ: 'Organ',
      drums: 'Drum Kit',
    },
    eyes: {
      dot: 'Round Dots',
      focused: 'Focused Brows',
      'half-moon': 'Chill Crescent',
      glasses: 'Bauhaus Glasses',
      shades: 'Jazz Shades',
    },
    accessories: {
      none: 'None',
      beret: 'Artist Beret',
      'top-hat': 'Jazz Top Hat',
      beanie: 'Knit Beanie',
      headphones: 'Studio Cans',
      visor: 'Street Cap',
      bowtie: 'Silk Bowtie',
      scarf: 'Tassel Scarf',
      crown: 'Mini Crown',
      flower: 'Bauhaus Daisy',
    },
  },
  zh: {
    docTitle: 'BAUHAUS BAND · 包豪斯猫狗 MIDI 乐队',
    welcomeEyebrow: 'Love from MacMac',
    welcomeHeadline1: 'BAUHAUS',
    welcomeHeadline2: 'BAND',
    welcomeSub:
      '现代主义包豪斯猫狗乐队实时演绎你的 MIDI 乐谱，与底部 Piano Roll 卷帘精准同步。',
    welcomeFeature1: '1–16 位自适应乐手',
    welcomeFeature2: '智能聚焦镜头与卷帘',
    welcomeFeature3: '云端多级 MIDI 曲库',
    welcomeStartBtn: '开始',
    welcomeLangLabel: '语言',
    selectCloudSong: '选择云端曲目',
    openLibraryToUpload: '打开曲库上传 MIDI',
    openCloudLibraryTitle: '打开云端曲库（文件夹 / 列表 / 轮播）',
    songsBtn: '曲目',
    importBtn: '导入',
    importLocalTitle: '上传本地 .mid 文件',
    configBtn: '配置',
    collapseBtn: '收起',
    expandConfigTitle: '展开音轨与角色配置',
    collapseConfigTitle: '收起配置面板',
    tracksUnit: (n) => `${n}轨`,
    folderSongBadge: (f, s) => (f > 0 ? `${f}夹·${s}首` : `${s}首`),
    stageTag: 'band',
    stageMeta: (total, cats, dogs) => `${total} 位在场 · ${cats} 猫 · ${dogs} 狗`,
    focusLabel: '聚焦',
    focusTooltip: '开启/关闭演奏角色智能聚焦镜头（最高 2.4×）',
    focusToastOn: '舞台智能聚焦已开启 · 自动平滑放大当前演奏乐手（最高 2.4×）',
    focusToastOff: '舞台智能聚焦已关闭 · 保持舞台全景视角',
    curtainTapToPlay: '▶ 点击幕布开始演奏',
    songsGuideBubble: '点击这里选择一首曲目，开启剧场演出',
    splitterAria: '上下拖动调整舞台与卷帘高度比例',
    splitterTitle: '上下拖动调整舞台与卷帘高度',
    playPauseTitle: '播放 / 暂停 (Space)',
    playAria: '播放',
    pauseAria: '暂停',
    stopTitle: '停止并回到开头',
    stopAria: '停止',
    progressTitle: '点击跳转进度',
    zoomWrapTitle: '水平缩放时间轴（点击放大镜重置 1.0×）',
    zoomResetAria: '重置时间轴缩放',
    zoomResetTitle: '点击重置 1.0×',
    zoomSliderAria: '卷帘水平缩放比例',
    rollCanvasTitle: '左右拖动定位进度，上下滑动浏览角色泳道或音高卷帘',
    rollViewLanes: '角色轨',
    rollViewPitch: '卷帘',
    rollViewToggleTitle: '切换「角色泳道视图」与「音高钢琴卷帘」',
    lanesEmptyHint: '请先加载一首曲目查看角色演奏轨',
    dropTitle: '松开即可导入 MIDI 乐谱',
    dropSubtitle: '自动解析多音轨、鼓组并驱动包豪斯猫狗乐队',
    invalidMidiErr: '请上传 .mid 或 .midi 格式的乐谱文件',
    loadingMidi: (name) => `正在加载 ${name}...`,
    parsingMidi: (name) => `正在解析 ${name}...`,
    loadMidiFail: (msg) => `无法加载 MIDI 文件：${msg}`,
    parseMidiFail: (msg) => `MIDI 解析失败：${msg}`,
    selectMidiFilesErr: '请选择 .mid 或 .midi 格式文件',
    uploadFailed: '上传失败',
    scanningMidi: '正在扫描 MIDI 目录...',
    midiLibraryHeader: (n) => `MIDI 曲库 · ${n} 首`,
    rescanBtn: '扫描目录',
    scanningBtn: '扫描中',
    refreshCloudBtn: '刷新云端',
    refreshingBtn: '刷新中...',
    foldersCarouselBtn: 'Cloud Album',
    playHistoryTitle: '播放历史',
    noHistoryHint: '暂无播放历史',
    noMidiFound: '未找到 .mid 文件',
    localTag: '本地',
    parsingShort: '正在解析 MIDI...',
    parseRetry: '解析失败，点击重试',
    pendingParse: '待解析',
    autoCacheHint: '已解析曲目自动缓存',
    cloudLibraryRoot: 'Cloud Album',
    localLibraryRoot: '本地曲库',
    listView: '列表',
    carouselView: '轮播',
    closeLibrary: '关闭曲库',
    goUp: '返回上级',
    newFolder: '新建文件夹',
    uploadShortBtn: '上传',
    uploadMidiToFolder: '上传 .mid 格式文件到此目录',
    uploadingText: '正在上传...',
    folderCountBadge: (f, s) =>
      f > 0 ? `${f} 文件夹 · ${s} 首 MIDI` : `${s} 首 MIDI`,
    createFolderPlaceholderIn: (name) => `在「${name}」下新建子文件夹`,
    createFolderPlaceholderRoot: '输入文件夹名称（例如：Classic、Jazz）',
    createBtn: '创建',
    cancelBtn: '取消',
    enterFolderNameErr: '请输入文件夹名称',
    createFailedErr: '创建失败',
    loadingLibraryText: '正在加载云端曲库...',
    emptyFolderTitle: (name) => `「${name}」还是空的`,
    emptyLibraryTitle: '曲库暂时为空',
    emptyLibraryDesc: '点击上方按钮上传 .mid 文件，或新建子文件夹分类整理。',
    folderKind: '文件夹',
    cloudMidiKind: '云端 MIDI',
    localMidiKind: '本地 MIDI',
    midiCountLabel: (n) => `${n} 首 MIDI`,
    moreActionsAria: '更多操作',
    deleteAction: '删除',
    deleteFolderTitle: '删除文件夹确认',
    deleteSongTitle: '删除 MIDI 确认',
    deleteFolderDesc: (path, count) =>
      `确定要删除文件夹「${path}」吗？其中的子文件夹与 ${count} 首 MIDI 也会被一并删除，此操作不可撤销。`,
    deleteSongDesc: (title) => `确定要从云端永久删除「${title}」吗？`,
    openFolderCta: '打开文件夹 →',
    playOnStageCta: '▶ 上台演奏',
    prevItemAria: '上一项',
    nextItemAria: '下一项',
    passcodePlaceholder: '请输入 4 位口令',
    passcodeConfirmDelete: '确认删除',
    passcodeDeleting: '正在删除...',
    passcodeWrong: '口令错误，请重新输入 4 位数字口令',
    passcodeFail: '操作失败，请重试',
    configTitle: '配置',
    closeConfigAria: '关闭配置菜单',
    dragResizeConfigTitle: '上下拖动调整配置窗口高度',
    tabBand: '角色工坊',
    tabTracks: (n) => `音轨 (${n})`,
    tabTheater: '剧场',
    onStageCount: (n) => `当前上场 ${n} 位乐手（上限 16）`,
    autoAssignBtn: '自动配轨',
    autoAssignTitle: '按当前乐曲重新智能分配音轨',
    randomizeBtn: '换装',
    randomizeTitle: '随机生成猫狗造型',
    resetBandTitle: '重置默认乐队',
    speciesCatShort: '猫',
    speciesDogShort: '狗',
    speciesCatBtn: '猫猫 Cat',
    speciesDogBtn: '狗狗 Dog',
    unboundTrack: '未绑',
    notSpotlighted: ' (未聚光)',
    charNameAria: '角色名称',
    coatPaletteLabel: '毛色几何配色',
    eyeStyleLabel: '眼型',
    accessoryLabel: '配饰',
    instrumentLabel: '演奏乐器模板',
    bindTrackLabel: '绑定 MIDI 音轨',
    unboundOption: '（未绑定）',
    drumPrefix: '[鼓] ',
    pitchSplitLabel: '音域拆分过滤 (可选)',
    clearRangeBtn: '清除范围',
    minMidiLabel: '最低 MIDI',
    maxMidiLabel: '最高 MIDI',
    unlimitedPlaceholder: '不限',
    globalSoundbankLabel: '整体 MIDI 音色库 (Global Soundbank)',
    soundbankHintAuto: '单轨可独立微调',
    soundbankHintOverride: '全局覆盖所有音轨',
    audioModeLabel: '播放音源',
    audioModeOriginal: '原声 MP3',
    audioModeMidi: 'MIDI 合成',
    audioModeOriginalShort: '原声',
    audioModeMidiShort: 'MIDI',
    audioModeOriginalHint: '播放原版音频，同时由多轨 MIDI 同步驱动猫狗乐队',
    audioModeMidiHint: '使用内置 MIDI 合成器音色演奏',
    originalAudioBadge: '原声',
    audioModeToggleTitle: '切换原声 MP3 与 MIDI 合成音色',
    selectMidiOrAudioFilesErr:
      '请选择 .mid 乐谱（可同时选择同名 .mp3 / .wav / .m4a 原声音频）',
    attachedAudioToast: '原声音频已自动配对到对应曲目',
    loadMidiFirstHint: '请先加载一首 MIDI 乐曲',
    drumChannelSub: 'CH 10 · 打击乐鼓组',
    notesWord: '音符',
    muteTitle: '静音 Mute',
    soloTitle: '独奏 Solo',
    accentThemeLabel: '高亮主题色 (Stage & Roll)',
    rollRangeLabel: '卷帘音域视图 (Piano Roll)',
    rollRangeClassic: '经典 C1–C5',
    rollRangeAuto: '自动贴合乐曲',
    playbackSpeedLabel: (r) => `播放速度 (${r}x)`,
    masterVolumeLabel: (p) => `主音量 (${p}%)`,
    loopLabel: '循环播放',
    languageSettingLabel: '界面语言 (Language)',
    aboutBoxTitle: '包豪斯几何猫狗乐队',
    aboutBoxDesc:
      '音画时钟由 Web Audio 单一主时钟驱动。点击舞台上任意乐手即可实时换装、切换物种（猫/狗）或绑定任意 MIDI 音轨，偏好自动保存至本地。',
    soundbanks: {
      'auto-band': {
        label: '自动乐队 Auto Band',
        shortLabel: '自动乐队',
        description: '按各音轨自动匹配铜管、钢琴、贝斯、颤音琴与爵士鼓',
      },
      'lofi-jazz': {
        label: '温暖爵士 Lo-Fi Jazz',
        shortLabel: '温暖爵士',
        description: '柔和暖色滤波、丝滑电钢与轻刷爵士鼓，复古黑胶感',
      },
      chiptune: {
        label: '8-Bit 芯片 Chiptune',
        shortLabel: '8-Bit 芯片',
        description: '清脆方波/三角波与复古像素噪点鼓组，红白机质感',
      },
      synthwave: {
        label: '合成浪潮 Synthwave',
        shortLabel: '合成浪潮',
        description: '宽广模拟锯齿波合奏与电子 808 鼓组，霓虹电音味',
      },
      'music-box': {
        label: '八音盒 Music Box',
        shortLabel: '八音盒',
        description: '晶莹剔透的钟琴与金属敲击音色，可爱轻盈',
      },
      chamber: {
        label: '室内管弦 Chamber',
        shortLabel: '室内管弦',
        description: '柔和起音的弦乐、管风琴与木管合奏，温暖宽厚',
      },
    },
    themes: {
      vermilion: '包豪斯朱红',
      cobalt: '克莱因钴蓝',
      ochre: '包豪斯赭黄',
      'bauhaus-tri': '三原色剧场',
    },
    coats: {
      'bauhaus-ivory': '象牙几何白',
      'ink-tuxedo': '墨黑燕尾服',
      'vermilion-tabby': '陶土橘猫/柴',
      'cobalt-spot': '青花斑点',
      'ochre-shiba': '赭黄暖金',
      'arch-slate': '建筑冷灰',
    },
    instruments: {
      violin: '小提琴 Violin',
      cello: '大提琴 Cello',
      guitar: '吉他 Guitar',
      bass: '贝斯 Bass',
      vocal: '主唱 / 人声 Vocal',
      brass: '铜管 Brass',
      sax: '萨克斯 Sax',
      woodwind: '长笛 / 木管 Woodwind',
      keys: '键盘 / 钢琴 Keys',
      epiano: '电钢琴 E-Piano',
      synth: '潮流合成垫 Synth',
      vibraphone: '颤音琴 Vibes',
      harp: '竖琴 Harp',
      percussion: '打击乐 / 铃鼓 Perc',
      drums: '架子鼓 Drums',
    },
    synths: {
      piano: 'Acoustic Piano',
      epiano: 'Electric Piano',
      brass: 'Brass / Sax',
      woodwind: 'Woodwind / Flute',
      strings: 'Bowed Strings',
      guitar: 'Guitar',
      bass: 'Bass',
      harp: 'Concert Harp',
      vocal: 'Vocal / Choir',
      synth: 'Synth Lead / Pad',
      vibraphone: 'Vibraphone / Perc',
      organ: 'Organ',
      drums: 'Drum Kit',
    },
    eyes: {
      dot: '圆点',
      focused: '专注眉',
      'half-moon': '慵懒半眼',
      glasses: '包豪斯圆镜',
      shades: '墨镜',
    },
    accessories: {
      none: '无配饰',
      beret: '贝雷帽',
      'top-hat': '爵士礼帽',
      beanie: '针织冷帽',
      headphones: '监听耳机',
      visor: '圆顶鸭舌帽',
      bowtie: '蝴蝶领结',
      scarf: '流苏围巾',
      crown: '迷你爵士皇冠',
      flower: '包豪斯小花',
    },
  },
};
