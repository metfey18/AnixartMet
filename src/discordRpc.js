const net = require('node:net');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

function getPipeCandidates() {
  const pipes = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i++) {
      pipes.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    }
    return pipes;
  }
  const tempDir =
    process.env.XDG_RUNTIME_DIR ||
    process.env.TMPDIR ||
    process.env.TMP ||
    process.env.TEMP ||
    '/tmp';
  const subdirs = [
    '',
    'snap.discord',
    'app/com.discordapp.Discord',
    'app/com.discordapp.DiscordCanary',
    'app/com.discordapp.DiscordPTB',
    'app/dev.vencord.Vesktop',
  ];
  for (const sub of subdirs) {
    for (let i = 0; i < 10; i++) {
      const candidate = sub
        ? path.join(tempDir, sub, `discord-ipc-${i}`)
        : path.join(tempDir, `discord-ipc-${i}`);
      if (fs.existsSync(candidate)) pipes.push(candidate);
    }
  }
  return pipes;
}

function tryConnectPipe(pipePath, timeoutMs = 650) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.createConnection(pipePath);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(new Error('Discord IPC connect timeout'));
    }, timeoutMs);

    socket.once('connect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(socket);
    });

    socket.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });
  });
}

function formatDiscordActivity(activity) {
  const formatted = {
    name: activity.name || 'AnixartMet',
    type: typeof activity.type === 'number' ? activity.type : 3,
    created_at: Date.now(),
    instance: Boolean(activity.instance),
  };

  if (activity.details) formatted.details = activity.details;
  if (activity.state) formatted.state = activity.state;

  if (typeof activity.startTimestamp === 'number' || typeof activity.endTimestamp === 'number') {
    formatted.timestamps = {};
    if (typeof activity.startTimestamp === 'number' && Number.isFinite(activity.startTimestamp)) {
      formatted.timestamps.start = Math.round(activity.startTimestamp);
    }
    if (typeof activity.endTimestamp === 'number' && Number.isFinite(activity.endTimestamp)) {
      formatted.timestamps.end = Math.round(activity.endTimestamp);
    }
  }

  if (activity.largeImageKey || activity.largeImageText || activity.smallImageKey || activity.smallImageText) {
    formatted.assets = {};
    if (activity.largeImageKey) formatted.assets.large_image = activity.largeImageKey;
    if (activity.largeImageText) formatted.assets.large_text = activity.largeImageText;
    if (activity.smallImageKey) formatted.assets.small_image = activity.smallImageKey;
    if (activity.smallImageText) formatted.assets.small_text = activity.smallImageText;
  }

  if (activity.statusDisplayType !== undefined) {
    formatted.status_display_type = activity.statusDisplayType;
  }

  if (Array.isArray(activity.buttons) && activity.buttons.length > 0) {
    formatted.buttons = activity.buttons.slice(0, 2);
  }

  return formatted;
}

class LightweightDiscordRpc extends EventEmitter {
  constructor({ clientId, fallbackClientId, pipeCandidates } = {}) {
    super();
    this.clientId = String(clientId || '');
    this.fallbackClientId = fallbackClientId ? String(fallbackClientId) : '';
    this.usedFallback = false;
    this.pipeCandidates = pipeCandidates || null;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.isConnected = false;
    this.connectingPromise = null;
    this.lastReconnectTry = 0;
    this.lastActivity = null;
    this.pending = new Map();
    this.disposed = false;
    this.user = {
      setActivity: (activity) => this.setActivity(activity),
      clearActivity: () => this.clearActivity(),
    };
  }

  sendPacket(op, payload) {
    if (!this.socket || this.socket.destroyed) return false;
    const data = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.allocUnsafe(8);
    header.writeUInt32LE(op, 0);
    header.writeUInt32LE(data.length, 4);
    try {
      this.socket.write(Buffer.concat([header, data]));
      return true;
    } catch {
      return false;
    }
  }

