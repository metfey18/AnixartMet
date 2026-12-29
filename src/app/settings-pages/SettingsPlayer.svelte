<script>
    import Separator from "../components/elements/Separator.svelte";
    import CheckboxElement from "../components/settings/CheckboxElement.svelte";
    import DropdownElement from "../components/settings/DropdownElement.svelte";
    import HotkeyElement from "../components/settings/HotkeyElement.svelte";
    import TextboxParam from "../components/settings/TextboxElement.svelte";
    import TitleElement from "../components/settings/TitleElement.svelte";
    import { playerSettingsStore } from "../components/stores/pageHistory.js";
    import { onMount } from "svelte";

    let mobileStatus = { running: false, port: 48124, urls: [] };
    let mobilePort = 48124;
    let mobileBusy = false;
    let mobileError = "";
    let copiedUrl = "";

    onMount(async () => {
        try {
            const st = await window.mobileSync?.getStatus();
            if (st) {
                mobileStatus = st;
                mobilePort = st.port || 48124;
            }
        } catch {}
    });

    async function toggleMobileSync() {
        mobileBusy = true;
        mobileError = "";
        try {
            if (mobileStatus.running) {
                mobileStatus = await window.mobileSync.stop();
            } else {
                mobileStatus = await window.mobileSync.start(Number(mobilePort) || 48124);
            }
        } catch (err) {
            mobileError = err?.message || "Не удалось запустить сервер синхронизации";
        } finally {
            mobileBusy = false;
        }
    }

    function copyMobileUrl(url) {
        navigator.clipboard?.writeText(url).then(() => {
            copiedUrl = url;
            setTimeout(() => (copiedUrl = ""), 1800);
        }).catch(() => {});
    }

    let playerSettings;

    playerSettingsStore.subscribe((value) => {
        playerSettings = value;
    });

    function updateKey(key, value) {
        playerSettings = {
            ...playerSettings,
            [key]: value,
        };

        playerSettingsStore.set(playerSettings);
        localStorage.setItem("playerSettings", JSON.stringify(playerSettings));

        switch (key) {
            case "saveUserVolume":
                settings.set("PlayerSaveUserVolumeEnabled", value.enabled);
                break;
        }
    }
</script>

