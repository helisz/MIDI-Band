import {
  BuiltinSongMeta,
  CharacterConfig,
  CharacterLookPref,
  CoatPalette,
  InstrumentType,
  SoundbankStyle,
  ThemeAccentMode,
} from '../types/music';

export const SOUNDBANK_STYLES: Record<
  SoundbankStyle,
  { label: string; shortLabel: string; description: string }
> = {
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
};

export const MAX_STAGE_CHARACTERS = 16;

export const BUILTIN_SONGS: BuiltinSongMeta[] = [
  {
    id: 'could-it-be-magic',
    title: 'Could It Be Magic',
    subtitle: '10轨 · 100 BPM',
    url: '/midi/MANYLOW.Could it be magic K.mid',
  },
  {
    id: 'youcant3',
    title: 'You Cant (Rock Band)',
    subtitle: '8轨 · 140 BPM',
    url: '/midi/youcant3.mid',
  },
  {
    id: 'jazz-guitar-trio',
    title: 'Sweetheart Jazz Trio',
    subtitle: '4轨 · 3/4',
    url: '/midi/Let-Me-Call-You-Sweetheart-(Jazz-Gitaar-Trio).mid',
  },
  {
    id: 'big-band-brass',
    title: 'Brass & Strings Ensemble',
    subtitle: '16轨 · 88 BPM',
    url: '/midi/ht58mbodhcift.mid',
  },
  {
    id: 'ultimate-high',
    title: 'Ultimate High',
    subtitle: '1轨 · 150 BPM',
    url: '/midi/D-Block & S-Te-Fan - Ultimate High.mid',
  },
];

export const BAUHAUS_TRACK_COLORS = [
  '#E04328', // Bauhaus Vermilion
  '#1B4FA0', // Bauhaus Cobalt
  '#DFA31A', // Bauhaus Ochre
  '#1F7A6F', // Architectural Teal
  '#C84B78', // Bauhaus Rose
  '#3A5A9B', // Steel Blue
  '#D46A28', // Terracotta
  '#5A6B4C', // Olive Ink
];

export const ACCENT_THEMES: Record<
  ThemeAccentMode,
  { label: string; primary: string; secondary: string; tertiary: string; glow: string }
> = {
  vermilion: {
    label: '包豪斯朱红',
    primary: '#E04328',
    secondary: '#E04328',
    tertiary: '#F26B4E',
    glow: 'rgba(224, 67, 40, 0.25)',
  },
  cobalt: {
    label: '克莱因钴蓝',
    primary: '#1B4FA0',
    secondary: '#1B4FA0',
    tertiary: '#3E78D6',
    glow: 'rgba(27, 79, 160, 0.25)',
  },
  ochre: {
    label: '包豪斯赭黄',
    primary: '#D99B16',
    secondary: '#D99B16',
    tertiary: '#F2BE3B',
    glow: 'rgba(217, 155, 22, 0.28)',
  },
  'bauhaus-tri': {
    label: '三原色剧场',
    primary: '#E04328',
    secondary: '#1B4FA0',
    tertiary: '#DFA31A',
    glow: 'rgba(224, 67, 40, 0.22)',
  },
};

export const COAT_STYLES: Record<
  CoatPalette,
  {
    label: string;
    body: string;
    secondary: string;
    earInner: string;
    muzzle: string;
    eyeColor: string;
    cheek: string;
  }
