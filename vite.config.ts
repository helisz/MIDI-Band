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
  size: number;
  mtimeMs: number;
  sourceDir: string;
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
        byFileName.set(fileName, {
          id: `midi-${fileName}`,
          fileName,
          title: cleanMidiTitle(fileName),
          url: `midi/${encodeURIComponent(fileName)}`,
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
                res.setHeader('Content-Type', 'audio/midi');
                res.setHeader('Cache-Control', 'no-cache');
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

      // Ensure any file only inside midi_files/ is also emitted into dist/midi/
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
