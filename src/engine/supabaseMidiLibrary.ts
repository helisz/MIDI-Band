import { LibrarySongItem, MidiFolderItem, ParsedSong } from '../types/music';
import { MIDI_STORAGE_BUCKET, supabase } from '../lib/supabase';
import { parseMidiBuffer } from './midiParser';
import { storeCustomParsedSong } from './midiLibrary';

interface DbFolderRow {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

interface DbMidiFileRow {
  id: string;
  folder_id: string | null;
  title: string;
  file_name: string;
  storage_path: string;
  file_size: number;
  track_count: number | null;
  bpm: number | null;
  duration: number | null;
  time_sig_num: number | null;
  time_sig_den: number | null;
  created_at: string;
}

function getSafeStorageFileName(fileName: string): string {
  const cleaned = fileName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'track.mid';
  return /\.mid(i)?$/i.test(cleaned) ? cleaned : `${cleaned}.mid`;
}

function getSafeFolderSegment(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[/\\]+/g, '-')
    .replace(/\.{2,}/g, '')
    .trim();
  return cleaned || 'folder';
}

function cleanDisplayTitle(fileName: string): string {
  return fileName
    .replace(/\.mid(i)?$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDirPath(fullPath: string): string {
  const idx = fullPath.lastIndexOf('/');
  return idx === -1 ? '' : fullPath.slice(0, idx);
}

function getBaseName(fullPath: string): string {
  const idx = fullPath.lastIndexOf('/');
  return idx === -1 ? fullPath : fullPath.slice(idx + 1);
}

function mapRowToLibrarySong(row: DbMidiFileRow): LibrarySongItem {
  if (!supabase) {
    throw new Error('Supabase 未配置');
  }
  const { data } = supabase.storage
    .from(MIDI_STORAGE_BUCKET)
    .getPublicUrl(row.storage_path);

  const hasMeta = row.track_count !== null && row.duration !== null;
  const createdMs = Date.parse(row.created_at) || 0;
  const folderPath = getDirPath(row.storage_path);

  return {
    id: row.id,
    fileName: row.file_name,
    title: row.title || cleanDisplayTitle(row.file_name),
    url: data.publicUrl,
    cacheKey: `sb:${row.storage_path}:${row.file_size}`,
    size: row.file_size || 0,
    mtimeMs: createdMs,
    source: 'supabase',
    folderId: row.folder_id,
    folderPath,
    storagePath: row.storage_path,
    status: hasMeta ? 'ready' : 'idle',
    trackCount: row.track_count ?? undefined,
    bpm: row.bpm !== null ? Math.round(row.bpm) : undefined,
    duration: row.duration ?? undefined,
    timeSig:
      row.time_sig_num && row.time_sig_den
        ? [row.time_sig_num, row.time_sig_den]
        : undefined,
  };
}

interface StorageScanResult {
  folderPaths: string[];
  files: Array<{
    fullPath: string;
    fileName: string;
    folderPath: string;
    size: number;
    updatedAt: string;
  }>;
}

/**
 * Recursively scans the entire Supabase Storage bucket so multi-level folders
 * (e.g. Classic -> Vivaldi -> *.mid) mirror the exact Storage hierarchy 1:1.
 */
async function scanStorageRecursive(
  prefix: string,
  depth = 0
): Promise<StorageScanResult> {
  if (!supabase || depth > 8) {
    return { folderPaths: [], files: [] };
  }

  const { data, error } = await supabase.storage
    .from(MIDI_STORAGE_BUCKET)
    .list(prefix, { limit: 200, sortBy: { column: 'name', order: 'asc' } });

  if (error || !data) {
    return { folderPaths: [], files: [] };
  }

  const folderPaths: string[] = [];
  const files: StorageScanResult['files'] = [];

  for (const entry of data) {
    if (!entry.name || entry.name === '.emptyFolderPlaceholder') continue;
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const isFolder = entry.id === null;

    if (isFolder) {
      folderPaths.push(fullPath);
      const sub = await scanStorageRecursive(fullPath, depth + 1);
      folderPaths.push(...sub.folderPaths);
      files.push(...sub.files);
    } else if (/\.mid(i)?$/i.test(entry.name)) {
      const meta = entry.metadata as { size?: number } | null | undefined;
      files.push({
        fullPath,
        fileName: entry.name,
        folderPath: prefix,
        size: Number(meta?.size || 0),
        updatedAt: entry.updated_at || entry.created_at || new Date().toISOString(),
      });
    }
  }

  return { folderPaths, files };
}

function ensureFolderPath(
  folderPath: string,
  folderByPath: Map<string, MidiFolderItem>,
  folders: MidiFolderItem[],
  createdAtFallback: string
) {
  if (!folderPath) return;
  const parts = folderPath.split('/').filter(Boolean);
  let acc = '';
  for (const seg of parts) {
    const parentPath = acc;
    acc = acc ? `${acc}/${seg}` : seg;
    if (!folderByPath.has(acc)) {
      const item: MidiFolderItem = {
        id: `path:${acc}`,
        name: seg,
        path: acc,
        parentPath,
        sortOrder: folders.length,
        createdAt: createdAtFallback,
        songCount: 0,
      };
      folderByPath.set(acc, item);
      folders.push(item);
    }
  }
}

export async function fetchSupabaseLibrary(): Promise<{
  folders: MidiFolderItem[];
  songs: LibrarySongItem[];
}> {
  if (!supabase) {
    return { folders: [], songs: [] };
  }

  const [foldersRes, filesRes, scan] = await Promise.all([
    supabase
      .from('midi_folders')
      .select('id, name, sort_order, created_at')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('midi_files')
      .select(
        'id, folder_id, title, file_name, storage_path, file_size, track_count, bpm, duration, time_sig_num, time_sig_den, created_at'
      )
      .order('created_at', { ascending: false }),
    scanStorageRecursive(''),
  ]);

  if (foldersRes.error) {
    throw new Error(`读取文件夹失败：${foldersRes.error.message}`);
  }
  if (filesRes.error) {
    throw new Error(`读取 MIDI 列表失败：${filesRes.error.message}`);
  }

  const fileRows = (filesRes.data || []) as DbMidiFileRow[];
  const folderRows = (foldersRes.data || []) as DbFolderRow[];
  const nowIso = new Date().toISOString();

  const folders: MidiFolderItem[] = [];
  const folderByPath = new Map<string, MidiFolderItem>();

  // 1. Register folders stored in DB (if any, supports nested paths stored in name like "Classic/Jazz")
  for (const f of folderRows) {
    const cleanPath = f.name.replace(/^\/+|\/+$/g, '');
    if (!cleanPath) continue;
    ensureFolderPath(cleanPath, folderByPath, folders, f.created_at);
    const entry = folderByPath.get(cleanPath);
    if (entry) {
      entry.id = f.id;
      entry.sortOrder = f.sort_order;
      entry.createdAt = f.created_at;
    }
  }

  // 2. Register all real folders found recursively in Supabase Storage
  for (const fp of scan.folderPaths) {
    ensureFolderPath(fp, folderByPath, folders, nowIso);
  }

  // 3. Merge DB-tracked MIDI files
  const songs: LibrarySongItem[] = fileRows.map(mapRowToLibrarySong);
  const seenPaths = new Set(
    songs.map((s) => s.storagePath).filter(Boolean) as string[]
  );
  for (const s of songs) {
    if (s.folderPath) {
      ensureFolderPath(s.folderPath, folderByPath, folders, nowIso);
    }
  }

  // 4. Merge any MIDI files found directly in Storage (deduped by storage_path)
  for (const se of scan.files) {
    if (seenPaths.has(se.fullPath)) continue;
    seenPaths.add(se.fullPath);

    if (se.folderPath) {
      ensureFolderPath(se.folderPath, folderByPath, folders, se.updatedAt);
    }

    const { data } = supabase.storage
      .from(MIDI_STORAGE_BUCKET)
      .getPublicUrl(se.fullPath);

    songs.push({
      id: `storage:${se.fullPath}`,
      fileName: se.fileName,
      title: cleanDisplayTitle(se.fileName),
      url: data.publicUrl,
      cacheKey: `sb:${se.fullPath}:${se.size}`,
      size: se.size,
      mtimeMs: Date.parse(se.updatedAt) || 0,
      source: 'supabase',
      folderId: null,
      folderPath: se.folderPath,
      storagePath: se.fullPath,
      status: 'idle',
    });
  }

  // 5. Sort folders alphabetically within the same level and compute recursive song counts
  folders.sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' }));

  for (const f of folders) {
    const prefixSlash = `${f.path}/`;
    f.songCount = songs.filter(
      (s) =>
        (s.folderPath || '') === f.path ||
        (s.folderPath || '').startsWith(prefixSlash)
    ).length;
  }

  return { folders, songs };
}

/**
 * Creates a folder at any depth inside the bucket by storing a `.emptyFolderPlaceholder`
 * marker in Storage (matching Supabase Dashboard's exact folder convention) + recording it in DB.
 */
export async function createSupabaseFolder(
  name: string,
  parentPath = ''
): Promise<MidiFolderItem> {
  if (!supabase) throw new Error('Supabase 未配置');
  const seg = getSafeFolderSegment(name);
  const fullPath = parentPath ? `${parentPath}/${seg}` : seg;
  const placeholderPath = `${fullPath}/.emptyFolderPlaceholder`;

  const placeholder = new Blob([''], { type: 'text/plain' });
  const { error: uploadErr } = await supabase.storage
    .from(MIDI_STORAGE_BUCKET)
    .upload(placeholderPath, placeholder, { upsert: true });

  if (uploadErr) {
    throw new Error(`创建文件夹失败：${uploadErr.message}`);
  }

  // Also record in midi_folders table best-effort (non-fatal if duplicate)
  const { data } = await supabase
    .from('midi_folders')
    .insert({ name: fullPath })
    .select('id, name, sort_order, created_at')
    .single();

  const row = data as DbFolderRow | null;
  return {
    id: row?.id || `path:${fullPath}`,
    name: getBaseName(fullPath),
    path: fullPath,
    parentPath,
    sortOrder: row?.sort_order ?? 0,
    createdAt: row?.created_at || new Date().toISOString(),
    songCount: 0,
  };
}

/**
 * Recursively deletes a folder (all nested subfolders, MIDI blobs, placeholders, and DB rows).
 */
export async function deleteSupabaseFolder(folder: MidiFolderItem): Promise<void> {
  if (!supabase) throw new Error('Supabase 未配置');
  const targetPath = folder.path;

  // 1. Collect all storage blobs recursively under targetPath (including placeholder markers)
  const collectAllPaths = async (prefix: string, depth = 0): Promise<string[]> => {
    if (!supabase || depth > 8) return [];
    const { data, error } = await supabase.storage
      .from(MIDI_STORAGE_BUCKET)
      .list(prefix, { limit: 200 });
    if (error || !data) return [];
    const out: string[] = [];
    for (const entry of data) {
      if (!entry.name) continue;
      const full = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        out.push(...(await collectAllPaths(full, depth + 1)));
      } else {
        out.push(full);
      }
    }
    return out;
  };

  const paths = await collectAllPaths(targetPath);
  if (paths.length > 0) {
    const { error: rmErr } = await supabase.storage
      .from(MIDI_STORAGE_BUCKET)
      .remove(paths);
    if (rmErr) {
      throw new Error(`删除云端音频文件失败：${rmErr.message}`);
    }
  }

  // 2. Clean up matching DB rows in midi_files and midi_folders
  await supabase
    .from('midi_files')
    .delete()
    .like('storage_path', `${targetPath}/%`);

  if (!folder.id.startsWith('path:')) {
    await supabase.from('midi_folders').delete().eq('id', folder.id);
  }
  await supabase
    .from('midi_folders')
    .delete()
    .or(`name.eq.${targetPath},name.like.${targetPath}/%`);
}

export async function uploadMidiToSupabase(
  file: File,
  folderPath = ''
): Promise<{ item: LibrarySongItem; parsed: ParsedSong }> {
  if (!supabase) throw new Error('Supabase 未配置');

  const buf = await file.arrayBuffer();
  const parsed = parseMidiBuffer(buf, file.name);
  const safeName = getSafeStorageFileName(file.name);
  const storagePath = folderPath
    ? `${folderPath}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`
    : `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from(MIDI_STORAGE_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || 'audio/midi',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`上传到 Supabase Storage 失败：${uploadErr.message}`);
  }

  const title = cleanDisplayTitle(file.name) || parsed.title;
  const { data, error: dbErr } = await supabase
    .from('midi_files')
    .insert({
      folder_id: null,
      title,
      file_name: file.name,
      storage_path: storagePath,
      file_size: file.size,
      track_count: parsed.tracks.length,
      bpm: Math.round(parsed.initialBpm * 10) / 10,
      duration: Math.round(parsed.duration * 100) / 100,
      time_sig_num: parsed.initialTimeSig[0],
      time_sig_den: parsed.initialTimeSig[1],
    })
    .select(
      'id, folder_id, title, file_name, storage_path, file_size, track_count, bpm, duration, time_sig_num, time_sig_den, created_at'
    )
    .single();

  if (dbErr || !data) {
    await supabase.storage.from(MIDI_STORAGE_BUCKET).remove([storagePath]);
    throw new Error(`写入 MIDI 记录失败：${dbErr?.message || '未知错误'}`);
  }

  const item = mapRowToLibrarySong(data as DbMidiFileRow);
  parsed.id = item.id;
  parsed.title = item.title;
  storeCustomParsedSong(item.cacheKey, parsed);

  return { item, parsed };
}

export async function deleteSupabaseMidiFile(item: LibrarySongItem): Promise<void> {
  if (!supabase) throw new Error('Supabase 未配置');

  if (item.storagePath) {
    const { error: rmErr } = await supabase.storage
      .from(MIDI_STORAGE_BUCKET)
      .remove([item.storagePath]);
    if (rmErr) {
      throw new Error(`删除云端文件失败：${rmErr.message}`);
    }
  }

  if (item.id.startsWith('storage:')) return;

  const { error: dbErr } = await supabase
    .from('midi_files')
    .delete()
    .eq('id', item.id);

  if (dbErr) {
    throw new Error(`删除数据库记录失败：${dbErr.message}`);
  }
}
