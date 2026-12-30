#!/usr/bin/env python3
"""
BAUHAUS MP3 Studio · Local Conversion & Cloud Batch Upload Server
=================================================================
Runs on a dedicated local port (default: http://localhost:5174/) separate from
the BAUHAUS BAND web player (5173). Uses only Python standard library modules
so it boots immediately even before AI dependencies are installed.
"""

from __future__ import annotations

import argparse
import json
import os
import queue
import re
import shutil
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
UI_HTML_PATH = SCRIPT_DIR / "studio_ui.html"
CONVERT_SCRIPT = SCRIPT_DIR / "convert.py"
SETUP_SCRIPT = SCRIPT_DIR / "setup.sh"
VENV_PYTHON = SCRIPT_DIR / ".venv" / "bin" / "python"
STAGING_DIR = SCRIPT_DIR / "staging"
OUTPUT_DIR = SCRIPT_DIR / "output"

SUPABASE_BUCKET = "midi-files"
AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}
MIDI_EXTS = {".mid", ".midi"}


def find_repo_root() -> Path:
    for parent in [SCRIPT_DIR, SCRIPT_DIR.parent, SCRIPT_DIR.parent.parent]:
        if (parent / "package.json").exists():
            return parent
    return SCRIPT_DIR


def load_dotenv(path: Path) -> Dict[str, str]:
    result: Dict[str, str] = {}
    if not path.exists():
        return result
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        result[k.strip()] = v.strip().strip('"').strip("'")
    return result