  async login() {
    if (this.disposed || !this.clientId) return false;
    if (this.isConnected) return true;
    if (this.connectingPromise) return this.connectingPromise;

    this.connectingPromise = (async () => {
      const candidates = this.pipeCandidates || getPipeCandidates();
      let sock = null;
      for (const pipePath of candidates) {
        try {
          sock = await tryConnectPipe(pipePath);
          if (sock) break;
        } catch {
          // try next pipe
        }
      }
      if (!sock) {
        throw new Error('Discord IPC unavailable');
      }

      return await new Promise((resolve, reject) => {
        let readyResolved = false;
        this.socket = sock;
        this.buffer = Buffer.alloc(0);

        const readyTimer = setTimeout(() => {
          if (!readyResolved) {
            readyResolved = true;
            this.cleanupSocket();
            reject(new Error('Discord handshake timeout'));
          }
        }, 4000);

        sock.on('data', (chunk) => {
          this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
          while (this.buffer.length >= 8) {
            const op = this.buffer.readUInt32LE(0);
            const len = this.buffer.readUInt32LE(4);
            if (len > 1024 * 1024) {
              this.cleanupSocket();
              return;
            }
            if (this.buffer.length < 8 + len) break;
            const raw = this.buffer.subarray(8, 8 + len).toString('utf8');
            this.buffer = this.buffer.subarray(8 + len);

            let msg;
            try {
              msg = JSON.parse(raw);
            } catch {
              continue;
            }

            if (op === OP_PING) {
              this.sendPacket(OP_PONG, msg);
            } else if (op === OP_CLOSE) {
              const closeCode = msg?.code;
              this.cleanupSocket();
              if (!readyResolved) {
                readyResolved = true;
                clearTimeout(readyTimer);
                if (closeCode === 4000 && this.fallbackClientId && !this.usedFallback && this.clientId !== this.fallbackClientId) {
                  this.usedFallback = true;
                  this.clientId = this.fallbackClientId;
                  console.warn('[RPC] Invalid custom Client ID — falling back to default AnixartMet ID');
                  this.connectingPromise = null;
                  this.login().then(resolve, reject);
                  return;
                }
                reject(new Error(`Discord closed handshake${closeCode ? ` (${closeCode})` : ''}`));
              }
            } else if (op === OP_FRAME) {
              if (msg?.cmd === 'DISPATCH' && msg?.evt === 'READY') {
                this.isConnected = true;
                if (!readyResolved) {
                  readyResolved = true;
                  clearTimeout(readyTimer);
                  resolve(true);
                }
                this.emit('ready');
                if (this.lastActivity) {
                  this.setActivity(this.lastActivity).catch(() => {});
                }
              } else if (msg?.nonce && this.pending.has(msg.nonce)) {
                const entry = this.pending.get(msg.nonce);
                this.pending.delete(msg.nonce);
                clearTimeout(entry.timer);
                if (msg.evt === 'ERROR') {
                  entry.reject(new Error(msg?.data?.message || 'Discord RPC error'));
                } else {
                  entry.resolve(msg?.data);
                }
              }
            }
          }
        });

        sock.once('close', () => {
          this.cleanupSocket();
          if (!readyResolved) {
            readyResolved = true;
            clearTimeout(readyTimer);
            reject(new Error('Discord socket closed'));
          }
        });

        sock.once('error', () => {
          this.cleanupSocket();
          if (!readyResolved) {
            readyResolved = true;
            clearTimeout(readyTimer);
            reject(new Error('Discord socket error'));
          }
        });

        this.sendPacket(OP_HANDSHAKE, { v: 1, client_id: this.clientId });
      });
    })();

    try {
      return await this.connectingPromise;
    } finally {
      this.connectingPromise = null;
    }
  }

  request(cmd, args) {
    if (!this.isConnected || !this.socket) {
      return Promise.reject(new Error('Discord RPC not connected'));
    }
    return new Promise((resolve, reject) => {
      const nonce = crypto.randomUUID();
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new Error('Discord RPC request timeout'));
      }, 10000);
      this.pending.set(nonce, { resolve, reject, timer });
      const sent = this.sendPacket(OP_FRAME, { cmd, args, nonce });
      if (!sent) {
        clearTimeout(timer);
        this.pending.delete(nonce);
        reject(new Error('Discord RPC send failed'));
      }
    });
  }

  async setActivity(activity) {
    this.lastActivity = activity;
    if (!this.isConnected) {
      const now = Date.now();
      if (now - this.lastReconnectTry >= 15000) {
        this.lastReconnectTry = now;
        try {
          await this.login();
        } catch {
          return false;
        }
      } else {
        return false;
      }
    }
    return await this.request('SET_ACTIVITY', {
      pid: process.pid || 0,
      activity: formatDiscordActivity(activity),
    });
  }

  async clearActivity() {
    this.lastActivity = null;
    if (!this.isConnected) return false;
    return await this.request('SET_ACTIVITY', { pid: process.pid || 0 });
  }

  cleanupSocket() {
    this.isConnected = false;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Discord RPC disconnected'));
    }
    this.pending.clear();
    if (this.socket) {
      try {
        this.socket.removeAllListeners();
        this.socket.destroy();
      } catch {}
      this.socket = null;
    }
    this.buffer = Buffer.alloc(0);
  }

  destroy() {
    this.disposed = true;
    this.cleanupSocket();
  }
}

module.exports = { Client: LightweightDiscordRpc };
