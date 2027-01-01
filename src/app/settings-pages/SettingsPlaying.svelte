<script>
    import Separator from "../components/elements/Separator.svelte";
    import CheckboxElement from "../components/settings/CheckboxElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import utils from "../utils";

    let playingSettings;

    const playingSettingsRaw = localStorageWritable("playingSettings", utils.playingDefaultSettings);

    playingSettingsRaw.subscribe((value) => {
        playingSettings = {
            ...utils.playingDefaultSettings,
            ...(value || {}),
        };
    });

    function updateKey(key, value) {
        playingSettings = {
            ...playingSettings,
            [key]: value,
        };
        playingSettingsRaw.set(playingSettings);
    }

    function formatSkipSeconds(sec) {
        const total = Math.max(30, Math.min(180, Number(sec) || 85));
        const m = Math.floor(total / 60);
        const s = total % 60;
        if (m === 0) return `${s} сек`;
        return s === 0 ? `${m} мин` : `${m} мин ${s} сек`;
    }
</script>

<div class="flex-column playing-settings">
    <CheckboxElement
        title="Запоминать озвучку и источник"
        description="Автоматически подставлять последнюю выбранную озвучку и источник, если они доступны для релиза."
        value={playingSettings.rememberSelection ?? true}
        onChangeCallback={(v) => updateKey('rememberSelection', v)}
    />
    <CheckboxElement
        title="Не сохранять историю просмотра"
        description="Серия не будет отображаться в вашей истории."
        value={playingSettings.disableHistory}
        onChangeCallback={(v) => updateKey('disableHistory', v)}
    />

    <Separator width="75%" />

    <div class="playing-card flex-column">
        <span class="playing-card-title">Перемотка опенинга и эндинга</span>
        <CheckboxElement
            title="Пропускать опенинг без нажатия"
            description="Если у серии есть отметка опенинга, плеер сам перескочит его и покажет уведомление."
            value={playingSettings.autoSkipIntro ?? false}
            onChangeCallback={(v) => updateKey('autoSkipIntro', v)}
        />
        <CheckboxElement
            title="Пропускать эндинг без нажатия"
            description="Автоматически пропускает отмеченный эндинг (при выключенном режиме появляется кнопка «Пропустить эндинг»)."
            value={playingSettings.autoSkipOutro ?? false}
            onChangeCallback={(v) => updateKey('autoSkipOutro', v)}
        />

        <div class="playing-slider-box flex-column">
            <div class="playing-slider-head flex-row">
                <span class="playing-sub-label">Время перемотки без отметок (кнопка / клавиша S)</span>
                <span class="playing-sub-val">{formatSkipSeconds(playingSettings.skipOpeningSeconds)}</span>
            </div>
            <input
                type="range"
                min="30"
                max="180"
                step="5"
                value={playingSettings.skipOpeningSeconds ?? 85}
                oninput={(e) => updateKey('skipOpeningSeconds', Number(e.currentTarget.value))}
            />
            <span class="playing-sub-hint">От 30 секунд до 3 минут. Используется для серий без отметок таймингов.</span>
        </div>

        <div class="playing-slider-box flex-column">
            <span class="playing-sub-label">Шаг перемотки стрелками</span>
            <div class="seek-step-pills flex-row">
                {#each [5, 10, 15] as step}
                    <button
                        type="button"
                        class="seek-step-btn"
                        class:active={Number(playingSettings.seekStep ?? 10) === step}
                        onclick={() => updateKey('seekStep', step)}
                    >
                        {step} сек
                    </button>
                {/each}
            </div>
        </div>
    </div>

    <Separator width="75%" />

    <DropdownElement
        title="Качество видео по умолчанию"
        values={utils.qualityValues}
        value={playingSettings.defaultQuality}
        placeholder="Выберите качество"
        onChangeCallback={(e, v) => updateKey('defaultQuality', v)}
    />
    <DropdownElement
        title="Источник по умолчанию (Если доступен)"
        values={utils.sourceValues}
        value={playingSettings.defaultSource}
        placeholder="Выберите источник"
        onChangeCallback={(e, v) => updateKey('defaultSource', v)}
    />
</div>

<style>
    .playing-settings {
        align-items: center;
        margin-top: 40px;
        padding-bottom: 40px;
    }

    .playing-card {
        width: 85%;
        max-width: 780px;
        margin: 12px 0;
        padding: 16px 18px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.08);
        gap: 10px;
        box-sizing: border-box;
        align-items: stretch;
    }

    .playing-card :global(.settings-checkbox-element),
    .playing-card :global(.checkbox-element) {
        width: 100%;
    }

    .playing-card-title {
        font-size: 15px;
        font-weight: 700;
        color: var(--main-text-color);
        padding: 0 4px 2px;
    }

    .playing-slider-box {
        gap: 7px;
        padding: 8px 6px 4px;
    }

    .playing-slider-head {
        justify-content: space-between;
        align-items: center;
        gap: 10px;
    }

    .playing-sub-label {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--main-text-color);
    }

    .playing-sub-val {
        font-size: 13px;
        font-weight: 700;
        color: var(--accent-soft-hex);
        white-space: nowrap;
    }

    .playing-sub-hint {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .playing-slider-box input[type="range"] {
        width: 100%;
        accent-color: var(--accent-color);
        cursor: pointer;
    }

    .seek-step-pills {
        gap: 8px;
        margin-top: 2px;
    }

    .seek-step-btn {
        padding: 7px 18px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: var(--secondary-text-color);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }

    .seek-step-btn:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
    }

    .seek-step-btn.active {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-hover));
        border-color: transparent;
        color: #fff;
        box-shadow: 0 4px 12px rgba(var(--accent-rgb), 0.3);
    }
</style>
