import { LibrarySongItem, ParsedSong } from '../types/music';
import { BUILTIN_SONGS } from '../config/defaults';
import { parseMidiBuffer } from './midiParser';

interface ManifestFileRecord {
  id: string;
  fileName: string;
  title: string;
  url: string;
  audioUrl?: string;
  audioFileName?: string;
  size: number;
  mtimeMs: number;
}

const DB_NAME = 'bauhaus-midi-band-db';
const DB_VERSION = 2;
const STORE_NAME = 'parsed_songs_v2';

// L1 in-memory cache + in-flight deduplication
const memoryCache = new Map<string, ParsedSong>();
const inflightMap = new Map<string, Promise<ParsedSong>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

async function readFromIdb(cacheKey: string): Promise<ParsedSong | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as ParsedSong | undefined;
        resolve(val && Array.isArray(val.tracks) && Array.isArray(val.notes) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIdb(cacheKey: string, song: ParsedSong): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(song, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getMemoryCachedSong(cacheKey: string): ParsedSong | undefined {
  return memoryCache.get(cacheKey);
}

export function storeCustomParsedSong(cacheKey: string, song: ParsedSong): void {
  memoryCache.set(cacheKey, song);
  void writeToIdb(cacheKey, song);
}

function resolveAssetUrl(rawUrl: string): string {
  const base = import.meta.env.BASE_URL || './';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const normalized = rawUrl.replace(/^\.?\//, '');
  return `${base.endsWith('/') ? base : `${base}/`}${normalized}`;
}

/**
 * Fetches the auto-discovered MIDI folder manifest from Vite middleware / build asset.
 */
export async function fetchMidiFolderManifest(): Promise<LibrarySongItem[]> {
  const base = import.meta.env.BASE_URL || './';
  const manifestUrl = `${base.endsWith('/') ? base : `${base}/`}midi-manifest.json`;
  const endpoints = import.meta.env.DEV
    ? ['/api/midi-manifest.json', manifestUrl]
    : [manifestUrl, './midi-manifest.json'];

  for (const ep of endpoints) {
    try {
      const res = await fetch(`${ep}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = (await res.json()) as { files?: ManifestFileRecord[] };
      if (Array.isArray(data.files) && data.files.length > 0) {
        return data.files.map((f) => {
          const cacheKey = `${f.fileName}:${f.size}:${f.mtimeMs}`;
          const cached = memoryCache.get(cacheKey);
          return {
            id: f.id,
            fileName: f.fileName,
            title: f.title,
            url: resolveAssetUrl(f.url),
            audioUrl: f.audioUrl ? resolveAssetUrl(f.audioUrl) : undefined,
            audioFileName: f.audioFileName,
            hasOriginalAudio: Boolean(f.audioUrl),
            cacheKey,
            size: f.size,
            mtimeMs: f.mtimeMs,
            source: 'folder',
            status: cached ? 'ready' : 'idle',
            trackCount: cached?.tracks.length,
            bpm: cached ? Math.round(cached.initialBpm) : undefined,
            duration: cached?.duration,
            timeSig: cached?.initialTimeSig,
          };
        });
      }
    } catch {
      // try next fallback endpoint
    }
  }

  // Fallback to built-in list if manifest isn't available
  return BUILTIN_SONGS.map((b) => {
    const cacheKey = `builtin:${b.id}`;
    const cached = memoryCache.get(cacheKey);
    return {
      id: b.id,
      fileName: b.title,
      title: b.title,
      url: resolveAssetUrl(b.url),
      cacheKey,
      size: 0,
      mtimeMs: 0,
      source: 'folder',
      status: cached ? 'ready' : 'idle',
      trackCount: cached?.tracks.length,
      bpm: cached ? Math.round(cached.initialBpm) : undefined,
      duration: cached?.duration,
      timeSig: cached?.initialTimeSig,
    };
  });
}

/**
 * Loads a MIDI library entry from L1 memory cache -> L2 IndexedDB cache -> network fetch + parse.
 * Guarantees already-parsed files are never re-parsed.
 */
export async function loadOrParseLibrarySong(item: LibrarySongItem): Promise<ParsedSong> {
  const fromMem = memoryCache.get(item.cacheKey);
  if (fromMem) return fromMem;

  const existingPromise = inflightMap.get(item.cacheKey);
  if (existingPromise) return existingPromise;

  const work = (async () => {
    const fromIdb = await readFromIdb(item.cacheKey);
    if (fromIdb) {
      memoryCache.set(item.cacheKey, fromIdb);
      return fromIdb;
    }

    const res = await fetch(item.url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const buf = await res.arrayBuffer();
    const parsed = parseMidiBuffer(buf, item.fileName, item.id);
    // Keep clean display title from manifest
    parsed.title = item.title;
    memoryCache.set(item.cacheKey, parsed);
    await writeToIdb(item.cacheKey, parsed);
    return parsed;
  })();

  inflightMap.set(item.cacheKey, work);
  try {
    return await work;
  } finally {
    inflightMap.delete(item.cacheKey);
  }
}