> = {
  'bauhaus-ivory': {
    label: '象牙几何白',
    body: '#FAF6EE',
    secondary: '#262422',
    earInner: '#F0B6A6',
    muzzle: '#FFFFFF',
    eyeColor: '#171717',
    cheek: '#F2A391',
  },
  'ink-tuxedo': {
    label: '墨黑燕尾服',
    body: '#262524',
    secondary: '#F5F0E6',
    earInner: '#6D655E',
    muzzle: '#F5F0E6',
    eyeColor: '#FAF6EE',
    cheek: '#E27E6B',
  },
  'vermilion-tabby': {
    label: '陶土橘猫/柴',
    body: '#E3834E',
    secondary: '#B44D26',
    earInner: '#F9D6BD',
    muzzle: '#FBF4E8',
    eyeColor: '#171717',
    cheek: '#EC9A86',
  },
  'cobalt-spot': {
    label: '青花斑点',
    body: '#F2EFE7',
    secondary: '#2A4E85',
    earInner: '#AEC2E0',
    muzzle: '#FFFFFF',
    eyeColor: '#171717',
    cheek: '#E9A09A',
  },
  'ochre-shiba': {
    label: '赭黄暖金',
    body: '#E8B84B',
    secondary: '#B67D1B',
    earInner: '#FCE3B2',
    muzzle: '#FCF7EC',
    eyeColor: '#171717',
    cheek: '#EC967F',
  },
  'arch-slate': {
    label: '建筑冷灰',
    body: '#ACA8A0',
    secondary: '#625E58',
    earInner: '#DDD6CB',
    muzzle: '#F0ECE3',
    eyeColor: '#171717',
    cheek: '#E59F94',
  },
};

export const INSTRUMENT_ROLE_TITLES: Record<InstrumentType, string> = {
  brass: '铜管 / 小号',
  keys: '键盘 / 钢琴',
  epiano: '电钢琴',
  vibraphone: '颤音琴',
  bass: '贝斯手',
  drums: '爵士鼓手',
  violin: '小提琴 / 弦乐',
  cello: '大提琴 / 低音弦',
  guitar: '吉他手',
  vocal: '主唱 / 人声',
  sax: '萨克斯',
  woodwind: '长笛 / 木管',
  synth: '潮流合成垫 / DJ',
  harp: '竖琴',
  percussion: '打击乐 / 铃鼓',
};

export const CHARACTER_ROSTER: CharacterLookPref[] = [
  { name: 'Gropius', species: 'cat', coat: 'bauhaus-ivory', eyeStyle: 'focused', accessory: 'crown', outfit: 'overalls' },
  { name: 'Milo', species: 'cat', coat: 'vermilion-tabby', eyeStyle: 'dot', accessory: 'headphones', outfit: 'stripes' },
  { name: 'Otis', species: 'dog', coat: 'arch-slate', eyeStyle: 'glasses', accessory: 'top-hat', outfit: 'cardigan' },
  { name: 'Nori', species: 'cat', coat: 'ink-tuxedo', eyeStyle: 'shades', accessory: 'bowtie', outfit: 'sweater' },
  { name: 'Biscuit', species: 'dog', coat: 'ochre-shiba', eyeStyle: 'half-moon', accessory: 'beanie', outfit: 'stripes' },
  { name: 'Klee', species: 'cat', coat: 'cobalt-spot', eyeStyle: 'dot', accessory: 'beret', outfit: 'cardigan' },
  { name: 'Waffles', species: 'dog', coat: 'bauhaus-ivory', eyeStyle: 'glasses', accessory: 'scarf', outfit: 'sweater' },
  { name: 'Rocco', species: 'dog', coat: 'vermilion-tabby', eyeStyle: 'shades', accessory: 'visor', outfit: 'overalls' },
  { name: 'Mochi', species: 'cat', coat: 'ochre-shiba', eyeStyle: 'dot', accessory: 'flower', outfit: 'sweater' },
  { name: 'Albers', species: 'dog', coat: 'ink-tuxedo', eyeStyle: 'focused', accessory: 'bowtie', outfit: 'cardigan' },
  { name: 'Tofu', species: 'cat', coat: 'bauhaus-ivory', eyeStyle: 'half-moon', accessory: 'beret', outfit: 'stripes' },
  { name: 'Pretzel', species: 'dog', coat: 'ochre-shiba', eyeStyle: 'dot', accessory: 'scarf', outfit: 'overalls' },
  { name: 'Pixel', species: 'cat', coat: 'arch-slate', eyeStyle: 'glasses', accessory: 'headphones', outfit: 'sweater' },
  { name: 'Bruno', species: 'dog', coat: 'cobalt-spot', eyeStyle: 'shades', accessory: 'visor', outfit: 'stripes' },
  { name: 'Yuzu', species: 'cat', coat: 'vermilion-tabby', eyeStyle: 'dot', accessory: 'flower', outfit: 'cardigan' },
  { name: 'Kandinsky', species: 'dog', coat: 'bauhaus-ivory', eyeStyle: 'focused', accessory: 'top-hat', outfit: 'overalls' },
];