<div class="flex-column player-settings">
    <TitleElement title="Видео" />

    <CheckboxElement
        title="Автовоспроизведение следующего эпизода"
        description="После окончания серии плеер автоматически начинает следующий эпизод."
        value={playerSettings.autoplayEpisode}
        onChangeCallback={(e) => updateKey("autoplayEpisode", e)}
    />
    <CheckboxElement
        title="Запоминать позицию просмотра"
        description="Сохраняет точную секунду при выходе с серии и продолжает просмотр с того же места. Отметка серии и история синхронизируются с официальным Anixart (API Anixart не хранит точную секунду)."
        value={playerSettings.savePlaybackPosition ?? true}
        onChangeCallback={(e) => updateKey("savePlaybackPosition", e)}
    />
    <DropdownElement
        title="Соотношение сторон по умолчанию"
        values={utils.aspectRatioValues}
        value={playerSettings.defaultAspectRatio}
        placeholder="Выберите соотношение"
        onChangeCallback={(e, v) => updateKey("defaultAspectRatio", v)}
    />

    <Separator width="75%" />

    <TitleElement title="Аудио" />

    <CheckboxElement
        title="Сохранять значение громкости"
        description="Громкость будет сохраняться при новом открытии плеера."
        value={playerSettings.saveUserVolume.enabled}
        onChangeCallback={(e) =>
            updateKey("saveUserVolume", {
                enabled: e,
                lastValue:
                    playerSettings.saveUserVolume.lastValue ??
                    playerSettings.defaultVolume / 100,
            })}
    />

    <Separator width="75%" />

    <TitleElement title="Интерфейс" />

    <TextboxParam
        title="Непрозрачность интерфейса"
        value={playerSettings.opacityInterface}
        placeholder="50"
        type="number"
        suffix="%"
        min="1"
        max="90"
        onChangeCallback={(e) =>
            updateKey("opacityInterface", Number(e.target.value))}
    />
    <TextboxParam
        title="Время скрытия интерфейса"
        value={playerSettings.timeHideInterface}
        placeholder="5000"
        type="number"
        suffix="ms"
        min="1000"
        onChangeCallback={(e) =>
            updateKey("timeHideInterface", Number(e.target.value))}
    />

    <Separator width="75%" />

    <TitleElement title="Синхронизация таймингов с телефоном" />

    <div class="mobile-sync-card flex-column">
        <span class="ms-desc">
            Официальное приложение Anixart не хранит секунды серий на сервере. Этот встроенный локальный сервер открывает веб-страницу с вашими таймингами прямо в браузере телефона (через Wi-Fi, Tailscale или Radmin VPN) с двусторонним редактированием.
        </span>
        {#if mobileError}
            <div class="ms-error">{mobileError}</div>
        {/if}
        <div class="ms-row flex-row">
            <span class="ms-status" class:ms-on={mobileStatus.running}>
                {mobileStatus.running ? `● Включён (порт ${mobileStatus.port})` : "○ Выключен"}
            </span>
            <input type="number" class="ms-port" min="1024" max="65535" bind:value={mobilePort} disabled={mobileStatus.running} />
            <button type="button" class="ms-btn" class:ms-btn-stop={mobileStatus.running} disabled={mobileBusy} onclick={toggleMobileSync}>
                {mobileBusy ? "..." : mobileStatus.running ? "Остановить" : "Запустить"}
            </button>
        </div>
        {#if mobileStatus.running && mobileStatus.urls?.length}
            <div class="ms-urls flex-column">
                {#each mobileStatus.urls as item}
                    <div class="ms-url-row flex-row">
                        <span class="ms-url-val">{item.url}</span>
                        <span class="ms-url-label">{item.label}</span>
                        <button type="button" class="ms-copy-btn" onclick={() => copyMobileUrl(item.url)}>
                            {copiedUrl === item.url ? "✓" : "Копировать"}
                        </button>
                    </div>
                {/each}
            </div>
        {/if}
    </div>

    <Separator width="75%" />

    <TitleElement title="Горячие клавиши" />

    <HotkeyElement
        title="Воспроизведение/Пауза"
        value={playerSettings.hotkeys.hotkeyPlayPause}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyPlayPause = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyPlayPause: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Вход/выход в полноэкранный режим"
        value={playerSettings.hotkeys.hotkeyFullscreen}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyFullscreen = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyFullscreen: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Следующий эпизод"
        value={playerSettings.hotkeys.hotkeyNextEpisode}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyNextEpisode = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyNextEpisode: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Предыдущий эпизод"
        value={playerSettings.hotkeys.hotkeyPrevEpisode}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyPrevEpisode = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyPrevEpisode: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Пропуск опенинга"
        value={playerSettings.hotkeys.hotkeySkipOpening}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeySkipOpening = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeySkipOpening: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Перемотка вперёд"
        value={playerSettings.hotkeys.hotkeyForward}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyForward = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyForward: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Перемотка назад"
        value={playerSettings.hotkeys.hotkeyBackward}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyBackward = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyBackward: e,
                ...hK,
            });
        }}
    />
    <HotkeyElement
        title="Отключить/включить звук"
        value={playerSettings.hotkeys.hotkeyMute}
        onSetHotKey={(e) => {
            playerSettings.hotkeys.hotkeyMute = e;
            let hK = playerSettings.hotkeys;

            updateKey("hotkeys", {
                hotkeyMute: e,
                ...hK,
            });
        }}
    />
</div>

<style>
    .player-settings {
        align-items: center;
        margin-top: 40px;
        padding-bottom: 50px;
    }

    .mobile-sync-card {
        width: 75%;
        background: var(--alt-background-color);
        border-radius: 14px;
        padding: 16px 20px;
        box-sizing: border-box;
        gap: 10px;
    }

    .ms-desc {
        font-size: 12.5px;
        color: var(--secondary-text-color);
        line-height: 1.45;
    }

    .ms-error {
        font-size: 12.5px;
        color: #ff8e8e;
        background: rgba(190, 20, 20, 0.2);
        padding: 6px 10px;
        border-radius: 8px;
    }

    .ms-row {
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
    }

    .ms-status {
        font-size: 13px;
        font-weight: 700;
        color: var(--third-text-color);
        margin-right: auto;
    }

    .ms-on {
        color: #7ee36a;
    }

    .ms-port {
        width: 90px;
        height: 34px;
        border-radius: 8px;
        border: 1px solid var(--alt-gray-background-color, #2c2828);
        background: var(--background-color);
        color: var(--main-text-color);
        padding: 0 8px;
        font-size: 13px;
    }

    .ms-btn {
        height: 34px;
        padding: 0 14px;
        border-radius: 8px;
        background: var(--slider-button-active-color, #cc2e56);
        color: #fff;
        font-weight: 700;
        font-size: 13px;
    }

    .ms-btn-stop {
        background: rgba(190, 20, 20, 0.3);
        color: #ff9c9c;
    }

    .ms-urls {
        gap: 6px;
    }

    .ms-url-row {
        align-items: center;
        gap: 10px;
        background: var(--background-color);
        padding: 7px 10px;
        border-radius: 8px;
    }

    .ms-url-val {
        font-size: 13px;
        font-weight: 600;
    }

    .ms-url-label {
        font-size: 11px;
        color: var(--third-text-color);
        margin-right: auto;
    }

    .ms-copy-btn {
        padding: 4px 10px;
        border-radius: 6px;
        background: var(--select-button-color);
        color: var(--main-text-color);
        font-size: 12px;
        font-weight: 600;
    }
</style>
