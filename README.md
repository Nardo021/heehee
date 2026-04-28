# HeeHee 远程控制播放

控制端是 Web（Express + Socket.io），客户端是 **Windows 上的可执行/脚本**，通过 **mpv** 播本地/内置的 MP3，并可远程调音量、静音、输出设备。

| 部分 | 说明 |
| --- | --- |
| **控制端** `server/` | 设环境变量 `HEEHEE_TOKEN` 时，在网页「连接密钥」中填**同一**值。 |
| **客户端** `client/` | 控制端 **URL** 与 **Token** 写在 `client/src/config.js` 的 `SERVER_URL`、`TOKEN`，**不**用环境变量改这两项。正式运行本机为 **Windows**；开发时可在非 Windows 上试连。 |

**目录 / 自启动**（Windows）：勿依赖 Session 0 的「系统服务」播放到用户声卡。**推荐：** 在 **`heehee.exe`**（或已从下载目录拷贝到 **`%AppData%\HeeHee\`** 后）运行 **`heehee.exe --install-startup`**——会生成 **`%AppData%\HeeHee\HeeHeeStart.ps1`**，并由 **schtasks「用户登录」(ONLOGON)** 在用户会话里拉起客户端（mpv 能听到本机声卡）。计划任务会通过 **PowerShell** `Start-Process -WindowStyle Hidden` 启动，**尽量不弹控制台**。`node` 直跑可选用 `install-service`，pkg 不推荐用 SYSTEM 系统服务指望本机扬声器。  

**进程与窗口**：[pkg](https://github.com/vercel/pkg) 打出的 `heehee.exe` 可能仍带**控制台**（取决于 Node 可执行子系统），若需无黑窗，可在有 Visual Studio 工具链的机器上尝试对产物执行 `editbin /SUBSYSTEM:WINDOWS`（**需自测**）。**任务管理器**中「应用/后台」分组**无**系统保证。  

**日志**：无 TTY 时，部分 **mpv 错误** 会追加到**数据目录**下的 `heehee.log`（通常 `%AppData%\HeeHee\`）。

**单文件客户端**：`npm run build:client:win` 产出的 **`dist/heehee.exe` 为唯一**需分发的可执行文件；**default.mp3** 在构建时由 `client/assets/default.mp3` 打进 exe（见下）。

---

## 先决条件

- **Node.js 18+**（本仓库、控制端部署、构建 exe 时均需）
- **客户端运行机（Windows）** 上需能使用 **mpv**（安装进 PATH，或与 **`heehee.exe` 同目录** 放 `mpv.exe`；或设环境变量 `HEEHEE_MPV`）

---

## 控制端：本地/部署运行

在仓库**根目录**：

```bash
cd heehee
npm run install:all
# 可选
export HEEHEE_TOKEN=你的密钥
npm run server
```

浏览器打开 `http://localhost:3840`（或 `http://<局域网IP>:3840`）。已设置 `HEEHEE_TOKEN` 时，在页内填**连接密钥**后点「连接」；有终端上线后可选机控制。

目标机解压缩包部署时：需有 Node 18+，在解压后目录的上级执行 `node server/src/index.js`；同样可配 `HEEHEE_TOKEN`。

---

## 客户端：配置

**固定配置（只改源码，不用环境变量覆盖 URL/Token）**

编辑 **`client/src/config.js`** 中的 `SERVER_URL`、`TOKEN`，须与服务器上 `HEEHEE_TOKEN` 一致；未开鉴权时 `TOKEN` 可留 `''`。修改后需重新 `npm run client` 或**重新打 exe**。

**可选：环境变量或 `client/.env`（仅开发/辅助项）**

