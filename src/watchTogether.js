const os = require('node:os');
const { randomUUID, randomBytes } = require('node:crypto');
const WebSocket = require('ws');

const DEFAULT_PORT = 48123;
const MAX_PARTICIPANTS = 20;
const MAX_CHAT_HISTORY = 200;
const MAX_CHAT_LENGTH = 500;
const MAX_NAME_LENGTH = 32;
const MAX_SUGGESTIONS = 50;
const MAX_MESSAGE_BYTES = 16 * 1024;
const HEARTBEAT_INTERVAL_MS = 25000;
const CLOCK_PING_INTERVAL_MS = 12000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_REACTIONS = new Set([
  '🔥', '😂', '🤣', '😭', '😮', '😍',
  '❤️', '💔', '🥺', '😳', '🥰', '😤',
  '👏', '👍', '👎', '💀', '🤡', '🫡',
  '🤯', '😱', '😎', '🍿', '✨', '💯',
  'sticker:hype', 'sticker:laugh', 'sticker:cry', 'sticker:shock',
  'sticker:love', 'sticker:blush', 'sticker:smug', 'sticker:angry',
  'sticker:popcorn', 'sticker:thumbsup', 'sticker:sleepy', 'sticker:clap',
]);
const ALLOWED_FRAMES = new Set([
  'none', 'crimson', 'eva', 'sakura', 'cat_ears',
  'aurora', 'gold', 'ice', 'fire', 'galaxy', 'rgb',
]);

function sanitizeFrame(value) {
  if (typeof value !== 'string') return 'none';
  const id = value.trim();
  return ALLOWED_FRAMES.has(id) ? id : 'none';
}

function sanitizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLength);
}

function sanitizeName(value, fallback = 'Гость') {
  const cleaned = sanitizeText(value, MAX_NAME_LENGTH).replace(/\s+/g, ' ');
  return cleaned || fallback;
}

