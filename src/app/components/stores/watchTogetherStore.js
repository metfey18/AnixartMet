import { writable, get } from "svelte/store";
import { selectedAvatarFrame } from "../../avatarFrames.js";

const initialState = {
    active: false,
    mode: "idle",
    status: "idle",
    error: null,
    roomCode: "",
    port: 48123,
    address: "",
    addresses: [],
    selfId: null,
    selfName: "Гость",
    participants: [],
    media: null,
    playback: {
        paused: true,
        currentTime: 0,
        playbackRate: 1,
        updatedAt: Date.now(),
        updatedBy: "",
    },
    clockOffsetMs: 0,
    rttMs: null,
    buffering: [],
    suggestions: [],
    messages: [],
    unreadCount: 0,
    chatOpen: false,
    resolvingMedia: false,
    mediaError: null,
    tunnel: {
        status: "idle",
        url: "",
        error: null,
        progress: null,
    },
    pendingInvite: null,
};

export const watchTogetherStore = writable({ ...initialState });

const controlListeners = new Set();
const mediaListeners = new Set();
const syncListeners = new Set();
const reactionListeners = new Set();

let initialized = false;
let unsubscribeIpc = null;
let unsubscribeFrame = null;

export function getExpectedTime(playback, clockOffsetMs = 0) {
    if (!playback || typeof playback.currentTime !== "number" || !Number.isFinite(playback.currentTime)) {
        return 0;
    }
    if (playback.paused) {
        return Math.max(0, playback.currentTime);
    }
    const serverNow = Date.now() + (Number.isFinite(clockOffsetMs) ? clockOffsetMs : 0);
    const elapsed = Math.max(0, (serverNow - (playback.updatedAt || serverNow)) / 1000);
    const rate = Number.isFinite(playback.playbackRate) && playback.playbackRate > 0 ? playback.playbackRate : 1;
    return Math.max(0, playback.currentTime + elapsed * rate);
}

export function onWatchTogetherControl(fn) {
    controlListeners.add(fn);
    return () => controlListeners.delete(fn);
}

export function onWatchTogetherMedia(fn) {
    mediaListeners.add(fn);
    return () => mediaListeners.delete(fn);
}

export function onWatchTogetherSync(fn) {
    syncListeners.add(fn);
    return () => syncListeners.delete(fn);
}

export function onWatchTogetherReaction(fn) {
    reactionListeners.add(fn);
    return () => reactionListeners.delete(fn);
}

function mergeMainState(prev, next) {
    const active = Boolean(next?.active);
    return {
        ...prev,
        ...next,
        active,
        chatOpen: active ? prev.chatOpen : false,
        unreadCount: active ? prev.unreadCount : 0,
        mediaError: active ? prev.mediaError : null,
        tunnel: next?.tunnel
            ? next.tunnel
            : (active ? prev.tunnel : { status: "idle", url: "", error: null, progress: null }),
    };
}

export function initWatchTogether() {
    if (initialized || typeof window === "undefined" || !window.watchTogether) return;
    initialized = true;

    window.watchTogether.getState()
        .then((state) => {
            if (state) {
                watchTogetherStore.update((prev) => mergeMainState(prev, state));
            }
        })
        .catch(() => {});

    window.watchTogether.consumePendingInvite?.()
        .then((invite) => {
            if (invite?.address && invite?.roomCode) {
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    pendingInvite: invite,
                }));
            }
        })
        .catch(() => {});

    unsubscribeFrame = selectedAvatarFrame.subscribe((frame) => {
        const cur = get(watchTogetherStore);
        if (cur.active) {
            window.watchTogether?.updateProfile?.({ frame });
        }
    });

    unsubscribeIpc = window.watchTogether.onEvent((event) => {
        if (!event || typeof event !== "object") return;
        const { type, payload } = event;

        switch (type) {
            case "state":
                watchTogetherStore.update((prev) => mergeMainState(prev, payload));
                break;

            case "invite":
                if (payload?.address && payload?.roomCode) {
                    watchTogetherStore.update((prev) => ({
                        ...prev,
                        pendingInvite: payload,
                    }));
                }
                break;

            case "tunnel":
                if (payload) {
                    watchTogetherStore.update((prev) => ({
                        ...prev,
                        tunnel: {
                            status: payload.status || "idle",
                            url: payload.url || "",
                            error: payload.error || null,
                            progress: payload.progress ?? null,
                        },
                    }));
                }
                break;

            case "participants":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    participants: payload?.participants ?? [],
                }));
                break;

            case "clock":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    clockOffsetMs: Number.isFinite(payload?.clockOffsetMs) ? payload.clockOffsetMs : prev.clockOffsetMs,
                    rttMs: Number.isFinite(payload?.rttMs) ? payload.rttMs : prev.rttMs,
                }));
                break;

            case "sync_tick":
                if (payload?.playback) {
                    watchTogetherStore.update((prev) => ({
                        ...prev,
                        playback: payload.playback,
                    }));
                }
                break;

            case "buffering":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    buffering: Array.isArray(payload?.buffering) ? payload.buffering : [],
                }));
                break;

            case "suggestions":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    suggestions: Array.isArray(payload?.suggestions) ? payload.suggestions : [],
                }));
                break;

            case "chat":
                if (payload?.message) {
                    watchTogetherStore.update((prev) => {
                        const messages = [...prev.messages, payload.message].slice(-200);
                        const shouldIncrement = !prev.chatOpen && payload.message.type === "chat" && payload.message.senderId !== prev.selfId;
                        return {
                            ...prev,
                            messages,
                            unreadCount: shouldIncrement ? prev.unreadCount + 1 : prev.unreadCount,
                        };
                    });
                }
                break;

            case "reaction":
                if (payload?.emoji) {
                    for (const listener of reactionListeners) {
                        listener(payload);
                    }
                }
                break;

            case "control":
                if (payload?.playback) {
                    watchTogetherStore.update((prev) => ({
                        ...prev,
                        playback: payload.playback,
                    }));
                    for (const listener of controlListeners) {
                        listener(payload);
                    }
                }
                break;

            case "media":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    media: payload?.media ?? null,
                    playback: payload?.playback ?? prev.playback,
                    mediaError: null,
                }));
                for (const listener of mediaListeners) {
                    listener(payload);
                }
                break;

            case "sync":
                watchTogetherStore.update((prev) => ({
                    ...prev,
                    media: payload?.media ?? prev.media,
                    playback: payload?.playback ?? prev.playback,
                }));
                for (const listener of syncListeners) {
                    listener(payload);
                }
                break;
        }
    });
}

