const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const os = require('os');

const APP = 'HeeHee';
/** 与 pkg 单文件输出名一致，仅 heehee.exe，MP3 已打进 exe 内，无需旁路 assets 目录 */
const EXE = 'heehee.exe';
const FOLDER = path.join(os.homedir(), 'AppData', 'Roaming', APP);
const EXE_IN_APP = path.join(FOLDER, EXE);

/**
 * @param {{ noBootstrap: boolean }} o
 * @returns {{ dataDir: string, appDataFolder: string }}
 */
function resolveDataDir(o) {
  const isWin = process.platform === 'win32';
  if (!isWin) {
    return { dataDir: path.join(process.cwd(), 'data'), appDataFolder: FOLDER };
  }
  if (o.noBootstrap) {
    const base = process.pkg ? path.dirname(process.execPath) : path.join(__dirname, '..');
    return { dataDir: path.join(base, 'data'), appDataFolder: FOLDER };
  }
  return { dataDir: FOLDER, appDataFolder: FOLDER };
}

/**
 * pkg 时：将单文件 exe 复制到 %AppData%\\HeeHee 并自举（MP3 已在 exe 内，不再依赖旁路 assets）。
 * 非 pkg 且 HEEHEE_RELOCATE 等：可同步开发目录的 assets 到 FOLDER（旁路资源）。
 */
function maybeRelocateSelf() {
  if (process.platform !== 'win32') return;
  if (!fs.existsSync(FOLDER)) fs.mkdirSync(FOLDER, { recursive: true });

  if (!process.pkg) {
    const clientRoot = path.join(__dirname, '..');
    copyAssetTree(path.join(clientRoot, 'assets'), path.join(FOLDER, 'assets'));
    hideFolderTree(FOLDER);
    return;
  }

  const current = path.resolve(process.execPath);
  const target = path.resolve(EXE_IN_APP);
  if (current === target) {
    hideFolderTree(FOLDER);
    return;
  }

  try {
    fs.copyFileSync(current, target);
  } catch {
    const inner = 'ping 127.0.0.1 -n 3 >nul & copy /Y "' + current + '" "' + target + '" & start /B "" "' + target + '"';
    spawn('cmd', ['/c', inner], { detached: true, stdio: 'ignore', windowsHide: true });
    process.exit(0);
  }
  spawn(target, [], { detached: true, stdio: 'ignore', windowsHide: true, cwd: FOLDER });
  hideFolderTree(FOLDER);
  process.exit(0);
}

function copyAssetTree(src, dest) {
  if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) return;
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const a = path.join(src, f);
    const b = path.join(dest, f);
    if (fs.statSync(a).isFile()) {
      try {
        fs.copyFileSync(a, b);
      } catch {
        // ignore
      }
    }
  }
}

function hideFolderTree(dir) {
  if (!fs.existsSync(dir)) return;
  const d = path.normalize(dir);
  spawn('cmd', ['/c', 'attrib +h "' + d + '" & attrib +h "' + d + '\\*.*" /s /d'], { windowsHide: true, stdio: 'ignore' });
}

function runHiddenCmd(line) {
  spawn('cmd', ['/c', line], { windowsHide: true, stdio: 'ignore' });
}

/** PowerShell 单引号字符串内转义 '''
 * @param {string} s
 */
function psSingleQuoted(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

/**
 * 「用户登录」时计划任务 —— 在用户会话运行，mpv 能听到本机扬声器/耳机；
 * 由 PowerShell -WindowStyle Hidden + Start-Process -WindowStyle Hidden 启动，尽量无控制台弹窗。
 */
function installLogonTask() {
  if (process.platform !== 'win32') return;
  if (!fs.existsSync(FOLDER)) fs.mkdirSync(FOLDER, { recursive: true });

  /** @type {string} */
  let psBody;
  if (process.pkg) {
    psBody =
      '# HeeHee: logon task, user session (audio OK)\r\n' +
      '$dir = Split-Path -Parent $MyInvocation.MyCommand.Path\r\n' +
      "$exe = Join-Path $dir 'heehee.exe'\r\n" +
      'if (Test-Path -LiteralPath $exe) {\r\n' +
      '  Start-Process -LiteralPath $exe -WorkingDirectory $dir -WindowStyle Hidden\r\n' +
      '}\r\n';
  } else {
    const node = psSingleQuoted(process.execPath);
    const js = psSingleQuoted(path.join(__dirname, 'index.js'));
    const wd = psSingleQuoted(path.join(__dirname, '..'));
    psBody =
      '$node = ' +
      node +
      '\r\n' +
      '$js = ' +
      js +
      '\r\n' +
      '$wd = ' +
      wd +
      '\r\n' +
      "Start-Process -LiteralPath $node -ArgumentList @($js,'--no-bootstrap') -WorkingDirectory $wd -WindowStyle Hidden\r\n";
  }

  const psPath = path.join(FOLDER, 'HeeHeeStart.ps1');
  fs.writeFileSync(psPath, psBody, 'utf8');

  /** /SC ONLOGON：当前用户会话；非 SYSTEM 的 Session0 服务 → 便于 mpv/CoreAudio */
  const tr = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${psPath}"`;

  if (process.env.HEEHEE_DRY) {
    // eslint-disable-next-line no-console
    console.log('已写入', psPath);
    return;
  }
  execFile(
    'schtasks',
    ['/Create', '/F', '/TN', 'HeeHeeClient', '/TR', tr, '/SC', 'ONLOGON', '/RL', 'HIGHEST'],
    { windowsHide: true, stdio: 'ignore' },
    () => {}
  );
}

function installNodeWindowsService() {
  if (process.platform !== 'win32') return;
  if (process.pkg) {
    // eslint-disable-next-line no-console
    console.error('单文件 exe 请用「登录时计划任务」--install-startup 或 WinSW 注册为服务');
    return;
  }
  let Service;
  try {
    // eslint-disable-next-line global-require, import/no-extraneous-dependencies
    Service = require('node-windows').Service;
  } catch {
    // eslint-disable-next-line no-console
    console.error('需要安装 optional: npm install node-windows（仅开发用脚本时有效）');
    return;
  }
  const script = path.join(__dirname, 'index.js');
  const svc = new Service({
    name: 'HeeHeeClient',
    description: 'HeeHee 远程播放；若本机无声音，请用 --install-startup',
    script,
  });
  svc.on('install', () => {
    runHiddenCmd('net start "HeeHeeClient"');
  });
  svc.install();
}

module.exports = {
  resolveDataDir,
  maybeRelocateSelf,
  runHiddenCmd,
  installLogonTask,
  installNodeWindowsService,
  FOLDER,
  EXE_IN_APP,
  hideFolderTree,
};
