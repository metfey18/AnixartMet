<script>
    import utils from "../../utils";
    import SliderButton from "../buttons/SliderButton.svelte";
    import { fly } from "svelte/transition";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";

    export let currentSettings;
    export let isShow;
    export let changeQuality;
    export let changeUpscale;
    export let changeAspectRatio;
    export let changePlaybackRate;
    export let playbackRate = 1.0;
    export let video;
    export let ambilightEnabled = true;
    export let ambilightIntensity = 45;
    export let onChangeAmbilight = null;
    export let visualSettings = utils.playerVisualDefaultSettings;
    export let onUpdateVisualSettings = null;
    export let onResetVisualSettings = null;
    export let compareSplit = 0;
    export let onChangeCompareSplit = null;
    export let upscaleStats = null;

    let page = 0;
    let transitionDirection = 1;

    const upscaleSettingsRaw = localStorageWritable(
        "upscaleSettings",
        utils.upscaleDefaultSettings,
    );

    $: if (!isShow && page !== 0) {
        page = 0;
    }

    $: vs = { ...utils.playerVisualDefaultSettings, ...(visualSettings || {}) };
    $: hasVisualChanges =
        vs.brightness !== 100 ||
        vs.contrast !== 100 ||
        vs.saturation !== 100 ||
        vs.volumeBoost !== 100 ||
        Boolean(vs.normalizeAudio);
</script>

