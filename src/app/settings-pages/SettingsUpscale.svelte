<script>
    import { onMount, onDestroy, tick } from "svelte";
    import CheckboxElement from "../components/settings/CheckboxElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import InfoElement from "../components/settings/InfoElement.svelte";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import { createAnime4KImageSession } from "../components/player/anime4kRenderer.js";

    let upscaleSettings;
    const upscaleSettingsRaw = localStorageWritable("upscaleSettings", utils.upscaleDefaultSettings);

    const presets = [
        {
            id: "sharp",
            title: "Чёткий",
            badge: "Рекомендую",
            desc: "Для большинства аниме (720p и 1080p): чистые линии, живые лица и резкие детали без «пластилина».",
            values: { mode: 24, targetRes: "1440", sharpness: 50, clarity: 25, lineDarken: 30, deband: 35, dehalo: 65, chromaDenoise: 35, vibrance: 10 },
        },
        {
            id: "max",
            title: "Максимум деталей",
            badge: "Для 720p и текста",
            desc: "Усиленная резкость волос, глаз и мелкого текста с глубокими контурами (подойдёт для титров).",
            values: { mode: 26, targetRes: "1440", sharpness: 65, clarity: 35, lineDarken: 45, deband: 40, dehalo: 70, chromaDenoise: 45, vibrance: 10 },
        },
        {
            id: "cinema",
            title: "Мягкое кино",
            badge: "Ночь и 1080p",
            desc: "Бережно убирает шум и «лесенки» в тёмных сценах без резких краёв. Отлично для AniLibria 1080p.",
            values: { mode: 27, targetRes: "1440", sharpness: 35, clarity: 20, lineDarken: 20, deband: 65, dehalo: 65, chromaDenoise: 60, vibrance: 5 },
        },
        {
            id: "light",
            title: "Лёгкий",
            badge: "Слабый ПК",
            desc: "Почти не нагружает видеокарту. Убирает «мыло» и цветные пятна — удобно для ноутбуков.",
            values: { mode: 23, targetRes: "1080", sharpness: 45, clarity: 15, lineDarken: 20, deband: 30, dehalo: 65, chromaDenoise: 25, vibrance: 5 },
        },
    ];

    const previewSamples = [
        { id: "scene", label: "Лица и линии", src: "./assets/images/upscale-scene.webp", focusX: 46, focusY: 69 },
        { id: "text", label: "Текст и титры", src: "./assets/images/upscale-text.webp", focusX: 16, focusY: 52 },
        { id: "night", label: "Ночь и глаз", src: "./assets/images/upscale-night.webp", focusX: 49, focusY: 49 },
    ];

    const resValues = [
        { label: "Авто (под экран, до 4K)", value: "auto", description: "Подстраивается под реальное разрешение и масштаб Windows." },
        { label: "2160p (4K)", value: "2160", description: "Максимальная чёткость на мощных видеокартах." },
        { label: "1440p (2K)", value: "1440", description: "Отличный баланс чёткости и нагрузки." },
        { label: "1080p (Full HD)", value: "1080", description: "Лёгкий и чёткий режим для большинства мониторов." },
        { label: "Оригинал (без увеличения)", value: "native", description: "Только очистка и усиление чёткости без изменения размера." },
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

    let activeSampleId = "scene";
    let compareSplit = 0.5;
    let zoom2x = false;
    let showAdvanced = false;
    let draggingSplit = false;
    let previewCanvas = null;
    let previewStage = null;
    let previewError = "";
    let previewReady = false;
    let previewLoading = false;

    let anime4kModule = null;
    let imageSession = null;
    let bitmapCache = new Map();
    let renderSeq = 0;
    let destroyed = false;

    const unsubscribe = upscaleSettingsRaw.subscribe((value) => {
        upscaleSettings = {
            ...utils.upscaleDefaultSettings,
            ...(value || {}),
            customPipeline: {
                ...utils.upscaleDefaultSettings.customPipeline,
                ...(value?.customPipeline || {}),
            },
        };
    });

    $: activeSample = previewSamples.find((s) => s.id === activeSampleId) || previewSamples[0];
    $: activePreset = presets.find(
        (p) => Number(upscaleSettings.mode) === p.values.mode && (upscaleSettings.targetRes || "1440") === p.values.targetRes
    ) || null;
    $: activePresetLabel = activePreset?.title || "Свой режим";

    function updateSettings(patch) {
        upscaleSettings = { ...upscaleSettings, ...patch };
        upscaleSettingsRaw.set(upscaleSettings);
        schedulePreviewRender();
    }

    function updateKey(key, value) {
        updateSettings({ [key]: value });
    }

    function updateSimpleSharpness(val) {
        updateSettings({
            sharpness: val,
            clarity: Math.round(val * 0.5),
        });
    }

    function updateSimpleContours(val) {
        updateSettings({
            lineDarken: val,
            dehalo: Math.max(55, 80 - Math.round(val * 0.2)),
        });
    }

    function updateSimpleClean(val) {
        updateSettings({
            deband: val,
            chromaDenoise: val,
        });
    }

    function applyPreset(preset) {
        updateSettings({
            enabled: true,
            ...preset.values,
        });
    }

    function updateCustomStage(stageKey, value) {
        const nextPipeline = {
            ...upscaleSettings.customPipeline,
            [stageKey]: value === "" || value === null ? -1 : Number(value),
        };
        updateKey("customPipeline", nextPipeline);
    }

    async function ensureAnime4kModule() {
        if (!anime4kModule) {
            anime4kModule = await import("../components/player/anime4kModes.js");
        }
        return anime4kModule;
    }

    async function loadSampleBitmap(sample) {
        if (bitmapCache.has(sample.id)) return bitmapCache.get(sample.id);
        const res = await fetch(sample.src);
        if (!res.ok) throw new Error(`Не удалось загрузить кадр (${res.status})`);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        bitmapCache.set(sample.id, bmp);
        return bmp;
    }

    async function ensureSession() {
        if (!avaliableGPU || !previewCanvas) return null;
        if (!imageSession) {
            imageSession = await createAnime4KImageSession(previewCanvas);
        }
        return imageSession;
    }

    let renderTimer = null;
    function schedulePreviewRender(explicitSample = null) {
        if (destroyed || !avaliableGPU || !previewCanvas) return;
        clearTimeout(renderTimer);
        renderTimer = setTimeout(() => {
            renderPreviewNow(explicitSample);
        }, 16);
    }

    async function renderPreviewNow(explicitSample = null) {
        const sample = explicitSample || previewSamples.find((s) => s.id === activeSampleId) || previewSamples[0];
        if (destroyed || !avaliableGPU || !previewCanvas || !upscaleSettings.enabled) return;
        const seq = ++renderSeq;
        previewLoading = true;
        previewError = "";
        try {
            const [session, mod, bitmap] = await Promise.all([
                ensureSession(),
                ensureAnime4kModule(),
                loadSampleBitmap(sample),
            ]);
            if (destroyed || seq !== renderSeq || !session) return;
            const stages = mod.resolveUpscaleStages(upscaleSettings.mode, upscaleSettings.customPipeline);
            const targetRes = upscaleSettings.targetRes || "1440";
            const cacheKey = `${sample.id}|${upscaleSettings.mode}|${targetRes}|${JSON.stringify(upscaleSettings.customPipeline)}`;
            await session.render(bitmap, stages, {
                sharpness: Number(upscaleSettings.sharpness ?? 50) / 100,
                vibrance: Number(upscaleSettings.vibrance ?? 10) / 100,
                deband: Number(upscaleSettings.deband ?? 35) / 100,
                dehalo: Number(upscaleSettings.dehalo ?? 65) / 100,
                lineDarken: Number(upscaleSettings.lineDarken ?? 30) / 100,
                clarity: Number(upscaleSettings.clarity ?? 25) / 100,
                chromaDenoise: Number(upscaleSettings.chromaDenoise ?? 35) / 100,
                compareSplit: 0,
                targetRes,
            }, cacheKey);
            previewReady = true;
        } catch (err) {
            if (!destroyed) {
                previewError = err?.message || "Не удалось построить предпросмотр WebGPU";
            }
        } finally {
            if (seq === renderSeq) previewLoading = false;
        }
    }

    function updateSplitFromPointer(clientX) {
        if (!previewStage) return;
        const rect = previewStage.getBoundingClientRect();
        if (rect.width <= 0) return;
        compareSplit = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    }

    function onStagePointerDown(e) {
        if (!upscaleSettings.enabled || !avaliableGPU) return;
        draggingSplit = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        updateSplitFromPointer(e.clientX);
    }

    function onStagePointerMove(e) {
        if (!draggingSplit) return;
        updateSplitFromPointer(e.clientX);
    }

    function onStagePointerUp(e) {
        draggingSplit = false;
        e.currentTarget.releasePointerCapture?.(e.pointerId);
    }

    function selectSample(sampleId) {
        const sample = previewSamples.find((s) => s.id === sampleId) || previewSamples[0];
        activeSampleId = sample.id;
        if (upscaleSettings.enabled && avaliableGPU) {
            renderPreviewNow(sample);
        }
    }

    onMount(async () => {
        await tick();
        if (avaliableGPU && upscaleSettings.enabled) {
            renderPreviewNow();
        }
    });

    onDestroy(() => {
        destroyed = true;
        clearTimeout(renderTimer);
        unsubscribe();
        try { imageSession?.dispose(); } catch {}
        imageSession = null;
        for (const bmp of bitmapCache.values()) {
            try { bmp.close(); } catch {}
        }
        bitmapCache.clear();
    });
</script>

<div class="flex-column upscale-settings">
    <div class="upscale-hero flex-column">
        <div class="upscale-hero-top flex-row">
            <div class="flex-column hero-text">
                <h2 class="hero-title">Улучшение качества видео</h2>
                <span class="hero-subtitle">Делает аниме чётче, чистит шум и усиливает контуры прямо на видеокарте</span>
            </div>
        </div>
        {#if !avaliableGPU}
            <InfoElement
                title="Недоступно на этом устройстве"
                description="Видеокарта не поддерживает WebGPU. Попробуйте обновить драйвер."
                type="danger"
            />
        {/if}
    </div>

    <CheckboxElement
        title="Включить улучшение качества"
        description="Работает в реальном времени во время просмотра аниме."
        disabled={!avaliableGPU}
        value={upscaleSettings.enabled && avaliableGPU}
        onChangeCallback={(e) => {
            updateKey("enabled", e);
            if (e && avaliableGPU) tick().then(() => renderPreviewNow());
        }}
    />

    <!-- Live Before / After Comparison Card -->
    <div class="upscale-card preview-card flex-column">
        <div class="preview-toolbar flex-row">
            <div class="sample-pills flex-row">
                {#each previewSamples as sample}
                    <button
                        type="button"
                        class="sample-pill"
                        class:active={activeSampleId === sample.id}
                        onclick={() => selectSample(sample.id)}
                    >
                        {sample.label}
                    </button>
                {/each}
            </div>
            <button
                type="button"
                class="zoom-btn"
                class:active={zoom2x}
                onclick={() => (zoom2x = !zoom2x)}
                title="Приблизить 2× чтобы рассмотреть линии и мелкий текст"
            >
                🔍 {zoom2x ? "1×" : "Лупа 2×"}
            </button>
        </div>

        <div
            class="preview-stage"
            class:is-zoomed={zoom2x}
            class:is-interactive={upscaleSettings.enabled && avaliableGPU}
            bind:this={previewStage}
            onpointerdown={onStagePointerDown}
            onpointermove={onStagePointerMove}
            onpointerup={onStagePointerUp}
            onpointercancel={onStagePointerUp}
        >
            <div class="preview-layer">
                <div
                    class="preview-media"
                    style="transform-origin: {activeSample.focusX}% {activeSample.focusY}%; transform: scale({zoom2x ? 2.15 : 1});"
                >
                    <img
                        class="preview-img"
                        src={activeSample.src}
                        alt={activeSample.label}
                        draggable="false"
                    />
                </div>
            </div>

            <div
                class="preview-layer enhanced"
                class:visible={upscaleSettings.enabled && avaliableGPU && previewReady && !previewError}
                style="clip-path: inset(0 0 0 {compareSplit * 100}%);"
            >
                <div
                    class="preview-media"
                    style="transform-origin: {activeSample.focusX}% {activeSample.focusY}%; transform: scale({zoom2x ? 2.15 : 1});"
                >
                    <canvas
                        bind:this={previewCanvas}
                        class="preview-canvas"
                    ></canvas>
                </div>
            </div>

            {#if upscaleSettings.enabled && avaliableGPU && previewReady && !previewError}
                <div class="split-handle" style="left: {compareSplit * 100}%">
                    <span class="split-line"></span>
                    <span class="split-knob">◂ ▸</span>
                </div>
                <span class="preview-badge left">ДО · 720p</span>
                <span class="preview-badge right">ПОСЛЕ · {activePresetLabel}</span>
            {:else if !upscaleSettings.enabled}
                <div class="preview-overlay-note">
                    Включи улучшение сверху или выбери режим ниже, чтобы сравнить «До / После»
                </div>
            {:else if previewError}
                <div class="preview-overlay-note error">{previewError}</div>
            {/if}

            {#if previewLoading && upscaleSettings.enabled}
                <span class="preview-loading">Обновляю…</span>
            {/if}
        </div>

        <span class="preview-caption">
            Настоящий кадр из «Песнь ночных сов 2» (8 серия, оригинал 720p без апскейла) · {upscaleSettings.enabled ? "потяни за ползунок на картинке для сравнения" : "без обработки"}
        </span>
    </div>

    <!-- 4 Simple Human-Friendly Presets -->
    <div class="upscale-card flex-column" class:disabled={!avaliableGPU}>
        <span class="section-title">Выбери готовый режим</span>
        <div class="presets-grid">
            {#each presets as preset}
                {@const isSelected = upscaleSettings.enabled && activePreset?.id === preset.id}
                <button
                    type="button"
                    class="preset-card flex-column"
                    class:selected={isSelected}
                    disabled={!avaliableGPU}
                    onclick={() => applyPreset(preset)}
                >
                    <div class="preset-card-head flex-row">
                        <span class="preset-card-title">{preset.title}</span>
                        <span class="preset-badge" class:accent={preset.id === "sharp"}>{preset.badge}</span>
                    </div>
                    <span class="preset-card-desc">{preset.desc}</span>
                </button>
            {/each}
        </div>
    </div>

    <!-- Only 3 Simple Sliders -->
    <div class="upscale-card flex-column" class:disabled={!avaliableGPU || !upscaleSettings.enabled}>
        <span class="section-title">Тонкая подстройка</span>

        <div class="upscale-slider-row flex-column">
            <div class="upscale-slider-head flex-row">
                <span class="upscale-label">Чёткость и текст</span>
                <span class="upscale-val">{upscaleSettings.sharpness ?? 50}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={upscaleSettings.sharpness ?? 50}
                disabled={!avaliableGPU || !upscaleSettings.enabled}
                oninput={(e) => updateSimpleSharpness(Number(e.currentTarget.value))}
            />
            <span class="upscale-hint">Делает лица, волосы и мелкие буквы резче.</span>
        </div>

        <div class="upscale-slider-row flex-column">
            <div class="upscale-slider-head flex-row">
                <span class="upscale-label">Глубина контуров</span>
                <span class="upscale-val">{upscaleSettings.lineDarken ?? 30}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={upscaleSettings.lineDarken ?? 30}
                disabled={!avaliableGPU || !upscaleSettings.enabled}
                oninput={(e) => updateSimpleContours(Number(e.currentTarget.value))}
            />
            <span class="upscale-hint">Усиливает тонкие чёрные линии и обводку символов без белых ореолов.</span>
        </div>

        <div class="upscale-slider-row flex-column">
            <div class="upscale-slider-head flex-row">
                <span class="upscale-label">Чистота фона</span>
                <span class="upscale-val">{upscaleSettings.deband ?? 35}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={upscaleSettings.deband ?? 35}
                disabled={!avaliableGPU || !upscaleSettings.enabled}
                oninput={(e) => updateSimpleClean(Number(e.currentTarget.value))}
            />
            <span class="upscale-hint">Сглаживает шум, цветные пятна и «лесенки» в небе и темноте, не размывая текст.</span>
        </div>
    </div>

    <!-- Collapsible Advanced Settings -->
    <div class="upscale-card advanced-wrapper flex-column">
        <button
            type="button"
            class="advanced-toggle flex-row"
            onclick={() => (showAdvanced = !showAdvanced)}
        >
            <span>Расширенные настройки (для профи)</span>
            <span class="advanced-chevron" class:open={showAdvanced}>▾</span>
        </button>

        {#if showAdvanced}
            <div class="advanced-body flex-column" class:disabled={!avaliableGPU || !upscaleSettings.enabled}>
                <DropdownElement
                    title="Целевое разрешение"
                    values={resValues}
                    value={upscaleSettings.targetRes || "1440"}
                    placeholder="1440p"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    onChangeCallback={(e, v) => updateKey("targetRes", v)}
                />

                <DropdownElement
                    title="Алгоритм Anime4K"
                    values={utils.upscaleValues}
                    value={upscaleSettings.mode}
                    placeholder="Выберите режим"
                    disabled={!avaliableGPU || !upscaleSettings.enabled}
                    onChangeCallback={(e, v) => updateKey("mode", v)}
                />

                <div class="adv-sliders flex-column">
                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Резкость (Luma AMD RCAS)</span>
                            <span class="upscale-val">{upscaleSettings.sharpness ?? 50}%</span>
                        </div>
                        <input type="range" min="0" max="100" step="5" value={upscaleSettings.sharpness ?? 50}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("sharpness", Number(e.currentTarget.value))} />
                    </div>

                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Микроконтраст (Clarity)</span>
                            <span class="upscale-val">{upscaleSettings.clarity ?? 25}%</span>
                        </div>
                        <input type="range" min="0" max="100" step="5" value={upscaleSettings.clarity ?? 25}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("clarity", Number(e.currentTarget.value))} />
                    </div>

                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Подавление ореолов (De-Halo)</span>
                            <span class="upscale-val">{upscaleSettings.dehalo ?? 65}%</span>
                        </div>
                        <input type="range" min="0" max="100" step="5" value={upscaleSettings.dehalo ?? 65}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("dehalo", Number(e.currentTarget.value))} />
                    </div>

                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Чистота цвета 4:2:0 (Chroma Denoise)</span>
                            <span class="upscale-val">{upscaleSettings.chromaDenoise ?? 35}%</span>
                        </div>
                        <input type="range" min="0" max="100" step="5" value={upscaleSettings.chromaDenoise ?? 35}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("chromaDenoise", Number(e.currentTarget.value))} />
                    </div>

                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Устранение бандинга (Deband)</span>
                            <span class="upscale-val">{upscaleSettings.deband ?? 35}%</span>
                        </div>
                        <input type="range" min="0" max="100" step="5" value={upscaleSettings.deband ?? 35}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("deband", Number(e.currentTarget.value))} />
                    </div>

                    <div class="upscale-slider-row flex-column">
                        <div class="upscale-slider-head flex-row">
                            <span class="upscale-label">Сочность цветов (защита кожи)</span>
                            <span class="upscale-val">{upscaleSettings.vibrance ?? 10}%</span>
                        </div>
                        <input type="range" min="0" max="50" step="5" value={upscaleSettings.vibrance ?? 10}
                            disabled={!avaliableGPU || !upscaleSettings.enabled}
                            oninput={(e) => updateKey("vibrance", Number(e.currentTarget.value))} />
                    </div>
                </div>

                <div class="custom-box flex-column">
                    <div class="upscale-slider-head flex-row">
                        <span class="upscale-label">Своя цепочка фильтров (3 шага)</span>
                        {#if Number(upscaleSettings.mode) !== 99}
                            <button
                                type="button"
                                class="upscale-use-btn"
                                disabled={!avaliableGPU || !upscaleSettings.enabled}
                                onclick={() => updateKey("mode", 99)}
                            >
                                Включить
                            </button>
                        {:else}
                            <span class="upscale-active-tag">● Активна</span>
                        {/if}
                    </div>
                    <div class="custom-stages-grid">
                        <label class="stage-field flex-column">
                            <span class="stage-label">Шаг 1</span>
                            <select class="stage-select" disabled={!avaliableGPU || !upscaleSettings.enabled}
                                value={upscaleSettings.customPipeline?.stage1 ?? 1}
                                onchange={(e) => updateCustomStage("stage1", e.currentTarget.value)}>
                                {#each stageOptions as opt}<option value={opt.value}>{opt.label}</option>{/each}
                            </select>
                        </label>
                        <label class="stage-field flex-column">
                            <span class="stage-label">Шаг 2</span>
                            <select class="stage-select" disabled={!avaliableGPU || !upscaleSettings.enabled}
                                value={upscaleSettings.customPipeline?.stage2 ?? 11}
                                onchange={(e) => updateCustomStage("stage2", e.currentTarget.value)}>
                                {#each stageOptions as opt}<option value={opt.value}>{opt.label}</option>{/each}
                            </select>
                        </label>
                        <label class="stage-field flex-column">
                            <span class="stage-label">Шаг 3</span>
                            <select class="stage-select" disabled={!avaliableGPU || !upscaleSettings.enabled}
                                value={upscaleSettings.customPipeline?.stage3 ?? 7}
                                onchange={(e) => updateCustomStage("stage3", e.currentTarget.value)}>
                                {#each stageOptions as opt}<option value={opt.value}>{opt.label}</option>{/each}
                            </select>
                        </label>
                    </div>
                </div>
            </div>
        {/if}
    </div>
</div>

<style>
    .upscale-settings {
        align-items: center;
        margin-top: 26px;
        padding-bottom: 44px;
        gap: 6px;
    }

    .upscale-hero {
        width: 88%;
        max-width: 780px;
        gap: 10px;
        margin-bottom: 4px;
    }

    .hero-text {
        gap: 3px;
    }

    .hero-title {
        margin: 0;
        font-size: 21px;
        font-weight: 800;
        color: var(--main-text-color);
    }

    .hero-subtitle {
        font-size: 13px;
        color: var(--secondary-text-color);
    }

    .upscale-card {
        width: 88%;
        max-width: 780px;
        margin: 6px 0;
        padding: 15px 17px;
        border-radius: 15px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.085);
        gap: 13px;
        box-sizing: border-box;
    }

    .upscale-card.disabled,
    .advanced-body.disabled {
        opacity: 0.55;
    }

    .section-title {
        font-size: 14px;
        font-weight: 800;
        color: var(--main-text-color);
    }

    /* Interactive Preview */
    .preview-card {
        padding: 13px 14px 12px;
        gap: 10px;
    }

    .preview-toolbar {
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
    }

    .sample-pills {
        gap: 6px;
        flex-wrap: wrap;
    }

    .sample-pill,
    .zoom-btn {
        padding: 5px 12px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.11);
        color: var(--main-text-color);
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.14s ease, border-color 0.14s ease;
    }

    .sample-pill:hover,
    .zoom-btn:hover {
        background: rgba(var(--accent-rgb), 0.18);
        border-color: rgba(var(--accent-rgb), 0.42);
    }

    .sample-pill.active,
    .zoom-btn.active {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        border-color: transparent;
        color: #fff;
    }

    .preview-stage {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: 11px;
        overflow: hidden;
        background: #0a0a0f;
        border: 1px solid rgba(255, 255, 255, 0.1);
        user-select: none;
        touch-action: none;
    }

    .preview-stage.is-interactive {
        cursor: ew-resize;
    }

    .preview-layer {
        position: absolute;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
    }

    .preview-layer.enhanced {
        opacity: 0;
        z-index: 2;
    }

    .preview-layer.enhanced.visible {
        opacity: 1;
    }

    .preview-media {
        position: relative;
        width: 100%;
        height: 100%;
        transition: transform 0.2s ease;
    }

    .preview-img,
    .preview-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .split-handle {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 0;
        pointer-events: none;
        z-index: 4;
    }

    .split-line {
        position: absolute;
        top: 0;
        bottom: 0;
        left: -1px;
        width: 2px;
        background: rgba(255, 255, 255, 0.96);
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55);
    }

    .split-knob {
        position: absolute;
        top: 50%;
        left: 0;
        transform: translate(-50%, -50%);
        padding: 4px 8px;
        border-radius: 999px;
        background: rgba(15, 15, 22, 0.88);
        border: 1.5px solid rgba(255, 255, 255, 0.92);
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 1px;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55);
        white-space: nowrap;
    }

    .preview-badge {
        position: absolute;
        top: 10px;
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(10, 10, 16, 0.78);
        backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.03em;
        pointer-events: none;
        z-index: 5;
    }

    .preview-badge.left {
        left: 10px;
    }

    .preview-badge.right {
        right: 10px;
        border-color: rgba(var(--accent-rgb), 0.55);
    }

    .preview-overlay-note {
        position: absolute;
        inset: auto 14px 12px 14px;
        padding: 8px 12px;
        border-radius: 10px;
        background: rgba(12, 12, 18, 0.84);
        backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f4f2f8;
        font-size: 12px;
        font-weight: 600;
        text-align: center;
        z-index: 5;
    }

    .preview-overlay-note.error {
        border-color: rgba(255, 92, 92, 0.5);
        color: #ffb3b3;
    }

    .preview-loading {
        position: absolute;
        bottom: 10px;
        right: 10px;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(12, 12, 18, 0.8);
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        z-index: 6;
    }

    .preview-caption {
        font-size: 11.5px;
        color: var(--third-text-color);
        text-align: center;
    }

    /* Preset Grid */
    .presets-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 9px;
    }

    .preset-card {
        align-items: flex-start;
        text-align: left;
        gap: 5px;
        padding: 12px 13px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.09);
        color: var(--main-text-color);
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
    }

    .preset-card:hover:not(:disabled) {
        background: rgba(var(--accent-rgb), 0.11);
        border-color: rgba(var(--accent-rgb), 0.35);
    }

    .preset-card.selected {
        background: rgba(var(--accent-rgb), 0.16);
        border-color: var(--accent-color);
        box-shadow: 0 0 0 1px rgba(var(--accent-rgb), 0.35);
    }

    .preset-card-head {
        width: 100%;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
    }

    .preset-card-title {
        font-size: 13.5px;
        font-weight: 800;
    }

    .preset-badge {
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
        color: var(--secondary-text-color);
        font-size: 10.5px;
        font-weight: 700;
        white-space: nowrap;
    }

    .preset-badge.accent {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
    }

    .preset-card-desc {
        font-size: 12px;
        line-height: 1.38;
        color: var(--third-text-color);
    }

    /* Sliders */
    .upscale-slider-row {
        gap: 5px;
    }

    .upscale-slider-head {
        justify-content: space-between;
        align-items: center;
    }

    .upscale-label {
        font-size: 13.5px;
        font-weight: 700;
        color: var(--main-text-color);
    }

    .upscale-val {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--accent-soft-hex);
        font-variant-numeric: tabular-nums;
    }

    .upscale-hint {
        font-size: 11.5px;
        color: var(--third-text-color);
    }

    .upscale-card input[type="range"] {
        width: 100%;
        accent-color: var(--accent-color);
        cursor: pointer;
    }

    /* Advanced Collapsible */
    .advanced-wrapper {
        padding: 0;
        overflow: hidden;
    }

    .advanced-toggle {
        width: 100%;
        justify-content: space-between;
        align-items: center;
        padding: 13px 17px;
        background: transparent;
        border: none;
        color: var(--secondary-text-color);
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
    }

    .advanced-toggle:hover {
        color: var(--main-text-color);
        background: rgba(255, 255, 255, 0.03);
    }

    .advanced-chevron {
        transition: transform 0.16s ease;
    }

    .advanced-chevron.open {
        transform: rotate(180deg);
    }

    .advanced-body {
        padding: 2px 17px 16px;
        gap: 12px;
        align-items: center;
    }

    .adv-sliders {
        width: 100%;
        gap: 11px;
        padding-top: 4px;
    }

    .custom-box {
        width: 100%;
        gap: 9px;
        padding-top: 10px;
        border-top: 1px solid rgba(255, 255, 255, 0.07);
    }

    .upscale-use-btn {
        padding: 4px 11px;
        border-radius: 8px;
        background: rgba(var(--accent-rgb), 0.2);
        border: 1px solid rgba(var(--accent-rgb), 0.4);
        color: var(--accent-soft-hex);
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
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
        gap: 4px;
    }

    .stage-label {
        font-size: 11px;
        font-weight: 700;
        color: var(--secondary-text-color);
    }

    .stage-select {
        height: 35px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(8, 8, 13, 0.65);
        color: #f4f2f8;
        padding: 0 8px;
        font-size: 12px;
    }

    .stage-select option {
        background: #14141c;
        color: #f4f2f8;
    }
</style>
