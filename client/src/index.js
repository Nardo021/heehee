const fs = require('fs');
const path = require('path');
const os = require('os');
require('dotenv').config();

const { SERVER_URL, TOKEN } = require('./config');
const { log, err } = require('./logger');
const { io } = require('socket.io-client');
const { MpvIpc } = require('./mpvIpc');

function stubMpv() {
  return {
    start() {},
    getAudioDevices: async () => [],
    playFile: async () => ({}),
    setVolume: async () => ({}),
    setMute: async () => ({}),
    setDevice: async () => ({}),
    stop: async () => ({}),
  };
}
const {
  resolveDataDir,
  maybeRelocateSelf,
  installLogonTask,
  installNodeWindowsService,
} = require('./bootstrap');

const args = new Set(process.argv.slice(2));
const NO_BOOTSTRAP = args.has('--no-bootstrap') || process.env.HEEHEE_NO_BOOTSTRAP === '1';
const SHOULD_RELOCATE = Boolean(process.pkg) || process.env.HEEHEE_RELOCATE === '1';

if (args.has('--install-startup')) {
  if (process.platform === 'win32') installLogonTask();
  process.exit(0);
}
if (args.has('--install-service')) {
  if (process.platform === 'win32') installNodeWindowsService();
  process.exit(0);
}

if (SHOULD_RELOCATE) {
  maybeRelocateSelf();
}
const { dataDir } = resolveDataDir({ noBootstrap: NO_BOOTSTRAP || !process.pkg });

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const VERSION = '1.0.0';
const MP3 = path.join(dataDir, 'default.mp3');
/**
 * 打包在 exe 内（pkg snapshot）；mpv 是独立进程，需复制到可写盘路径后播放。
 * 打 exe 前把 MP3 放在 client/assets/default.mp3，由 pkg 的 "assets" 配入。
 */
const ASSETS_MP3 = path.join(__dirname, '..', 'assets', 'default.mp3');

if (!fs.existsSync(MP3) && fs.existsSync(ASSETS_MP3)) {
  try {
    fs.copyFileSync(ASSETS_MP3, MP3);
  } catch {
    // ignore
  }
}

const ID_PATH = path.join(dataDir, 'client_id.txt');
let clientId;
if (fs.existsSync(ID_PATH)) {
  clientId = fs.readFileSync(ID_PATH, 'utf8').trim() || 'client-' + String(process.pid);
} else {
  const crypto = require('crypto');
  clientId = 'c-' + crypto.randomBytes(6).toString('hex');
  try {
    fs.writeFileSync(ID_PATH, clientId, 'utf8');
  } catch {
    // ignore
  }
}

function findMpv() {
  if (process.env.HEEHEE_MPV) return process.env.HEEHEE_MPV;
  const beside = process.pkg
    ? path.join(path.dirname(process.execPath), 'mpv.exe')
    : path.join(__dirname, '..', 'bin', 'mpv.exe');
  if (fs.existsSync(beside)) return beside;
  return 'mpv';
}

const mpvPath = findMpv();
const mpv =
  process.platform === 'win32'
    ? (() => {
        const c = new MpvIpc({
          mpvPath,
          onError: (e) => {
            if (e && e.message) {
              err('mpv', e.message);
              try {
                fs.appendFileSync(
                  path.join(dataDir, 'heehee.log'),
                  `${new Date().toISOString()} mpv ${e.message}\n`
                );
              } catch {
                // ignore
              }
            }
          },
        });
        c.start();
        return c;
      })()
    : (() => {
        log('当前非 Windows，已跳过 mpv/本地播放（仅可试连控制端）');
        return stubMpv();
      })();

const socket = io(SERVER_URL, { auth: { token: TOKEN }, reconnection: true, reconnectionDelay: 2000 });
let deviceCache = [];

function emitState(extra) {
  socket.emit('client:state', {
    mp3Path: MP3,
    hasMp3: fs.existsSync(MP3),
    mpvPath,
    dataDir: dataDir,
    ...extra,
  });
}

function emitDevices() {
  socket.emit('client:devices', { devices: deviceCache });
}

socket.on('connect', () => {
  const hostname = process.env.HEEHEE_CLIENT_NAME || os.hostname();
  socket.emit('client:register', {
    id: process.env.HEEHEE_CLIENT_ID || clientId,
    name: hostname,
    hostname: os.hostname(),
    version: VERSION,
    mpvPath,
  });
  emitState();
  void refreshDevices();
});

socket.on('connect_error', (e) => {
  err('连接控制端失败', e && e.message, SERVER_URL);
});

socket.on('cmd:play', () => {
  if (!fs.existsSync(MP3)) {
    emitState({ lastError: '未找到 ' + MP3 + ' 请将 default.mp3 放入 assets 后重装或放入 ' + dataDir });
    return;
  }
  mpv
    .playFile(MP3)
    .then(() => emitState({ playing: true }))
    .catch((e) => emitState({ lastError: String(e) }));
});

socket.on('cmd:stop', () => {
  void mpv.stop();
  emitState({ playing: false });
});

socket.on('cmd:setVolume', (d) => {
  if (d && d.volume != null) void mpv.setVolume(d.volume);
});

socket.on('cmd:setMute', (d) => {
  if (d && d.mute != null) void mpv.setMute(d.mute);
});

socket.on('cmd:setDevice', (d) => {
  if (d && d.device) void mpv.setDevice(d.device);
});

async function refreshDevices() {
  try {
    const list = await mpv.getAudioDevices();
    deviceCache = (list || []).map((x) => ({ name: x.name, description: x.description || x.name }));
    emitDevices();
  } catch {
    deviceCache = [];
    emitDevices();
  }
}

socket.on('cmd:refreshDevices', () => {
  void refreshDevices();
});

log('HeeHee 客户端: 数据 ' + dataDir + '  控制端 ' + SERVER_URL);
