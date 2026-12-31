<script>
    import Separator from "../components/elements/Separator.svelte";
    import CheckboxElement from "../components/settings/CheckboxElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import InfoElement from "../components/settings/InfoElement.svelte";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";

    let upscaleSettings;

    const upscaleSettingsRaw = localStorageWritable("upscaleSettings", utils.upscaleDefaultSettings);

    upscaleSettingsRaw.subscribe((value) => {
        upscaleSettings = {
            ...utils.upscaleDefaultSettings,
            ...(value || {}),
            customPipeline: {
                ...utils.upscaleDefaultSettings.customPipeline,
                ...(value?.customPipeline || {}),
            },
        };
    });

    function updateKey(key, value) {
        upscaleSettings = {
            ...upscaleSettings,
            [key]: value,
        };
        upscaleSettingsRaw.set(upscaleSettings);
    }

    function updateCustomStage(stageKey, value) {
        const nextPipeline = {
            ...upscaleSettings.customPipeline,
            [stageKey]: value === "" || value === null ? -1 : Number(value),
        };
        updateKey("customPipeline", nextPipeline);
    }

    const resValues = [
        { label: "Авто (экран × DPR, до 4K)", value: "auto", description: "Подстраивается под реальное разрешение и масштаб Windows." },
        { label: "2160p (4K)", value: "2160", description: "Максимальная чёткость на мощных видеокартах." },
        { label: "1440p (2K)", value: "1440", description: "Отличный баланс качества и нагрузки для 720p/1080p." },
        { label: "1080p (Full HD)", value: "1080", description: "Лёгкий и чёткий режим для большинства мониторов." },
        { label: "Оригинал (1× + фильтры)", value: "native", description: "Без изменения размера — только восстановление и резкость CAS." },
    ];

    const stageOptions = [
        { label: "— Выключен —", value: -1 },
        { label: "BilateralMean [Denoise]", value: 1 },
        { label: "DoG [Deblur]", value: 0 },
        { label: "CNNM [Restore]", value: 2 },
        { label: "CNNSoftM [Restore]", value: 3 },
        { label: "CNNSoftVLM [Restore]", value: 4 },
        { label: "CNNVL [Restore]", value: 5 },
        { label: "CNNUL [Restore]", value: 6 },
        { label: "GANUUL [Restore]", value: 7 },
        { label: "CNNx2M [Upscale ×2]", value: 8 },
        { label: "CNNx2VL [Upscale ×2]", value: 9 },
        { label: "DenoiseCNNx2VL [Upscale ×2]", value: 10 },
        { label: "CNNx2UL [Upscale ×2]", value: 11 },
        { label: "GANx3L [Upscale ×3]", value: 12 },
        { label: "GANx4UUL [Upscale ×4]", value: 13 },
        { label: "ModeA [Preset]", value: 14 },
        { label: "ModeB [Preset]", value: 15 },
        { label: "ModeC [Preset]", value: 16 },
        { label: "ModeA+A [Preset]", value: 17 },
        { label: "ModeB+B [Preset]", value: 18 },
        { label: "ModeC+A [Preset]", value: 19 },
    ];
</script>

