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

    let page = 0;
    let transitionDirection = 1;

    const upscaleSettingsRaw = localStorageWritable(
        "upscaleSettings",
        utils.upscaleDefaultSettings,
    );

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
                in:fly={{ x: 300 * transitionDirection, duration: 250 }}
                out:fly={{ x: -300 * transitionDirection, duration: 250 }}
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
                    <span
                        >{utils.playerSpeedValues.find(
                            (x) => x.value == playbackRate,
                        )?.label ?? `${playbackRate}x`} →</span
                    >
                </button>
            </div>
        {:else if page === 1}
            <div
                class="page"
                in:fly={{ x: 300 * transitionDirection, duration: 250 }}
                out:fly={{ x: -300 * transitionDirection, duration: 250 }}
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
                in:fly={{ x: 300 * transitionDirection, duration: 250 }}
                out:fly={{ x: -300 * transitionDirection, duration: 250 }}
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
                in:fly={{ x: 300 * transitionDirection, duration: 250 }}
                out:fly={{ x: -300 * transitionDirection, duration: 250 }}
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
        {/if}
    </div>
{/if}

<style>
    .player-settings {
        background: rgba(16, 15, 23, 0.9);
        backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.58);
        width: 260px;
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
        width: 260px !important;
        height: 100% !important;
        min-width: 260px !important;
        display: flex;
        flex-direction: column;
    }

    .player-settings-element {
        height: 40px;
        font-size: 13.5px;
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
        background: rgba(255, 62, 112, 0.18);
        color: #fff;
    }
</style>
