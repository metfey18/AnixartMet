<script>
    import TitleBar from "./components/gui/TitleBar.svelte";
    import LeftMenu from "./components/gui/LeftMenu.svelte";
    import MobileShell from "./mobile/MobileShell.svelte";
    import HomePage from "./pages/Home.svelte";
    import anixartBridgeConfig from "../anixartBridge";
    import MetaInfo from "./components/gui/MetaInfo.svelte";
    import Utils from "./utils";
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import BaseModal from "./components/modal/BaseModal.svelte";
    import FirstRunModal from "./components/modal/FirstRunModal.svelte";
    import { notificationCount } from "./components/stores/notificationCount";
    import { fade } from "svelte/transition";
    import { onDestroy } from "svelte";
    import {
        initWatchTogether,
        onWatchTogetherMedia,
        getWatchTogetherState,
        setWatchTogetherMediaStatus,
    } from "./components/stores/watchTogetherStore.js";
    import {
        backgroundStore,
        initCustomBackground,
    } from "./components/stores/backgroundStore.js";
    import { initMobilePositionsSync } from "./playbackPositions.js";
    import { resolveRoomMedia } from "./watchTogetherMedia.js";
    import { playerSettingsStore } from "./components/stores/pageHistory.js";
    import { normalizeHotkeys, matchesKeyboardEvent } from "./hotkeys.js";
    import { loadAccentTheme, applyAccentTheme } from "./accentThemes.js";
    import { applyUiScales } from "./uiScale.js";

    window.utils = Utils;
    applyAccentTheme(loadAccentTheme());
    const { apiHosts, defaultApiHost, createEndpoints } = anixartBridgeConfig;

    let guiSettings, endpointUrl;

    const guiSettingsRaw = localStorageWritable(
        "guiSettings",
        utils.guiDefaultSettings,
    );

    const endpointUrlRaw = localStorageWritable(
        "endpointUrl",
        defaultApiHost,
    );

    guiSettingsRaw.subscribe((value) => {
        guiSettings = { ...utils.guiDefaultSettings, ...(value || {}) };
        document.body.classList.toggle("perf-mode", Boolean(guiSettings.performanceMode));
        applyUiScales(guiSettings);
    });

    endpointUrlRaw.subscribe((value) => {
        endpointUrl = value;
    });

    document.body.classList = [`${guiSettings.theme}-theme`];
    document.body.classList.toggle("perf-mode", Boolean(guiSettings.performanceMode));

    let isFullscreen = false;

    let firstRun;
    let availableUpdate = null;
    let updateDismissed = false;
    let updateDownloading = false;
    let updatePercent = 0;
    let updateStage = "downloading";
    let updateError = "";

    async function checkGitHubUpdate() {
        try {
            const res = await window.updater?.check();
            if (res?.ok && res.hasUpdate) {
                if (!availableUpdate || res.latestBuild > availableUpdate.latestBuild) {
                    updateDismissed = false;
                }
                availableUpdate = res;
            }
        } catch {}
    }

    setTimeout(checkGitHubUpdate, 3000);
    const updateCheckInterval = setInterval(checkGitHubUpdate, 30 * 60 * 1000);

    async function runBannerUpdate() {
        if (!availableUpdate?.downloadUrl || updateDownloading) return;
        updateDownloading = true;
        updateError = "";
        updatePercent = 0;
        updateStage = "downloading";
        const unsub = window.updater?.onProgress?.((p) => {
            updatePercent = p?.percent ?? 0;
            if (p?.stage) updateStage = p.stage;
        });
        try {
            const res = await window.updater?.downloadAndInstall(availableUpdate.downloadUrl);
            if (!res?.ok) {
                updateError = res?.error || "Ошибка загрузки";
                updateDownloading = false;
            }
        } catch (err) {
            updateError = err?.message || "Ошибка загрузки";
            updateDownloading = false;
        } finally {
            unsub?.();
        }
    }

    const firstRunRaw = localStorageWritable("first_run", true);
    firstRunRaw.subscribe((value) => (firstRun = value));

    discordRPC.setActivity({
        name: "AnixartMet",
        type: 3,
        statusDisplayType: 2,
        details: "AnixartMet",
        state: "Ожидание...",
        largeImageKey: "anidesk-transparent",
        largeImageText: "AnixartMet",
        instance: true,
    });

    window.waitForElm = (selector) => {
        return new Promise((resolve) => {
            if (document.querySelector(selector)) {
                return resolve(document.querySelector(selector));
            }

            const observer = new MutationObserver((mutations) => {
                if (document.querySelector(selector)) {
                    observer.disconnect();
                    resolve(document.querySelector(selector));
                }
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true,
            });
        });
    };

    /**
     * Глобальные переменные
     */
    window.baseSettings = settings.getAll().then((res) => (baseSettings = res));
    window.versions = prc
        .getVersions()
        .then((versions) => (window.versions = versions));
    const apiHost = apiHosts.includes(endpointUrl) ? endpointUrl : defaultApiHost;
    const bridge = window.anixartBridge;
    let requestId = 0;

    // Fast in-memory TTL cache + in-flight deduplication for read-only Anixart endpoints
    const API_CACHE_TTL_MS = 45000;
    const API_CACHE_MAX = 140;
    const apiCache = new Map(); // key -> { expiresAt, value }
    const apiInflight = new Map(); // key -> Promise

    const READ_ONLY_ENDPOINTS = new Set([
        "channel.blog",
        "collection.all", "collection.get", "collection.releases",
        "collectionFavorite.get",
        "discover.commentsWeek", "discover.discussing", "discover.interesting", "discover.recommendations", "discover.watching",
        "episode.episodes", "episode.sources", "episode.types",
        "favorite.all",
        "filter.get",
        "history.get",
        "notification.all", "notification.count",
        "profile.get",
        "profileFriends.get", "profileFriends.requestsLast",
        "profileList.get", "profileList.getByProfile",
        "profilePreference.my", "profilePreference.social", "profilePreference.changeLoginInfo",
        "profileReleaseVote.allReleaseVoted",
        "related.get",
        "release.get",
        "releaseComment.all", "releaseComment.replies",
        "search.releases", "search.collections", "search.profiles",
    ]);

    const INVALIDATION_MAP = {
        "auth.signIn": ["*"],
        "favorite.add": ["favorite.", "release.", "profile."],
        "favorite.delete": ["favorite.", "release.", "profile."],
        "profileList.add": ["profileList.", "release.", "profile.", "filter."],
        "episode.watch": ["episode.", "history.", "release.", "profile."],
        "history.add": ["history.", "release.", "profile."],
        "collectionFavorite.add": ["collectionFavorite.", "collection."],
        "collectionFavorite.delete": ["collectionFavorite.", "collection."],
        "notification.deleteAll": ["notification."],
        "profileFriends.send": ["profileFriends.", "profile."],
        "profileFriends.remove": ["profileFriends.", "profile."],
        "profileFriends.hide": ["profileFriends.", "profile."],
        "release.addVote": ["release.", "profileReleaseVote.", "profile."],
        "release.deleteVote": ["release.", "profileReleaseVote.", "profile."],
        "releaseComment.vote": ["releaseComment."],
    };

    function invalidateApiCache(actionKey) {
        const prefixes = INVALIDATION_MAP[actionKey] || (actionKey.startsWith("profilePreference.") ? ["profilePreference.", "profile."] : null);
        if (!prefixes) return;
        if (prefixes.includes("*")) {
            apiCache.clear();
            return;
        }
        for (const key of apiCache.keys()) {
            const endpointPart = key.split("|")[2] || "";
            if (prefixes.some((p) => endpointPart.startsWith(p))) {
                apiCache.delete(key);
            }
        }
    }

    async function rawBridgeCall(token, group, method, args) {
        if (!bridge.logRequests) return bridge.request(apiHost, token, group, method, args);

        const label = `[Anixart #${++requestId}] ${group}.${method}`;
        const startedAt = performance.now();
        console.info(`${label} → ${apiHost}`);
        try {
            const result = await bridge.request(apiHost, token, group, method, args);
            const elapsed = Math.round(performance.now() - startedAt);
            const code = Number.isInteger(result?.code) ? result.code : "unknown";
            if (code === 0) console.info(`${label} ← code ${code}, ${elapsed} ms`);
            else console.warn(`${label} ← code ${code}, ${elapsed} ms`);
            return result;
        } catch (error) {
            const elapsed = Math.round(performance.now() - startedAt);
            const status = error?.message?.match(/\bHTTP (\d{3})\b/)?.[1];
            console.warn(`${label} ← ${status ? `HTTP ${status}` : "request failed"}, ${elapsed} ms`);
            throw error;
        }
    }

    window.anixApi = createEndpoints(async (group, method, args) => {
        const token = window.anixSession?.token;
        const actionKey = `${group}.${method}`;

        if (!READ_ONLY_ENDPOINTS.has(actionKey)) {
            const res = await rawBridgeCall(token, group, method, args);
            invalidateApiCache(actionKey);
            return res;
        }

        const cacheKey = `${apiHost}|${token || ""}|${actionKey}|${JSON.stringify(args)}`;
        const now = Date.now();
        const cached = apiCache.get(cacheKey);
        if (cached && cached.expiresAt > now) {
            return typeof structuredClone === "function" ? structuredClone(cached.value) : cached.value;
        }
        if (cached) apiCache.delete(cacheKey);

        if (apiInflight.has(cacheKey)) {
            const shared = await apiInflight.get(cacheKey);
            return typeof structuredClone === "function" ? structuredClone(shared) : shared;
        }

        const reqPromise = rawBridgeCall(token, group, method, args)
            .then((result) => {
                if (result && result.code === 0) {
                    if (apiCache.size >= API_CACHE_MAX) {
                        apiCache.delete(apiCache.keys().next().value);
                    }
                    apiCache.set(cacheKey, {
                        expiresAt: Date.now() + API_CACHE_TTL_MS,
                        value: result,
                    });
                }
                return result;
            })
            .finally(() => {
                apiInflight.delete(cacheKey);
            });

        apiInflight.set(cacheKey, reqPromise);
        const finalRes = await reqPromise;
        return typeof structuredClone === "function" ? structuredClone(finalRes) : finalRes;
    });
    const userToken = localStorageWritable("user_token", null);
    userToken.subscribe((value) => {
        const session = typeof value === "string" ? JSON.parse(value) : value;
        window.anixSession = session?.token ? session : null;
    });
    window.setAnixSession = (session) => {
        apiCache.clear();
        return userToken.set(session ? JSON.stringify(session) : null);
    };
    window.profileSettings = null;
    window.profileSettingsReady = null;
    window.avaliableGPU = utils
        .checkGPUSupport()
        .then((res) => (avaliableGPU = res));

    if (anixSession) {
        const preferences = anixApi.profilePreference;
        window.profileSettingsReady = Promise.all([
            preferences.my(),
            preferences.social(),
            preferences.changeLoginInfo(),
        ]).then(([main, socials, login]) => {
            if ([main, socials, login].every((result) => result.code === 0)) {
                window.profileSettings = { main, socials, login };
            }
            return window.profileSettings;
        }).catch(() => null);
        refreshNotificationCount();
    }

    let views;

    let viewInfo = {
        viewportComponent: HomePage,
        args: {typeReleases: 0},
    };

    let viewInfoOld = {
        viewportComponent: null,
        args: null,
    };

    let scrollEvent = null;

    window.setViewportScrollEvent = (callback) => {
        scrollEvent = callback;
    };

    let wtMediaAbort = null;
    initWatchTogether();
    initCustomBackground();
    initMobilePositionsSync();
    $: customBg = $backgroundStore;
    $: bgOverlayColor = customBg.brightness < 0
        ? `rgba(0, 0, 0, ${Math.min(0.92, Math.abs(customBg.brightness) / 100)})`
        : `rgba(255, 255, 255, ${Math.min(0.9, customBg.brightness / 100)})`;

    // Detect effective background brightness (image luminance + user darken/lighten slider)
    let detectedLuminance = 0.25;
    let lastLuminanceUrl = "";
    let bgVideoEl = null;
    let isDocHidden = typeof document !== "undefined" ? document.hidden : false;
    function handleVisibilityChange() {
        isDocHidden = document.hidden;
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let globalPlayerSettings = null;
    const unsubGlobalPlayerSettings = playerSettingsStore.subscribe((value) => {
        globalPlayerSettings = value;
    });

    $: if (customBg.url && !customBg.isVideo && customBg.url !== lastLuminanceUrl) {
        lastLuminanceUrl = customBg.url;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            try {
                const c = document.createElement("canvas");
                c.width = 16;
                c.height = 16;
                const ctx = c.getContext("2d");
                ctx.drawImage(img, 0, 0, 16, 16);
                const data = ctx.getImageData(0, 0, 16, 16).data;
                let sum = 0;
                for (let i = 0; i < data.length; i += 4) {
                    sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
                }
                detectedLuminance = sum / (data.length / 4);
            } catch {
                detectedLuminance = 0.35;
            }
        };
        img.src = customBg.url;
    } else if (customBg.url && customBg.isVideo && customBg.url !== lastLuminanceUrl) {
        lastLuminanceUrl = customBg.url;
        detectedLuminance = 0.25;
    } else if (!customBg.url) {
        lastLuminanceUrl = "";
    }

    $: effectiveLuminance = (() => {
        if (!customBg.url) return null;
        const overlayAlpha = Math.min(0.92, Math.abs(customBg.brightness) / 100);
        const overlayLum = customBg.brightness < 0 ? 0 : 1;
        return detectedLuminance * (1 - overlayAlpha) + overlayLum * overlayAlpha;
    })();
    $: isBgDark = effectiveLuminance !== null && effectiveLuminance < 0.55;
    $: isBgLight = effectiveLuminance !== null && effectiveLuminance >= 0.55;

    $: if (bgVideoEl) {
        if (customBg.bgPaused || isDocHidden || isPlayerActive) {
            bgVideoEl.pause();
        } else {
            bgVideoEl.play().catch(() => {});
        }
    }

    function handleGlobalHotkeys(e) {
        if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
        const hotkeys = normalizeHotkeys(globalPlayerSettings?.hotkeys);
        if (matchesKeyboardEvent(e, hotkeys.hotkeySearch)) {
            e.preventDefault();
            window.updateViewportComponent?.(5, { query: "", focusInput: true });
        }
    }
    window.addEventListener("keydown", handleGlobalHotkeys);
    const unsubscribeWtMedia = onWatchTogetherMedia(async (payload) => {
        const wtState = getWatchTogetherState();
        if (!wtState.active || !payload?.media) return;
        // Ignore our own broadcasts.
        if (payload.actorId === wtState.selfId) return;
        // If Player is currently active, Player.svelte handles switching seamlessly.
        if (views && viewInfo.viewportComponent === views[11]) return;

        wtMediaAbort?.abort();
        const controller = new AbortController();
        wtMediaAbort = controller;
        setWatchTogetherMediaStatus({ resolving: true, error: null });
        try {
            const resolved = await resolveRoomMedia(payload.media, controller.signal);
            if (controller.signal.aborted) return;
            setWatchTogetherMediaStatus({ resolving: false, error: null });
            window.updateViewportComponent(11, {
                src: resolved.playback.src,
                currentQuality: resolved.playback.quality,
                avaliableQuality: resolved.playback.qualities,
                release: resolved.release,
                episodes: resolved.episodes,
                currentEpisode: resolved.episode,
                episodeSource: resolved.source,
                wtRemote: true,
                wtPlayback: payload.playback ?? wtState.playback,
            });
        } catch (err) {
            if (controller.signal.aborted) return;
            setWatchTogetherMediaStatus({
                resolving: false,
                error: err?.message || "Не удалось открыть серию",
            });
        }
    });

    const unsubscribeFullscreen = elecWindow.onFullscreenChange((state) => {
        isFullscreen = state;
    });
    elecWindow.isFullscreen().then((state) => {
        isFullscreen = state;
    }).catch(() => {});
    const notifInterval = setInterval(refreshNotificationCount, 1800000);
    onDestroy(() => {
        clearInterval(notifInterval);
        unsubscribeFullscreen?.();
        unsubscribeWtMedia?.();
        unsubGlobalPlayerSettings?.();
        wtMediaAbort?.abort();
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        window.removeEventListener("keydown", handleGlobalHotkeys);
    });

    function refreshNotificationCount() {
        if (!anixSession) return;
        anixApi.notification
            .count()
            .then((x) => {
                if (x.code === 0) notificationCount.set(x.count);
            })
            .catch(console.error);
    }
    const isMobileRuntime = Boolean(window.__ANIXARTMET_MOBILE__);
    $: isPlayerActive = Boolean(views && viewInfo.viewportComponent === views[11]);
