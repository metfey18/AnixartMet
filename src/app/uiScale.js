export const DEFAULT_UI_SCALES = {
    uiScale: 100,
    sidebarScale: 100,
    releaseScale: 100,
};

function clampInt(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeUiScales(guiSettings = {}) {
    return {
        uiScale: clampInt(guiSettings.uiScale, 80, 130, 100),
        sidebarScale: clampInt(guiSettings.sidebarScale, 75, 145, 100),
        releaseScale: clampInt(guiSettings.releaseScale, 70, 140, 100),
    };
}

export function applyUiScales(guiSettings = {}) {
    const s = normalizeUiScales(guiSettings);
    const root = document.documentElement;
    if (root) {
        root.style.setProperty("--sidebar-scale", String(s.sidebarScale / 100));
        root.style.setProperty("--release-scale", String(s.releaseScale / 100));
    }
    try {
        window.elecWindow?.setZoomFactor?.(s.uiScale / 100);
    } catch {
        // ignore if running outside Electron preload
    }
    return s;
}
