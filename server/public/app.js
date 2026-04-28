(function () {
  const serverUrl = document.getElementById('serverUrl');
  const token = document.getElementById('token');
  const connectBtn = document.getElementById('connectBtn');
  const connState = document.getElementById('connState');
  const clientList = document.getElementById('clientList');
  const controlPanel = document.getElementById('controlPanel');
  const activeName = document.getElementById('activeName');
  const devices = document.getElementById('devices');
  const vol = document.getElementById('vol');
  const mute = document.getElementById('mute');
  const btnPlay = document.getElementById('btnPlay');
  const btnStop = document.getElementById('btnStop');
  const btnRefreshDevices = document.getElementById('btnRefreshDevices');

  let socket = null;
  let activeClientId = null;
  let pollTimer = null;

  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem('heehee') || '{}');
    } catch {
      return {};
    }
  })();

  /** 与当前实际访问的控制台同源，避免 127.0.0.1 / localhost 写死端口不一致 */
  const defaultBase =
    window.location && window.location.protocol && window.location.host
      ? `${window.location.protocol}//${window.location.host}`
      : 'http://127.0.0.1:3840';
  serverUrl.value = saved.serverUrl || defaultBase;
  token.value = saved.token || '';

  function setConn(ok, text) {
    connState.textContent = text;
    connState.className = 'badge ' + (ok ? 'ok' : 'bad');
  }

  function save() {
    localStorage.setItem('heehee', JSON.stringify({ serverUrl: serverUrl.value, token: token.value }));
  }

  function emitCommand(name, payload) {
    if (!socket || !activeClientId) return;
    socket.emit(name, { ...payload, clientId: activeClientId });
  }

  function base() {
    return (serverUrl.value || '').replace(/\/$/, '');
  }

  /** 与 Socket 双通道：HTTP 拉取列表，避免未点「连接」或漏事件时列表空白 */
  async function syncClientsFromApi() {
    const u = base();
    if (!u) return;
    try {
      const r = await fetch(`${u}/api/clients`, { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && Array.isArray(j.clients)) {
        renderClients(j.clients);
      }
    } catch {
      // 跨域 / 未启动时忽略
    }
  }

  function startListPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncClientsFromApi();
      }
    }, 2000);
  }

  function doConnect() {
    save();
    if (socket) {
      socket.close();
      socket = null;
    }
    const u = base();
    if (!u) {
      setConn(false, '请填写服务器地址');
      return;
    }
    setConn(false, '连接中…');
    socket = window.io(u, { auth: { token: token.value }, reconnection: true, reconnectionDelay: 2000 });

    socket.on('connect', () => {
      setConn(true, '已连接 · 同页自动刷新');
      void syncClientsFromApi();
    });
    socket.on('connect_error', (err) => {
      setConn(false, '失败: ' + (err && err.message ? err.message : '未知'));
    });
    socket.on('disconnect', (reason) => {
      setConn(false, '断开: ' + reason);
    });
    socket.on('server:clientList', (list) => renderClients(list));
    socket.on('server:clientDevices', (data) => {
      if (data && data.clientId === activeClientId && data.devices) {
        fillDevices(data.devices);
      }
    });
  }

  function renderClients(list) {
    const arr = list || [];
    if (activeClientId && !arr.some((c) => c.id === activeClientId)) {
      activeClientId = null;
      controlPanel.hidden = true;
    }
    clientList.innerHTML = '';
    arr.forEach((c) => {
      const el = document.createElement('div');
      el.className = 'card' + (c.id === activeClientId ? ' active' : '');
      el.innerHTML = `<div><strong>${escapeHtml(c.name || c.id)}</strong><br><small>${escapeHtml(
        c.id
      )}</small></div><small>${c.hostname || ''} ${c.version || ''}</small>`;
      el.addEventListener('click', () => {
        activeClientId = c.id;
        activeName.textContent = c.name || c.id;
        controlPanel.hidden = false;
        document.querySelectorAll('.card').forEach((x) => x.classList.remove('active'));
        el.classList.add('active');
        emitCommand('command:refreshDevices', {});
      });
      clientList.appendChild(el);
    });
  }

  function fillDevices(devs) {
    devices.innerHTML = '';
    (devs || []).forEach((d) => {
      const o = document.createElement('option');
      o.value = d.name;
      o.textContent = d.description || d.name;
      devices.appendChild(o);
    });
  }

  function escapeHtml(s) {
    const t = document.createTextNode(s);
    const p = document.createElement('p');
    p.appendChild(t);
    return p.innerHTML;
  }

  connectBtn.addEventListener('click', doConnect);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void syncClientsFromApi();
    }
  });

  window.addEventListener('load', () => {
    void syncClientsFromApi();
    doConnect();
    startListPolling();
  });

  btnPlay.addEventListener('click', () => emitCommand('command:play', {}));
  btnStop.addEventListener('click', () => emitCommand('command:stop', {}));
  btnRefreshDevices.addEventListener('click', () => emitCommand('command:refreshDevices', {}));
  vol.addEventListener('input', () => {
    emitCommand('command:setVolume', { volume: parseInt(vol.value, 10) });
  });
  mute.addEventListener('change', () => {
    emitCommand('command:setMute', { mute: mute.checked });
  });
  devices.addEventListener('change', () => {
    emitCommand('command:setDevice', { device: devices.value });
  });
})();
