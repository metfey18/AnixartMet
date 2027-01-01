import utils from "./utils.js";

export const HOTKEY_DEFINITIONS = [
    { key: "hotkeyPlayPause", title: "Воспроизведение / Пауза", group: "Плеер", hint: "Ставит серию на паузу или запускает снова" },
    { key: "hotkeyFullscreen", title: "Полноэкранный режим", group: "Плеер", hint: "Вход и выход из полноэкранного режима" },
    { key: "hotkeyNextEpisode", title: "Следующая серия", group: "Плеер", hint: "Переключиться на следующий эпизод" },
    { key: "hotkeyPrevEpisode", title: "Предыдущая серия", group: "Плеер", hint: "Переключиться на предыдущий эпизод" },
    { key: "hotkeySkipOpening", title: "Пропуск опенинга", group: "Плеер", hint: "Пропускает опенинг по метке или заданному шагу" },
    { key: "hotkeyForward", title: "Перемотка вперёд", group: "Плеер", hint: "Перематывает на шаг из настроек воспроизведения" },
    { key: "hotkeyBackward", title: "Перемотка назад", group: "Плеер", hint: "Отматывает назад на шаг из настроек" },
    { key: "hotkeyMute", title: "Выключить / включить звук", group: "Плеер", hint: "Быстрое отключение звука" },
    { key: "hotkeyScreenshot", title: "Скриншот кадра", group: "Плеер", hint: "Сохраняет текущий кадр и копирует в буфер обмена" },
    { key: "hotkeySearch", title: "Быстрый поиск", group: "Приложение", hint: "Открывает поиск из любого раздела приложения" },
];

export function getDefaultHotkeys() {
    const src = utils.playerDefaultSettings.hotkeys;
    return Object.fromEntries(Object.entries(src).map(([k, v]) => [k, [...v]]));
}

export function normalizeHotkeys(saved) {
    const defaults = getDefaultHotkeys();
    if (!saved || typeof saved !== "object") return defaults;
    const out = { ...defaults };
    for (const [k, defVal] of Object.entries(defaults)) {
        if (Array.isArray(saved[k])) {
            out[k] = saved[k];
        } else {
            out[k] = defVal;
        }
    }
    return out;
}

export function canonicalCode(code) {
    if (!code) return "";
    if (code === "ControlLeft" || code === "ControlRight") return "Ctrl";
    if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
    if (code === "AltLeft" || code === "AltRight") return "Alt";
    if (code === "MetaLeft" || code === "MetaRight") return "Meta";
    return code;
}

export function comboSignature(keys) {
    if (!Array.isArray(keys) || !keys.length) return "";
    const unique = Array.from(new Set(keys.map(canonicalCode).filter(Boolean)));
    unique.sort();
    return unique.join("+");
}

export function matchesHotkey(pressedSet, binding) {
    if (!Array.isArray(binding) || !binding.length || !pressedSet?.size) return false;
    const pressedSig = comboSignature(Array.from(pressedSet));
    const bindSig = comboSignature(binding);
    return Boolean(bindSig && pressedSig === bindSig);
}

export function matchesKeyboardEvent(e, binding) {
    if (!Array.isArray(binding) || !binding.length) return false;
    const pressed = [];
    if (e.ctrlKey) pressed.push("Ctrl");
    if (e.altKey) pressed.push("Alt");
    if (e.shiftKey) pressed.push("Shift");
    if (e.metaKey) pressed.push("Meta");
    const c = canonicalCode(e.code);
    if (c && !pressed.includes(c)) pressed.push(c);
    return comboSignature(pressed) === comboSignature(binding);
}

export function formatCode(code) {
    const c = canonicalCode(code);
    const map = {
        Space: "Пробел",
        ArrowLeft: "←",
        ArrowRight: "→",
        ArrowUp: "↑",
        ArrowDown: "↓",
        Escape: "Esc",
        Enter: "Enter",
        Backspace: "Backspace",
        Tab: "Tab",
    };
    if (map[c]) return map[c];
    return c.replace(/^Key/, "").replace(/^Digit/, "");
}

export function formatCombo(keys) {
    if (!Array.isArray(keys) || !keys.length) return "Не назначено";
    return keys.map(formatCode).join(" + ");
}
