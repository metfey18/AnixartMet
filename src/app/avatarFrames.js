import { writable } from "svelte/store";

const STORAGE_KEY = "avatar_frame_v1";

export const AVATAR_FRAMES = [
    { id: "none", name: "Без рамки", badge: "" },
    { id: "crimson", name: "Алый неон", badge: "NEON" },
    { id: "eva", name: "Рей / NERV", badge: "EVA" },
    { id: "sakura", name: "Сакура", badge: "🌸" },
    { id: "cat_ears", name: "Неко-ушки", badge: "🐱" },
    { id: "shark_maid", name: "Акула-горничная", badge: "🦈" },
    { id: "aurora", name: "Сияние", badge: "✨" },
    { id: "gold", name: "Золото", badge: "👑" },
    { id: "ice", name: "Иней", badge: "❄" },
    { id: "fire", name: "Пламя", badge: "🔥" },
    { id: "galaxy", name: "Галактика", badge: "🌌" },
    { id: "rgb", name: "RGB", badge: "🌈" },
];

const VALID_IDS = new Set(AVATAR_FRAMES.map((f) => f.id));

function readSavedFrame() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && VALID_IDS.has(saved)) return saved;
    } catch {
        // ignore
    }
    return "none";
}

export const selectedAvatarFrame = writable(readSavedFrame());

export function setAvatarFrame(id) {
    const next = VALID_IDS.has(id) ? id : "none";
    selectedAvatarFrame.set(next);
    try {
        localStorage.setItem(STORAGE_KEY, next);
    } catch {
        // ignore
    }
}
