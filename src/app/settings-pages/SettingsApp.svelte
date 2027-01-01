<script>
    import Separator from "../components/elements/Separator.svelte";
    import CheckboxElement from "../components/settings/CheckboxElement.svelte";
    import TitleElement from "../components/settings/TitleElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import InfoElement from "../components/settings/InfoElement.svelte";
    import {
        backgroundStore,
        updateBackgroundSettings,
        pickCustomBackgroundFile,
        clearCustomBackground,
        isVideoUrl,
    } from "../components/stores/backgroundStore.js";
    import {
        ACCENT_PRESETS,
        loadAccentTheme,
        saveAndApplyAccentTheme,
    } from "../accentThemes.js";
    import { applyUiScales, normalizeUiScales } from "../uiScale.js";

    let accentState = loadAccentTheme();
    function selectAccent(id) {
        accentState = saveAndApplyAccentTheme({ ...accentState, id });
    }
    function selectCustomAccentHex(hex) {
        accentState = saveAndApplyAccentTheme({ id: "custom", customHex: hex });
    }

    let bgUrlInput = "";
    let bgError = "";
    $: customBg = $backgroundStore;

    async function handlePickBg() {
        bgError = "";
        try {
            await pickCustomBackgroundFile();
        } catch (err) {
            bgError = err?.message || "Не удалось выбрать файл";
        }
    }

    function applyBgUrl() {
        bgError = "";
        const val = bgUrlInput.trim();
        if (!val) return;
        try {
            const parsed = new URL(val);
            if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
                throw new Error("Нужна ссылка http:// или https://");
            }
            updateBackgroundSettings({
                url: parsed.href,
                isLocal: false,
                isVideo: isVideoUrl(parsed.href),
                bgPaused: false,
                fileName: "",
            });
            bgUrlInput = "";
        } catch {
            bgError = "Введите корректную ссылку http:// или https:// на картинку, GIF или MP4/WebM";
        }
    }

    let guiSettings, endpointUrl;

    let restartRequired = baseSettings.restartRequired;
    let rpcEnabled = Boolean(baseSettings.EnableRPC);
    let discordRpcIdInput = baseSettings.DiscordRpcClientId || "";
    let discordRpcIdError = "";

    const guiSettingsRaw = localStorageWritable(
        "guiSettings",
        utils.guiDefaultSettings,
    );

    const endpointUrlRaw = localStorageWritable("endpointUrl", "api-s.anixsekai.com");   

    guiSettingsRaw.subscribe((value) => {
        guiSettings = value;
    });
    
    endpointUrlRaw.subscribe((value) => {
        endpointUrl = value;
    });

    function updateGuiKey(key, value) {
        guiSettings = { ...utils.guiDefaultSettings, ...(guiSettings || {}), [key]: value };
        guiSettingsRaw.set(guiSettings);
        if (key === "uiScale" || key === "sidebarScale" || key === "releaseScale") {
            applyUiScales(guiSettings);
        }
    }

    function applyScalePreset(preset) {
        guiSettings = { ...utils.guiDefaultSettings, ...(guiSettings || {}), ...preset };
        guiSettingsRaw.set(guiSettings);
        applyUiScales(guiSettings);
    }

    $: curScales = normalizeUiScales(guiSettings);

    async function saveDiscordRpcId() {
        const val = discordRpcIdInput.trim();
        if (val && !/^\d{15,22}$/.test(val)) {
            discordRpcIdError = "App ID должен состоять из 15–22 цифр (или оставьте пустым).";
            return;
        }
        discordRpcIdError = "";
        try {
            await settings.set("DiscordRpcClientId", val);
            baseSettings.DiscordRpcClientId = val;
            restartRequired = true;
            baseSettings.restartRequired = true;
        } catch {
            discordRpcIdError = "Не удалось сохранить App ID.";
        }
    }

    function updateMainKey(key, value) {
        restartRequired = true;
        baseSettings.restartRequired = true;
        baseSettings[key] = value;

        settings.set(key, value);
    }
</script>