</script>

<main
    class:custom-bg-dark={isBgDark}
    class:custom-bg-light={isBgLight}
    class:mobile-player-mode={isMobileRuntime && isPlayerActive}
    style="--panel-opacity: {customBg.url ? customBg.panelOpacity / 100 : 1}"
>
    {#if isMobileRuntime}
        <MobileShell
            {views}
            viewportComponent={viewInfo.viewportComponent}
            {isPlayerActive}
        />
    {:else if !isFullscreen}
        <TitleBar />
    {/if}
    <div
        class="main-content"
        class:fullscreen={isFullscreen}
        class:has-custom-bg={Boolean(customBg.url)}
    >
        {#if customBg.url && !isPlayerActive}
            {#if customBg.isVideo}
                <video
                    bind:this={bgVideoEl}
                    class="custom-bg-video"
                    src={customBg.url}
                    autoplay={!customBg.bgPaused && !isDocHidden}
                    loop
                    muted
                    playsinline
                    style="object-fit: {customBg.fit}; filter: {!guiSettings.performanceMode && customBg.blur > 0 ? `blur(${customBg.blur}px)` : 'none'};"
                ></video>
            {:else}
                <div
                    class="custom-bg-image"
                    style="background-image: url('{customBg.url}'); background-size: {customBg.fit}; filter: {!guiSettings.performanceMode && customBg.blur > 0 ? `blur(${customBg.blur}px)` : 'none'};"
                ></div>
            {/if}
            <div
                class="custom-bg-overlay"
                style="background: {bgOverlayColor};"
            ></div>
        {/if}
        <LeftMenu
            bind:viewportComponent={viewInfo.viewportComponent}
            bind:views
            bind:argsComponent={viewInfo.args}
            bind:viewInfoOld
        />
        {#key viewInfo}
            <MetaInfo />
            <div
                id="viewport"
                class="unselectable"
                tabindex="-1"
                on:scroll={scrollEvent}
            >
                <svelte:component
                    this={viewInfo.viewportComponent}
                    args={viewInfo.args}
                ></svelte:component>
                {#if firstRun}
                    <BaseModal
                        modalComponent={FirstRunModal}
                        canCloseOnBackground={false}
                        showed={firstRun}
                        modalSize={{ width: "700px", height: "500px" }}
                        on:closeModal={() => (firstRun = false)}
                    />
                {/if}
            </div>
        {/key}
    </div>
    {#if availableUpdate && !updateDismissed && !isFullscreen}
        <div class="update-toast flex-row" role="status">
            <span class="update-toast-dot" aria-hidden="true"></span>
            {#if updateDownloading}
                <div class="update-toast-progress-wrap flex-column">
                    <span class="update-toast-title">
                        {updateStage === "installing" ? "Устанавливаю и перезапускаю..." : `Обновление: ${updatePercent}%`}
                    </span>
                    <div class="update-toast-bar">
                        <div class="update-toast-fill" style="width: {updatePercent}%"></div>
                    </div>
                </div>
            {:else}
                <span class="update-toast-title">
                    {updateError ? updateError : `Доступно обновление ${availableUpdate.latestTag || availableUpdate.latestName}`}
                </span>
                <button type="button" class="update-toast-btn primary" on:click={runBannerUpdate}>
                    Обновить
                </button>
                <button
                    type="button"
                    class="update-toast-close"
                    title="Скрыть"
                    aria-label="Скрыть"
                    on:click={() => (updateDismissed = true)}
                >
                    ×
                </button>
            {/if}
        </div>
    {/if}
</main>

<style>
    .update-toast {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 9500;
        align-items: center;
        gap: 10px;
        padding: 8px 10px 8px 14px;
        border-radius: 999px;
        background: rgba(20, 20, 26, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        color: #f4f2ee;
        animation: updatePillIn 0.25s cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes updatePillIn {
        from {
            opacity: 0;
            transform: translateY(10px) scale(0.96);
        }
        to {
            opacity: 1;
            transform: translateY(0) scale(1);
        }
    }

    .update-toast-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #4ee68c;
        box-shadow: 0 0 8px rgba(78, 230, 140, 0.8);
        flex-shrink: 0;
    }

    .update-toast-title {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
    }

    .update-toast-progress-wrap {
        gap: 4px;
        min-width: 170px;
        padding-right: 6px;
    }

    .update-toast-btn {
        padding: 5px 13px;
        border-radius: 999px;
        border: none;
        background: rgba(255, 255, 255, 0.1);
        color: #f4f2ee;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: background 0.15s ease, transform 0.12s ease;
    }

    .update-toast-btn.primary {
        background: var(--accent-deep);
        color: #fff;
    }

    .update-toast-btn.primary:hover {
        background: var(--accent-hover);
        transform: scale(1.03);
    }

    .update-toast-close {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: none;
        background: transparent;
        color: rgba(244, 242, 238, 0.65);
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .update-toast-close:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
    }

    .update-toast-bar {
        width: 100%;
        height: 5px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.14);
        overflow: hidden;
    }

    .update-toast-fill {
        height: 100%;
        background: #4ee68c;
        transition: width 0.15s ease;
    }

    .main-content {
        display: flex;
        flex-direction: row;
        height: calc(100vh - 22px);
        width: 100vw;
        margin-top: 22px;
        position: relative;
        background-color: var(--background-color);
        overflow: clip;
    }

    .has-custom-bg {
        background-color: #0b0b0b;
    }

    .custom-bg-image {
        position: absolute;
        inset: -24px;
        background-position: center;
        background-repeat: no-repeat;
        z-index: 0;
        pointer-events: none;
        transform: translateZ(0);
        will-change: transform;
        contain: strict;
    }

    .custom-bg-video {
        position: absolute;
        inset: -24px;
        width: calc(100% + 48px);
        height: calc(100% + 48px);
        z-index: 0;
        pointer-events: none;
        transform: translateZ(0);
        contain: strict;
    }

    .custom-bg-overlay {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        contain: strict;
    }

    .has-custom-bg :global(.left-menu) {
        background-color: transparent !important;
        position: relative;
    }

    /* Put translucent bg on ::before so .left-menu does NOT trap position:fixed modals (WatchTogether / Notifications) */
    .has-custom-bg :global(.left-menu::before) {
        content: "";
        position: absolute;
        inset: 0;
        background-color: color-mix(in srgb, var(--alt-background-color) calc(var(--panel-opacity, 1) * 100%), transparent);
        z-index: -1;
        pointer-events: none;
    }

    .has-custom-bg :global(.settings-left-menu) {
        background-color: color-mix(in srgb, var(--alt-background-color) calc(var(--panel-opacity, 1) * 100%), transparent) !important;
        border-right: 1px solid rgba(255, 255, 255, 0.08);
    }

    .has-custom-bg :global(.releases-type),
    .has-custom-bg :global(.search-top) {
        background-color: color-mix(in srgb, var(--background-color) calc(max(var(--panel-opacity, 1), 0.78) * 100%), transparent) !important;
    }

    /* Adaptive dark UI surfaces when custom background is dark */
    main.custom-bg-dark {
        --background-color: #101013;
        --alt-background-color: #16161b;
        --alt-gray-background-color: #2b2a32;
        --select-button-color: #23222a;
        --select-button-left-color: rgba(10, 10, 14, 0.78);
        --click-on-button-player-color: #0d0d11;
        --settings-dropdown-selected-color: #2d2b34;
        --main-text-color: #ece9e4;
        --secondary-text-color: #b9b3aa;
        --third-text-color: #9b948b;
        color: var(--main-text-color);
    }

    main.custom-bg-dark :global(.anime-card),
    main.custom-bg-dark :global(.anime-row),
    main.custom-bg-dark :global(.release-card),
    main.custom-bg-dark :global(.collection-row),
    main.custom-bg-dark :global(.friend),
    main.custom-bg-dark :global(.friend-skeleton),
    main.custom-bg-dark :global(.bg-settings-card),
    main.custom-bg-dark :global(.mobile-sync-card),
    main.custom-bg-dark :global(.search-box),
    main.custom-bg-dark :global(.search-rnd-btn),
    main.custom-bg-dark :global(.random-home-btn),
    main.custom-bg-dark :global(.s-pill:not(.s-pill-active)),
    main.custom-bg-dark :global(.load-more-btn) {
        background-color: color-mix(in srgb, #121218 calc(var(--panel-opacity, 0.72) * 100%), transparent) !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
        color: var(--main-text-color) !important;
    }

    main.custom-bg-dark :global(.friends-count) {
        background-color: rgba(0, 0, 0, 0.36) !important;
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: var(--secondary-text-color) !important;
    }

    main.custom-bg-dark :global(.settings-category.selected-category) {
        background-color: rgba(var(--accent-rgb), 0.16) !important;
        box-shadow: inset 0 0 0 1px rgba(var(--accent-rgb), 0.3);
        color: #ffffff !important;
    }

    main.custom-bg-dark :global(.settings-category:not(.selected-category):hover) {
        background-color: rgba(255, 255, 255, 0.08) !important;
    }

    main.custom-bg-dark :global(.s-sub:not(.s-sub-active)) {
        color: var(--secondary-text-color);
    }

    /* Adaptive light UI surfaces when custom background is bright */
    main.custom-bg-light {
        --background-color: #f6f6f8;
        --alt-background-color: #ececf0;
        --alt-gray-background-color: #d4d4dc;
        --select-button-color: #dcdce4;
        --select-button-left-color: rgba(255, 255, 255, 0.72);
        --settings-dropdown-selected-color: #d0d0da;
        --main-text-color: #18181c;
        --secondary-text-color: #3f3f48;
        --third-text-color: #5c5c68;
        color: var(--main-text-color);
    }

    main.custom-bg-light :global(.friend),
    main.custom-bg-light :global(.friend-skeleton),
    main.custom-bg-light :global(.search-box),
    main.custom-bg-light :global(.search-rnd-btn),
    main.custom-bg-light :global(.random-home-btn),
    main.custom-bg-light :global(.s-pill:not(.s-pill-active)),
    main.custom-bg-light :global(.load-more-btn) {
        background-color: color-mix(in srgb, #f4f4f7 calc(var(--panel-opacity, 0.78) * 100%), transparent) !important;
        border: 1px solid rgba(0, 0, 0, 0.12) !important;
        color: var(--main-text-color) !important;
    }

    main.custom-bg-light :global(.friends-count) {
        background-color: rgba(255, 255, 255, 0.55) !important;
        border: 1px solid rgba(0, 0, 0, 0.08);
        color: var(--secondary-text-color) !important;
    }

    main.custom-bg-light :global(.settings-left-menu) {
        border-right: 1px solid rgba(0, 0, 0, 0.08);
    }

    .fullscreen {
        margin-top: 0px;
        height: 100vh;
    }

    #viewport {
        flex: 1 1 0;
        min-width: 0;
        overflow-y: auto;
        overflow-x: clip;
        z-index: 0;
        position: relative;
    }

    :global(::-webkit-scrollbar) {
        width: 8px;
        height: 8px;
    }

    /* Track */
    :global(::-webkit-scrollbar-track) {
        background-color: transparent;
    }

    /* Handle */
    :global(::-webkit-scrollbar-thumb) {
        background: rgba(255, 255, 255, 0.16);
        border-radius: 999px;
        border: 2px solid transparent;
        background-clip: content-box;
    }

    :global(::-webkit-scrollbar-thumb:hover) {
        background: rgba(var(--accent-rgb), 0.55);
        background-clip: content-box;
    }

    :global(::-webkit-scrollbar-thumb:window-inactive) {
        background: rgba(255, 255, 255, 0.08);
        background-clip: content-box;
    }
</style>
