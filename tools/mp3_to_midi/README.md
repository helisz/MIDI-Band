# MP3 → Multi-Track MIDI Converter (BAUHAUS BAND)

本地 AI 音频分轨转谱工具：把任意普通 `.mp3` / `.wav` / `.m4a` 自动拆成多声部乐器（人声、钢琴、吉他、贝斯、合成器、鼓组）并生成标准多轨 `.mid`，同时保留原声 `.mp3` 上传到你的 **Supabase Cloud Library**。

线上网页端读取到同目录同名的 `.mp3` + `.mid` 时，会自动：
- 🎵 **默认播放原版 MP3**（保留真实人声和乐器质感）
- 🐱🐶 **由多轨 MIDI 精准驱动猫狗乐队动画、智能聚焦镜头和底部 Piano Roll**
- 🎛️ 随时可在进度条右侧或「Studio → Tracks」一键切换 **「原声 MP3 / MIDI 合成」**

---

## 方式一：本地图形界面工作台（推荐，独立端口 5174）

在项目根目录运行：

```bash
npm run studio
```

浏览器打开 **`http://localhost:5174/`**：
- 左侧实时查看 Supabase 云端多级目录与已有曲目，点选任意目录作为上传目标（也可直接新建目录）；
- 首次使用时若未安装本机 AI 环境，点击顶部 **「一键安装 AI 环境 (setup.sh)」** 即可在网页里自动完成安装；
- 右侧直接拖入多个 `.mp3` / `.wav` / `.m4a`（或 `.mid`），点击 **「批量转换并上传」** 即可自动分轨并成对上传到选中云端路径。

---

## 方式二：命令行工具

### 1. 首次安装环境（仅需运行一次）

在项目根目录执行：

```bash
chmod +x tools/mp3_to_midi/setup.sh
./tools/mp3_to_midi/setup.sh
```

脚本会自动通过 Homebrew 补齐 `ffmpeg` 和 `python@3.11`，并在 `tools/mp3_to_midi/.venv` 内安装 `demucs`、`basic-pitch[onnx]`、`librosa`、`pretty_midi`（不污染系统 Python）。

---

## 2. 转换并一键上传到云端曲库

```bash
tools/mp3_to_midi/.venv/bin/python tools/mp3_to_midi/convert.py \
  "/path/to/你的歌曲.mp3" \
  --upload \
  --folder "Pop"
```

- 会自动读取仓库根目录的 `.env.local`（`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`）；
- 同时上传 `Pop/你的歌曲.mp3` 和 `Pop/你的歌曲.mid` 到 Supabase `midi-files` 桶；
- 打开网页刷新云曲库，就会看到带 **`MP3` / `原声`** 徽章的新曲目！

---

## 3. 常用选项

| 参数 | 说明 |
| :--- | :--- |
| `input` | 单个音频文件，或包含多个 `.mp3` 的文件夹（自动批量处理） |
| `--stems 12` / `6` / `4` | 默认 `12`（大乐队模式：`htdemucs_6s` 6 轨分轨 + 智能声部/纹理拆分，最高 12 轨，含主唱/和声、钢琴高/低音、主音/节奏吉他、小提琴/大提琴/铜管合成器/竖琴、贝斯、鼓组/镲片）；`6` 为标准 6 轨；`4` 速度最快 |
| `--device auto\|mps\|cpu` | Mac Apple Silicon 默认自动启用 `mps` 加速 |
| `-o ./midi_files` | 直接输出到局部 `midi_files/` 目录用于 `npm run dev` 本地试听 |
| `--upload --folder "Classic"` | 转换完成后直接上传成对 `.mp3` + `.mid` 到指定云端目录 |
| `--keep-stems` | 额外保留分离出来的各乐器 `.wav` 轨方便排查 |

> 也可以不通过命令行上传：把转换后生成的 `.mid` 和 `.mp3` **同时选中**，直接拖进网页窗口本地试听，或在 Cloud Library 点击 **Upload** 一起上传。