export interface StageSlotLayout {
  slotIndex: number;
  label: string;
  roleTitle: string;
  x: number; // SVG 1080x540 coordinate system
  y: number;
  scale: number;
  baseTilt: number; // slight natural stance angle (-4..+4 deg)
  groovePhase: number; // unique idle bounce phase (0..1)
  row: 'back' | 'mid' | 'front';
  renderOrder: number;
  defaultInstrument: InstrumentType;
}

export interface ComputedStageLayout {
  slotsByCharId: Record<string, StageSlotLayout>;
  orderedCharIds: string[];
  risers: Array<{ y: number; x: number; width: number }>;
  rowCount: number;
}

/**
 * Dynamically computes balanced 1-, 2-, or 3-row Bauhaus theater layouts
 * for 1..16 performers based on instrument roles and stage width.
 */
export function computeStageLayout(characters: CharacterConfig[]): ComputedStageLayout {
  const n = characters.length;
  if (n === 0) {
    return { slotsByCharId: {}, orderedCharIds: [], risers: [], rowCount: 0 };
  }

  // Classify performers by natural stage depth (front spotlight, mid ensemble, back winds/horns)
  const drums = characters.filter((c) => c.instrumentType === 'drums');
  const frontPref = characters.filter(
    (c) =>
      c.instrumentType === 'vocal' ||
      c.instrumentType === 'guitar' ||
      c.instrumentType === 'bass' ||
      c.instrumentType === 'cello' ||
      c.instrumentType === 'epiano'
  );
  const midPref = characters.filter(
    (c) =>
      c.instrumentType === 'violin' ||
      c.instrumentType === 'keys' ||
      c.instrumentType === 'synth' ||
      c.instrumentType === 'vibraphone' ||
      c.instrumentType === 'harp' ||
      c.instrumentType === 'percussion'
  );
  const backPref = characters.filter(
    (c) =>
      c.instrumentType === 'brass' ||
      c.instrumentType === 'sax' ||
      c.instrumentType === 'woodwind'
  );

  // Helper to arrange a row so drum kit(s) sit centered
  const centerDrumsInRow = (row: CharacterConfig[]): CharacterConfig[] => {
    const rowDrums = row.filter((c) => c.instrumentType === 'drums');
    if (rowDrums.length === 0) return row;
    const others = row.filter((c) => c.instrumentType !== 'drums');
    const leftCount = Math.floor(others.length / 2);
    return [...others.slice(0, leftCount), ...rowDrums, ...others.slice(leftCount)];
  };

  let backRow: CharacterConfig[] = [];
  let midRow: CharacterConfig[] = [];
  let frontRow: CharacterConfig[] = [];

  if (n <= 3) {
    // 1-row showcase (Solo, Duo, Trio)
    frontRow = centerDrumsInRow([...frontPref, ...midPref, ...backPref, ...drums]);
  } else if (n <= 8) {
    // 2-row ensemble (Back + Front)
    const hasDrum = drums.length > 0;
    const targetFront = hasDrum
      ? Math.min(n - 1, Math.max(2, Math.min(3, Math.ceil(n / 2))))
      : Math.ceil(n / 2);

    const frontCandidates = [...drums, ...frontPref, ...midPref, ...backPref];
    frontRow = frontCandidates.slice(0, targetFront);
    const frontIds = new Set(frontRow.map((c) => c.id));
    backRow = characters.filter((c) => !frontIds.has(c.id));
    frontRow = centerDrumsInRow(frontRow);
  } else {
    // 3-row theater (9..16 performers)
    const hasDrum = drums.length > 0;
    // Keep front row spacious when drums are present (max 4 when drum kit is on front)
    const maxFront = hasDrum ? 4 : 5;
    const targetFront = Math.min(maxFront, Math.max(3, Math.round(n * 0.28)));
    const remainingAfterFront = n - targetFront;
    const targetMid = Math.floor(remainingAfterFront / 2);

    const frontOrder = [...drums, ...frontPref, ...midPref, ...backPref];
    frontRow = frontOrder.slice(0, targetFront);
    const usedIds = new Set(frontRow.map((c) => c.id));

    const midOrder = [...midPref, ...frontPref, ...backPref, ...drums].filter(
      (c) => !usedIds.has(c.id)
    );
    midRow = midOrder.slice(0, targetMid);
    midRow.forEach((c) => usedIds.add(c.id));

    backRow = characters.filter((c) => !usedIds.has(c.id));
    frontRow = centerDrumsInRow(frontRow);
  }

  const activeRows: Array<{
    key: 'back' | 'mid' | 'front';
    prefix: string;
    members: CharacterConfig[];
  }> = [];

  if (backRow.length > 0) activeRows.push({ key: 'back', prefix: 'B', members: backRow });
  if (midRow.length > 0) activeRows.push({ key: 'mid', prefix: 'M', members: midRow });
  if (frontRow.length > 0) activeRows.push({ key: 'front', prefix: 'F', members: frontRow });

  const rowCount = activeRows.length;
  const slotsByCharId: Record<string, StageSlotLayout> = {};
  const orderedCharIds: string[] = [];
  const risers: Array<{ y: number; x: number; width: number }> = [];

  const getRowY = (key: 'back' | 'mid' | 'front'): number => {
    if (rowCount === 1) return 332;
    if (rowCount === 2) {
      return key === 'back' ? 218 : 370;
    }
    if (key === 'back') return 176;
    if (key === 'mid') return 284;
    return 388;
  };

  const getRowScale = (key: 'back' | 'mid' | 'front', count: number, hasDrumInRow: boolean): number => {
    const effectiveCount = count + (hasDrumInRow ? 0.65 : 0);
    if (rowCount === 1) {
      if (count === 1) return 1.18;
      if (count === 2) return 1.08;
      return 1.0;
    }
    const baseDepth = key === 'back' ? 0.88 : key === 'mid' ? 0.94 : 1.0;
    let widthScale = 1.0;
    if (effectiveCount > 5.5) widthScale = 0.82;
    else if (effectiveCount > 4.5) widthScale = 0.88;
    else if (effectiveCount > 3.5) widthScale = 0.95;

    const threeRowFactor = rowCount === 3 ? 0.94 : 1.0;
    return Number((baseDepth * widthScale * threeRowFactor).toFixed(3));
  };

  let renderOrder = 0;

  // Deterministic pseudo-random helper so each performer gets a natural, non-uniform spot
  const organicNoise = (seed: number): number => {
    const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1; // -1..+1
  };

  for (const rowDef of activeRows) {
    const members = rowDef.members;
    const count = members.length;
    const hasDrumInRow = members.some((m) => m.instrumentType === 'drums');
    const rowY = getRowY(rowDef.key);
    const scale = getRowScale(rowDef.key, count, hasDrumInRow);

    // Weighted horizontal allocation so wide drum kit never crowds neighbors
    const weights = members.map((m) => (m.instrumentType === 'drums' ? 1.65 : 1.0));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);

    // Choose stage horizontal span based on how full the row is
    const maxSpan = rowDef.key === 'back' ? 860 : 880;
    const idealPerUnit = rowCount === 1 ? 260 : 195;
    const span = Math.min(maxSpan, Math.max(180, (totalWeight - 0.35) * idealPerUnit));
    const startX = 540 - span / 2;

    let cumWeight = 0;
    let minX = 1080;
    let maxX = 0;

    members.forEach((char, idx) => {
      const w = weights[idx];
      const frac = count === 1 ? 0.5 : (cumWeight + w / 2) / totalWeight;
      cumWeight += w;

      const seed = (char.slotIndex + 1) * 17 + idx * 31 + rowDef.key.length * 13;
      const isDrum = char.instrumentType === 'drums';

      // Natural organic offsets (smaller when row is very dense, zero horizontal shift for solo center)
      const densityDamp = count >= 6 ? 0.55 : count >= 4 ? 0.8 : 1.0;
      const jitterX =
        count === 1 || isDrum ? 0 : Math.round(organicNoise(seed) * 20 * densityDamp);
      // Curved horseshoe arc + staggered depth so musicians aren't standing on a rigid ruler line
      const normFromCenter = count <= 1 ? 0 : (frac - 0.5) * 2; // -1..+1
      const arcCurve =
        rowDef.key === 'back'
          ? Math.round(normFromCenter * normFromCenter * 18)
          : rowDef.key === 'front'
            ? Math.round(normFromCenter * normFromCenter * 14)
            : Math.round((1 - normFromCenter * normFromCenter) * -10);
      const jitterY = isDrum
        ? -14
        : Math.round(organicNoise(seed + 7) * 14 * densityDamp) + (idx % 2 === 0 ? -5 : 6);

      const rawX = count === 1 ? 540 : Math.round(startX + frac * span) + jitterX;
      const x = Math.max(88, Math.min(992, rawX));
      const y = Math.max(156, Math.min(408, rowY + arcCurve + jitterY));

      // Subtle height/size personality variance (±6.5%)
      const sizeVar = isDrum ? 1.04 : 1 + organicNoise(seed + 19) * 0.065;
      const finalScale = Number((scale * sizeVar).toFixed(3));

      // Natural slight posture lean (inward-ish + organic quirk)
      const baseTilt = isDrum
        ? 0
        : Number(((-normFromCenter * 2.2) + organicNoise(seed + 41) * 2.8).toFixed(1));
      const groovePhase = Number((((organicNoise(seed + 53) + 1) / 2)).toFixed(3));

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;

      slotsByCharId[char.id] = {
        slotIndex: renderOrder,
        label: `${rowDef.prefix}${idx + 1}`,
        roleTitle: INSTRUMENT_ROLE_TITLES[char.instrumentType],
        x,
        y,
        scale: finalScale,
        baseTilt,
        groovePhase,
        row: rowDef.key,
        renderOrder,
        defaultInstrument: char.instrumentType,
      };
      orderedCharIds.push(char.id);
      renderOrder++;
    });

    // Add curved Bauhaus riser platform beneath the back row when multi-row
    if (rowDef.key === 'back' && rowCount >= 2) {
      const riserPad = Math.round(86 * scale);
      const rx = Math.max(44, minX - riserPad);
      const rw = Math.min(1080 - rx - 44, maxX - minX + riserPad * 2);
      risers.push({
        x: rx,
        y: Math.round(rowY + 64 * scale),
        width: Math.max(240, rw),
      });
    }
  }

  // Sort painter's order by Y so staggered forward performers naturally overlap behind ones
  orderedCharIds.sort((a, b) => {
    const sa = slotsByCharId[a];
    const sb = slotsByCharId[b];
    if (sa.row !== sb.row) {
      const rank = { back: 0, mid: 1, front: 2 };
      return rank[sa.row] - rank[sb.row];
    }
    return sa.y - sb.y;
  });

  return { slotsByCharId, orderedCharIds, risers, rowCount };
}
