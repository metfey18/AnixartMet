<script>
    import { formatCombo, canonicalCode } from "../../hotkeys.js";

    export let title;
    export let hint = "";
    export let value = [];
    export let defaultValue = [];
    export let conflictLabel = "";
    export let onSetHotKey = () => {};

    let captureBtn;
    let captureKeys = false;
    let draft = [];
    let currentPressed = new Set();
    let didCapture = false;
    const maxSequenceLength = 4;

    function isModifier(code) {
        return ["Ctrl", "Shift", "Alt", "Meta"].includes(canonicalCode(code));
    }

    function hotkeyElementFocus() {
        draft = [];
        currentPressed.clear();
        didCapture = false;
        captureKeys = true;
    }

    function hotkeyElementBlur() {
        if (captureKeys && didCapture && draft.length > 0) {
            onSetHotKey(draft);
        }
        captureKeys = false;
        draft = [];
        currentPressed.clear();
        didCapture = false;
    }

    function hotkeyElementKeyDown(e) {
        if (!captureKeys) return;
        e.preventDefault();
        e.stopPropagation();

        if (e.code === "Escape") {
            didCapture = false;
            draft = [];
            captureKeys = false;
            captureBtn?.blur();
            return;
        }

        const keyCode = e.code;
        if (!currentPressed.has(keyCode)) {
            currentPressed.add(keyCode);
            const canon = canonicalCode(keyCode);
            if (!draft.some((k) => canonicalCode(k) === canon)) {
                if (isModifier(keyCode)) {
                    draft = [keyCode, ...draft];
                } else {
                    draft = [...draft, keyCode];
                }
            }
            didCapture = true;
            if (!isModifier(keyCode) || draft.length >= maxSequenceLength) {
                const finalKeys = [...draft];
                didCapture = false;
                captureKeys = false;
                onSetHotKey(finalKeys);
                captureBtn?.blur();
            }
        }
    }

    function hotkeyElementKeyUp(e) {
        currentPressed.delete(e.code);
        if (captureKeys && didCapture && currentPressed.size === 0 && draft.length > 0) {
            const finalKeys = [...draft];
            didCapture = false;
            captureKeys = false;
            onSetHotKey(finalKeys);
            captureBtn?.blur();
        }
    }

    $: isModified = JSON.stringify(value || []) !== JSON.stringify(defaultValue || []);
    $: displayText = captureKeys
        ? (draft.length > 0 ? formatCombo(draft) : "Нажмите клавишу или сочетание (Esc — отмена)...")
        : formatCombo(value);
</script>

<div class="hotkey-element flex-row">
    <div class="hotkey-info flex-column">
        <div class="hotkey-title-row flex-row">
            <span class="hotkey-title">{title}</span>
            {#if conflictLabel}
                <span class="hotkey-conflict" title="Конфликтует с «{conflictLabel}»">
                    ⚠ Совпадает с «{conflictLabel}»
                </span>
            {/if}
        </div>
        {#if hint}
            <span class="hotkey-hint">{hint}</span>
        {/if}
    </div>
    <div class="hotkey-controls flex-row">
        <button
            type="button"
            class="hotkey-btn"
            class:capturing={captureKeys}
            class:empty={!value?.length && !captureKeys}
            onfocus={hotkeyElementFocus}
            onblur={hotkeyElementBlur}
            onkeydown={hotkeyElementKeyDown}
            onkeyup={hotkeyElementKeyUp}
            bind:this={captureBtn}
        >
            {displayText}
        </button>
        {#if isModified}
            <button
                type="button"
                class="hotkey-icon-btn"
                title="По умолчанию ({formatCombo(defaultValue)})"
                onclick={() => onSetHotKey([...defaultValue])}
            >
                ↺
            </button>
        {/if}
        {#if value?.length}
            <button
                type="button"
                class="hotkey-icon-btn hotkey-clear"
                title="Очистить"
                onclick={() => onSetHotKey([])}
            >
                ×
            </button>
        {/if}
    </div>
</div>

<style>
    .hotkey-element {
        width: 78%;
        margin: 6px auto;
        padding: 11px 14px;
        border-radius: 12px;
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.06);
        box-sizing: border-box;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
    }

    .hotkey-info {
        min-width: 0;
        flex: 1;
        gap: 2px;
    }

    .hotkey-title-row {
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
    }

    .hotkey-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--main-text-color);
    }

    .hotkey-hint {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .hotkey-conflict {
        font-size: 11px;
        font-weight: 700;
        color: #ffcf6e;
        background: rgba(245, 158, 11, 0.16);
        border: 1px solid rgba(245, 158, 11, 0.35);
        padding: 1px 7px;
        border-radius: 99px;
    }

    .hotkey-controls {
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
    }

    .hotkey-btn {
        min-width: 170px;
        height: 36px;
        border-radius: 9px;
        background: var(--background-color);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: var(--main-text-color);
        font-size: 13px;
        font-weight: 700;
        padding: 0 12px;
        text-align: center;
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease;
    }

    .hotkey-btn:hover {
        border-color: rgba(var(--accent-rgb), 0.45);
    }

    .hotkey-btn.capturing {
        border-color: var(--accent-color);
        background: rgba(var(--accent-rgb), 0.14);
        color: #fff;
        min-width: 240px;
    }

    .hotkey-btn.empty {
        color: var(--third-text-color);
        font-weight: 500;
    }

    .hotkey-icon-btn {
        width: 32px;
        height: 32px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.06);
        color: var(--secondary-text-color);
        font-size: 15px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .hotkey-icon-btn:hover {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
    }

    .hotkey-clear:hover {
        background: rgba(var(--accent-deep-rgb), 0.35);
        color: #ff9eb5;
    }
</style>
