import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function buildAppVersion(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const hm = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  let shortHash = 'local';
  try {
    shortHash = execSync('git rev-parse --short=5 HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .slice(0, 5);
  } catch {
    // fallback when git metadata is unavailable
  }
  return `version ${ymd}-${hm}-${shortHash}`;
}

interface MidiManifestEntry {
  id: string;
  fileName: string;
  title: string;
  url: string;
  audioUrl?: string;
  audioFileName?: string;
  size: number;
  mtimeMs: number;
  sourceDir: string;
}

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|aac)$/i;

function normalizeStem(fileName: string): string {
  return fileName
    .replace(/\.(mid|midi|mp3|m4a|wav|ogg|aac)$/i, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim();
}

function getLocalAudioMime(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  return 'audio/midi';
}

function cleanMidiTitle(fileName: string): string {
  return fileName
    .replace(/\.mid(i)?$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scanMidiFolders(rootDir: string): MidiManifestEntry[] {
  const dirs = [
    { dir: path.resolve(rootDir, 'midi_files'), label: 'midi_files' },
    { dir: path.resolve(rootDir, 'public/midi'), label: 'public/midi' },
  ];

  const byFileName = new Map<string, MidiManifestEntry>();
  const audioByStem = new Map<string, { fileName: string; dir: string }>();

  for (const { dir } of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const fileName of files) {
      if (!AUDIO_EXT_RE.test(fileName)) continue;
      const stem = normalizeStem(fileName);
      if (audioByStem.has(stem)) continue;
      const fullPath = path.join(dir, fileName);
      try {
        if (fs.statSync(fullPath).isFile()) {
          audioByStem.set(stem, { fileName, dir });
        }
      } catch {
        // skip
      }
    }
  }

  for (const { dir, label } of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }

    for (const fileName of files) {
      if (!/\.mid(i)?$/i.test(fileName)) continue;
      if (byFileName.has(fileName)) continue;
      const fullPath = path.join(dir, fileName);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        const pairedAudio = audioByStem.get(normalizeStem(fileName));
        byFileName.set(fileName, {
          id: `midi-${fileName}`,
          fileName,
          title: cleanMidiTitle(fileName),
          url: `midi/${encodeURIComponent(fileName)}`,
          audioUrl: pairedAudio ? `midi/${encodeURIComponent(pairedAudio.fileName)}` : undefined,
          audioFileName: pairedAudio?.fileName,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
          sourceDir: label,
        });
      } catch {
        // skip unreadable files
      }
    }
  }

  return Array.from(byFileName.values()).sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );
}

function midiLibraryPlugin(): Plugin {
  let rootDir = process.cwd();

  return {
    name: 'midi-library-auto-discovery',
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqUrl = req.url?.split('?')[0] || '';

        if (reqUrl === '/api/midi-manifest.json' || reqUrl === '/midi-manifest.json') {
          const entries = scanMidiFolders(rootDir);
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ files: entries }));
          return;
        }

        // Serve MIDI files directly from midi_files/ or public/midi/ so dropping a new file
        // into midi_files/ works immediately without copying manually.
        if (reqUrl.startsWith('/midi/')) {
          const decodedName = decodeURIComponent(reqUrl.slice('/midi/'.length));
          if (!decodedName.includes('..') && !decodedName.includes('/') && !decodedName.includes('\\')) {
            const candidates = [
              path.resolve(rootDir, 'midi_files', decodedName),
              path.resolve(rootDir, 'public/midi', decodedName),
            ];
            for (const filePath of candidates) {
              if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
                const stat = fs.statSync(filePath);
                const mime = getLocalAudioMime(decodedName);
                const range = req.headers.range;
                res.setHeader('Content-Type', mime);
                res.setHeader('Accept-Ranges', 'bytes');
                res.setHeader('Cache-Control', 'no-cache');
                if (range && AUDIO_EXT_RE.test(decodedName)) {
                  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
                  if (match) {
                    const start = match[1] ? parseInt(match[1], 10) : 0;
                    const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
                    res.statusCode = 206;
                    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
                    res.setHeader('Content-Length', String(end - start + 1));
                    fs.createReadStream(filePath, { start, end }).pipe(res);
                    return;
                  }
                }
                res.setHeader('Content-Length', String(stat.size));
                fs.createReadStream(filePath).pipe(res);
                return;
              }
            }
          }
        }

        next();
      });
    },
    generateBundle() {
      const entries = scanMidiFolders(rootDir);
      this.emitFile({
        type: 'asset',
        fileName: 'midi-manifest.json',
        source: JSON.stringify({ files: entries }, null, 2),
      });

      // Ensure any file only inside midi_files/ (MIDI + companion audio) is also emitted into dist/midi/
      for (const entry of entries) {
        const pubPath = path.resolve(rootDir, 'public/midi', entry.fileName);
        if (!fs.existsSync(pubPath)) {
          const srcPath = path.resolve(rootDir, 'midi_files', entry.fileName);
          if (fs.existsSync(srcPath)) {
            this.emitFile({
              type: 'asset',
              fileName: `midi/${entry.fileName}`,
              source: fs.readFileSync(srcPath),
            });
          }
        }
        if (entry.audioFileName) {
          const pubAudio = path.resolve(rootDir, 'public/midi', entry.audioFileName);
          if (!fs.existsSync(pubAudio)) {
            const srcAudio = path.resolve(rootDir, 'midi_files', entry.audioFileName);
            if (fs.existsSync(srcAudio)) {
              this.emitFile({
                type: 'asset',
                fileName: `midi/${entry.audioFileName}`,
                source: fs.readFileSync(srcAudio),
              });
            }
          }
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(buildAppVersion()),
  },
  plugins: [react(), midiLibraryPlugin()],
  server: {
    port: 5173,
    open: false,
  },
});