{#if isShow}
    <div
        class="player-settings flex-column"
        onclick={(e) => e.stopPropagation()}
        onwheel={(e) => e.stopPropagation()}
    >
        {#if page === 0}
            <div
                class="page"
                in:fly={{ x: 18 * transitionDirection, duration: 150 }}
            >
                <button
                    class="player-settings-element"
                    onclick={() => {
                        transitionDirection = 1;
                        page = 1;
                    }}
                >
                    <span class="btn-title">Качество:</span>
                    <span>{currentSettings.currentQuality === "unknown" ? "Не указано" : `${currentSettings.currentQuality}p`} →</span>
                </button>
                <div class="player-settings-element" class:disabled={!$upscaleSettingsRaw.enabled || !avaliableGPU}>
                    <span class="btn-title">Улучшение качества:</span>
                    <SliderButton
                        disabled={!$upscaleSettingsRaw.enabled || !avaliableGPU}
                        value={!avaliableGPU ? false : currentSettings.upscaleEnabled}
                        onClickCallback={(value) => changeUpscale(value)}
                    />
                </div>
                {#if avaliableGPU && $upscaleSettingsRaw.enabled && currentSettings.upscaleEnabled}
                    <div class="upscale-live-box">
                        <div class="upscale-live-row">
                            <span class="upscale-live-meta">
                                {upscaleStats
                                    ? `${upscaleStats.native.width}×${upscaleStats.native.height} → ${upscaleStats.target.width}×${upscaleStats.target.height}${upscaleStats.frameMs ? ` · ${upscaleStats.frameMs} мс` : ""}`
                                    : ({ 24: "Чёткий", 26: "Максимум деталей", 27: "Мягкое кино", 23: "Лёгкий" }[Number($upscaleSettingsRaw.mode)] || "WebGPU активен")}
                            </span>
                            <button
                                type="button"
                                class="compare-toggle-btn"
                                class:compare-active={compareSplit > 0.001}
                                onclick={() => onChangeCompareSplit?.(compareSplit > 0.001 ? 0 : 0.5)}
                            >
                                До / После
                            </button>
                        </div>
                        {#if compareSplit > 0.001}
                            <input
                                type="range"
                                class="compare-range"
                                min="0.1"
                                max="0.9"
                                step="0.02"
                                value={compareSplit}
                                oninput={(e) => onChangeCompareSplit?.(Number(e.currentTarget.value))}
                            />
                        {/if}
                    </div>
                {/if}
                <div class="player-settings-element">
                    <span class="btn-title">Ambilight подсветка:</span>
                    <SliderButton
                        value={ambilightEnabled}
                        onClickCallback={(value) => onChangeAmbilight?.(value, ambilightIntensity)}
                    />
                </div>
                <button
                    class="player-settings-element"
                    onclick={() => {
                        transitionDirection = 1;
                        page = 4;
                    }}
                >
                    <span class="btn-title">Цвет и звук{hasVisualChanges ? " •" : ""}:</span>
                    <span>{vs.volumeBoost}% →</span>
                </button>
                <button
                    class="player-settings-element"
                    onclick={() => {
                        transitionDirection = 1;
                        page = 2;
                    }}
                >
                    <span class="btn-title">Соотношение сторон:</span>
                    <span>{currentSettings.aspectRatio} →</span>
                </button>
                <button
                    class="player-settings-element"
                    onclick={() => {
                        transitionDirection = 1;
                        page = 3;
                    }}
                >
                    <span class="btn-title">Скорость:</span>
                    <span>{utils.playerSpeedValues.find((x) => x.value == playbackRate)?.label ?? `${playbackRate}x`} →</span>
                </button>
            </div>
        {:else if page === 1}
            <div
                class="page"
                in:fly={{ x: 18 * transitionDirection, duration: 150 }}
            >
                <button
                    class="player-settings-element back"
                    onclick={() => {
                        transitionDirection = -1;
                        page = 0;
                    }}
                >
                    ← Назад
                </button>
                {#each Object.keys(currentSettings.avaliableQuality).sort((a, b) => Number(b) - Number(a)) as option}
                    <button
                        class="player-settings-element"
                        onclick={() => {
                            transitionDirection = -1;
                            changeQuality(option);
                            page = 0;
                        }}
                    >
                        {option === "unknown" ? "Не указано" : `${option}p`}{String(currentSettings.currentQuality) === String(option) ? "  ✓" : ""}
                    </button>
                {/each}
            </div>
        {:else if page === 2}
            <div
                class="page"
                in:fly={{ x: 18 * transitionDirection, duration: 150 }}
            >
                <button
                    class="player-settings-element back"
                    onclick={() => {
                        transitionDirection = -1;
                        page = 0;
                    }}
                >
                    ← Назад
                </button>
                {#each utils.aspectRatioValues as option}
                    <button
                        class="player-settings-element"
                        onclick={() => {
                            transitionDirection = -1;
                            currentSettings.aspectRatio = option.label;
                            changeAspectRatio(option.value);
                            page = 0;
                        }}
                    >
                        {option.label}
                    </button>
                {/each}
            </div>
        {:else if page === 3}
            <div
                class="page"
                in:fly={{ x: 18 * transitionDirection, duration: 150 }}
            >
                <button
                    class="player-settings-element back"
                    onclick={() => {
                        transitionDirection = -1;
                        page = 0;
                    }}
                >
                    ← Назад
                </button>
                {#each utils.playerSpeedValues as option}
                    <button
                        class="player-settings-element"
                        onclick={() => {
                            transitionDirection = -1;
                            if (changePlaybackRate) changePlaybackRate(option.value);
                            else if (video) video.playbackRate = option.value;
                            page = 0;
                        }}
                    >
                        {option.label}
                    </button>
                {/each}
            </div>
        {:else if page === 4}
            <div
                class="page"
                in:fly={{ x: 18 * transitionDirection, duration: 150 }}
            >
                <button
                    class="player-settings-element back"
                    onclick={() => {
                        transitionDirection = -1;
                        page = 0;
                    }}
                >
                    ← Назад
                </button>
                <div class="tune-group">
                    <label class="tune-row">
                        <span>Яркость <b>{vs.brightness}%</b></span>
                        <input
                            type="range"
                            min="50"
                            max="150"
                            step="5"
                            value={vs.brightness}
                            oninput={(e) => onUpdateVisualSettings?.({ brightness: Number(e.target.value) })}
                        />
                    </label>
                    <label class="tune-row">
                        <span>Контраст <b>{vs.contrast}%</b></span>
                        <input
                            type="range"
                            min="50"
                            max="150"
                            step="5"
                            value={vs.contrast}
                            oninput={(e) => onUpdateVisualSettings?.({ contrast: Number(e.target.value) })}
                        />
                    </label>
                    <label class="tune-row">
                        <span>Насыщенность <b>{vs.saturation}%</b></span>
                        <input
                            type="range"
                            min="0"
                            max="200"
                            step="5"
                            value={vs.saturation}
                            oninput={(e) => onUpdateVisualSettings?.({ saturation: Number(e.target.value) })}
                        />
                    </label>
                    <label class="tune-row">
                        <span>Аудио-бустер <b>{vs.volumeBoost}%</b></span>
                        <input
                            type="range"
                            min="100"
                            max="200"
                            step="5"
                            value={vs.volumeBoost}
                            oninput={(e) => onUpdateVisualSettings?.({ volumeBoost: Number(e.target.value) })}
                        />
                    </label>
                    <label class="tune-row">
                        <span>Сила Ambilight <b>{ambilightIntensity}%</b></span>
                        <input
                            type="range"
                            min="10"
                            max="100"
                            step="5"
                            value={ambilightIntensity}
                            oninput={(e) => onChangeAmbilight?.(ambilightEnabled, Number(e.target.value))}
                        />
                    </label>
                    <div class="tune-toggle-row">
                        <span>Нормализация звука</span>
                        <SliderButton
                            value={Boolean(vs.normalizeAudio)}
                            onClickCallback={(value) => onUpdateVisualSettings?.({ normalizeAudio: value })}
                        />
                    </div>
                    <button
                        type="button"
                        class="tune-reset-btn"
                        onclick={() => onResetVisualSettings?.()}
                    >
                        Сбросить цвет и звук
                    </button>
                </div>
            </div>
        {/if}
    </div>
{/if}

<style>
    .player-settings {
        background: rgba(16, 15, 23, 0.92);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.58);
        width: 280px;
        border-radius: 16px;
        padding: 6px 0;
        display: flex;
        flex-direction: row;
        align-items: center;
        overflow: hidden;
        position: relative;
    }

    .btn-title {
        font-weight: 700;
        color: #f4f2f8;
    }

    .page {
        width: 280px !important;
        height: 100% !important;
        min-width: 280px !important;
        display: flex;
        flex-direction: column;
    }

    .player-settings-element {
        height: 38px;
        font-size: 13px;
        color: #ece9f4;
        text-align: left;
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 0 16px;
        box-sizing: border-box;
        transition: background 0.14s ease, color 0.14s ease;
    }

    .player-settings-element:hover {
        background: rgba(var(--accent-rgb), 0.18);
        color: #fff;
    }

    .tune-group {
        display: flex;
        flex-direction: column;
        gap: 9px;
        padding: 6px 16px 10px;
    }

    .tune-row {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 12px;
        color: rgba(236, 233, 244, 0.88);
    }

    .tune-row span {
        display: flex;
        justify-content: space-between;
    }

    .tune-row b {
        color: var(--accent-soft-hex);
        font-variant-numeric: tabular-nums;
    }

    .tune-row input[type="range"] {
        width: 100%;
        accent-color: var(--accent-color);
        cursor: pointer;
        height: 4px;
    }

    .tune-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12.5px;
        font-weight: 600;
        color: #f4f2f8;
        margin-top: 2px;
    }

    .tune-reset-btn {
        height: 30px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.08);
        color: #ece9f4;
        font-size: 12px;
        font-weight: 600;
        margin-top: 2px;
    }

    .tune-reset-btn:hover {
        background: rgba(var(--accent-rgb), 0.28);
        color: #fff;
    }

    .upscale-live-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 0 10px 4px;
        padding: 7px 10px;
        border-radius: 10px;
        background: rgba(var(--accent-rgb), 0.09);
        border: 1px solid rgba(var(--accent-rgb), 0.24);
    }

    .upscale-live-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
    }

    .upscale-live-meta {
        font-size: 11px;
        font-weight: 700;
        color: rgba(244, 242, 248, 0.85);
        font-variant-numeric: tabular-nums;
    }

    .compare-toggle-btn {
        padding: 3px 9px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.1);
        color: #f4f2f8;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
        cursor: pointer;
    }

    .compare-toggle-btn.compare-active {
        background: var(--accent-color);
        color: #fff;
    }

    .compare-range {
        width: 100%;
        accent-color: var(--accent-color);
        cursor: pointer;
        height: 4px;
    }
</style>
