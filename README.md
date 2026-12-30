# BAUHAUS BAND · MIDI 几何猫狗乐队

一个包豪斯（Bauhaus）海报风格的交互式 **MIDI 多音轨可视化与猫狗乐队舞台播放器**。  
导入任意 `.mid` / `.midi` 文件，或将 MIDI 放入 `midi_files/` 目录，浏览器会自动解析音轨、匹配乐器模板与合成音色，并在 Web Audio 单一主时钟驱动下呈现 60fps 音画同步演出。

- **在线演示**：https://helisz.github.io/MIDI-Band/

---

## 核心特性

### 动态猫狗乐队舞台
- **按音轨动态上场（上限 16 位）**：1 条有效音轨对应 1 位猫/狗演员，自动按人数切换 **1 排（1–3 人）/ 2 排（4–8 人）/ 3 排（9–16 人）**，并带有平滑动态镜头缩放（人少拉近特写、人多拉远看全貌）。
- **15 套乐器动画模板**：覆盖古典、爵士、摇滚、流行与电子风格——
  `小提琴 Violin` · `大提琴 Cello` · `吉他 Guitar` · `贝斯 Bass` · `主唱 / 人声 Vocal` · `铜管 Brass` · `萨克斯 Sax` · `长笛 / 木管 Woodwind` · `键盘 / 钢琴 Keys` · `电钢琴 E-Piano` · `潮流合成垫 / DJ Synth` · `颤音琴 Vibes` · `竖琴 Harp` · `打击乐 / 铃鼓 Perc` · `架子鼓 Drums`。
- **BPM 严格同步**：所有演奏动作（拉弓、扫弦、摇铃、敲鼓、呼吸摇摆、音名浮动）与台下两层听众的律动均绑定到连续节拍时钟，实时跟随乐曲中途变速与播放倍速（`0.75x–1.5x`）。
- **舞台聚光灯交互**：点击任意乐手即可投射顶棚聚光光束与地面光环，在右侧面板实时切换物种（猫/狗）、毛色、眼型、10 种配饰、服饰与音轨绑定；点击舞台空白处取消聚光。

### 卷帘（Piano Roll）与 5 轨鼓组
- 左侧高亮音符采用**无背景主题色文字 + 短线指向对应音高轨**，与静态 `C1–C7` 刻度分列不重叠；鼓组支持 `KK / SN / TM / HH / CY` 五轨实时点亮。
- `ROLL` 标题栏右端内置对数水平时间轴缩放滑块（**`0.08x – 3.0x`**），仅缩放水平宽度、纵轴高度保持不变。
- Band 与 Roll 之间提供 `100px` 低调短横杠，可上下拖拽自由分配两者高度比例。
- 点击或拖拽卷帘/加粗进度条即可实时跳转播放进度。

### 多套整体 MIDI 音色与混音台
- 支持 6 套全局音色风格，播放中可实时切换：
  - **自动乐队 Auto Band**（按单轨自动匹配，支持单轨微调）
  - **温暖爵士 Lo-Fi Jazz**
  - **8-Bit 芯片 Chiptune**
  - **合成浪潮 Synthwave**
  - **八音盒 Music Box**
  - **室内管弦 Chamber**
- 单轨支持静音（`M`）、独奏（`S`）、音量调节与独立合成器预设覆盖。

### 自动曲库扫描与不重复解析缓存
- 自定义 Vite 插件在开发与构建时自动扫描 `midi_files/` 与 `public/midi/` 下的全部 `.mid/.midi` 文件，生成 `midi-manifest.json`。
- 采用 **内存 + IndexedDB 两级缓存**（按文件名 + 大小 + 修改时间指纹），已解析曲目秒开复用，绝不重复解析；同时记住上次选中的曲目（无记录默认第一首）。
- 自定义包豪斯风格曲库与音色下拉菜单，并支持拖拽上传本地 `.mid` 文件。

### 桌面端 & 手机端响应式
- 桌面端单行三段式工具栏 + 固定右侧配置抽屉。
- 手机端自动切换为双行大触控顶栏，配置菜单以 **3/4 屏宽（`75vw`）右侧滑出抽屉**呈现，支持独立上下滚动。

---

## 技术栈

- **React 18** + **TypeScript** + **Vite 6**
- **Tone.js**（Web Audio 合成与高精度主时钟调度）
- **@tonejs/midi**（MIDI 解析与 GM 音色编号识别）
- **Canvas 2D**（60fps Piano Roll 与几何粒子特效）
- **SVG**（零 React 重渲染的直接 DOM 60fps 舞台角色动画）
- **lucide-react**

---

## 本地开发与构建

```bash
# 安装依赖
npm install

# 启动开发服务器（自动扫描 midi_files/ 与 public/midi/）
npm run dev

# 类型检查与生产构建（输出到 dist/，含 midi-manifest.json）
npm run build

# 本地预览构建产物
npm run preview
```

### 添加自定义 MIDI 曲目
直接将 `.mid` / `.midi` 文件放入 `midi_files/` 目录：
- 开发模式下点击顶部曲目菜单中的 **「扫描目录」** 即可识别并仅解析新增文件；
- 推送到 `main` 分支后，GitHub Actions 会自动重新构建并发布到 GitHub Pages。

---

## GitHub Pages 部署说明

仓库已内置 [.github/workflows/deploy.yml](.github/workflows/deploy.yml) 自动部署工作流，且 Vite 已配置相对路径 `base: './'` 适配子路径。

首次启用只需在 GitHub 仓库页面完成一步设置：
1. 打开 **Settings → Pages**
2. 在 **Build and deployment → Source** 中选择 **GitHub Actions**
3. 之后每次 `push` 到 `main` 分支会自动构建并部署至 `https://helisz.github.io/MIDI-Band/`
