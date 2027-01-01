import { writable } from "svelte/store";

const BG_SETTINGS_KEY = "customBgSettings";

const defaultBgSettings = {
    url: "",
    isLocal: false,
    isVideo: false,
    bgPaused: false,
    fileName: "",
    brightness: -45, // -90 (darkest) to +90 (lightest)
    blur: 4, // 0 to 24 px
    panelOpacity: 82, // 40 to 100 %
    fit: "cover", // "cover" | "contain"
};

export function isVideoUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return false;
    try {
        const parsed = new URL(rawUrl);
        return /\.(mp4|webm)$/i.test(parsed.pathname);
    } catch {
        return /\.(mp4|webm)(\?|$)/i.test(rawUrl);
    }
}

function readBgSettings() {
    try {
        const raw = localStorage.getItem(BG_SETTINGS_KEY);
        if (!raw) return { ...defaultBgSettings };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return { ...defaultBgSettings };
        return { ...defaultBgSettings, ...parsed };
    } catch {
        return { ...defaultBgSettings };
    }
}

export const backgroundStore = writable(readBgSettings());

let saveTimer = null;

function persistBgSettings(next) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        try {
            // Never serialize local wallpaper URLs into localStorage
            const toSave = next.isLocal ? { ...next, url: "" } : next;
            localStorage.setItem(BG_SETTINGS_KEY, JSON.stringify(toSave));
        } catch {
            // ignore quota errors
        }
    }, 120);
}

export function updateBackgroundSettings(patch) {
    backgroundStore.update((prev) => {
        const next = { ...prev, ...patch };
        persistBgSettings(next);
        return next;
    });
}

export async function initCustomBackground() {
    const current = readBgSettings();
    if (current.isLocal && typeof window !== "undefined" && window.appearance?.loadBackground) {
        try {
            const loaded = await window.appearance.loadBackground();
            const mediaUrl = loaded?.url || loaded?.dataUrl;
            if (mediaUrl) {
                backgroundStore.set({
                    ...current,
                    url: mediaUrl,
                    isVideo: Boolean(loaded.isVideo),
                    fileName: loaded.name || current.fileName,
                });
                return;
            }
        } catch {
            // ignore
        }
    }
    backgroundStore.set(current);
}

export async function pickCustomBackgroundFile() {
    if (!window.appearance?.pickBackground) return null;
    const res = await window.appearance.pickBackground();
    const mediaUrl = res?.url || res?.dataUrl;
    if (!res || res.canceled || !mediaUrl) return null;
    updateBackgroundSettings({
        url: mediaUrl,
        isLocal: true,
        isVideo: Boolean(res.isVideo),
        bgPaused: false,
        fileName: res.name || "",
    });
    return res;
}

export async function clearCustomBackground() {
    if (window.appearance?.clearBackground) {
        await window.appearance.clearBackground().catch(() => {});
    }
    updateBackgroundSettings({ url: "", isLocal: false, isVideo: false, bgPaused: false, fileName: "" });
}
