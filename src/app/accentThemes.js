export const ACCENT_STORAGE_KEY = "accentThemeV1";

export const ACCENT_PRESETS = [
    { id: "crimson", label: "Малиновый", hex: "#ff3e70", deep: "#cc2e56", hover: "#cf2655", soft: "#ff7aa2" },
    { id: "purple", label: "Фиолетовый", hex: "#a855f7", deep: "#7e22ce", hover: "#9333ea", soft: "#d8b4fe" },
    { id: "orange", label: "Оранжевый", hex: "#ff7a18", deep: "#d9530f", hover: "#ea580c", soft: "#ffb36b" },
    { id: "cyan", label: "Голубой", hex: "#06b6d4", deep: "#0891b2", hover: "#0e7490", soft: "#67e8f9" },
    { id: "blue", label: "Синий", hex: "#3b82f6", deep: "#2563eb", hover: "#1d4ed8", soft: "#93c5fd" },
    { id: "emerald", label: "Изумрудный", hex: "#10b981", deep: "#059669", hover: "#047857", soft: "#6ee7b7" },
    { id: "pink", label: "Розовый", hex: "#f472b6", deep: "#db2777", hover: "#be185d", soft: "#fbcfe8" },
    { id: "gold", label: "Золотой", hex: "#f59e0b", deep: "#d97706", hover: "#b45309", soft: "#fcd34d" },
    { id: "red", label: "Красный", hex: "#ef4444", deep: "#b91c1c", hover: "#dc2626", soft: "#fca5a5" },
    { id: "mono", label: "Минимал", hex: "#d4d7e0", deep: "#8e94a4", hover: "#a1a7b5", soft: "#f3f4f6" },
];

function hexToRgb(hex) {
    const clean = String(hex || "").trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 255, g: 62, b: 112 };
    return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16),
    };
}

function rgbToHex({ r, g, b }) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
    return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixRgb(a, b, t) {
    return {
        r: a.r + (b.r - a.r) * t,
        g: a.g + (b.g - a.g) * t,
        b: a.b + (b.b - a.b) * t,
    };
}

export function resolveAccentPalette(state) {
    const id = state?.id || "crimson";
    if (id !== "custom") {
        const preset = ACCENT_PRESETS.find((p) => p.id === id) || ACCENT_PRESETS[0];
        const rgb = hexToRgb(preset.hex);
        const deepRgb = hexToRgb(preset.deep);
        return {
            ...preset,
            rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
            deepRgb: `${deepRgb.r}, ${deepRgb.g}, ${deepRgb.b}`,
        };
    }

    const baseHex = /^#[0-9a-fA-F]{6}$/.test(state?.customHex || "") ? state.customHex : "#ff3e70";
    const base = hexToRgb(baseHex);
    const deepObj = mixRgb(base, { r: 0, g: 0, b: 0 }, 0.22);
    const hoverObj = mixRgb(base, { r: 0, g: 0, b: 0 }, 0.14);
    const softObj = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.36);

    return {
        id: "custom",
        label: "Свой цвет",
        hex: baseHex,
        deep: rgbToHex(deepObj),
        hover: rgbToHex(hoverObj),
        soft: rgbToHex(softObj),
        rgb: `${base.r}, ${base.g}, ${base.b}`,
        deepRgb: `${Math.round(deepObj.r)}, ${Math.round(deepObj.g)}, ${Math.round(deepObj.b)}`,
    };
}

export function loadAccentTheme() {
    try {
        const raw = localStorage.getItem(ACCENT_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") {
                return {
                    id: typeof parsed.id === "string" ? parsed.id : "crimson",
                    customHex: typeof parsed.customHex === "string" ? parsed.customHex : "#ff3e70",
                };
            }
        }
    } catch {}
    return { id: "crimson", customHex: "#ff3e70" };
}

export function applyAccentTheme(state) {
    if (typeof document === "undefined") return;
    const p = resolveAccentPalette(state);
    const root = document.documentElement.style;
    root.setProperty("--accent-color", p.hex);
    root.setProperty("--accent-deep", p.deep);
    root.setProperty("--accent-hover", p.hover);
    root.setProperty("--accent-soft-hex", p.soft);
    root.setProperty("--accent-rgb", p.rgb);
    root.setProperty("--accent-deep-rgb", p.deepRgb);
    root.setProperty("--accent-soft", `rgba(${p.rgb}, 0.16)`);
    root.setProperty("--accent-border", `rgba(${p.rgb}, 0.35)`);
    root.setProperty("--accent-glow", `rgba(${p.rgb}, 0.48)`);
    root.setProperty("--player-timeline-progress-color", p.hex);
    root.setProperty("--slider-button-active-color", p.deep);
}

export function saveAndApplyAccentTheme(state) {
    const next = {
        id: state?.id || "crimson",
        customHex: state?.customHex || "#ff3e70",
    };
    try {
        localStorage.setItem(ACCENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    applyAccentTheme(next);
    return next;
}