export async function hostWatchTogetherRoom({ name, port, avatar, frame, profileId }) {
    initWatchTogether();
    const resolvedFrame = frame ?? get(selectedAvatarFrame) ?? "none";
    const state = await window.watchTogether.hostRoom({ name, port, avatar, frame: resolvedFrame, profileId });
    watchTogetherStore.update((prev) => ({
        ...mergeMainState(prev, state),
        error: null,
        unreadCount: 0,
    }));
    return state;
}

export async function joinWatchTogetherRoom({ address, roomCode, name, avatar, frame, profileId }) {
    initWatchTogether();
    const resolvedFrame = frame ?? get(selectedAvatarFrame) ?? "none";
    const state = await window.watchTogether.joinRoom({ address, roomCode, name, avatar, frame: resolvedFrame, profileId });
    watchTogetherStore.update((prev) => ({
        ...mergeMainState(prev, state),
        error: null,
        unreadCount: 0,
    }));
    return state;
}

export function updateWatchTogetherProfile(patch) {
    return window.watchTogether?.updateProfile?.(patch);
}

export async function leaveWatchTogetherRoom() {
    if (!window.watchTogether) return;
    await window.watchTogether.leaveRoom();
}

export async function startWatchTogetherTunnel() {
    if (!window.watchTogether?.startTunnel) return null;
    return window.watchTogether.startTunnel();
}

export async function stopWatchTogetherTunnel() {
    if (!window.watchTogether?.stopTunnel) return null;
    return window.watchTogether.stopTunnel();
}

export function sendWatchTogetherChat(text) {
    return window.watchTogether?.sendChat(text);
}

export function sendWatchTogetherReaction(emoji) {
    return window.watchTogether?.sendReaction(emoji);
}

export function sendWatchTogetherControl(payload) {
    return window.watchTogether?.sendControl(payload);
}

export function sendWatchTogetherMedia(payload) {
    return window.watchTogether?.sendMedia(payload);
}

export function sendWatchTogetherHeartbeat(payload) {
    return window.watchTogether?.sendHeartbeat(payload);
}

export function sendWatchTogetherBuffering(flag) {
    return window.watchTogether?.sendBuffering(flag);
}

export function addWatchTogetherSuggestion(suggestion) {
    return window.watchTogether?.addSuggestion(suggestion);
}

export function voteWatchTogetherSuggestion(id) {
    return window.watchTogether?.voteSuggestion(id);
}

export function removeWatchTogetherSuggestion(id) {
    return window.watchTogether?.removeSuggestion(id);
}

export function requestWatchTogetherSync(snapshot = null) {
    return window.watchTogether?.requestSync(snapshot);
}

export function setWatchTogetherChatOpen(open) {
    watchTogetherStore.update((prev) => ({
        ...prev,
        chatOpen: Boolean(open),
        unreadCount: open ? 0 : prev.unreadCount,
    }));
}

export function toggleWatchTogetherChat() {
    const current = get(watchTogetherStore);
    setWatchTogetherChatOpen(!current.chatOpen);
}

export function setWatchTogetherMediaStatus({ resolving, error = null }) {
    watchTogetherStore.update((prev) => ({
        ...prev,
        resolvingMedia: Boolean(resolving),
        mediaError: error,
    }));
}

export function clearPendingWatchTogetherInvite() {
    watchTogetherStore.update((prev) => ({
        ...prev,
        pendingInvite: null,
    }));
}

export function getWatchTogetherState() {
    return get(watchTogetherStore);
}

export function disposeWatchTogetherListener() {
    unsubscribeIpc?.();
    unsubscribeIpc = null;
    unsubscribeFrame?.();
    unsubscribeFrame = null;
    initialized = false;
}
