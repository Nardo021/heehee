const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3840;
const HEEHEE_TOKEN = process.env.HEEHEE_TOKEN || '';

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

/** @type {Map<string, { socketId: string, info: object, updatedAt: number }>} */
const clients = new Map();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, clients: clients.size, authRequired: Boolean(HEEHEE_TOKEN) });
});

app.get('/api/clients', (_req, res) => {
  const list = [];
  for (const [id, c] of clients) {
    list.push({ id, ...c.info, socketId: c.socketId, updatedAt: c.updatedAt });
  }
  res.json({ clients: list });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });

io.use((socket, next) => {
  const q = socket.handshake.auth || {};
  const t = q.token || q.Token || socket.handshake.query?.token;
  if (HEEHEE_TOKEN && t !== HEEHEE_TOKEN) {
    return next(new Error('unauthorized'));
  }
  next();
});

io.on('connection', (socket) => {
  socket.emit('server:clientList', listClients());

  socket.on('client:register', (payload) => {
    const id = (payload && payload.id) || socket.id;
    const entry = {
      socketId: socket.id,
      info: {
        name: (payload && payload.name) || id,
        hostname: (payload && payload.hostname) || '',
        version: (payload && payload.version) || '',
        mpvPath: (payload && payload.mpvPath) || '',
      },
      updatedAt: Date.now(),
    };
    clients.set(id, entry);
    socket.data.clientId = id;
    io.emit('server:clientList', listClients());
  });

  socket.on('client:state', (payload) => {
    const id = socket.data.clientId;
    if (!id || !clients.has(id)) return;
    const cur = clients.get(id);
    cur.info = { ...cur.info, ...(payload || {}) };
    cur.updatedAt = Date.now();
    clients.set(id, cur);
    io.emit('server:clientList', listClients());
  });

  socket.on('client:devices', (payload) => {
    const id = socket.data.clientId;
    if (!id) return;
    io.emit('server:clientDevices', { clientId: id, devices: payload && payload.devices });
  });

  socket.on('command:play', (data) => {
    forward(socket, data, 'cmd:play');
  });
  socket.on('command:stop', (data) => {
    forward(socket, data, 'cmd:stop');
  });
  socket.on('command:setVolume', (data) => {
    forward(socket, data, 'cmd:setVolume');
  });
  socket.on('command:setMute', (data) => {
    forward(socket, data, 'cmd:setMute');
  });
  socket.on('command:setDevice', (data) => {
    forward(socket, data, 'cmd:setDevice');
  });
  socket.on('command:refreshDevices', (data) => {
    forward(socket, data, 'cmd:refreshDevices');
  });

  socket.on('disconnect', () => {
    const id = socket.data.clientId;
    if (id && clients.has(id)) {
      const c = clients.get(id);
      if (c.socketId === socket.id) {
        clients.delete(id);
        io.emit('server:clientList', listClients());
      }
    }
  });
});

function listClients() {
  const list = [];
  for (const [id, c] of clients) {
    list.push({ id, ...c.info, updatedAt: c.updatedAt });
  }
  return list;
}

function forward(webSocket, data, event) {
  const clientId = (data && data.clientId) || webSocket.data?.targetClientId;
  if (!clientId) return;
  for (const peer of io.of('/').sockets.values()) {
    if (peer.data.clientId === clientId) {
      peer.emit(event, data || {});
      return;
    }
  }
}

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`HeeHee 控制台 http://localhost:${PORT}  设置 HEEHEE_TOKEN 可要求客户端与网页授权`);
});