<div class="flex-column app-settings">
    {#if restartRequired}
        <InfoElement
            title="Требуется перезагрузка"
            description="Изменения вступят в силу после перезагрузки."
            type="warning"
        />
    {/if}

    <TitleElement title="Основное" />

    <CheckboxElement
        title="Включить Discord RPC"
        description="Отображает текущий статус просмотра в вашем профиле Discord (AnixartMet)."
        value={rpcEnabled}
        onChangeCallback={(e) => {
            rpcEnabled = e;
            updateMainKey("EnableRPC", e);
        }}
    />

    {#if rpcEnabled}
        <div class="rpc-id-card flex-column">
            <span class="bg-desc">
                Необязательно: свой <b>Discord Application ID</b> (если хотите, чтобы в старом интерфейсе и мобильном Discord тоже отображалось название <b>AnixartMet</b> вместо имени исходного приложения). Создаётся за 30 секунд в Discord Developer Portal.
            </span>
            <div class="bg-actions flex-row">
                <input
                    type="text"
                    class="bg-url-input"
                    placeholder="Оставьте пустым или вставьте App ID (только цифры)"
                    bind:value={discordRpcIdInput}
                    onkeydown={(e) => { if (e.key === "Enter") saveDiscordRpcId(); }}
                />
                <button type="button" class="bg-btn" onclick={saveDiscordRpcId}>
                    Сохранить
                </button>
            </div>
            {#if discordRpcIdError}
                <div class="bg-error">{discordRpcIdError}</div>
            {/if}
        </div>
    {/if}

    <DropdownElement
        title="Эндпоинт API"
        values={utils.endpointValues}
        value={endpointUrl}
        placeholder="Выберите эндпоинт"
        onChangeCallback={(e, v) => {
            endpointUrlRaw.set(v);
            restartRequired = true;
            baseSettings.restartRequired = true;
        }}
    />

    <Separator width="75%" />

    <TitleElement title="Внешний вид" />

    <DropdownElement
        title="Тема"
        values={utils.themeValues}
        value={guiSettings.theme}
        placeholder="Выберите тему"
        onChangeCallback={(e, v) => {
            updateGuiKey("theme", v);
            document.body.classList = [`${v}-theme`];
            document.body.classList.toggle("perf-mode", Boolean(guiSettings.performanceMode));
        }}
    />

    <CheckboxElement
        title="Режим плавности (для ноутбуков)"
        description="Отключает тяжёлые размытия (backdrop-filter, размытие фона) и бесконечные анимации рамок аватара — заметно убирает фризы на ноутбуках с двумя видеокартами."
        value={Boolean(guiSettings.performanceMode)}
        onChangeCallback={(e) => {
            updateGuiKey("performanceMode", Boolean(e));
            document.body.classList.toggle("perf-mode", Boolean(e));
        }}
    />

    <div class="bg-settings-card flex-column">
        <span class="bg-title">Цвет линий, обводок и акцента</span>
        <span class="bg-desc">
            Меняет цвет всех активных кнопок, обводок карточек, полосы перемотки плеера, переключателей, вкладок и полос прокрутки мгновенно без перезапуска.
        </span>
        <div class="accent-grid">
            {#each ACCENT_PRESETS as preset (preset.id)}
                <button
                    type="button"
                    class="accent-swatch"
                    class:accent-active={accentState.id === preset.id}
                    onclick={() => selectAccent(preset.id)}
                >
                    <span class="accent-dot" style="background: {preset.hex}; box-shadow: 0 0 10px {preset.hex}88;"></span>
                    <span>{preset.label}</span>
                </button>
            {/each}
            <label class="accent-swatch accent-custom-label" class:accent-active={accentState.id === "custom"}>
                <input
                    type="color"
                    class="accent-color-input"
                    value={accentState.customHex}
                    oninput={(e) => selectCustomAccentHex(e.currentTarget.value)}
                />
                <span class="accent-dot" style="background: {accentState.customHex}; box-shadow: 0 0 10px {accentState.customHex}88;"></span>
                <span>Свой цвет</span>
            </label>
        </div>
    </div>

    <div class="bg-settings-card flex-column">
        <span class="bg-title">Размер интерфейса, боковой панели и релизов</span>
        <span class="bg-desc">
            «Общий масштаб» пропорционально масштабирует весь интерфейс (меню, вкладки, кнопки, настройки и плеер). «Размер релизов» подгоняет все карточки, постеры, снег, бейджи статусов, описания, коллекции и вкладки списков.
        </span>
        <div class="scale-presets flex-row">
            <button
                type="button"
                class="bg-btn"
                onclick={() => applyScalePreset({ uiScale: 90, sidebarScale: 85, releaseScale: 85 })}
            >
                Компактный
            </button>
            <button
                type="button"
                class="bg-btn bg-btn-primary"
                onclick={() => applyScalePreset({ uiScale: 100, sidebarScale: 100, releaseScale: 100 })}
            >
                Стандарт (100%)
            </button>
            <button
                type="button"
                class="bg-btn"
                onclick={() => applyScalePreset({ uiScale: 110, sidebarScale: 115, releaseScale: 115 })}
            >
                Крупный
            </button>
        </div>

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Общий масштаб интерфейса: <b>{curScales.uiScale}%</b>
            </span>
            <input
                type="range"
                min="80"
                max="130"
                step="5"
                value={curScales.uiScale}
                oninput={(e) => updateGuiKey("uiScale", Number(e.currentTarget.value))}
            />
        </label>

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Размер боковой панели: <b>{curScales.sidebarScale}%</b>
            </span>
            <input
                type="range"
                min="75"
                max="145"
                step="5"
                value={curScales.sidebarScale}
                oninput={(e) => updateGuiKey("sidebarScale", Number(e.currentTarget.value))}
            />
        </label>

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Размер релизов и карточек: <b>{curScales.releaseScale}%</b>
            </span>
            <input
                type="range"
                min="70"
                max="140"
                step="5"
                value={curScales.releaseScale}
                oninput={(e) => updateGuiKey("releaseScale", Number(e.currentTarget.value))}
            />
        </label>
    </div>

    <div class="bg-settings-card flex-column">
        <span class="bg-title">Фон приложения</span>
        <span class="bg-desc">
            Выберите картинку, GIF или анимированное видео (<b>MP4 / WebM</b> до 80 МБ) с ПК либо вставьте ссылку. Видео автоматически ставится на паузу при сворачивании окна и во время просмотра аниме.
        </span>

        {#if bgError}
            <div class="bg-error">{bgError}</div>
        {/if}

        <div class="bg-actions flex-row">
            <button type="button" class="bg-btn bg-btn-primary" onclick={handlePickBg}>
                Выбрать файл
            </button>
            <input
                type="text"
                class="bg-url-input"
                placeholder="Или вставьте ссылку https://..."
                bind:value={bgUrlInput}
                onkeydown={(e) => { if (e.key === "Enter") applyBgUrl(); }}
            />
            <button type="button" class="bg-btn" onclick={applyBgUrl}>
                Применить
            </button>
            {#if customBg.url}
                <button type="button" class="bg-btn bg-btn-danger" onclick={clearCustomBackground}>
                    Сбросить
                </button>
            {/if}
        </div>

        {#if customBg.url}
            <div class="bg-preview" style={!customBg.isVideo ? `background-image: url('${customBg.url}'); background-size: ${customBg.fit};` : ""}>
                {#if customBg.isVideo}
                    <video
                        class="bg-preview-video"
                        src={customBg.url}
                        autoplay={!customBg.bgPaused}
                        loop
                        muted
                        playsinline
                        style="object-fit: {customBg.fit};"
                    ></video>
                {/if}
                <div
                    class="bg-preview-overlay"
                    style="background: {customBg.brightness < 0
                        ? `rgba(0,0,0,${Math.min(0.92, Math.abs(customBg.brightness) / 100)})`
                        : `rgba(255,255,255,${Math.min(0.9, customBg.brightness / 100)})`}; backdrop-filter: blur({customBg.blur}px);"
                >
                    <span>{customBg.isVideo ? "🎬 " : ""}{customBg.fileName || "Пользовательский фон"}</span>
                </div>
            </div>
            {#if customBg.isVideo}
                <div class="bg-fit-row flex-row">
                    <span class="bg-slider-label">Анимация:</span>
                    <button
                        type="button"
                        class="bg-btn"
                        class:bg-btn-primary={!customBg.bgPaused}
                        onclick={() => updateBackgroundSettings({ bgPaused: !customBg.bgPaused })}
                    >
                        {customBg.bgPaused ? "▶ Возобновить" : "⏸ Пауза"}
                    </button>
                </div>
            {/if}
        {/if}

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Затемнение / Осветление: <b>{customBg.brightness > 0 ? `+${customBg.brightness}% (светлее)` : customBg.brightness < 0 ? `${customBg.brightness}% (темнее)` : "0% (оригинал)"}</b>
            </span>
            <input
                type="range"
                min="-90"
                max="90"
                step="5"
                value={customBg.brightness}
                oninput={(e) => updateBackgroundSettings({ brightness: Number(e.target.value) })}
            />
        </label>

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Размытие (blur): <b>{customBg.blur} px</b>
            </span>
            <input
                type="range"
                min="0"
                max="24"
                step="1"
                value={customBg.blur}
                oninput={(e) => updateBackgroundSettings({ blur: Number(e.target.value) })}
            />
        </label>

        <label class="bg-slider-row flex-column">
            <span class="bg-slider-label">
                Непрозрачность панелей: <b>{customBg.panelOpacity}%</b>
            </span>
            <input
                type="range"
                min="35"
                max="100"
                step="5"
                value={customBg.panelOpacity}
                oninput={(e) => updateBackgroundSettings({ panelOpacity: Number(e.target.value) })}
            />
        </label>

        <div class="bg-fit-row flex-row">
            <span class="bg-slider-label">Масштаб фона:</span>
            <button
                type="button"
                class="bg-btn"
                class:bg-btn-primary={customBg.fit === "cover"}
                onclick={() => updateBackgroundSettings({ fit: "cover" })}
            >
                Заполнить
            </button>
            <button
                type="button"
                class="bg-btn"
                class:bg-btn-primary={customBg.fit === "contain"}
                onclick={() => updateBackgroundSettings({ fit: "contain" })}
            >
                Целиком
            </button>
        </div>
    </div>
</div>

<style>
    .app-settings {
        align-items: center;
        margin-top: 40px;
        padding-bottom: 50px;
    }

    .rpc-id-card {
        width: 75%;
        margin: 4px 0 12px;
        background: var(--alt-background-color);
        border-radius: 12px;
        padding: 12px 16px;
        box-sizing: border-box;
        gap: 8px;
    }

    .bg-settings-card {
        width: 75%;
        margin-top: 16px;
        background: var(--alt-background-color);
        border-radius: 14px;
        padding: 18px 20px;
        box-sizing: border-box;
        gap: 12px;
    }

    .bg-title {
        font-size: 16px;
        font-weight: 700;
    }

    .bg-desc {
        font-size: 12.5px;
        color: var(--secondary-text-color);
    }

    .bg-error {
        font-size: 12.5px;
        color: #ff8e8e;
        background: rgba(190, 20, 20, 0.2);
        padding: 6px 10px;
        border-radius: 8px;
    }

    .bg-actions {
        gap: 8px;
        flex-wrap: wrap;
        align-items: center;
    }

    .bg-url-input {
        flex: 1;
        min-width: 180px;
        height: 36px;
        border-radius: 9px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--background-color);
        color: var(--main-text-color);
        padding: 0 12px;
        font-size: 13px;
    }

    .bg-btn {
        height: 36px;
        padding: 0 14px;
        border-radius: 9px;
        background: var(--select-button-color);
        color: var(--main-text-color);
        font-weight: 600;
        font-size: 13px;
    }

    .bg-btn-primary {
        background: var(--slider-button-active-color, var(--accent-deep));
        color: #fff;
    }

    .bg-btn-danger {
        background: rgba(190, 20, 20, 0.25);
        color: #ff9c9c;
    }

    .bg-preview {
        width: 100%;
        height: 120px;
        border-radius: 10px;
        background-position: center;
        background-repeat: no-repeat;
        overflow: hidden;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        position: relative;
    }

    .bg-preview-video {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
    }

    .bg-preview-overlay {
        position: relative;
        z-index: 1;
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 13px;
        color: #fff;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.8);
    }

    .bg-slider-row {
        gap: 4px;
    }

    .bg-slider-label {
        font-size: 13px;
        color: var(--secondary-text-color);
    }

    .bg-fit-row {
        align-items: center;
        gap: 8px;
    }

    .accent-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
    }

    .accent-swatch {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 36px;
        padding: 0 12px 0 9px;
        border-radius: 999px;
        background: var(--background-color);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease, transform 0.12s ease;
    }

    .accent-swatch:hover {
        border-color: var(--accent-color);
        transform: translateY(-1px);
    }

    .accent-swatch.accent-active {
        border-color: var(--accent-color);
        background: var(--accent-soft);
        box-shadow: 0 0 0 1px rgba(var(--accent-rgb), 0.35);
    }

    .accent-dot {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        flex-shrink: 0;
        border: 1px solid rgba(255, 255, 255, 0.25);
    }

    .accent-custom-label {
        position: relative;
    }

    .accent-color-input {
        position: absolute;
        inset: 0;
        opacity: 0;
        width: 100%;
        height: 100%;
        cursor: pointer;
    }

    .scale-presets {
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 4px;
    }
</style>