| 变量 | 含义 |
| --- | --- |
| `HEEHEE_CLIENT_ID` / `HEEHEE_CLIENT_NAME` | 固定客户端 id / 显示名 |
| `HEEHEE_MPV` | mpv 可执行文件路径 |
| `HEEHEE_RELOCATE=1` | 非 pkg 时把 `assets` 同步到 `%AppData%\HeeHee\` 并设隐藏属性 |
| `HEEHEE_SILENT=0` | 在 Windows 上仍输出控制台日志（当进程无 TTY 时默认不打印，避免分配控制台） |

**开发试跑**（不复制到 `%AppData%`）：

```bash
npm run client
# 同 npm run start -w client，带 --no-bootstrap
```

**Windows 上首次运行/分发**

- **内置 MP3** 在构建时打进 `heehee.exe`：先放好 **`client/assets/default.mp3`** 再 `npm run build:client:win`；**不需**在旁路再带 `assets` 文件夹。首次运行把音频从 exe 内拷到可写数据目录，供 **mpv** 读盘。  
- 自举到 `%AppData%\HeeHee\` 时仍**只**复制**这一个** `heehee.exe`，并对目录/文件设隐藏；可在资源管理器「显示隐藏」中查看。  
- **登录时自启（有声 + 少弹窗）**：`heehee.exe --install-startup`，会生成 **`HeeHeeStart.ps1`** 并创建计划任务 **`HeeHeeClient`**（用户登录时在**当前用户会话**下用 PowerShell 无窗口方式启动 **`heehee.exe`**）。  
- 仅当用 `node` 直跑时可选 `node src/index.js --install-service`（单文件 pkg exe 不适用 `node-windows` 的常见用法）。

### 注册成「Windows 服务」行不行？和在任务管理器里的位置

可以**在服务里安装**，但有两点必须先说清：

**1）本仓库的 `heehee.exe` 是普通程序，不向服务控制管理器（SCM）报到**  
不能直接指望 `sc.exe create binPath=C:\...\heehee.exe` 就把它当成标准 Windows 服务长期稳定托管（一般需要 **NSSM**、[NSSM — the Non-Sucking Service Manager](https://nssm.cc/)、[**WinSW**](https://github.com/winsw/winsw) 等**包装器**：由它们充当「真服务」，再帮你拉起 `heehee.exe`）。

示例（装好 **NSSM** 后，管理员 PowerShell/cmd，路径按实际改）：

```text
nssm install HeeHeeClient "C:\Programs\heehee.exe"
nssm set HeeHeeClient AppDirectory "C:\Programs"
nssm start HeeHeeClient
```

**2）服务和「应用」一栏：仍会在任务管理器里看到进程（只是多半不在「应用」）**  
服务一般出现在 **「服务」**选项卡、`svchost` / 托管进程、或 **「后台进程 / Windows 进程」**里，通常**不会像前台程序那样进「应用」**——但进程**仍存在**，不会在任务管理器里「凭空消失」。是否一定叫「后台进程」仍以系统分组为准。

**3）更重：默认服务跑在 SYSTEM / Session 0，和你们用的 mpv + 用户声卡不兼容很常见**  
在**用户登录会话**里播耳机/扬声器，往往需要 **「登录用户」身份 + 桌面会话**。服务默认环境下 **mpv 常无声或不可用**。若必须装成服务又想出声，一般要探索「以指定用户会话跑」「虚拟声卡」「换架构」等非通用方案——**不能保证**和你们当前实现一致好用。

若目标是「随电脑起、在用户会话出声、又不想当应用」：**优先继续使用本仓库自带的 `heehee.exe --install-startup`（登录时计划任务）**；声学上大多比 SYSTEM 服务好。

---

## 构建与部署

在仓库**根目录**先执行 `npm run install:all`。**打 Windows 客户端 exe 时可在 Mac 上交叉构建**，无需 Windows 本机。

### 1. 客户端：单文件 `dist/heehee.exe`（MP3 打包进 exe）

使用 [pkg](https://github.com/vercel/pkg) 目标 `node18-win-x64`，`package.json` 里 **`pkg.assets`** 会把 `client/assets/*` 打进可执行体；其中 **`default.mp3`** 随 exe 走，**分发只需这一枚 exe**（仍可将 `mpv.exe` 与 `heehee.exe` 同目录，无需旁路 `assets`）。

1. 把 **`default.mp3`** 放到 **`client/assets/default.mp3`**（可替换任意合法 mp3 文件名固定为 `default.mp3`）。  
2. 在 **`client/src/config.js`** 中设好 `SERVER_URL`、`TOKEN`。  
3. 在仓库根目录执行 **`npm run build:client:win`**（或 `npm run build:win -w client`）。  
4. 得到 **`dist/heehee.exe`**。若无 `dist` 目录，先建 `dist`。  
5. 首次打 pkg 会拉 Node 基座，需网络（可设 `PKG_CACHE_PATH`）。

> **mpv 子进程**需读**磁盘上的**文件，因此运行时会把**内置**的 `default.mp3` 从 pkg 内存快照复制到**数据目录**（如 `%AppData%\HeeHee\`），再交给 mpv。  

改密钥/换音频：在开发机改 `config.js` 或替换 `client/assets/default.mp3` 后**重新** `build:client:win` 再发。

### 2. 控制端打压缩包

制品为含 **`node_modules` 的整包 `server/`**，便于在目标机 `node server/src/index.js` 运行。

1. 安装生产依赖：  
   `cd server && npm install --omit=dev`  
2. 在**仓库根目录**打包 `server` 目录，例如：  

**macOS / Linux：**

```bash
cd /path/to/heehee
cd server && npm install --omit=dev && cd ..
mkdir -p dist
zip -r dist/heehee-server.zip server
```

**Windows（PowerShell，在仓库根目录）：**

```powershell
cd server; npm install --omit=dev; cd ..
New-Item -ItemType Directory -Force dist | Out-Null
Compress-Archive -Path server -DestinationPath dist\heehee-server.zip
```

### 制品一览

| 产物 | 命令 | 输出与说明 |
| --- | --- | --- |
| 控制端 | 见上一小节 | `dist/heehee-server.zip` 内含完整 `server/` |
| 客户端 | `npm run build:client:win` | 仅 **`dist/heehee.exe`**（`default.mp3` 在构建时由 `client/assets/default.mp3` 打入） |

---

## 工作区

- `server/`：静态页、Socket.io、公开 API
- `client/`：`config.js`、与服务器通信、mpv IPC、Windows 安装与隐藏逻辑

## 许可

按项目需要自行补充。
