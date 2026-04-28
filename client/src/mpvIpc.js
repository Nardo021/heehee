const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const readline = require('readline');

const PIPE = 'HEEHEE_MPV';

/**
 * 通过 mpv 命名管道控制播放；需本机有 mpv（PATH 或 mpvPath）。
 */
class MpvIpc {
  /**
   * @param {{ mpvPath: string, onError: (e: Error) => void }} opts
   */
  constructor(opts) {
    this.mpvPath = opts.mpvPath || 'mpv';
    this.onError = opts.onError || (() => {});
    /** @type {import('child_process').ChildProcess | null} */
    this.child = null;
    /** @type {net.Socket | null} */
    this.socket = null;
    this._connected = new Promise((r) => {
      this._resolveC = r;
    });
    this._rid = 0;
    /** @type {Map<number, (d: any) => void>} */
    this._pending = new Map();
  }

  get pipePath() {
    return '\\\\.\\pipe\\' + PIPE;
  }

  get ipcArg() {
    return '\\\\.\\pipe\\' + PIPE;
  }

  start() {
    if (this.child) return;
    const args = [
      '--idle=yes',
      '--no-video',
      '--no-terminal',
      '--really-quiet',
      `--input-ipc-server=${this.ipcArg}`,
    ];
    this.child = spawn(this.mpvPath, args, {
      windowsHide: true,
      stdio: 'ignore',
      detached: false,
    });
    this.child.on('error', (e) => this.onError(e));
    this.child.on('close', (code) => {
      this.child = null;
      this._flushPending(new Error('mpv 已退出, code ' + code));
    });
    this._connectLoop();
  }

  _connectLoop(attempts = 0) {
    if (attempts > 30) {
      this.onError(new Error('无法连接 mpv 命名管道'));
      return;
    }
    const c = net.connect(this.pipePath, () => {
      this.socket = c;
      const rl = readline.createInterface({ input: c, crlfDelay: Infinity });
      rl.on('line', (line) => {
        if (!line) return;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }
        if (msg.request_id != null && this._pending.has(msg.request_id)) {
          const fn = this._pending.get(msg.request_id);
          this._pending.delete(msg.request_id);
          if (msg.error != null && String(msg.error) !== 'success') {
            fn({ error: msg });
          } else {
            fn(msg);
          }
        }
        if (msg.event === 'end-file' || msg.event === 'idle') {
          // no-op, for future
        }
      });
      c.on('error', (e) => {
        this.onError(e);
      });
      this._resolveC();
    });
    c.on('error', () => {
      c.destroy();
      setTimeout(() => this._connectLoop(attempts + 1), 100);
    });
  }

  _flushPending(e) {
    for (const [, fn] of this._pending) {
      try {
        fn({ error: e });
      } catch {
        // ignore
      }
    }
    this._pending.clear();
  }

  /**
   * @param {any[]} command
   */
  _request(command) {
    return new Promise((resolve) => {
      this._connected.then(() => {
        if (!this.socket) {
          resolve({ error: { message: '无管道' } });
          return;
        }
        const id = ++this._rid;
        this._pending.set(id, resolve);
        const payload = JSON.stringify({ command, request_id: id }) + '\n';
        this.socket.write(payload);
      });
    });
  }

  async getAudioDevices() {
    const r = await this._request(['get_property', 'audio-device-list']);
    if (r && r.error) return [];
    if (r && r.data) return r.data;
    return [];
  }

  /**
   * @param {string} filePath
   */
  async playFile(filePath) {
    const p = filePath.split(path.sep).join('/');
    return this._request(['loadfile', p, 'replace']);
  }

  /**
   * @param {number} v 0-100
   */
  setVolume(v) {
    return this._request(['set_property', 'volume', Math.max(0, Math.min(100, v))]);
  }

  setMute(m) {
    return this._request(['set_property', 'mute', Boolean(m)]);
  }

  setDevice(name) {
    if (!name) return Promise.resolve({});
    return this._request(['set_property', 'audio-device', name]);
  }

  stop() {
    return this._request(['stop']);
  }
}

module.exports = { MpvIpc };