def get_supabase_config() -> Tuple[str, str]:
    root = find_repo_root()
    env_map = load_dotenv(root / ".env.local")
    if not env_map:
        env_map = load_dotenv(root / ".env")
    url = (os.environ.get("VITE_SUPABASE_URL") or env_map.get("VITE_SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("VITE_SUPABASE_ANON_KEY") or env_map.get("VITE_SUPABASE_ANON_KEY") or ""
    return url, key


def sanitize_filename(name: str) -> str:
    base = Path(name).name
    stem = Path(base).stem
    ext = Path(base).suffix.lower()
    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", stem)
    safe_stem = re.sub(r"_+", "_", safe_stem).strip("_") or "track"
    return f"{safe_stem}{ext}"


def normalize_stem(file_name: str) -> str:
    base = file_name.split("/")[-1]
    without_ext = re.sub(r"\.(mid|midi|mp3|m4a|wav|ogg|aac|flac)$", "", base, flags=re.I)
    without_prefix = re.sub(r"^\d{10,14}_[a-z0-9]{4,8}_", "", without_ext, flags=re.I)
    return re.sub(r"[\s_-]+", " ", without_prefix).strip().lower()


def clean_display_title(file_name: str) -> str:
    stem = Path(file_name).stem
    return re.sub(r"\s+", " ", re.sub(r"[_]+", " ", stem)).strip() or "Untitled"


def get_audio_mime(ext: str) -> str:
    return {
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".aac": "audio/mp4",
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
        ".mid": "audio/midi",
        ".midi": "audio/midi",
    }.get(ext.lower(), "application/octet-stream")


# ---------------------------------------------------------------------------
# Environment Detection
# ---------------------------------------------------------------------------

_env_cache: Dict[str, Any] = {"ts": 0.0, "data": None}
_env_lock = threading.Lock()


def inspect_environment(force: bool = False) -> Dict[str, Any]:
    with _env_lock:
        now = time.time()
        if not force and _env_cache["data"] is not None and (now - _env_cache["ts"]) < 6.0:
            return _env_cache["data"]

        sb_url, sb_key = get_supabase_config()
        ffmpeg_path = shutil.which("ffmpeg")
        if not ffmpeg_path and Path("/opt/homebrew/bin/ffmpeg").exists():
            ffmpeg_path = "/opt/homebrew/bin/ffmpeg"

        venv_exists = VENV_PYTHON.exists()
        worker_py = str(VENV_PYTHON) if venv_exists else sys.executable

        ai_ready = False
        device = "cpu"
        ai_detail = ""
        probe_code = (
            "import demucs, basic_pitch, librosa, pretty_midi, torch; "
            "dev = 'cuda' if torch.cuda.is_available() else "
            "('mps' if (hasattr(torch.backends, 'mps') and torch.backends.mps.is_available()) else 'cpu'); "
            "print(dev)"
        )
        try:
            proc = subprocess.run(
                [worker_py, "-c", probe_code],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=12,
            )
            if proc.returncode == 0:
                ai_ready = True
                device = (proc.stdout.strip().splitlines() or ["cpu"])[-1].strip()
                ai_detail = f"Demucs + Basic Pitch ({device})"
            else:
                err_last = (proc.stderr.strip().splitlines() or ["Missing AI packages"])[-1]
                ai_detail = err_last[:160]
        except Exception as exc:
            ai_detail = str(exc)[:160]

        data = {
            "supabaseConfigured": bool(sb_url and sb_key),
            "supabaseHost": urllib.parse.urlparse(sb_url).netloc if sb_url else "",
            "ffmpegFound": bool(ffmpeg_path),
            "ffmpegPath": ffmpeg_path or "",
            "venvExists": venv_exists,
            "workerPython": worker_py,
            "aiReady": ai_ready and bool(ffmpeg_path),
            "aiPackagesReady": ai_ready,
            "device": device,
            "aiDetail": ai_detail,
        }
        _env_cache["ts"] = now
        _env_cache["data"] = data
        return data


# ---------------------------------------------------------------------------
# Supabase Cloud Storage Helpers (stdlib urllib only)
# ---------------------------------------------------------------------------

def build_ssl_context() -> ssl.SSLContext:
    """Use verified CA bundle (certifi or macOS/Homebrew system CA bundle)."""
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        pass
    for ca_path in (
        "/etc/ssl/cert.pem",
        "/opt/homebrew/etc/openssl@3/cert.pem",
        "/usr/local/etc/openssl@3/cert.pem",
    ):
        if Path(ca_path).exists():
            return ssl.create_default_context(cafile=ca_path)
    return ssl.create_default_context()


SSL_CONTEXT = build_ssl_context()


def supabase_request(
    method: str,
    path_and_query: str,
    body: Optional[bytes] = None,
    content_type: str = "application/json",
    extra_headers: Optional[Dict[str, str]] = None,
    timeout: int = 60,
) -> bytes:
    sb_url, sb_key = get_supabase_config()
    if not sb_url or not sb_key:
        raise RuntimeError("Supabase 未配置：请检查仓库根目录的 .env.local")
    headers = {
        "apikey": sb_key,
        "Authorization": f"Bearer {sb_key}",
        "Content-Type": content_type,
    }
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(
        f"{sb_url}{path_and_query}",
        data=body,
        method=method,
        headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=SSL_CONTEXT) as resp:
            return resp.read()
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase HTTP {err.code}: {detail[:240]}") from err


def list_cloud_tree() -> Dict[str, Any]:
    folder_paths: set[str] = set()
    midi_files: List[Dict[str, Any]] = []
    audio_files: List[Dict[str, Any]] = []

    def walk(prefix: str, depth: int = 0):
        if depth > 8:
            return
        payload = json.dumps(
            {
                "prefix": prefix,
                "limit": 200,
                "offset": 0,
                "sortBy": {"column": "name", "order": "asc"},
            }
        ).encode("utf-8")
        raw = supabase_request("POST", f"/storage/v1/object/list/{SUPABASE_BUCKET}", body=payload)
        entries = json.loads(raw.decode("utf-8"))
        if not isinstance(entries, list):
            return
        for entry in entries:
            name = entry.get("name") or ""
            if not name or name == ".emptyFolderPlaceholder":
                continue
            full_path = f"{prefix}/{name}" if prefix else name
            if entry.get("id") is None:
                folder_paths.add(full_path)
                walk(full_path, depth + 1)
            else:
                ext = Path(name).suffix.lower()
                meta = entry.get("metadata") or {}
                rec = {
                    "name": name,
                    "fullPath": full_path,
                    "folderPath": prefix,
                    "size": int(meta.get("size") or 0),
                    "updatedAt": entry.get("updated_at") or entry.get("created_at") or "",
                }
                if ext in MIDI_EXTS:
                    midi_files.append(rec)
                elif ext in AUDIO_EXTS:
                    audio_files.append(rec)

    walk("")

    # Pair audio with MIDI in the same folder
    audio_by_key: Dict[str, Dict[str, Any]] = {}
    for af in audio_files:
        key = f"{af['folderPath'].lower()}::{normalize_stem(af['name'])}"
        audio_by_key.setdefault(key, af)

    songs_out: List[Dict[str, Any]] = []
    matched_audio_paths: set[str] = set()
    for mf in midi_files:
        key = f"{mf['folderPath'].lower()}::{normalize_stem(mf['name'])}"
        paired = audio_by_key.get(key)
        if paired:
            matched_audio_paths.add(paired["fullPath"])
        songs_out.append(
            {
                "name": mf["name"],
                "title": clean_display_title(mf["name"]),
                "fullPath": mf["fullPath"],
                "folderPath": mf["folderPath"],
                "midiSize": mf["size"],
                "hasOriginalAudio": bool(paired),
                "audioName": paired["name"] if paired else None,
                "audioSize": paired["size"] if paired else 0,
                "updatedAt": mf["updatedAt"],
            }
        )

    orphan_audios = [af for af in audio_files if af["fullPath"] not in matched_audio_paths]

    # Ensure every intermediate ancestor folder exists in the folder list
    all_folders: set[str] = set()
    for fp in list(folder_paths) + [s["folderPath"] for s in songs_out if s["folderPath"]]:
        parts = [p for p in fp.split("/") if p]
        acc = ""
        for part in parts:
            acc = f"{acc}/{part}" if acc else part
            all_folders.add(acc)

    folders_out: List[Dict[str, Any]] = []
    for fp in sorted(all_folders, key=lambda x: x.lower()):
        slash = fp.rfind("/")
        parent = fp[:slash] if slash != -1 else ""
        name = fp[slash + 1 :] if slash != -1 else fp
        prefix_slash = f"{fp}/"
        direct_songs = [s for s in songs_out if s["folderPath"] == fp]
        rec_songs = [
            s for s in songs_out if s["folderPath"] == fp or s["folderPath"].startswith(prefix_slash)
        ]
        folders_out.append(
            {
                "path": fp,
                "name": name,
                "parentPath": parent,
                "depth": fp.count("/"),
                "directCount": len(direct_songs),
                "totalCount": len(rec_songs),
                "pairedCount": sum(1 for s in rec_songs if s["hasOriginalAudio"]),
            }
        )

    return {
        "folders": folders_out,
        "songs": songs_out,
        "orphanAudios": orphan_audios,
        "rootDirectCount": sum(1 for s in songs_out if s["folderPath"] == ""),
        "totalSongs": len(songs_out),
        "totalPaired": sum(1 for s in songs_out if s["hasOriginalAudio"]),
    }


def create_cloud_folder(name: str, parent_path: str = "") -> Dict[str, Any]:
    seg = re.sub(r"[/\\]+", "-", name.strip()).replace("..", "").strip()
    if not seg:
        raise ValueError("文件夹名不能为空")
    clean_parent = parent_path.strip().strip("/")
    full_path = f"{clean_parent}/{seg}" if clean_parent else seg
    placeholder_path = f"{full_path}/.emptyFolderPlaceholder"
    encoded = urllib.parse.quote(placeholder_path, safe="/")
    supabase_request(
        "POST",
        f"/storage/v1/object/{SUPABASE_BUCKET}/{encoded}",
        body=b"",
        content_type="text/plain",
        extra_headers={"x-upsert": "true"},
    )
    # Best-effort DB record in midi_folders
    try:
        supabase_request(
            "POST",
            "/rest/v1/midi_folders",
            body=json.dumps({"name": full_path}).encode("utf-8"),
            extra_headers={"Prefer": "return=minimal"},
        )
    except Exception:
        pass
    return {"path": full_path, "name": seg, "parentPath": clean_parent}


def upload_pair_to_supabase(
    folder_path: str,
    midi_path: Optional[Path],
    audio_path: Optional[Path],
    title: str,
    track_count: Optional[int] = None,
    bpm: Optional[float] = None,
    duration: Optional[float] = None,
    log_cb=None,
) -> Dict[str, Any]:
    clean_folder = folder_path.strip().strip("/")
    uploaded_paths: List[str] = []

    def put_file(local_file: Path):
        safe_name = sanitize_filename(local_file.name)
        storage_path = f"{clean_folder}/{safe_name}" if clean_folder else safe_name
        encoded = urllib.parse.quote(storage_path, safe="/")
        mime = get_audio_mime(local_file.suffix)
        if log_cb:
            size_str = (
                f"{local_file.stat().st_size / 1e6:.2f} MB"
                if local_file.stat().st_size > 200_000
                else f"{local_file.stat().st_size / 1e3:.1f} KB"
            )
            log_cb(f"正在上传 {storage_path} ({size_str})...")
        supabase_request(
            "POST",
            f"/storage/v1/object/{SUPABASE_BUCKET}/{encoded}",
            body=local_file.read_bytes(),
            content_type=mime,
            extra_headers={"x-upsert": "true"},
            timeout=180,
        )
        uploaded_paths.append(storage_path)
        return storage_path, safe_name

    if audio_path and audio_path.exists():
        put_file(audio_path)

    midi_storage_path = None
    if midi_path and midi_path.exists():
        midi_storage_path, safe_midi_name = put_file(midi_path)
        # Best-effort metadata upsert in midi_files table (remove prior duplicate row for same storage_path first)
        try:
            q_path = urllib.parse.quote(midi_storage_path, safe="")
            try:
                supabase_request(
                    "DELETE",
                    f"/rest/v1/midi_files?storage_path=eq.{q_path}",
                    extra_headers={"Prefer": "return=minimal"},
                )
            except Exception:
                pass
            row: Dict[str, Any] = {
                "folder_id": None,
                "title": title or clean_display_title(safe_midi_name),
                "file_name": safe_midi_name,
                "storage_path": midi_storage_path,
                "file_size": midi_path.stat().st_size,
                "time_sig_num": 4,
                "time_sig_den": 4,
            }
            if track_count is not None:
                row["track_count"] = track_count
            if bpm is not None:
                row["bpm"] = round(bpm, 1)
            if duration is not None:
                row["duration"] = round(duration, 2)
            supabase_request(
                "POST",
                "/rest/v1/midi_files",
                body=json.dumps(row).encode("utf-8"),
                extra_headers={"Prefer": "return=minimal"},
            )
        except Exception:
            pass

    if log_cb:
        log_cb(f"上传完成 -> 云端路径: /{clean_folder}")
    return {"uploadedPaths": uploaded_paths, "folderPath": clean_folder}


def remove_storage_paths(paths: List[str]) -> None:
    clean = [p for p in paths if p]
    if not clean:
        return
    supabase_request(
        "DELETE",
        f"/storage/v1/object/{SUPABASE_BUCKET}",
        body=json.dumps({"prefixes": clean}).encode("utf-8"),
        timeout=60,
    )


def delete_cloud_song_complete(midi_full_path: str, audio_full_path: Optional[str] = None) -> Dict[str, Any]:
    """
    Deletes a cloud song and ALL associated data completely:
      1) Storage .mid blob + paired audio blob (and any same-stem audio in same folder)
      2) Matching midi_files DB row(s)
      3) Any matching local staged/converted files in tools/mp3_to_midi/output/ & staging/
    """
    paths = [midi_full_path]
    if audio_full_path:
        paths.append(audio_full_path)
    remove_storage_paths(paths)

    db_deleted = 0
    try:
        q_path = urllib.parse.quote(midi_full_path, safe="")
        supabase_request(
            "DELETE",
            f"/rest/v1/midi_files?storage_path=eq.{q_path}",
            extra_headers={"Prefer": "return=minimal"},
        )
        db_deleted = 1
    except Exception:
        pass

    # Also purge any local staged/converted artifacts sharing the same stem
    local_removed = JOBS.purge_local_files_for_stem(normalize_stem(midi_full_path))
    return {
        "removedStorage": paths,
        "dbDeleted": db_deleted,
        "localRemoved": local_removed,
    }


def scan_cleanup_candidates() -> Dict[str, Any]:
    """
    Scans for orphaned / stale metadata & artifacts across Supabase DB, Supabase Storage,
    and local Studio staging/output directories.
    """
    tree = list_cloud_tree()
    real_midi_paths = {s["fullPath"] for s in tree["songs"]}
    real_folder_paths = {f["path"] for f in tree["folders"]}

    # 1. Orphan or duplicate midi_files DB rows
    orphan_db_files: List[Dict[str, Any]] = []
    try:
        raw_files = supabase_request(
            "GET",
            "/rest/v1/midi_files?select=id,title,file_name,storage_path,file_size,created_at&order=created_at.desc",
        )
        db_rows = json.loads(raw_files.decode("utf-8"))
        seen_valid_paths: set[str] = set()
        if isinstance(db_rows, list):
            for row in db_rows:
                sp = str(row.get("storage_path") or "")
                if sp not in real_midi_paths:
                    orphan_db_files.append(
                        {
                            "id": row.get("id"),
                            "title": row.get("title") or row.get("file_name") or sp,
                            "storagePath": sp,
                            "reason": "Storage 中已删除",
                        }
                    )
                elif sp in seen_valid_paths:
                    orphan_db_files.append(
                        {
                            "id": row.get("id"),
                            "title": row.get("title") or row.get("file_name") or sp,
                            "storagePath": sp,
                            "reason": "数据库重复记录",
                        }
                    )
                else:
                    seen_valid_paths.add(sp)
    except Exception:
        pass

    # 2. Orphan midi_folders DB rows
    orphan_db_folders: List[Dict[str, Any]] = []
    try:
        raw_folders = supabase_request(
            "GET",
            "/rest/v1/midi_folders?select=id,name,created_at",
        )
        db_folders = json.loads(raw_folders.decode("utf-8"))
        if isinstance(db_folders, list):
            for row in db_folders:
                fp = str(row.get("name") or "").strip().strip("/")
                if not fp or fp not in real_folder_paths:
                    orphan_db_folders.append(
                        {
                            "id": row.get("id"),
                            "name": fp or "(empty)",
                            "reason": "Storage 中已无此目录",
                        }
                    )
    except Exception:
        pass

    # 3. Orphan cloud audio files (.mp3/.wav/.m4a/.ogg with no paired .mid in same folder)
    orphan_cloud_audios = [
        {
            "fullPath": af["fullPath"],
            "name": af["name"],
            "folderPath": af["folderPath"],
            "size": af["size"],
            "reason": "同目录无对应 .mid 乐谱",
        }
        for af in tree.get("orphanAudios", [])
    ]

    # 4. Local orphan files in staging/ and output/ not referenced by any current queue job
    local_orphans = JOBS.scan_local_orphans()

    total_bytes = sum(int(x.get("size") or 0) for x in orphan_cloud_audios) + sum(
        int(x.get("size") or 0) for x in local_orphans
    )
    total_count = (
        len(orphan_db_files)
        + len(orphan_db_folders)
        + len(orphan_cloud_audios)
        + len(local_orphans)
    )
    return {
        "orphanDbFiles": orphan_db_files,
        "orphanDbFolders": orphan_db_folders,
        "orphanCloudAudios": orphan_cloud_audios,
        "localOrphans": local_orphans,
        "totalCount": total_count,
        "totalBytes": total_bytes,
    }


def run_cleanup(categories: List[str]) -> Dict[str, Any]:
    scan = scan_cleanup_candidates()
    cat_set = set(categories)
    removed_db_files = 0
    removed_db_folders = 0
    removed_cloud_audios = 0
    removed_local = 0
    reclaimed_bytes = 0

    if "orphanDbFiles" in cat_set:
        for row in scan["orphanDbFiles"]:
            row_id = row.get("id")
            if not row_id:
                continue
            q_id = urllib.parse.quote(str(row_id), safe="")
            supabase_request(
                "DELETE",
                f"/rest/v1/midi_files?id=eq.{q_id}",
                extra_headers={"Prefer": "return=minimal"},
            )
            removed_db_files += 1

    if "orphanDbFolders" in cat_set:
        for row in scan["orphanDbFolders"]:
            row_id = row.get("id")
            if not row_id:
                continue
            q_id = urllib.parse.quote(str(row_id), safe="")
            supabase_request(
                "DELETE",
                f"/rest/v1/midi_folders?id=eq.{q_id}",
                extra_headers={"Prefer": "return=minimal"},
            )
            removed_db_folders += 1

    if "orphanCloudAudios" in cat_set and scan["orphanCloudAudios"]:
        paths = [a["fullPath"] for a in scan["orphanCloudAudios"]]
        remove_storage_paths(paths)
        removed_cloud_audios = len(paths)
        reclaimed_bytes += sum(int(a.get("size") or 0) for a in scan["orphanCloudAudios"])

    if "localOrphans" in cat_set and scan["localOrphans"]:
        removed_local, local_bytes = JOBS.delete_local_orphans(scan["localOrphans"])
        reclaimed_bytes += local_bytes

    return {
        "removedDbFiles": removed_db_files,
        "removedDbFolders": removed_db_folders,
        "removedCloudAudios": removed_cloud_audios,
        "removedLocal": removed_local,
        "reclaimedBytes": reclaimed_bytes,
    }


# ---------------------------------------------------------------------------
# Batch Job Queue & Setup Runner
# ---------------------------------------------------------------------------

@dataclass
class StudioJob:
    id: str
    fileName: str
    title: str
    kind: str  # "audio" (needs AI conversion) | "midi" (direct upload)
    inputPath: str
    size: int
    status: str = "queued"  # queued | converting | converted | uploading | done | error
    stage: str = "等待处理"
    progress: int = 0
    stems: int = 12
    targetFolder: str = ""
    autoUpload: bool = True
    outputMidiPath: Optional[str] = None
    outputAudioPath: Optional[str] = None
    bpm: Optional[float] = None
    duration: Optional[float] = None
    trackCount: Optional[int] = None
    noteCount: Optional[int] = None
    uploadedFolder: Optional[str] = None
    error: Optional[str] = None
    logs: List[str] = field(default_factory=list)
    createdAt: float = field(default_factory=time.time)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "fileName": self.fileName,
            "title": self.title,
            "kind": self.kind,
            "size": self.size,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "stems": self.stems,
            "targetFolder": self.targetFolder,
            "autoUpload": self.autoUpload,
            "hasOutputMidi": bool(self.outputMidiPath and Path(self.outputMidiPath).exists()),
            "bpm": self.bpm,
            "duration": self.duration,
            "trackCount": self.trackCount,
            "noteCount": self.noteCount,
            "uploadedFolder": self.uploadedFolder,
            "error": self.error,
            "logs": self.logs[-40:],
        }


class JobManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: List[StudioJob] = []
        self._work_q: queue.Queue[Tuple[str, str]] = queue.Queue()
        self._worker = threading.Thread(target=self._worker_loop, daemon=True)
        self._worker.start()

        # Setup runner state
        self._setup_lock = threading.Lock()
        self._setup_state: Dict[str, Any] = {
            "running": False,
            "finished": False,
            "exitCode": None,
            "logs": [],
        }

    def list_jobs(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [j.to_dict() for j in self._jobs]

    def get_job(self, job_id: str) -> Optional[StudioJob]:
        with self._lock:
            for j in self._jobs:
                if j.id == job_id:
                    return j
            return None

    def stage_file(self, raw_name: str, data: bytes, target_folder: str = "") -> StudioJob:
        STAGING_DIR.mkdir(parents=True, exist_ok=True)
        safe = sanitize_filename(raw_name)
        ext = Path(safe).suffix.lower()
        if ext not in AUDIO_EXTS and ext not in MIDI_EXTS:
            raise ValueError(f"不支持的文件格式: {ext}（支持 MP3/WAV/M4A/FLAC/OGG/MID）")

        job_id = uuid.uuid4().hex[:10]
        dest = STAGING_DIR / f"{job_id}_{safe}"
        dest.write_bytes(data)

        is_midi = ext in MIDI_EXTS
        job = StudioJob(
            id=job_id,
            fileName=safe,
            title=clean_display_title(raw_name),
            kind="midi" if is_midi else "audio",
            inputPath=str(dest),
            size=len(data),
            status="converted" if is_midi else "queued",
            stage="可直接上传" if is_midi else "等待转换",
            progress=100 if is_midi else 0,
            targetFolder=target_folder.strip().strip("/"),
            outputMidiPath=str(dest) if is_midi else None,
        )
        with self._lock:
            self._jobs.append(job)
        return job

    def _sync_output_filenames(self, job: StudioJob) -> None:
        """Aligns generated .mid and paired audio filenames on disk with job.fileName."""
        new_stem = Path(job.fileName).stem
        if job.outputMidiPath:
            old_m = Path(job.outputMidiPath)
            if old_m.exists() and old_m.parent == OUTPUT_DIR:
                target_m = OUTPUT_DIR / f"{new_stem}.mid"
                if old_m.resolve() != target_m.resolve():
                    shutil.move(str(old_m), str(target_m))
                    job.outputMidiPath = str(target_m)
        if job.outputAudioPath:
            old_a = Path(job.outputAudioPath)
            if old_a.exists() and old_a.parent == OUTPUT_DIR:
                target_a = OUTPUT_DIR / f"{new_stem}{old_a.suffix.lower()}"
                if old_a.resolve() != target_a.resolve():
                    shutil.move(str(old_a), str(target_a))
                    job.outputAudioPath = str(target_a)

    def rename_job(self, job_id: str, raw_title: str) -> StudioJob:
        cleaned = re.sub(r"\.(mp3|wav|m4a|flac|ogg|aac|mid|midi)$", "", raw_title.strip(), flags=re.I).strip()
        if not cleaned:
            raise ValueError("名称不能为空")

        with self._lock:
            target: Optional[StudioJob] = None
            for j in self._jobs:
                if j.id == job_id:
                    target = j
                    break
            if not target:
                raise ValueError("任务不存在")
            if target.status == "uploading":
                raise RuntimeError("正在上传中，暂无法改名")

            orig_ext = Path(target.fileName).suffix.lower() or (".mid" if target.kind == "midi" else ".mp3")
            ascii_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", cleaned)
            ascii_stem = re.sub(r"_+", "_", ascii_stem).strip("_")
            if ascii_stem:
                new_file_name = f"{ascii_stem}{orig_ext}"
            else:
                # Preserve ASCII storage stem when user enters non-ASCII display title (e.g. Chinese)
                existing_stem = Path(target.fileName).stem or f"track_{target.id}"
                new_file_name = f"{existing_stem}{orig_ext}"

            target.title = cleaned
            target.fileName = new_file_name
            if target.status in ("converted", "done", "error"):
                self._sync_output_filenames(target)
            target.logs.append(f"已改名为：{cleaned} ({new_file_name})")
            return target

    def _cleanup_job_files_unlocked(self, job: StudioJob) -> None:
        """Removes staged input, local converted .mid/.mp3 outputs, and temp dirs for a deleted job."""
        active_paths: set[str] = set()
        for other in self._jobs:
            if other.id == job.id:
                continue
            for p in (other.inputPath, other.outputMidiPath, other.outputAudioPath):
                if p:
                    try:
                        active_paths.add(str(Path(p).resolve()))
                    except Exception:
                        pass

        for p_str in (job.inputPath, job.outputMidiPath, job.outputAudioPath):
            if not p_str:
                continue
            try:
                p = Path(p_str).resolve()
                if str(p) in active_paths:
                    continue
                if p.exists() and (STAGING_DIR.resolve() in p.parents or OUTPUT_DIR.resolve() in p.parents):
                    p.unlink(missing_ok=True)
            except Exception:
                pass
        shutil.rmtree(OUTPUT_DIR / f"_in_{job.id}", ignore_errors=True)

    def scan_local_orphans(self) -> List[Dict[str, Any]]:
        """Lists local files/dirs under staging/ and output/ not referenced by any job in the queue."""
        referenced: set[str] = set()
        active_ids: set[str] = set()
        with self._lock:
            for j in self._jobs:
                active_ids.add(j.id)
                for p in (j.inputPath, j.outputMidiPath, j.outputAudioPath):
                    if p:
                        try:
                            referenced.add(str(Path(p).resolve()))
                        except Exception:
                            pass

        orphans: List[Dict[str, Any]] = []
        for root_label, root_dir in (("output", OUTPUT_DIR), ("staging", STAGING_DIR)):
            if not root_dir.exists():
                continue
            for entry in sorted(root_dir.iterdir(), key=lambda x: x.name.lower()):
                if entry.name.startswith("."):
                    continue
                try:
                    resolved = str(entry.resolve())
                except Exception:
                    continue
                if entry.is_dir():
                    if entry.name.startswith("_in_") and entry.name[4:] in active_ids:
                        continue
                    size = sum(f.stat().st_size for f in entry.rglob("*") if f.is_file())
                    orphans.append(
                        {
                            "path": resolved,
                            "display": f"{root_label}/{entry.name}/",
                            "isDir": True,
                            "size": size,
                            "reason": "本地废弃临时目录",
                        }
                    )
                else:
                    if resolved in referenced:
                        continue
                    orphans.append(
                        {
                            "path": resolved,
                            "display": f"{root_label}/{entry.name}",
                            "isDir": False,
                            "size": entry.stat().st_size,
                            "reason": "本地废弃转换/缓存文件（已不在队列中）",
                        }
                    )
        return orphans

    def delete_local_orphans(self, items: List[Dict[str, Any]]) -> Tuple[int, int]:
        removed = 0
        reclaimed = 0
        allowed_roots = (STAGING_DIR.resolve(), OUTPUT_DIR.resolve())
        for item in items:
            try:
                p = Path(item["path"]).resolve()
                if not any(r in p.parents for r in allowed_roots):
                    continue
                if not p.exists():
                    continue
                sz = int(item.get("size") or 0)
                if p.is_dir():
                    shutil.rmtree(p, ignore_errors=True)
                else:
                    p.unlink(missing_ok=True)
                removed += 1
                reclaimed += sz
            except Exception:
                pass
        return removed, reclaimed

    def purge_local_files_for_stem(self, norm_stem: str) -> int:
        if not norm_stem:
            return 0
        referenced: set[str] = set()
        with self._lock:
            for j in self._jobs:
                if j.status in ("converting", "uploading"):
                    for p in (j.inputPath, j.outputMidiPath, j.outputAudioPath):
                        if p:
                            try:
                                referenced.add(str(Path(p).resolve()))
                            except Exception:
                                pass
        removed = 0
        for root_dir in (OUTPUT_DIR, STAGING_DIR):
            if not root_dir.exists():
                continue
            for entry in root_dir.iterdir():
                if not entry.is_file():
                    continue
                try:
                    if str(entry.resolve()) in referenced:
                        continue
                    # Strip optional 10-char job id prefix in staging/ before stem comparison
                    clean_name = re.sub(r"^[0-9a-f]{10}_", "", entry.name, flags=re.I)
                    if normalize_stem(clean_name) == norm_stem:
                        entry.unlink(missing_ok=True)
                        removed += 1
                except Exception:
                    pass
        return removed

    def remove_job(self, job_id: str) -> bool:
        with self._lock:
            for idx, j in enumerate(self._jobs):
                if j.id == job_id:
                    if j.status in ("converting", "uploading"):
                        raise RuntimeError("正在处理的任务无法删除")
                    self._jobs.pop(idx)
                    self._cleanup_job_files_unlocked(j)
                    return True
        return False

    def clear_finished(self) -> int:
        removed = 0
        with self._lock:
            kept: List[StudioJob] = []
            for j in self._jobs:
                if j.status in ("done", "error"):
                    removed += 1
                    self._cleanup_job_files_unlocked(j)
                else:
                    kept.append(j)
            self._jobs = kept
        return removed

    def enqueue_convert(
        self,
        job_ids: Optional[List[str]],
        stems: int,
        target_folder: str,
        auto_upload: bool = True,
    ) -> int:
        clean_folder = target_folder.strip().strip("/")
        count = 0
        with self._lock:
            for j in self._jobs:
                if job_ids is not None and j.id not in job_ids:
                    continue
                if j.status in ("converting", "uploading"):
                    continue
                j.stems = stems if stems in (4, 6, 12) else 12
                j.targetFolder = clean_folder
                j.autoUpload = True
                j.error = None
                if j.kind == "midi":
                    j.status = "queued"
                    j.stage = "排队上传..."
                    self._work_q.put(("upload", j.id))
                    count += 1
                else:
                    if j.status in ("queued", "error", "converted", "done"):
                        j.status = "queued"
                        j.stage = "排队等待转换..."
                        j.progress = 2
                        self._work_q.put(("convert", j.id))
                        count += 1
        return count

    def enqueue_upload(self, job_ids: Optional[List[str]], target_folder: str) -> int:
        clean_folder = target_folder.strip().strip("/")
        count = 0
        with self._lock:
            for j in self._jobs:
                if job_ids is not None and j.id not in job_ids:
                    continue
                if j.status in ("converting", "uploading"):
                    continue
                if not j.outputMidiPath or not Path(j.outputMidiPath).exists():
                    continue
                j.targetFolder = clean_folder
                j.error = None
                j.stage = "排队上传..."
                self._work_q.put(("upload", j.id))
                count += 1
        return count

    def _append_log(self, job: StudioJob, line: str) -> None:
        with self._lock:
            job.logs.append(line)
            if len(job.logs) > 120:
                job.logs = job.logs[-120:]

    def _worker_loop(self) -> None:
        while True:
            action, job_id = self._work_q.get()
            try:
                job = self.get_job(job_id)
                if not job:
                    continue
                if action == "convert":
                    self._run_convert_job(job)
                elif action == "upload":
                    self._run_upload_job(job)
            except Exception as exc:
                job = self.get_job(job_id)
                if job:
                    with self._lock:
                        job.status = "error"
                        job.stage = "失败"
                        job.error = str(exc)
                    self._append_log(job, f"ERROR: {exc}")
            finally:
                self._work_q.task_done()

    def _run_convert_job(self, job: StudioJob) -> None:
        env_info = inspect_environment(force=True)
        if not env_info["aiReady"]:
            raise RuntimeError(
                "本机 AI 转换环境尚未就绪，请先点击顶部「一键安装 AI 环境」按钮。"
            )

        with self._lock:
            job.status = "converting"
            job.stage = "检测 BPM 与音频信息..."
            job.progress = 8
            job.logs = []

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        # Copy staged file with clean name (without job_id prefix) into a dedicated work dir so output filenames stay clean
        with self._lock:
            start_file_name = job.fileName
        work_in_dir = OUTPUT_DIR / f"_in_{job.id}"
        work_in_dir.mkdir(parents=True, exist_ok=True)
        clean_input = work_in_dir / start_file_name
        shutil.copy2(job.inputPath, clean_input)

        cmd = [
            env_info["workerPython"],
            "-u",
            str(CONVERT_SCRIPT),
            str(clean_input),
            "-o",
            str(OUTPUT_DIR),
            "--stems",
            str(job.stems),
        ]
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        if "/opt/homebrew/bin" not in env.get("PATH", ""):
            env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{env.get('PATH', '')}"

        mode_desc = "12 轨大乐队模式" if job.stems == 12 else f"{job.stems} 轨模型"
        self._append_log(job, f"启动转换 ({mode_desc} · 设备 {env_info['device']})...")
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            env=env,
        )

        stem_progress = 42
        assert proc.stdout is not None
        for raw_line in proc.stdout:
            line = raw_line.rstrip()
            if not line:
                continue
            self._append_log(job, line)

            # Parse structured progress hints from convert.py stdout
            m_meta = re.search(r"Detected BPM=([0-9.]+),\s*Duration=([0-9.]+)s", line)
            if m_meta:
                with self._lock:
                    job.bpm = float(m_meta.group(1))
                    job.duration = float(m_meta.group(2))
                    job.progress = 15
                    job.stage = f"Demucs AI 分轨中 ({job.bpm:.0f} BPM)..."
                continue

            if "[Demucs]" in line:
                with self._lock:
                    job.progress = max(job.progress, 22)
                    job.stage = "Demucs AI 分轨中（首次运行会自动下载模型）..."
            elif "[MIDI] Transcribing" in line:
                stem_name = line.split("Transcribing", 1)[-1].strip().split()[0]
                stem_progress = min(82, stem_progress + 8)
                with self._lock:
                    job.progress = max(job.progress, stem_progress)
                    job.stage = f"Basic Pitch 转谱: {stem_name}..."
            elif "[Drum] Classifying" in line:
                with self._lock:
                    job.progress = max(job.progress, 86)
                    job.stage = "分析鼓组节奏 (KK/SN/TM/HH/CY)..."
            elif "[Saved]" in line:
                m_saved = re.search(r"\[Saved\]\s+(.+\.mid)\s+\((\d+)\s+tracks,\s+(\d+)\s+total notes\)", line)
                if m_saved:
                    with self._lock:
                        job.outputMidiPath = m_saved.group(1).strip()
                        job.trackCount = int(m_saved.group(2))
                        job.noteCount = int(m_saved.group(3))
                        job.progress = 92
                        job.stage = f"已生成 {job.trackCount} 轨 MIDI"
            elif "[Paired]" in line:
                paired_path = line.split("[Paired]", 1)[-1].strip()
                with self._lock:
                    job.outputAudioPath = paired_path

        rc = proc.wait()
        shutil.rmtree(work_in_dir, ignore_errors=True)
        if rc != 0:
            raise RuntimeError(f"转换进程异常退出 (exit={rc})，请展开日志查看详情")

        # Fallback path resolution if stdout parsing missed [Saved]
        start_stem = Path(start_file_name).stem
        if not job.outputMidiPath:
            candidate = OUTPUT_DIR / f"{start_stem}.mid"
            if candidate.exists():
                job.outputMidiPath = str(candidate)
        if not job.outputAudioPath:
            candidate_audio = OUTPUT_DIR / start_file_name
            if candidate_audio.exists():
                job.outputAudioPath = str(candidate_audio)

        # If the user renamed the song while conversion was running, align output files now before upload!
        with self._lock:
            self._sync_output_filenames(job)

        if job.autoUpload:
            self._run_upload_job(job)
        else:
            with self._lock:
                job.status = "converted"
                job.progress = 100
                job.stage = "转换完成（待上传）"

    def _run_upload_job(self, job: StudioJob) -> None:
        with self._lock:
            job.status = "uploading"
            job.progress = max(job.progress, 94)
            job.stage = f"正在上传至 /{job.targetFolder}..."

        midi_p = Path(job.outputMidiPath) if job.outputMidiPath else None
        audio_p = Path(job.outputAudioPath) if job.outputAudioPath else None
        upload_pair_to_supabase(
            folder_path=job.targetFolder,
            midi_path=midi_p,
            audio_path=audio_p,
            title=job.title,
            track_count=job.trackCount,
            bpm=job.bpm,
            duration=job.duration,
            log_cb=lambda msg: self._append_log(job, msg),
        )
        with self._lock:
            job.status = "done"
            job.progress = 100
            job.uploadedFolder = job.targetFolder
            job.stage = f"已上传至 /{job.targetFolder or '根目录'}"

    # --- One-click AI setup runner ---
    def get_setup_status(self) -> Dict[str, Any]:
        with self._setup_lock:
            return {
                "running": self._setup_state["running"],
                "finished": self._setup_state["finished"],
                "exitCode": self._setup_state["exitCode"],
                "logs": self._setup_state["logs"][-80:],
            }

    def start_setup(self) -> bool:
        with self._setup_lock:
            if self._setup_state["running"]:
                return False
            self._setup_state = {
                "running": True,
                "finished": False,
                "exitCode": None,
                "logs": ["开始执行 tools/mp3_to_midi/setup.sh（首次安装约需 2~5 分钟）..."],
            }

        def runner():
            env = os.environ.copy()
            if "/opt/homebrew/bin" not in env.get("PATH", ""):
                env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{env.get('PATH', '')}"
            proc = subprocess.Popen(
                ["bash", str(SETUP_SCRIPT)],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                env=env,
            )
            assert proc.stdout is not None
            for line in proc.stdout:
                txt = line.rstrip()
                if not txt:
                    continue
                with self._setup_lock:
                    self._setup_state["logs"].append(txt)
                    if len(self._setup_state["logs"]) > 200:
                        self._setup_state["logs"] = self._setup_state["logs"][-200:]
            rc = proc.wait()
            with self._setup_lock:
                self._setup_state["running"] = False
                self._setup_state["finished"] = True
                self._setup_state["exitCode"] = rc
                self._setup_state["logs"].append(
                    "环境安装完成！现在可以直接开始批量转换。" if rc == 0 else f"安装退出，错误码 {rc}"
                )
            inspect_environment(force=True)

        threading.Thread(target=runner, daemon=True).start()
        return True


JOBS = JobManager()


# ---------------------------------------------------------------------------
# HTTP Request Handler
# ---------------------------------------------------------------------------

class StudioHandler(BaseHTTPRequestHandler):
    server_version = "BauhausMP3Studio/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        # Keep terminal quiet unless error status
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    def _send_json(self, payload: Any, status: int = 200) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/" or path == "/index.html":
            if not UI_HTML_PATH.exists():
                self.send_error(HTTPStatus.NOT_FOUND, "studio_ui.html missing")
                return
            html = UI_HTML_PATH.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(html)
            return

        if path == "/api/status":
            qs = urllib.parse.parse_qs(parsed.query)
            force = qs.get("force", ["0"])[0] == "1"
            self._send_json(
                {
                    "env": inspect_environment(force=force),
                    "setup": JOBS.get_setup_status(),
                    "jobCount": len(JOBS.list_jobs()),
                }
            )
            return

        if path == "/api/cloud/tree":
            try:
                self._send_json(list_cloud_tree())
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=500)
            return

        if path == "/api/jobs":
            self._send_json({"jobs": JOBS.list_jobs()})
            return

        if path == "/api/setup/status":
            self._send_json(JOBS.get_setup_status())
            return

        if path == "/api/cleanup/scan":
            try:
                self._send_json(scan_cleanup_candidates())
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=500)
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            if path == "/api/cloud/folders":
                body = self._read_json()
                created = create_cloud_folder(
                    name=str(body.get("name") or ""),
                    parent_path=str(body.get("parentPath") or ""),
                )
                self._send_json(created, status=201)
                return

            if path == "/api/files/stage":
                qs = urllib.parse.parse_qs(parsed.query)
                raw_name = urllib.parse.unquote(qs.get("name", ["track.mp3"])[0])
                target_folder = urllib.parse.unquote(qs.get("folder", [""])[0])
                length = int(self.headers.get("Content-Length") or 0)
                if length <= 0:
                    raise ValueError("空文件")
                if length > 150 * 1024 * 1024:
                    raise ValueError("单个文件不能超过 150 MB")
                data = self.rfile.read(length)
                job = JOBS.stage_file(raw_name, data, target_folder=target_folder)
                self._send_json({"job": job.to_dict()}, status=201)
                return

            if path == "/api/jobs/start":
                body = self._read_json()
                ids = body.get("jobIds")
                stems = int(body.get("stems") or 12)
                folder = str(body.get("targetFolder") or "")
                auto_upload = bool(body.get("autoUpload", True))
                started = JOBS.enqueue_convert(ids, stems=stems, target_folder=folder, auto_upload=auto_upload)
                self._send_json({"started": started, "jobs": JOBS.list_jobs()})
                return

            if path == "/api/jobs/upload":
                body = self._read_json()
                ids = body.get("jobIds")
                folder = str(body.get("targetFolder") or "")
                started = JOBS.enqueue_upload(ids, target_folder=folder)
                self._send_json({"started": started, "jobs": JOBS.list_jobs()})
                return

            if path == "/api/jobs/clear":
                removed = JOBS.clear_finished()
                self._send_json({"removed": removed, "jobs": JOBS.list_jobs()})
                return

            if path == "/api/setup/run":
                started = JOBS.start_setup()
                self._send_json({"started": started, "setup": JOBS.get_setup_status()})
                return

            if path == "/api/cleanup/run":
                body = self._read_json()
                cats = body.get("categories")
                if not isinstance(cats, list):
                    cats = ["orphanDbFiles", "orphanDbFolders", "orphanCloudAudios", "localOrphans"]
                res = run_cleanup([str(c) for c in cats])
                self._send_json(res)
                return

            if path == "/api/cloud/songs/delete":
                body = self._read_json()
                midi_path = str(body.get("fullPath") or "").strip()
                audio_path = str(body.get("audioFullPath") or "").strip() or None
                if not midi_path:
                    raise ValueError("缺少曲目路径")
                res = delete_cloud_song_complete(midi_path, audio_path)
                self._send_json(res)
                return

            if path.startswith("/api/jobs/") and path.endswith("/rename"):
                job_id = path[len("/api/jobs/") : -len("/rename")].strip("/")
                body = self._read_json()
                job = JOBS.rename_job(job_id, str(body.get("title") or ""))
                self._send_json({"job": job.to_dict(), "jobs": JOBS.list_jobs()})
                return

            self.send_error(HTTPStatus.NOT_FOUND)
        except Exception as exc:
            self._send_json({"error": str(exc)}, status=400)

    def do_PATCH(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/jobs/"):
            job_id = parsed.path[len("/api/jobs/") :].strip("/")
            try:
                body = self._read_json()
                job = JOBS.rename_job(job_id, str(body.get("title") or ""))
                self._send_json({"job": job.to_dict(), "jobs": JOBS.list_jobs()})
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=400)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/jobs/"):
            job_id = parsed.path[len("/api/jobs/") :].strip("/")
            try:
                ok = JOBS.remove_job(job_id)
                self._send_json({"removed": ok, "jobs": JOBS.list_jobs()})
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=400)
            return
        self.send_error(HTTPStatus.NOT_FOUND)


def main() -> int:
    parser = argparse.ArgumentParser(description="BAUHAUS MP3 Studio local web UI server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=5174, help="Bind port (default: 5174)")
    args = parser.parse_args()

    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    server = ThreadingHTTPServer((args.host, args.port), StudioHandler)
    print(f"\n  BAUHAUS MP3 STUDIO running at http://localhost:{args.port}/\n", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down BAUHAUS MP3 Studio...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
