<script>
    import { onMount, onDestroy } from "svelte";

    let currentVersion = "AnixartMet v1.3.16";
    let checking = false;
    let downloading = false;
    let downloadPercent = 0;
    let updateStage = "downloading";
    let updateInfo = null;
    let statusMsg = "";
    let unsubProgress = null;

    onMount(async () => {
        try {
            const info = await window.updater?.getInfo();
            if (info?.currentVersion) currentVersion = info.currentVersion;
        } catch {}
        unsubProgress = window.updater?.onProgress?.((p) => {
            downloadPercent = p?.percent ?? 0;
            if (p?.stage) updateStage = p.stage;
        });
    });

    onDestroy(() => {
        unsubProgress?.();
    });

    async function checkUpdates() {
        if (checking || downloading) return;
        checking = true;
        statusMsg = "";
        try {
            const res = await window.updater?.check();
            if (!res?.ok) {
                statusMsg = res?.error || "Не удалось проверить обновления";
                return;
            }
            updateInfo = res;
            if (res.hasUpdate) {
                statusMsg = `Доступна новая версия: ${res.latestName}`;
            } else {
                statusMsg = "У вас установлена последняя версия!";
            }
        } finally {
            checking = false;
        }
    }

    async function installUpdate() {
        if (!updateInfo?.downloadUrl || downloading) return;
        downloading = true;
        downloadPercent = 0;
        updateStage = "downloading";
        statusMsg = "Скачиваю обновление...";
        try {
            const res = await window.updater?.downloadAndInstall(updateInfo.downloadUrl);
            if (!res?.ok) {
                statusMsg = res?.error || "Ошибка при установке обновления";
                downloading = false;
            } else {
                updateStage = "installing";
                statusMsg = "Применяю обновление без установщика, перезапуск...";
            }
        } catch (err) {
            statusMsg = err?.message || "Ошибка загрузки";
            downloading = false;
        }
    }
</script>

<div class="about-program flex-column">
    <div class="about-program-title flex-row">
        <img
            src="./assets/icons/anidesk-transparent.png"
            width="200px"
            alt="icon"
        />
        <div class="app-info flex-column">
            <span class="app-title">AnixartMet</span>
            <span class="app-version">{currentVersion}</span>
            <button
                type="button"
                class="app-repo-link"
                onclick={() => window.winApi?.openLink("https://github.com/metfey18/AnixartMet")}
            >
                github.com/metfey18/AnixartMet ↗
            </button>
            <p class="app-description">
                Десктоп-клиент для <strong>Anixart</strong> с поддержкой совместного просмотра с друзьями, сохранения таймингов, оценки релизов, смены аватарки, тир-листа и кастомизации интерфейса.
            </p>
            <p class="app-tech">
                Стек: <strong>Node.js</strong>, <strong>Electron</strong>, <strong>Svelte 5</strong>, <strong>Anime4K WebGPU</strong> и <strong>AnixartJS 1.5</strong>.
            </p>

            <div class="updater-box flex-column">
                <div class="updater-actions flex-row">
                    <button
                        type="button"
                        class="upd-btn upd-btn-primary"
                        disabled={checking || downloading}
                        onclick={checkUpdates}
                    >
                        {checking ? "Проверяю..." : "Проверить обновления"}
                    </button>
                    <button
                        type="button"
                        class="upd-btn"
                        onclick={() => window.winApi?.openLink("https://github.com/metfey18/AnixartMet")}
                    >
                        GitHub
                    </button>
                    <button
                        type="button"
                        class="upd-btn"
                        onclick={() => window.updater?.openReleases()}
                    >
                        Релизы
                    </button>
                </div>

                {#if updateInfo?.hasUpdate && !downloading}
                    <button
                        type="button"
                        class="upd-btn upd-btn-install"
                        onclick={installUpdate}
                    >
                        Скачать и обновить до {updateInfo.latestName}
                    </button>
                {/if}

                {#if downloading}
                    <div class="upd-progress">
                        <div class="upd-progress-bar" style="width: {downloadPercent}%"></div>
                    </div>
                    <span class="upd-status">
                        {updateStage === "installing" ? "Устанавливаю обновление, приложение сейчас перезапустится..." : `Загрузка: ${downloadPercent}%`}
                    </span>
                {:else if statusMsg}
                    <span class="upd-status" class:upd-has-update={updateInfo?.hasUpdate}>
                        {statusMsg}
                    </span>
                {/if}
            </div>
        </div>
    </div>
</div>

<style>
    .about-program {
        width: 100%;
        height: 100%;
        align-items: center;
    }

    .about-program-title {
        margin-top: 48px;
        width: 80%;
        align-items: center;
    }

    .app-info {
        height: auto;
        justify-content: center;
        margin-left: 24px;
        gap: 4px;
    }

    .app-title {
        font-size: 26px;
        font-weight: bold;
        color: var(--main-text-color);
        width: fit-content;
    }

    .app-version {
        font-size: 13px;
        color: var(--third-text-color);
        font-weight: 600;
    }

    .app-repo-link {
        width: fit-content;
        background: transparent;
        border: none;
        padding: 0;
        margin-top: 2px;
        color: var(--accent-soft-hex);
        font-size: 13.5px;
        font-weight: 600;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
    }

    .app-repo-link:hover {
        color: var(--accent-soft-hex);
    }

    .app-description {
        font-size: 14.5px;
        color: var(--main-text-color);
        line-height: 1.5;
        margin: 10px 0 6px;
    }

    .app-tech {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin: 0;
    }

    .updater-box {
        margin-top: 16px;
        gap: 10px;
    }

    .updater-actions {
        gap: 8px;
        flex-wrap: wrap;
    }

    .upd-btn {
        padding: 8px 16px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.06);
        color: var(--main-text-color);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.18s ease, transform 0.14s ease;
    }

    .upd-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.12);
    }

    .upd-btn:disabled {
        opacity: 0.6;
        cursor: wait;
    }

    .upd-btn-primary {
        background: var(--accent-deep);
        border-color: transparent;
        color: #fff;
    }

    .upd-btn-primary:hover:not(:disabled) {
        background: var(--accent-hover);
    }

    .upd-btn-install {
        width: fit-content;
        background: #2e9f5e;
        border-color: transparent;
        color: #fff;
    }

    .upd-btn-install:hover:not(:disabled) {
        background: #35b56b;
    }

    .upd-progress {
        width: 280px;
        height: 8px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.1);
        overflow: hidden;
    }

    .upd-progress-bar {
        height: 100%;
        background: var(--accent-deep);
        transition: width 0.15s ease;
    }

    .upd-status {
        font-size: 13px;
        color: var(--third-text-color);
    }

    .upd-has-update {
        color: #5ee696;
        font-weight: 600;
    }
</style>