<div class="flex-column upscale-settings">
    {#if !avaliableGPU}
        <InfoElement
            title="Улучшение качества недоступно на вашем устройстве"
            description="Ваша видеокарта не поддерживает улучшение качества из-за отсутствия поддержки WebGPU. Попробуйте обновить драйвер видеокарты."
            type="danger"
        />
    {:else}
        <InfoElement
            title="Обновлённый скейлер Anime4K + AMD CAS (WebGPU)"
            description="Теперь поддерживает многоэтапные пресеты (например CNNx2UL + GANUUL), аппаратную адаптивную резкость AMD FidelityFX CAS без ореолов, настройку сочности цветов и HiDPI-масштабирование. Особенно заметно улучшает 480p/720p серии с Kodik (сам Kodik отдаёт максимум 720p, а 1080p есть в озвучке Libria / AniLibria)."
            type="info"
        />
    {/if}

    <CheckboxElement
        title="Включить улучшение качества"
        description="Активирует GPU-пайплайн WebGPU (Anime4K + AMD CAS). Работает в реальном времени."
        disabled={!avaliableGPU}
        value={upscaleSettings.enabled && avaliableGPU}
        onChangeCallback={(e) => updateKey("enabled", e)}
    />

    <Separator width="75%" />

    <DropdownElement
        title="Режим улучшения"
        values={utils.upscaleValues}
        value={upscaleSettings.mode}
        placeholder="Выберите режим"
        disabled={!avaliableGPU || !upscaleSettings.enabled}
        onChangeCallback={(e, v) => updateKey("mode", v)}
    />

    <DropdownElement
        title="Целевое разрешение (HiDPI)"
        values={resValues}
        value={upscaleSettings.targetRes || "auto"}
        placeholder="Авто"
        disabled={!avaliableGPU || !upscaleSettings.enabled}
        onChangeCallback={(e, v) => updateKey("targetRes", v)}
    />

    <div class="upscale-card flex-column" class:disabled={!avaliableGPU || !upscaleSettings.enabled}>
        <div class="upscale-slider-row flex-column">
            <div class="upscale-slider-head flex-row">
                <span class="upscale-label">Резкость (AMD FidelityFX CAS)</span>
                <span class="upscale-val">{upscaleSettings.sharpness ?? 35}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={upscaleSettings.sharpness ?? 35}
                disabled={!avaliableGPU || !upscaleSettings.enabled}
                oninput={(e) => updateKey("sharpness", Number(e.currentTarget.value))}
            />
            <span class="upscale-hint">Делает контуры аниме чёткими без артефактов и ореолов. Оптимум: 25–50%.</span>
        </div>

        <div class="upscale-slider-row flex-column">
            <div class="upscale-slider-head flex-row">
                <span class="upscale-label">Сочность цветов (Vibrance)</span>
                <span class="upscale-val">{upscaleSettings.vibrance ?? 0}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="50"
                step="5"
                value={upscaleSettings.vibrance ?? 0}
                disabled={!avaliableGPU || !upscaleSettings.enabled}
                oninput={(e) => updateKey("vibrance", Number(e.currentTarget.value))}
            />
            <span class="upscale-hint">Мягко усиливает тусклые цвета сжатых видео без пересвета лиц.</span>
        </div>
    </div>

    <div class="upscale-card flex-column" class:disabled={!avaliableGPU || !upscaleSettings.enabled}>
        <div class="upscale-slider-head flex-row">
            <span class="upscale-label">Пользовательский пресет (3 шага)</span>
            {#if Number(upscaleSettings.mode) !== 99}
                <button
                    type="button"
                    class="upscale-use-btn"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    onclick={() => updateKey("mode", 99)}
                >
                    Активировать
                </button>
            {:else}
                <span class="upscale-active-tag">● Активен</span>
            {/if}
        </div>
        <span class="upscale-hint">Собери свою цепочку фильтров, например: BilateralMean → CNNx2UL → GANUUL.</span>
        <div class="custom-stages-grid">
            <label class="stage-field flex-column">
                <span class="stage-label">Шаг 1 (Очистка)</span>
                <select
                    class="stage-select"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    value={upscaleSettings.customPipeline?.stage1 ?? 1}
                    onchange={(e) => updateCustomStage("stage1", e.currentTarget.value)}
                >
                    {#each stageOptions as opt}
                        <option value={opt.value}>{opt.label}</option>
                    {/each}
                </select>
            </label>
            <label class="stage-field flex-column">
                <span class="stage-label">Шаг 2 (Апскейл)</span>
                <select
                    class="stage-select"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    value={upscaleSettings.customPipeline?.stage2 ?? 11}
                    onchange={(e) => updateCustomStage("stage2", e.currentTarget.value)}
                >
                    {#each stageOptions as opt}
                        <option value={opt.value}>{opt.label}</option>
                    {/each}
                </select>
            </label>
            <label class="stage-field flex-column">
                <span class="stage-label">Шаг 3 (Финал)</span>
                <select
                    class="stage-select"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    value={upscaleSettings.customPipeline?.stage3 ?? 7}
                    onchange={(e) => updateCustomStage("stage3", e.currentTarget.value)}
                >
                    {#each stageOptions as opt}
                        <option value={opt.value}>{opt.label}</option>
                    {/each}
                </select>
            </label>
        </div>
    </div>
</div>

<style>
    .upscale-settings {
        align-items: center;
        margin-top: 40px;
        padding-bottom: 40px;
    }

    .upscale-card {
        width: 85%;
        max-width: 760px;
        margin: 12px 0;
        padding: 16px 18px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.08);
        gap: 14px;
        box-sizing: border-box;
    }

    .upscale-card.disabled {
        opacity: 0.55;
    }

    .upscale-slider-row {
        gap: 6px;
    }

    .upscale-slider-head {
        justify-content: space-between;
        align-items: center;
    }

    .upscale-label {
        font-size: 14px;
        font-weight: 700;
        color: var(--main-text-color);
    }

    .upscale-val {
        font-size: 13px;
        font-weight: 700;
        color: #ff6b93;
    }

    .upscale-hint {
        font-size: 12px;
        color: var(--third-text-color);
    }

    .upscale-card input[type="range"] {
        width: 100%;
        accent-color: #ff3e70;
        cursor: pointer;
    }

    .upscale-use-btn {
        padding: 5px 12px;
        border-radius: 8px;
        background: rgba(255, 62, 112, 0.2);
        border: 1px solid rgba(255, 62, 112, 0.4);
        color: #ff9ab5;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
    }

    .upscale-use-btn:hover:not(:disabled) {
        background: rgba(255, 62, 112, 0.34);
        color: #fff;
    }

    .upscale-active-tag {
        font-size: 12px;
        font-weight: 700;
        color: #5ee696;
    }

    .custom-stages-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
    }

    .stage-field {
        gap: 5px;
    }

    .stage-label {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--secondary-text-color);
    }

    .stage-select {
        height: 36px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(8, 8, 13, 0.65);
        color: #f4f2f8;
        padding: 0 9px;
        font-size: 12.5px;
    }

    .stage-select option {
        background: #14141c;
        color: #f4f2f8;
    }
</style>
