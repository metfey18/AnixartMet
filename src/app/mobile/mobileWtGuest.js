const DEFAULT_PORT = 48123;
const MAX_CHAT_HISTORY = 200;
const MAX_CHAT_LENGTH = 500;
const MAX_NAME_LENGTH = 32;
const CLOCK_PING_INTERVAL_MS = 12000;

function sanitizeText(value, maxLen) {
    if (typeof value !== "string") return "";
    return value.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function normalizeServerUrl(rawAddress) {
    const input = sanitizeText(rawAddress, 256);
    if (!input) throw new Error("Укажите адрес сервера");

    let candidate = input;
    let explicitScheme = false;
    if (/^wss?:\/\//i.test(candidate)) {
        explicitScheme = true;
    } else if (/^https:\/\//i.test(candidate)) {
        explicitScheme = true;
        candidate = candidate.replace(/^https:\/\//i, "wss://");
    } else if (/^http:\/\//i.test(candidate)) {
        explicitScheme = true;
        candidate = candidate.replace(/^http:\/\//i, "ws://");
    } else {
        candidate = `ws://${candidate}`;
    }

    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        throw new Error("Некорректный адрес сервера");
    }

    if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
        throw new Error("Поддерживаются только адреса ws:// и wss://");
    }
    if (!parsed.hostname) {
        throw new Error("Некорректный адрес сервера");
    }
    if (!explicitScheme && !parsed.port) {
        parsed.port = String(DEFAULT_PORT);
    }
    return parsed.href;
}

function defaultPlayback() {
    return {
        paused: true,
        currentTime: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: "",
    };
}

export class MobileWatchTogetherGuest {
    constructor(onEvent) {
        this.onEvent = onEvent;
        this.socket = null;
        this.clockPingTimer = null;
        this.clockSamples = [];
        this.clockOffsetMs = 0;
        this.mode = "idle";
        this.status = "idle";
        this.error = null;
        this.roomCode = "";
        this.address = "";
        this.selfId = null;
        this.selfName = "Гость";
        this.selfAvatar = "";
        this.selfFrame = "none";
        this.selfProfileId = null;
        this.participants = [];
        this.buffering = [];
        this.suggestions = [];
        this.messages = [];
        this.media = null;
        this.playback = defaultPlayback();
    }

    emit(type, payload) {
        this.onEvent?.({ type, payload });
    }

    getState() {
        return {
            active: this.mode !== "idle" && this.status === "connected",
            mode: this.mode,
            status: this.status,
            error: this.error,
            roomCode: this.roomCode,
            port: DEFAULT_PORT,
            address: this.address,
            addresses: [],
            selfId: this.selfId,
            selfName: this.selfName,
            participants: this.participants,
            media: this.media,
            playback: this.playback,
            clockOffsetMs: this.clockOffsetMs,
            buffering: this.buffering,
            suggestions: this.suggestions,
            messages: this.messages,
            tunnel: { status: "idle", url: "", error: null, progress: null },
        };
    }

    sendJson(obj) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
        try {
            this.socket.send(JSON.stringify(obj));
            return true;
        } catch {
            return false;
        }
    }

    async hostRoom() {
        throw new Error(
            "Создание сервера доступно в ПК-версии AnixartMet. С телефона можно войти в любую комнату по ссылке временного сервера или IP.",
        );
    }

    async joinRoom(options = {}) {
        await this.leaveRoom(false);
        const url = normalizeServerUrl(options.address);
        const code = String(options.roomCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
        if (!code || code.length < 4) {
            throw new Error("Введите код комнаты (4–8 символов)");
        }
        const guestName = sanitizeText(options.name, MAX_NAME_LENGTH) || "Гость";
        this.mode = "guest";
        this.status = "connecting";
        this.error = null;
        this.address = url;
        this.roomCode = code;
        this.selfName = guestName;
        this.selfAvatar = typeof options.avatar === "string" ? options.avatar : "";
        this.selfFrame = typeof options.frame === "string" ? options.frame : "none";
        this.selfProfileId = Number.isInteger(options.profileId) ? options.profileId : null;
        this.emit("state", this.getState());

        return new Promise((resolve, reject) => {
            let settled = false;
            let ws;
            try {
                ws = new WebSocket(url);
            } catch (err) {
                this.resetState(err?.message || "Не удалось открыть соединение");
                reject(new Error(err?.message || "Не удалось открыть соединение"));
                return;
            }
            this.socket = ws;

            const connectTimeout = setTimeout(() => {
                if (settled) return;
                settled = true;
                try { ws.close(); } catch {}
                this.resetState("Время подключения истекло");
                reject(new Error("Время подключения истекло"));
            }, 12000);

            ws.addEventListener("open", () => {
                this.sendJson({
                    type: "join",
                    roomCode: code,
                    name: guestName,
                    avatar: this.selfAvatar,
                    frame: this.selfFrame,
                    profileId: this.selfProfileId,
                });
            });

            ws.addEventListener("message", (ev) => {
                let msg;
                try {
                    msg = JSON.parse(String(ev.data || ""));
                } catch {
                    return;
                }
                if (!msg || typeof msg !== "object") return;

                if (!settled) {
                    if (msg.type === "welcome") {
                        settled = true;
                        clearTimeout(connectTimeout);
                        this.status = "connected";
                        this.selfId = msg.selfId;
                        this.roomCode = msg.roomCode || code;
                        if (typeof msg.serverTime === "number" && Number.isFinite(msg.serverTime)) {
                            this.clockOffsetMs = Math.round(msg.serverTime - Date.now());
                        }
                        this.participants = Array.isArray(msg.participants) ? msg.participants : [];
                        this.media = msg.media || null;
                        this.playback = msg.playback || defaultPlayback();
                        this.buffering = Array.isArray(msg.buffering) ? msg.buffering : [];
                        this.suggestions = Array.isArray(msg.suggestions) ? msg.suggestions : [];
                        this.messages = Array.isArray(msg.messages) ? msg.messages.slice(-MAX_CHAT_HISTORY) : [];
                        this.startClockPingLoop();
                        const st = this.getState();
                        this.emit("state", st);
                        resolve(st);
                        return;
                    }
                    if (msg.type === "error") {
                        settled = true;
                        clearTimeout(connectTimeout);
                        const errMsg = sanitizeText(msg.message, 200) || "Не удалось войти в комнату";
                        this.resetState(errMsg);
                        try { ws.close(); } catch {}
                        reject(new Error(errMsg));
                        return;
                    }
                }
                this.handleIncoming(msg);
            });

            ws.addEventListener("error", () => {
                clearTimeout(connectTimeout);
                if (!settled) {
                    settled = true;
                    const errMsg = "Не удалось подключиться к комнате. Проверьте ссылку или сеть.";
                    this.resetState(errMsg);
                    reject(new Error(errMsg));
                } else if (this.mode === "guest") {
                    this.resetState("Соединение с комнатой потеряно");
                }
            });

            ws.addEventListener("close", () => {
                clearTimeout(connectTimeout);
                if (!settled) {
                    settled = true;
                    const errMsg = "Сервер закрыл соединение";
                    this.resetState(errMsg);
                    reject(new Error(errMsg));
                } else if (this.socket === ws && this.mode === "guest") {
                    this.resetState("Вы отключены от комнаты");
                }
            });
        });
    }

    startClockPingLoop() {
        if (this.clockPingTimer) clearInterval(this.clockPingTimer);
        const sendPing = () => {
            if (this.mode === "guest" && this.status === "connected") {
                this.sendJson({ type: "ping", clientSentAt: Date.now() });
            }
        };
        sendPing();
        this.clockPingTimer = setInterval(sendPing, CLOCK_PING_INTERVAL_MS);
    }

    recordPong(clientSentAt, serverTime) {
        if (typeof clientSentAt !== "number" || typeof serverTime !== "number") return;
        const now = Date.now();
        const rtt = Math.max(0, now - clientSentAt);
        if (rtt > 5000) return;
        const offset = Math.round(serverTime + rtt / 2 - now);
        this.clockSamples.push({ rtt, offset });
        if (this.clockSamples.length > 6) this.clockSamples.shift();
        const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
        this.clockOffsetMs = best.offset;
        this.emit("clock", { clockOffsetMs: this.clockOffsetMs, rttMs: rtt });
    }

    handleIncoming(msg) {
        switch (msg.type) {
            case "pong":
                this.recordPong(msg.clientSentAt, msg.serverTime);
                break;
            case "sync_tick":
                if (msg.playback) {
                    this.playback = msg.playback;
                    this.emit("sync_tick", { playback: msg.playback });
                }
                break;
            case "buffering":
                if (Array.isArray(msg.buffering)) {
                    this.buffering = msg.buffering;
                    this.emit("buffering", { buffering: this.buffering });
                }
                break;
            case "suggestions":
                if (Array.isArray(msg.suggestions)) {
                    this.suggestions = msg.suggestions;
                    this.emit("suggestions", { suggestions: this.suggestions });
                }
                break;
            case "participants":
                if (Array.isArray(msg.participants)) {
                    this.participants = msg.participants;
                    this.emit("participants", { participants: this.participants });
                }
                break;
            case "chat":
                if (msg.message) {
                    this.messages = [...this.messages, msg.message].slice(-MAX_CHAT_HISTORY);
                    this.emit("chat", { message: msg.message });
                }
                break;
            case "reaction":
                if (typeof msg.emoji === "string") {
                    this.emit("reaction", {
                        id: msg.id || `${Date.now()}-${Math.random()}`,
                        emoji: msg.emoji,
                        senderId: msg.senderId,
                        senderName: msg.senderName || "",
                        senderAvatar: msg.senderAvatar || "",
                        senderFrame: msg.senderFrame || "none",
                        timestamp: msg.timestamp || Date.now(),
                    });
                }
                break;
            case "control":
                if (msg.playback) {
                    this.playback = msg.playback;
                    this.emit("control", {
                        action: msg.action,
                        playback: msg.playback,
                        actorId: msg.actorId,
                        actorName: msg.actorName,
                    });
                }
                break;
            case "media":
                this.media = msg.media || null;
                if (msg.playback) this.playback = msg.playback;
                this.emit("media", {
                    media: this.media,
                    playback: this.playback,
                    actorId: msg.actorId,
                    actorName: msg.actorName,
                });
                break;
            case "sync":
                this.media = msg.media || null;
                if (msg.playback) this.playback = msg.playback;
                this.sendJson({ type: "ping", clientSentAt: Date.now() });
                this.emit("sync", { media: this.media, playback: this.playback, actorId: msg.actorId ?? null });
                break;
            case "room_closed":
                this.resetState(sanitizeText(msg.message, 200) || "Хост закрыл комнату");
                break;
        }
    }

    resetState(errorMessage = null) {
        if (this.clockPingTimer) {
            clearInterval(this.clockPingTimer);
            this.clockPingTimer = null;
        }
        this.clockSamples = [];
        this.clockOffsetMs = 0;
        this.buffering = [];
        this.suggestions = [];
        this.mode = "idle";
        this.status = "idle";
        this.error = errorMessage;
        this.socket = null;
        this.roomCode = "";
        this.address = "";
        this.selfId = null;
        this.participants = [];
        this.media = null;
        this.playback = defaultPlayback();
        this.emit("state", this.getState());
    }

    async leaveRoom(notify = true) {
        if (this.clockPingTimer) {
            clearInterval(this.clockPingTimer);
            this.clockPingTimer = null;
        }
        const prev = this.socket;
        this.socket = null;
        this.mode = "idle";
        this.status = "idle";
        this.error = null;
        this.roomCode = "";
        this.address = "";
        this.selfId = null;
        this.participants = [];
        this.buffering = [];
        this.suggestions = [];
        this.messages = [];
        this.media = null;
        this.playback = defaultPlayback();
        if (prev) {
            try { prev.close(); } catch {}
        }
        const st = this.getState();
        if (notify) this.emit("state", st);
        return st;
    }

    sendChat(text) {
        const cleaned = sanitizeText(text, MAX_CHAT_LENGTH);
        if (!cleaned) return false;
        return this.sendJson({ type: "chat", text: cleaned });
    }

    updateProfile(patch = {}) {
        if (!patch || typeof patch !== "object") return false;
        if (typeof patch.frame === "string") this.selfFrame = patch.frame;
        if (typeof patch.avatar === "string") this.selfAvatar = patch.avatar;
        if (typeof patch.name === "string" && patch.name.trim()) this.selfName = sanitizeText(patch.name, MAX_NAME_LENGTH);
        if (Number.isInteger(patch.profileId)) this.selfProfileId = patch.profileId;
        if (this.mode !== "guest" || this.status !== "connected") return true;
        return this.sendJson({
            type: "profile_update",
            name: this.selfName,
            avatar: this.selfAvatar,
            frame: this.selfFrame,
            profileId: this.selfProfileId,
        });
    }

    sendReaction(emoji) {
        if (typeof emoji !== "string" || !emoji) return false;
        return this.sendJson({ type: "reaction", emoji });
    }

    sendControl(payload = {}) {
        const outgoing = { type: "control", action: payload.action };
        if (typeof payload.currentTime === "number" && Number.isFinite(payload.currentTime)) outgoing.currentTime = payload.currentTime;
        if (typeof payload.playbackRate === "number" && Number.isFinite(payload.playbackRate)) outgoing.playbackRate = payload.playbackRate;
        if (typeof payload.paused === "boolean") outgoing.paused = payload.paused;
        return this.sendJson(outgoing);
    }

    sendMedia(payload = {}) {
        return this.sendJson({
            type: "media",
            media: payload.media,
            paused: typeof payload.paused === "boolean" ? payload.paused : true,
            currentTime: typeof payload.currentTime === "number" && Number.isFinite(payload.currentTime) ? payload.currentTime : 0,
        });
    }

    sendBuffering(flag) {
        return this.sendJson({ type: "buffering", buffering: Boolean(flag) });
    }

    addSuggestion(suggestion) {
        return this.sendJson({ type: "suggest_add", suggestion });
    }

    voteSuggestion(suggestionId) {
        return this.sendJson({ type: "suggest_vote", suggestionId });
    }

    removeSuggestion(suggestionId) {
        return this.sendJson({ type: "suggest_remove", suggestionId });
    }

    requestSync() {
        if (this.mode === "guest" && this.status === "connected") {
            this.sendJson({ type: "sync_request" });
            return { ok: true, mode: "guest", currentTime: this.playback?.currentTime ?? 0 };
        }
        return { ok: false };
    }
}
