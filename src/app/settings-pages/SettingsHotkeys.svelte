<script>
    import TitleElement from "../components/settings/TitleElement.svelte";
    import HotkeyElement from "../components/settings/HotkeyElement.svelte";
    import Separator from "../components/elements/Separator.svelte";
    import { playerSettingsStore } from "../components/stores/pageHistory.js";
    import {
        HOTKEY_DEFINITIONS,
        getDefaultHotkeys,
        normalizeHotkeys,
        comboSignature,
    } from "../hotkeys.js";

    const defaults = getDefaultHotkeys();
    let playerSettings;
    const unsub = playerSettingsStore.subscribe((value) => {
        playerSettings = value;
    });

    import { onDestroy } from "svelte";
    onDestroy(unsub);

    $: hotkeys = normalizeHotkeys(playerSettings?.hotkeys);

    function findConflict(key, currentMap) {
        const sig = comboSignature(currentMap[key]);
        if (!sig) return "";
        const def = HOTKEY_DEFINITIONS.find(
            (item) => item.key !== key && comboSignature(currentMap[item.key]) === sig
        );
        return def?.title || "";
    }

    function saveHotkey(key, nextKeys) {
        const nextHotkeys = { ...hotkeys, [key]: nextKeys };
        const nextSettings = {
            ...playerSettings,
            hotkeys: nextHotkeys,
        };
        playerSettings = nextSettings;
        playerSettingsStore.set(nextSettings);
        localStorage.setItem("playerSettings", JSON.stringify(nextSettings));
    }

    function resetAllHotkeys() {
        const nextSettings = {
            ...playerSettings,
            hotkeys: getDefaultHotkeys(),
        };
        playerSettings = nextSettings;
        playerSettingsStore.set(nextSettings);
        localStorage.setItem("playerSettings", JSON.stringify(nextSettings));
    }

    $: playerDefs = HOTKEY_DEFINITIONS.filter((d) => d.group === "Плеер");
    $: appDefs = HOTKEY_DEFINITIONS.filter((d) => d.group === "Приложение");
</script>

<div class="flex-column hotkeys-page">
    <div class="hotkeys-header flex-row">
        <div class="flex-column">
            <span class="hk-main-title">Редактор горячих клавиш</span>
            <span class="hk-main-desc">
                Нажмите на кнопку нужного действия и зажмите клавишу или сочетание (например, Ctrl + K). Esc — отменить изменение.
            </span>
        </div>
        <button type="button" class="reset-all-btn" onclick={resetAllHotkeys}>
            Сбросить все
        </button>
    </div>

    <TitleElement title="Плеер" />
    {#each playerDefs as item (item.key)}
        <HotkeyElement
            title={item.title}
            hint={item.hint}
            value={hotkeys[item.key]}
            defaultValue={defaults[item.key]}
            conflictLabel={findConflict(item.key, hotkeys)}
            onSetHotKey={(keys) => saveHotkey(item.key, keys)}
        />
    {/each}

    <Separator width="78%" />

    <TitleElement title="Приложение" />
    {#each appDefs as item (item.key)}
        <HotkeyElement
            title={item.title}
            hint={item.hint}
            value={hotkeys[item.key]}
            defaultValue={defaults[item.key]}
            conflictLabel={findConflict(item.key, hotkeys)}
            onSetHotKey={(keys) => saveHotkey(item.key, keys)}
        />
    {/each}

    <div class="hk-tip">
        Системная клавиша <b>Esc</b> в плеере всегда закрывает чат комнаты, выходит из полноэкранного режима или возвращает на страницу релиза.
    </div>
</div>

<style>
    .hotkeys-page {
        align-items: center;
        margin-top: 40px;
        padding-bottom: 50px;
    }

    .hotkeys-header {
        width: 78%;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 14px;
        padding: 16px 20px;
        border-radius: 14px;
        background: var(--alt-background-color);
        border: 1px solid rgba(255, 255, 255, 0.08);
        box-sizing: border-box;
    }

    .hk-main-title {
        font-size: 18px;
        font-weight: 800;
        color: var(--main-text-color);
    }

    .hk-main-desc {
        font-size: 12.5px;
        color: var(--secondary-text-color);
        margin-top: 3px;
    }

    .reset-all-btn {
        height: 36px;
        padding: 0 14px;
        border-radius: 9px;
        background: rgba(var(--accent-rgb), 0.16);
        border: 1px solid rgba(var(--accent-rgb), 0.35);
        color: #ff9ab4;
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        flex-shrink: 0;
    }

    .reset-all-btn:hover {
        background: var(--accent-deep);
        color: #fff;
        border-color: transparent;
    }

    .hk-tip {
        width: 78%;
        margin-top: 14px;
        font-size: 12.5px;
        color: var(--third-text-color);
        text-align: center;
    }
</style>
