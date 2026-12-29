import { writable } from "svelte/store";

const BG_SETTINGS_KEY = "customBgSettings";

const defaultBgSettings = {
    url: "",
    isLocal: false,
    fileName: "",
    brightness: -45, // -90 (darkest) to +90 (lightest)
    blur: 4, // 0 to 24 px
    panelOpacity: 82, // 40 to 100 %
    fit: "cover", // "cover" | "contain"
};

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
            // Never serialize multi-MB local base64 wallpaper data URLs into localStorage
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
            if (loaded?.dataUrl) {
                backgroundStore.set({ ...current, url: loaded.dataUrl, fileName: loaded.name || current.fileName });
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
    if (!res || res.canceled || !res.dataUrl) return null;
    updateBackgroundSettings({ url: res.dataUrl, isLocal: true, fileName: res.name || "" });
    return res;
}

export async function clearCustomBackground() {
    if (window.appearance?.clearBackground) {
        await window.appearance.clearBackground().catch(() => {});
    }
    updateBackgroundSettings({ url: "", isLocal: false, fileName: "" });
}