function sanitizeCode(value) {
  if (typeof value !== 'string') return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function generateRoomCode(length = 6) {
  const bytes = randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function isValidPort(port) {
  return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

function isFiniteTime(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86400;
}

function isValidRate(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0.25 && value <= 4;
}

function isValidPositiveInt(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100000000;
}

function sanitizeHttpsUrl(value) {
  const text = sanitizeText(value, 512);
  if (!text) return '';
  try {
    const parsed = new URL(text);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    // ignore
  }
  return '';
}

function sanitizeSuggestionInput(input) {
  if (!input || typeof input !== 'object') return null;
  if (!isValidPositiveInt(input.releaseId)) return null;
  const title = sanitizeText(input.title, 160);
  if (!title) return null;
  return {
    releaseId: input.releaseId,
    title,
    titleOriginal: sanitizeText(input.titleOriginal, 160),
    image: sanitizeHttpsUrl(input.image),
    episodesTotal: isValidPositiveInt(input.episodesTotal) ? input.episodesTotal : null,
    episodesReleased: isValidPositiveInt(input.episodesReleased) ? input.episodesReleased : null,
    year: sanitizeText(String(input.year ?? ''), 12),
  };
}

function sanitizeMedia(media) {
  if (!media || typeof media !== 'object') return null;
  if (!isValidPositiveInt(media.releaseId) || !isValidPositiveInt(media.episodePosition)) return null;
  return {
    releaseId: media.releaseId,
    releaseTitle: sanitizeText(media.releaseTitle, 160),
    dubberId: isValidPositiveInt(media.dubberId) ? media.dubberId : null,
    dubberName: sanitizeText(media.dubberName, 80),
    sourceId: isValidPositiveInt(media.sourceId) ? media.sourceId : null,
    sourceName: sanitizeText(media.sourceName, 80),
    episodePosition: media.episodePosition,
    episodeName: sanitizeText(media.episodeName, 120),
    updatedBy: sanitizeName(media.updatedBy, 'Кто-то'),
    updatedAt: Date.now(),
  };
}

function normalizeServerUrl(rawAddress) {
  const input = sanitizeText(rawAddress, 256);
  if (!input) throw new Error('Укажите адрес сервера');

  let candidate = input;
  let explicitScheme = false;
  if (/^wss?:\/\//i.test(candidate)) {
    explicitScheme = true;
  } else if (/^https:\/\//i.test(candidate)) {
    explicitScheme = true;
    candidate = candidate.replace(/^https:\/\//i, 'wss://');
  } else if (/^http:\/\//i.test(candidate)) {
    explicitScheme = true;
    candidate = candidate.replace(/^http:\/\//i, 'ws://');
  } else {
    candidate = `ws://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Некорректный адрес сервера');
  }

  if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error('Поддерживаются только адреса ws:// и wss://');
  }
  if (!parsed.hostname) {
    throw new Error('Некорректный адрес сервера');
  }
  if (!explicitScheme && !parsed.port) {
    parsed.port = String(DEFAULT_PORT);
  }

  return parsed.href;
}

function classifyIPv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return { label: 'Сеть', priority: 99 };
  }
  if (parts[0] === 26) {
    return { label: 'Radmin VPN', priority: 1 };
  }
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) {
    return { label: 'Tailscale / VPN', priority: 2 };
  }
  if (parts[0] === 192 && parts[1] === 168) {
    return { label: 'Локальная сеть', priority: 3 };
  }
  if (parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)) {
    return { label: 'Локальная / VPN', priority: 4 };
  }
  return { label: 'Интернет / Другое', priority: 5 };
}

function getLocalAddresses() {
  const interfaces = os.networkInterfaces();
  const seen = new Set();
  const result = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      const info = classifyIPv4(entry.address);
      result.push({
        address: entry.address,
        interfaceName: name,
        label: info.label,
        priority: info.priority,
      });
    }
  }

  result.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
  return result.map(({ address, interfaceName, label }) => ({ address, interfaceName, label }));
}

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = n => (n < 10 ? `0${n}` : String(n));
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function createDefaultPlayback() {
  return {
    paused: true,
    currentTime: 0,
    playbackRate: 1,
    updatedAt: Date.now(),
    updatedBy: '',
  };
}

class WatchTogetherService {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.mode = 'idle'; // 'idle' | 'host' | 'guest'
    this.server = null;
    this.socket = null;
    this.heartbeatTimer = null;
    this.clockPingTimer = null;
    this.clockSamples = [];
    this.clockOffsetMs = 0;
    this.roomCode = '';
    this.port = DEFAULT_PORT;
    this.address = '';
    this.selfId = null;
    this.selfName = 'Гость';
    this.selfAvatar = '';
    this.selfFrame = 'none';
    this.selfProfileId = null;
    this.participants = [];
    this.clients = new Map(); // id -> { id, name, isHost, ws, alive, buffering }
    this.bufferingUsers = new Map(); // id -> name
    this.suggestions = [];
    this.media = null;
    this.playback = createDefaultPlayback();
    this.messages = [];
    this.status = 'idle'; // 'idle' | 'connecting' | 'connected'
    this.error = null;
  }

  emit(type, payload) {
    if (typeof this.onEvent === 'function') {
      this.onEvent({ type, payload });
    }
  }

  getPublicParticipants() {
    return this.participants.map(p => ({
      id: p.id,
      name: p.name,
      isHost: Boolean(p.isHost),
      avatar: p.avatar || '',
      frame: sanitizeFrame(p.frame),
      profileId: p.profileId ?? null,
    }));
  }

  getPublicSuggestions() {
    return this.suggestions.map(s => ({
      ...s,
      votes: Array.isArray(s.votes) ? [...s.votes] : [],
    }));
  }

  getBufferingList() {
    return Array.from(this.bufferingUsers.entries()).map(([id, name]) => ({ id, name }));
  }

  getState() {
    return {
      active: this.mode !== 'idle' && this.status === 'connected',
      mode: this.mode,
      status: this.status,
      error: this.error,
      roomCode: this.roomCode,
      port: this.port,
      address: this.address,
      addresses: this.mode === 'host' ? getLocalAddresses() : [],
      selfId: this.selfId,
      selfName: this.selfName,
      selfAvatar: this.selfAvatar,
      selfFrame: this.selfFrame,
      selfProfileId: this.selfProfileId,
      participants: this.getPublicParticipants(),
      media: this.media,
      playback: this.playback,
      clockOffsetMs: this.clockOffsetMs,
      buffering: this.getBufferingList(),
      suggestions: this.getPublicSuggestions(),
      messages: this.messages.slice(-MAX_CHAT_HISTORY),
    };
  }

  pushMessage(entry) {
    const msg = {
      id: entry.id || randomUUID(),
      type: entry.type === 'system' ? 'system' : 'chat',
      senderId: entry.senderId ?? null,
      senderName: entry.senderName ?? '',
      senderAvatar: entry.senderAvatar ? sanitizeHttpsUrl(entry.senderAvatar) : '',
      senderFrame: sanitizeFrame(entry.senderFrame),
      text: sanitizeText(entry.text, MAX_CHAT_LENGTH),
      timestamp: typeof entry.timestamp === 'number' ? entry.timestamp : Date.now(),
    };
    if (!msg.text) return null;
    this.messages.push(msg);
    if (this.messages.length > MAX_CHAT_HISTORY) {
      this.messages = this.messages.slice(-MAX_CHAT_HISTORY);
    }
    return msg;
  }

  sendJson(ws, data) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // Ignore send errors on closing sockets.
    }
  }

  broadcastFromHost(data, excludeId = null) {
    for (const [id, client] of this.clients.entries()) {
      if (id === excludeId) continue;
      this.sendJson(client.ws, data);
    }
  }

  syncHostParticipants() {
    const list = [{
      id: this.selfId,
      name: this.selfName,
      isHost: true,
      avatar: this.selfAvatar,
      frame: this.selfFrame,
      profileId: this.selfProfileId,
    }];
    for (const client of this.clients.values()) {
      list.push({
        id: client.id,
        name: client.name,
        isHost: false,
        avatar: client.avatar || '',
        frame: sanitizeFrame(client.frame),
        profileId: client.profileId ?? null,
      });
    }
    this.participants = list;
    const payload = { participants: this.getPublicParticipants() };
    this.broadcastFromHost({ type: 'participants', ...payload });
    this.emit('participants', payload);
  }

  addSystemMessageFromHost(text) {
    const message = this.pushMessage({ type: 'system', text });
    if (!message) return;
    this.broadcastFromHost({ type: 'chat', message });
    this.emit('chat', { message });
  }

  applyPlaybackPatch(patch, actorName) {
    const next = { ...this.playback };
    if (typeof patch.paused === 'boolean') next.paused = patch.paused;
    if (isFiniteTime(patch.currentTime)) next.currentTime = patch.currentTime;
    if (isValidRate(patch.playbackRate)) next.playbackRate = patch.playbackRate;
    next.updatedAt = Date.now();
    next.updatedBy = actorName;
    this.playback = next;
    return next;
  }

  async hostRoom({ name, port, avatar, frame, profileId } = {}) {
    await this.leaveRoom(false);

    const listenPort = port === undefined || port === null || port === '' ? DEFAULT_PORT : Number(port);
    if (!isValidPort(listenPort)) {
      throw new Error('Порт должен быть в диапазоне 1024–65535');
    }

    const hostName = sanitizeName(name, 'Хост');
    const code = generateRoomCode(6);

    const wss = await new Promise((resolve, reject) => {
      const server = new WebSocket.Server({
        host: '0.0.0.0',
        port: listenPort,
        maxPayload: MAX_MESSAGE_BYTES,
      });
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (err?.code === 'EADDRINUSE') {
          reject(new Error(`Порт ${listenPort} уже занят. Выберите другой порт.`));
        } else {
          reject(new Error(`Не удалось запустить сервер: ${err?.message || 'ошибка'}`));
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(server);
      };
      server.once('error', onError);
      server.once('listening', onListening);
    });

    this.mode = 'host';
    this.status = 'connected';
    this.error = null;
    this.server = wss;
    this.port = listenPort;
    this.address = `0.0.0.0:${listenPort}`;
    this.roomCode = code;
    this.selfId = randomUUID();
    this.selfName = hostName;
    this.selfAvatar = sanitizeHttpsUrl(avatar);
    this.selfFrame = sanitizeFrame(frame);
    this.selfProfileId = isValidPositiveInt(profileId) ? profileId : null;
    this.clients = new Map();
    this.bufferingUsers.clear();
    this.suggestions = [];
    this.clockSamples = [];
    this.clockOffsetMs = 0;
    this.media = null;
    this.playback = createDefaultPlayback();
    this.messages = [];
    this.participants = [{
      id: this.selfId,
      name: this.selfName,
      isHost: true,
      avatar: this.selfAvatar,
      frame: this.selfFrame,
      profileId: this.selfProfileId,
    }];

    this.pushMessage({
      type: 'system',
      text: `Комната ${code} создана. Отправьте адрес и код друзьям.`,
    });

    wss.on('connection', (ws) => this.handleIncomingConnection(ws));
    wss.on('error', () => {
      if (this.mode === 'host') {
        this.error = 'Ошибка WebSocket-сервера';
        this.emit('state', this.getState());
      }
    });

    this.heartbeatTimer = setInterval(() => {
      for (const [id, client] of this.clients.entries()) {
        if (!client.alive) {
          client.ws.terminate();
          this.removeGuest(id, true);
          continue;
        }
        client.alive = false;
        try {
          client.ws.ping();
        } catch {
          client.ws.terminate();
          this.removeGuest(id, true);
        }
      }
    }, HEARTBEAT_INTERVAL_MS);

    const state = this.getState();
    this.emit('state', state);
    return state;
  }

  handleIncomingConnection(ws) {
    let clientId = null;
    let joined = false;

    const joinTimeout = setTimeout(() => {
      if (!joined) {
        this.sendJson(ws, { type: 'error', message: 'Превышено время входа в комнату' });
        ws.close();
      }
    }, 8000);

    ws.on('pong', () => {
      if (clientId && this.clients.has(clientId)) {
        this.clients.get(clientId).alive = true;
      }
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (!joined) {
        if (msg.type !== 'join') return;
        const code = sanitizeCode(msg.roomCode);
        if (code !== this.roomCode) {
          this.sendJson(ws, { type: 'error', message: 'Неверный код комнаты' });
          ws.close();
          return;
        }
        if (this.participants.length >= MAX_PARTICIPANTS) {
          this.sendJson(ws, { type: 'error', message: 'Комната заполнена' });
          ws.close();
          return;
        }

        clearTimeout(joinTimeout);
        joined = true;
        clientId = randomUUID();
        const guestName = sanitizeName(msg.name, `Гость ${this.participants.length + 1}`);
        const guestAvatar = sanitizeHttpsUrl(msg.avatar);
        const guestFrame = sanitizeFrame(msg.frame);
        const guestProfileId = isValidPositiveInt(msg.profileId) ? msg.profileId : null;
        this.clients.set(clientId, {
          id: clientId,
          name: guestName,
          avatar: guestAvatar,
          frame: guestFrame,
          profileId: guestProfileId,
          isHost: false,
          ws,
          alive: true,
        });

        this.participants = [
          {
            id: this.selfId,
            name: this.selfName,
            isHost: true,
            avatar: this.selfAvatar,
            frame: this.selfFrame,
            profileId: this.selfProfileId,
          },
          ...Array.from(this.clients.values()).map(c => ({
            id: c.id,
            name: c.name,
            isHost: false,
            avatar: c.avatar || '',
            frame: sanitizeFrame(c.frame),
            profileId: c.profileId ?? null,
          })),
        ];

        this.sendJson(ws, {
          type: 'welcome',
          selfId: clientId,
          roomCode: this.roomCode,
          serverTime: Date.now(),
          participants: this.getPublicParticipants(),
          media: this.media,
          playback: this.playback,
          buffering: this.getBufferingList(),
          suggestions: this.getPublicSuggestions(),
          messages: this.messages.slice(-MAX_CHAT_HISTORY),
        });

        this.syncHostParticipants();
        this.addSystemMessageFromHost(`${guestName} подключился`);
        return;
      }

      const client = this.clients.get(clientId);
      if (!client) return;
      client.alive = true;
      this.handleHostAction(msg, client);
    });

    ws.on('close', () => {
      clearTimeout(joinTimeout);
      if (clientId) this.removeGuest(clientId, false);
    });

    ws.on('error', () => {
      clearTimeout(joinTimeout);
      if (clientId) this.removeGuest(clientId, false);
    });
  }

  removeGuest(clientId, timedOut) {
    const client = this.clients.get(clientId);
    if (!client) return;
    this.clients.delete(clientId);
    if (this.bufferingUsers.delete(clientId)) {
      const payload = { buffering: this.getBufferingList() };
      this.broadcastFromHost({ type: 'buffering', ...payload });
      this.emit('buffering', payload);
    }
    this.syncHostParticipants();
    this.addSystemMessageFromHost(
      timedOut ? `${client.name} отключился (таймаут)` : `${client.name} покинул комнату`
    );
  }

  handleHostAction(msg, sender) {
    switch (msg.type) {
      case 'chat': {
        const message = this.pushMessage({
          type: 'chat',
          senderId: sender.id,
          senderName: sender.name,
          senderAvatar: sender.avatar || '',
          senderFrame: sanitizeFrame(sender.frame),
          text: msg.text,
        });
        if (!message) return;
        this.broadcastFromHost({ type: 'chat', message });
        this.emit('chat', { message });
        break;
      }

      case 'profile_update': {
        if (typeof msg.frame === 'string') sender.frame = sanitizeFrame(msg.frame);
        if (typeof msg.avatar === 'string') sender.avatar = sanitizeHttpsUrl(msg.avatar);
        if (typeof msg.name === 'string' && msg.name.trim()) sender.name = sanitizeName(msg.name, sender.name);
        if (isValidPositiveInt(msg.profileId)) sender.profileId = msg.profileId;
        this.syncHostParticipants();
        break;
      }

      case 'reaction': {
        const emoji = typeof msg.emoji === 'string' ? msg.emoji : '';
        if (!ALLOWED_REACTIONS.has(emoji)) return;
        const payload = {
          id: randomUUID(),
          emoji,
          senderId: sender.id,
          senderName: sender.name,
          senderAvatar: sender.avatar || '',
          senderFrame: sanitizeFrame(sender.frame),
          timestamp: Date.now(),
        };
        this.broadcastFromHost({ type: 'reaction', ...payload });
        this.emit('reaction', payload);
        break;
      }

      case 'control': {
        const action = msg.action;
        if (!['play', 'pause', 'seek', 'rate', 'skip'].includes(action)) return;
        const patch = {};
        if (action === 'play') patch.paused = false;
        if (action === 'pause') patch.paused = true;
        if (typeof msg.paused === 'boolean' && (action === 'seek' || action === 'skip')) {
          patch.paused = msg.paused;
        }
        if (isFiniteTime(msg.currentTime)) patch.currentTime = msg.currentTime;
        if (isValidRate(msg.playbackRate)) patch.playbackRate = msg.playbackRate;

        const playback = this.applyPlaybackPatch(patch, sender.name);
        const eventPayload = {
          action,
          playback,
          actorId: sender.id,
          actorName: sender.name,
        };
        this.broadcastFromHost({ type: 'control', ...eventPayload });
        this.emit('control', eventPayload);

        if (action === 'pause') {
          this.addSystemMessageFromHost(`${sender.name} поставил на паузу (${formatClock(playback.currentTime)})`);
        } else if (action === 'play') {
          this.addSystemMessageFromHost(`${sender.name} возобновил просмотр`);
        } else if (action === 'skip') {
          this.addSystemMessageFromHost(`${sender.name} пропустил опенинг → ${formatClock(playback.currentTime)}`);
        } else if (action === 'seek') {
          this.addSystemMessageFromHost(`${sender.name} перемотал на ${formatClock(playback.currentTime)}`);
        } else if (action === 'rate') {
          this.addSystemMessageFromHost(`${sender.name} изменил скорость на ${playback.playbackRate}x`);
        }
        break;
      }

      case 'media': {
        const media = sanitizeMedia({ ...msg.media, updatedBy: sender.name });
        if (!media) return;
        this.media = media;
        const playback = this.applyPlaybackPatch({
          paused: typeof msg.paused === 'boolean' ? msg.paused : true,
          currentTime: isFiniteTime(msg.currentTime) ? msg.currentTime : 0,
        }, sender.name);
        const eventPayload = {
          media,
          playback,
          actorId: sender.id,
          actorName: sender.name,
        };
        this.broadcastFromHost({ type: 'media', ...eventPayload });
        this.emit('media', eventPayload);
        const title = [media.releaseTitle, media.episodeName].filter(Boolean).join(' — ');
        this.addSystemMessageFromHost(`${sender.name} включил: ${title || `Серия ${media.episodePosition}`}`);
        break;
      }

      case 'ping': {
        if (typeof msg.clientSentAt === 'number' && Number.isFinite(msg.clientSentAt)) {
          this.sendJson(sender.ws, {
            type: 'pong',
            clientSentAt: msg.clientSentAt,
            serverTime: Date.now(),
          });
        }
        break;
      }

      case 'heartbeat': {
        // Authoritative time tick (host-originated only).
        if (sender.id !== this.selfId) break;
        const patch = {};
        if (isFiniteTime(msg.currentTime)) patch.currentTime = msg.currentTime;
        if (typeof msg.paused === 'boolean') patch.paused = msg.paused;
        if (isValidRate(msg.playbackRate)) patch.playbackRate = msg.playbackRate;
        const playback = this.applyPlaybackPatch(patch, sender.name);
        this.broadcastFromHost({ type: 'sync_tick', playback });
        this.emit('sync_tick', { playback });
        break;
      }

      case 'buffering': {
        const isBuf = Boolean(msg.buffering);
        if (isBuf) {
          this.bufferingUsers.set(sender.id, sender.name);
        } else {
          this.bufferingUsers.delete(sender.id);
        }
        const payload = { buffering: this.getBufferingList() };
        this.broadcastFromHost({ type: 'buffering', ...payload });
        this.emit('buffering', payload);
        break;
      }

      case 'suggest_add': {
        const clean = sanitizeSuggestionInput(msg.suggestion);
        if (!clean) break;
        const existing = this.suggestions.find(s => s.releaseId === clean.releaseId);
        if (existing) {
          if (!existing.votes.includes(sender.id)) {
            existing.votes.push(sender.id);
          }
        } else {
          if (this.suggestions.length >= MAX_SUGGESTIONS) {
            this.suggestions.pop();
          }
          this.suggestions.unshift({
            id: randomUUID(),
            ...clean,
            addedById: sender.id,
            addedByName: sender.name,
            addedAt: Date.now(),
            votes: [sender.id],
          });
          this.addSystemMessageFromHost(`${sender.name} предложил к просмотру: ${clean.title}`);
        }
        const payload = { suggestions: this.getPublicSuggestions() };
        this.broadcastFromHost({ type: 'suggestions', ...payload });
        this.emit('suggestions', payload);
        break;
      }

      case 'suggest_vote': {
        const target = this.suggestions.find(s => s.id === msg.suggestionId);
        if (!target) break;
        const idx = target.votes.indexOf(sender.id);
        if (idx >= 0) target.votes.splice(idx, 1);
        else target.votes.push(sender.id);
        const payload = { suggestions: this.getPublicSuggestions() };
        this.broadcastFromHost({ type: 'suggestions', ...payload });
        this.emit('suggestions', payload);
        break;
      }

      case 'suggest_remove': {
        const idx = this.suggestions.findIndex(s => s.id === msg.suggestionId);
        if (idx < 0) break;
        const item = this.suggestions[idx];
        if (item.addedById !== sender.id && sender.id !== this.selfId) break;
        this.suggestions.splice(idx, 1);
        const payload = { suggestions: this.getPublicSuggestions() };
        this.broadcastFromHost({ type: 'suggestions', ...payload });
        this.emit('suggestions', payload);
        break;
      }

      case 'sync_request': {
        this.sendJson(sender.ws, {
          type: 'sync',
          serverTime: Date.now(),
          media: this.media,
          playback: this.playback,
        });
        break;
      }
    }
  }

  async joinRoom({ address, roomCode, name, avatar, frame, profileId } = {}) {
    await this.leaveRoom(false);

    const url = normalizeServerUrl(address);
    const code = sanitizeCode(roomCode);
    if (!code) throw new Error('Введите код комнаты');
    const guestName = sanitizeName(name, 'Гость');

    this.mode = 'guest';
    this.status = 'connecting';
    this.error = null;
    this.address = sanitizeText(address, 256);
    this.roomCode = code;
    this.selfName = guestName;
    this.selfAvatar = sanitizeHttpsUrl(avatar);
    this.selfFrame = sanitizeFrame(frame);
    this.selfProfileId = isValidPositiveInt(profileId) ? profileId : null;
    this.messages = [];
    this.participants = [];
    this.bufferingUsers.clear();
    this.suggestions = [];
    this.clockSamples = [];
    this.clockOffsetMs = 0;
    this.media = null;
    this.playback = createDefaultPlayback();
    this.emit('state', this.getState());

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url, { maxPayload: MAX_MESSAGE_BYTES, handshakeTimeout: 8000 });
      this.socket = ws;

      const connectTimeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        ws.terminate();
        this.resetState('Время подключения истекло');
        reject(new Error('Время подключения истекло'));
      }, 10000);

      ws.on('open', () => {
        this.sendJson(ws, {
          type: 'join',
          roomCode: code,
          name: guestName,
          avatar: this.selfAvatar,
          frame: this.selfFrame,
          profileId: this.selfProfileId,
        });
      });

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (!settled) {
          if (msg.type === 'welcome') {
            settled = true;
            clearTimeout(connectTimeout);
            this.status = 'connected';
            this.selfId = msg.selfId;
            this.roomCode = msg.roomCode || code;
            if (typeof msg.serverTime === 'number' && Number.isFinite(msg.serverTime)) {
              this.clockOffsetMs = Math.round(msg.serverTime - Date.now());
            }
            this.participants = Array.isArray(msg.participants) ? msg.participants : [];
            this.media = msg.media || null;
            this.playback = msg.playback || createDefaultPlayback();
            this.bufferingUsers = new Map(
              Array.isArray(msg.buffering) ? msg.buffering.map(b => [b.id, b.name]) : []
            );
            this.suggestions = Array.isArray(msg.suggestions) ? msg.suggestions : [];
            this.messages = Array.isArray(msg.messages) ? msg.messages.slice(-MAX_CHAT_HISTORY) : [];
            this.startClockPingLoop();
            const state = this.getState();
            this.emit('state', state);
            resolve(state);
            return;
          }
          if (msg.type === 'error') {
            settled = true;
            clearTimeout(connectTimeout);
            const message = sanitizeText(msg.message, 200) || 'Не удалось войти в комнату';
            this.resetState(message);
            ws.close();
            reject(new Error(message));
            return;
          }
        }

        this.handleGuestIncoming(msg);
      });

      ws.on('error', () => {
        clearTimeout(connectTimeout);
        if (!settled) {
          settled = true;
          const message = 'Не удалось подключиться к комнате. Проверьте адрес, порт и VPN.';
          this.resetState(message);
          reject(new Error(message));
        } else if (this.mode === 'guest') {
          this.resetState('Соединение с комнатой потеряно');
        }
      });

      ws.on('close', () => {
        clearTimeout(connectTimeout);
        if (!settled) {
          settled = true;
          const message = 'Сервер закрыл соединение';
          this.resetState(message);
          reject(new Error(message));
        } else if (this.socket === ws && this.mode === 'guest') {
          this.resetState('Вы отключены от комнаты');
        }
      });
    });
  }

  startClockPingLoop() {
    if (this.clockPingTimer) {
      clearInterval(this.clockPingTimer);
      this.clockPingTimer = null;
    }
    const sendPing = () => {
      if (this.mode === 'guest' && this.status === 'connected' && this.socket) {
        this.sendJson(this.socket, { type: 'ping', clientSentAt: Date.now() });
      }
    };
    sendPing();
    this.clockPingTimer = setInterval(sendPing, CLOCK_PING_INTERVAL_MS);
  }

  recordPong(clientSentAt, serverTime) {
    if (typeof clientSentAt !== 'number' || typeof serverTime !== 'number') return;
    const now = Date.now();
    const rtt = Math.max(0, now - clientSentAt);
    if (rtt > 5000) return;
    const offset = Math.round(serverTime + rtt / 2 - now);
    this.clockSamples.push({ rtt, offset });
    if (this.clockSamples.length > 6) {
      this.clockSamples.shift();
    }
    // Use the sample with the lowest RTT for best NTP accuracy.
    const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.clockOffsetMs = best.offset;
    this.emit('clock', { clockOffsetMs: this.clockOffsetMs, rttMs: rtt });
  }

  handleGuestIncoming(msg) {
    switch (msg.type) {
      case 'pong':
        this.recordPong(msg.clientSentAt, msg.serverTime);
        break;

      case 'sync_tick':
        if (msg.playback) {
          this.playback = msg.playback;
          this.emit('sync_tick', { playback: msg.playback });
        }
        break;

      case 'buffering':
        if (Array.isArray(msg.buffering)) {
          this.bufferingUsers = new Map(msg.buffering.map(b => [b.id, b.name]));
          this.emit('buffering', { buffering: this.getBufferingList() });
        }
        break;

      case 'suggestions':
        if (Array.isArray(msg.suggestions)) {
          this.suggestions = msg.suggestions;
          this.emit('suggestions', { suggestions: this.getPublicSuggestions() });
        }
        break;

      case 'participants':
        if (Array.isArray(msg.participants)) {
          this.participants = msg.participants;
          this.emit('participants', { participants: this.getPublicParticipants() });
        }
        break;

      case 'chat':
        if (msg.message) {
          const message = this.pushMessage(msg.message);
          if (message) this.emit('chat', { message });
        }
        break;

      case 'reaction':
        if (typeof msg.emoji === 'string' && ALLOWED_REACTIONS.has(msg.emoji)) {
          this.emit('reaction', {
            id: msg.id || randomUUID(),
            emoji: msg.emoji,
            senderId: msg.senderId,
            senderName: sanitizeName(msg.senderName, ''),
            senderAvatar: sanitizeHttpsUrl(msg.senderAvatar),
            senderFrame: sanitizeFrame(msg.senderFrame),
            timestamp: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now(),
          });
        }
        break;

      case 'control':
        if (msg.playback) {
          this.playback = msg.playback;
          this.emit('control', {
            action: msg.action,
            playback: msg.playback,
            actorId: msg.actorId,
            actorName: msg.actorName,
          });
        }
        break;

      case 'media':
        this.media = msg.media || null;
        if (msg.playback) this.playback = msg.playback;
        this.emit('media', {
          media: this.media,
          playback: this.playback,
          actorId: msg.actorId,
          actorName: msg.actorName,
        });
        break;

      case 'sync':
        this.media = msg.media || null;
        if (msg.playback) this.playback = msg.playback;
        if (typeof msg.serverTime === 'number' && Number.isFinite(msg.serverTime) && this.socket) {
          this.sendJson(this.socket, { type: 'ping', clientSentAt: Date.now() });
        }
        this.emit('sync', { media: this.media, playback: this.playback, actorId: msg.actorId ?? null });
        break;

      case 'room_closed':
        this.resetState(sanitizeText(msg.message, 200) || 'Хост закрыл комнату');
        break;
    }
  }

  resetState(errorMessage = null) {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.clockPingTimer) {
      clearInterval(this.clockPingTimer);
      this.clockPingTimer = null;
    }
    this.clockSamples = [];
    this.clockOffsetMs = 0;
    this.bufferingUsers.clear();
    this.suggestions = [];
    this.mode = 'idle';
    this.status = 'idle';
    this.error = errorMessage;
    this.server = null;
    this.socket = null;
    this.roomCode = '';
    this.address = '';
    this.selfId = null;
    this.participants = [];
    this.clients.clear();
    this.media = null;
    this.playback = createDefaultPlayback();
    this.emit('state', this.getState());
  }

  async leaveRoom(notify = true) {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.clockPingTimer) {
      clearInterval(this.clockPingTimer);
      this.clockPingTimer = null;
    }
    this.clockSamples = [];
    this.clockOffsetMs = 0;
    this.bufferingUsers.clear();
    this.suggestions = [];

    const prevMode = this.mode;
    const prevServer = this.server;
    const prevSocket = this.socket;
    const prevClients = Array.from(this.clients.values());

    this.mode = 'idle';
    this.status = 'idle';
    this.error = null;
    this.server = null;
    this.socket = null;
    this.roomCode = '';
    this.address = '';
    this.selfId = null;
    this.participants = [];
    this.clients.clear();
    this.media = null;
    this.playback = createDefaultPlayback();
    this.messages = [];

    if (prevMode === 'host' && prevServer) {
      for (const client of prevClients) {
        if (notify) {
          this.sendJson(client.ws, { type: 'room_closed', message: 'Хост закрыл комнату' });
        }
        try {
          client.ws.close();
        } catch {
          // ignore
        }
      }
      await new Promise((resolve) => {
        try {
          prevServer.close(() => resolve());
        } catch {
          resolve();
        }
      });
    } else if (prevSocket) {
      try {
        prevSocket.close();
      } catch {
        // ignore
      }
    }

    if (notify) {
      this.emit('state', this.getState());
    }
    return this.getState();
  }

  sendChat(text) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    const cleaned = sanitizeText(text, MAX_CHAT_LENGTH);
    if (!cleaned) return false;

    if (this.mode === 'host') {
      const message = this.pushMessage({
        type: 'chat',
        senderId: this.selfId,
        senderName: this.selfName,
        senderAvatar: this.selfAvatar,
        senderFrame: this.selfFrame,
        text: cleaned,
      });
      if (!message) return false;
      this.broadcastFromHost({ type: 'chat', message });
      this.emit('chat', { message });
      return true;
    }

    this.sendJson(this.socket, { type: 'chat', text: cleaned });
    return true;
  }

  updateProfile(patch = {}) {
    if (!patch || typeof patch !== 'object') return false;
    if (typeof patch.frame === 'string') this.selfFrame = sanitizeFrame(patch.frame);
    if (typeof patch.avatar === 'string') this.selfAvatar = sanitizeHttpsUrl(patch.avatar);
    if (typeof patch.name === 'string' && patch.name.trim()) this.selfName = sanitizeName(patch.name, this.selfName);
    if (isValidPositiveInt(patch.profileId)) this.selfProfileId = patch.profileId;

    if (this.mode === 'idle' || this.status !== 'connected') return true;
    if (this.mode === 'host') {
      this.syncHostParticipants();
      return true;
    }
    this.sendJson(this.socket, {
      type: 'profile_update',
      name: this.selfName,
      avatar: this.selfAvatar,
      frame: this.selfFrame,
      profileId: this.selfProfileId,
    });
    return true;
  }

  sendReaction(emoji) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (typeof emoji !== 'string' || !ALLOWED_REACTIONS.has(emoji)) return false;
    if (this.mode === 'host') {
      this.handleHostAction(
        { type: 'reaction', emoji },
        { id: this.selfId, name: this.selfName, avatar: this.selfAvatar, frame: this.selfFrame }
      );
      return true;
    }
    this.sendJson(this.socket, { type: 'reaction', emoji });
    return true;
  }

  sendControl(payload) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (!payload || typeof payload !== 'object') return false;

    if (this.mode === 'host') {
      this.handleHostAction(
        { ...payload, type: 'control' },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }

    const outgoing = { type: 'control', action: payload.action };
    if (isFiniteTime(payload.currentTime)) outgoing.currentTime = payload.currentTime;
    if (isValidRate(payload.playbackRate)) outgoing.playbackRate = payload.playbackRate;
    if (typeof payload.paused === 'boolean') outgoing.paused = payload.paused;
    this.sendJson(this.socket, outgoing);
    return true;
  }

  sendMedia(payload) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (!payload || typeof payload !== 'object') return false;

    if (this.mode === 'host') {
      this.handleHostAction(
        { ...payload, type: 'media' },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }

    this.sendJson(this.socket, {
      type: 'media',
      media: payload.media,
      paused: typeof payload.paused === 'boolean' ? payload.paused : true,
      currentTime: isFiniteTime(payload.currentTime) ? payload.currentTime : 0,
    });
    return true;
  }

  sendHeartbeat(payload) {
    if (this.mode !== 'host' || this.status !== 'connected') return false;
    if (!payload || typeof payload !== 'object') return false;
    this.handleHostAction(
      { ...payload, type: 'heartbeat' },
      { id: this.selfId, name: this.selfName }
    );
    return true;
  }

  sendBuffering(buffering) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    const flag = Boolean(buffering);
    if (this.mode === 'host') {
      this.handleHostAction(
        { type: 'buffering', buffering: flag },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }
    this.sendJson(this.socket, { type: 'buffering', buffering: flag });
    return true;
  }

  addSuggestion(suggestion) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (this.mode === 'host') {
      this.handleHostAction(
        { type: 'suggest_add', suggestion },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }
    this.sendJson(this.socket, { type: 'suggest_add', suggestion });
    return true;
  }

  voteSuggestion(suggestionId) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (typeof suggestionId !== 'string' || !suggestionId) return false;
    if (this.mode === 'host') {
      this.handleHostAction(
        { type: 'suggest_vote', suggestionId },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }
    this.sendJson(this.socket, { type: 'suggest_vote', suggestionId });
    return true;
  }

  removeSuggestion(suggestionId) {
    if (this.mode === 'idle' || this.status !== 'connected') return false;
    if (typeof suggestionId !== 'string' || !suggestionId) return false;
    if (this.mode === 'host') {
      this.handleHostAction(
        { type: 'suggest_remove', suggestionId },
        { id: this.selfId, name: this.selfName }
      );
      return true;
    }
    this.sendJson(this.socket, { type: 'suggest_remove', suggestionId });
    return true;
  }

  requestSync(snapshot = null) {
    if (this.mode === 'guest' && this.status === 'connected') {
      this.sendJson(this.socket, { type: 'sync_request' });
      return { ok: true, mode: 'guest', currentTime: this.playback?.currentTime ?? 0 };
    }
    if (this.mode === 'host' && this.status === 'connected') {
      if (snapshot && typeof snapshot === 'object') {
        const patch = {};
        if (typeof snapshot.paused === 'boolean') patch.paused = snapshot.paused;
        if (isFiniteTime(snapshot.currentTime)) patch.currentTime = snapshot.currentTime;
        if (isValidRate(snapshot.playbackRate)) patch.playbackRate = snapshot.playbackRate;
        if (Object.keys(patch).length > 0) {
          this.applyPlaybackPatch(patch, this.selfName);
        }
        if (snapshot.media && typeof snapshot.media === 'object') {
          const cleanMedia = sanitizeMedia({ ...snapshot.media, updatedBy: this.selfName });
          if (cleanMedia) this.media = cleanMedia;
        }
      }
      const payload = {
        type: 'sync',
        serverTime: Date.now(),
        media: this.media,
        playback: this.playback,
        actorId: this.selfId,
      };
      this.broadcastFromHost(payload);
      this.emit('sync', { media: this.media, playback: this.playback, actorId: this.selfId });
      this.addSystemMessageFromHost(
        `${this.selfName} синхронизировал комнату (${formatClock(this.playback.currentTime)})`
      );
      return { ok: true, mode: 'host', currentTime: this.playback.currentTime };
    }
    return { ok: false };
  }

  dispose() {
    this.leaveRoom(false);
  }
}

module.exports = { WatchTogetherService, getLocalAddresses, DEFAULT_PORT };
