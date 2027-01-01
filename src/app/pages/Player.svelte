<!--Anidesk player-->

<script>
    export let args;
    import { localStorageWritable } from "@babichjacob/svelte-localstorage";
    import PlayerGui from "../components/player/PlayerGUI.svelte";
    import WatchTogetherChat from "../components/watch-together/WatchTogetherChat.svelte";
    import { getAnimeSticker } from "../animeStickers.js";
    import {
        watchTogetherStore,
        getWatchTogetherState,
        getExpectedTime,
        onWatchTogetherControl,
        onWatchTogetherMedia,
        onWatchTogetherSync,
        onWatchTogetherReaction,
        sendWatchTogetherControl,
        sendWatchTogetherMedia,
        sendWatchTogetherHeartbeat,
        sendWatchTogetherBuffering,
        sendWatchTogetherReaction,
        requestWatchTogetherSync,
        setWatchTogetherChatOpen,
        setWatchTogetherMediaStatus,
    } from "../components/stores/watchTogetherStore.js";
    import { resolveRoomMedia } from "../watchTogetherMedia.js";
    import { onMount, onDestroy, tick } from "svelte";
    import { getEpisodePlayback, getStreamFormat, prefetchEpisodePlayback } from "../episodePlayback.js";
    import {
        isSavePositionEnabled,
        savePlaybackPosition,
        clearPlaybackPosition,
        getPlaybackPosition,
    } from "../playbackPositions.js";
    import { renderAnime4K } from "../components/player/anime4kRenderer.js";
    import { playerSettingsStore } from "../components/stores/pageHistory.js";
    import { normalizeHotkeys, matchesKeyboardEvent } from "../hotkeys.js";
    import utils from "../utils";

    let anime4kModulePromise = null;
    function loadAnime4kModule() {
        if (!anime4kModulePromise) {
            anime4kModulePromise = import("../components/player/anime4kModes.js");
        }
        return anime4kModulePromise;
    }

    let hlsScriptPromise = null;
    function ensureHlsLoaded() {
        if (typeof window !== "undefined" && window.Hls) return Promise.resolve(window.Hls);
        if (!hlsScriptPromise) {
            hlsScriptPromise = new Promise((resolve, reject) => {
                const s = document.createElement("script");
                s.src = "./assets/js/hls.js";
                s.async = true;
                s.onload = () => resolve(window.Hls);
                s.onerror = () => {
                    hlsScriptPromise = null;
                    reject(new Error("Не удалось загрузить HLS-плеер"));
                };
                document.head.appendChild(s);
            });
        }
        return hlsScriptPromise;
    }

    const PLAYER_LAST_VOLUME_KEY = "PlayerLastVolume";
    const PLAYER_SAVE_VOLUME_ENABLED_KEY = "PlayerSaveUserVolumeEnabled";

    let currentTime,
        durationTime,
        durationSeconds = 0,
        upscaleSettings,
        playerSettings,
        playingSettings,
        volPercent,
        persistedVolume = null,
        persistedSaveVolumeEnabled = null;

    let video,
        canvas,
        ambilightCanvas,
        timePos,
        volControl,
        timeout,
        mainDiv,
        hls,
        currentEpisode,
        startTimestamp;

    let ambilightTimer = null;
    let ambilightSeeded = false;
    let prefetchNextTimer = null;
    let audioCtx = null;
    let audioSource = null;
    let audioGain = null;
    let audioCompressor = null;
    let audioChainActive = false;

    let nextCountdown = null;
    let countdownDismissed = false;
    let switchToast = "";
    let switchToastTimer = null;
    let pendingPreserveTime = null;
    let pendingPreserveAutoPlay = true;
    let pendingSwitchLabel = "";

    let visualSettings = { ...utils.playerVisualDefaultSettings };
    const visualSettingsRaw = localStorageWritable(
        "playerVisualSettings",
        utils.playerVisualDefaultSettings,
    );
    const unsubscribeVisualSettings = visualSettingsRaw.subscribe((value) => {
        visualSettings = { ...utils.playerVisualDefaultSettings, ...(value || {}) };
        applyAudioBoostState();
    });

    $: videoFilterStyle =
        visualSettings.brightness !== 100 ||
        visualSettings.contrast !== 100 ||
        visualSettings.saturation !== 100
            ? `filter: brightness(${visualSettings.brightness}%) contrast(${visualSettings.contrast}%) saturate(${visualSettings.saturation}%);`
            : "";

    function showSwitchToast(text) {
        switchToast = text;
        clearTimeout(switchToastTimer);
        switchToastTimer = setTimeout(() => (switchToast = ""), 3200);
    }

    function updateVisualSettings(patch) {
        const next = { ...visualSettings, ...patch };
        visualSettings = next;
        visualSettingsRaw.set(next);
        applyAudioBoostState();
    }

    function resetVisualSettings() {
        const next = { ...utils.playerVisualDefaultSettings };
        visualSettings = next;
        visualSettingsRaw.set(next);
        applyAudioBoostState();
    }

    function applyAudioBoostState() {
        if (!video) return;
        const boostPct = Math.max(100, Math.min(200, Number(visualSettings?.volumeBoost ?? 100)));
        const wantNormalize = Boolean(visualSettings?.normalizeAudio);
        const needWebAudio = boostPct > 100 || wantNormalize;

        if (!needWebAudio && !audioChainActive) return;

        if (!audioChainActive && needWebAudio) {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                audioCtx = new AudioCtx();
                audioSource = audioCtx.createMediaElementSource(video);
                audioCompressor = audioCtx.createDynamicsCompressor();
                audioCompressor.threshold.value = -24;
                audioCompressor.knee.value = 28;
                audioCompressor.ratio.value = 8;
                audioCompressor.attack.value = 0.003;
                audioCompressor.release.value = 0.25;
                audioGain = audioCtx.createGain();
                audioSource.connect(audioGain);
                audioGain.connect(audioCtx.destination);
                audioChainActive = true;
            } catch (err) {
                console.warn("[AudioBoost] init failed:", err?.message || err);
                return;
            }
        }

        if (audioChainActive && audioGain && audioCompressor && audioSource && audioCtx) {
            try {
                audioSource.disconnect();
                audioCompressor.disconnect();
                if (wantNormalize) {
                    audioSource.connect(audioCompressor);
                    audioCompressor.connect(audioGain);
                } else {
                    audioSource.connect(audioGain);
                }
                audioGain.gain.value = boostPct / 100;
                if (audioCtx.state === "suspended" && !video.paused) {
                    audioCtx.resume().catch(() => {});
                }
            } catch {}
        }
    }

    function updateAmbilightFrame() {
        if (
            !ambilightCanvas ||
            !video ||
            isPaused ||
            isPip ||
            document.body.classList.contains("perf-mode") ||
            !(playerSettings?.ambilight ?? true) ||
            video.readyState < 2
        ) {
            return;
        }
        const ctx = ambilightCanvas.getContext("2d", { alpha: false });
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "medium";
        try {
            if (!ambilightSeeded) {
                ctx.globalAlpha = 1;
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, ambilightCanvas.width, ambilightCanvas.height);
                ctx.globalAlpha = 0.55;
                ctx.drawImage(video, 0, 0, ambilightCanvas.width, ambilightCanvas.height);
                ambilightSeeded = true;
            } else {
                // Soft temporal cross-fade at 8fps (smooth + minimal laptop GPU load)
                ctx.globalAlpha = 0.24;
                ctx.drawImage(video, 0, 0, ambilightCanvas.width, ambilightCanvas.height);
            }
            ctx.globalAlpha = 1;
        } catch {}
    }

    function changeAmbilight(enabled, intensity) {
        persistPlayerSettings({
            ...playerSettings,
            ambilight: Boolean(enabled),
            ambilightIntensity: Math.max(10, Math.min(100, Number(intensity ?? 45))),
        });
        if (enabled) {
            tick().then(updateAmbilightFrame);
        }
    }

    function getNextEpisode() {
        if (!currentEpisode || !Array.isArray(args?.episodes)) return null;
        const idx = args.episodes.findIndex((ep) => ep.position === currentEpisode.position);
        return idx >= 0 ? (args.episodes[idx + 1] ?? null) : null;
    }

    function playNextEpisodeNow() {
        const nextEp = nextCountdown?.episode || getNextEpisode();
        nextCountdown = null;
        countdownDismissed = false;
        ambilightSeeded = false;
        if (nextEp) playVideo(nextEp);
    }

    function cancelNextCountdown() {
        countdownDismissed = true;
        nextCountdown = null;
    }

    let progressPercent = 0, loadedPercent = 0;

    let isHidden, isPaused, isTimePosClick, isFullscreen;
    let isScrubbing = false;
    let pressedKeys = new Set();

    const unsubscribePlayerSettings = playerSettingsStore.subscribe((value) => {
        playerSettings = value;
    });

    const playingSettingsRaw = localStorageWritable(
        "playingSettings",
        utils.playingDefaultSettings,
    );

    const unsubscribePlayingSettings = playingSettingsRaw.subscribe((value) => {
        playingSettings = value;
    });

    let upscaleSession;
    const upscaleSettingsRaw = localStorageWritable(
        "upscaleSettings",
        utils.upscaleDefaultSettings,
    );

    const unsubscribeUpscaleSettings = upscaleSettingsRaw.subscribe((value) => {
        upscaleSettings = value;
        upscaleSession?.updateAdjustments?.({
            sharpness: Number(value?.sharpness ?? 50) / 100,
            vibrance: Number(value?.vibrance ?? 10) / 100,
            deband: Number(value?.deband ?? 35) / 100,
            dehalo: Number(value?.dehalo ?? 65) / 100,
            lineDarken: Number(value?.lineDarken ?? 30) / 100,
            clarity: Number(value?.clarity ?? 25) / 100,
            chromaDenoise: Number(value?.chromaDenoise ?? 35) / 100,
            compareSplit,
        });
    });

    let upscaleEnabled = upscaleSettings.enabled;
    let upscaleVisible = false;
    let compareSplit = 0; // 0 = off, 0.1..0.9 = vertical Before/After divider
    let upscaleStats = null; // { native, target, frameMs }
    let isPip = false;
    let mediaSession;
    let mediaStartupTimeout;
    let episodeLookup;
    const windowListeners = new AbortController();
    let resolvingEpisode = false;
    let pendingEpisode;
    let streamFormat;
    let autoplayBlocked = false;
    let destroyed = false;

    // Marked OP/ED skip state
    let skipTimes = null;
    let activeSkipPrompt = null;
    let skipToast = "";
    let skipToastTimer = null;
    let opSkipped = false;
    let edSkipped = false;
    let skipLookupId = 0;

    function showSkipToast(text) {
        skipToast = text;
        clearTimeout(skipToastTimer);
        skipToastTimer = setTimeout(() => (skipToast = ""), 2200);
    }

    function skipSegment(type) {
        const seg = skipTimes?.[type];
        if (!seg || !video) return;
        const target = Math.min(video.duration || seg.end, seg.end);
        video.currentTime = target;
        if (type === "op") opSkipped = true;
        if (type === "ed") edSkipped = true;
        activeSkipPrompt = null;
        if (video.duration > 0) progressPercent = (target / video.duration) * 100;
        currentTime = utils.returnFormatedTime(target);
        notifyUserSeek(target, "skip");
        showSkipToast(type === "op" ? "Опенинг пропущен" : "Эндинг пропущен");
    }

    function seekByStep(deltaSec) {
        if (!video) return;
        const next = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + deltaSec));
        video.currentTime = next;
        if (video.duration > 0) progressPercent = (next / video.duration) * 100;
        currentTime = utils.returnFormatedTime(next);
        notifyUserSeek(next, "seek");
    }

    async function loadSkipTimesForEpisode(release, episode, source) {
        const reqId = ++skipLookupId;
        skipTimes = null;
        activeSkipPrompt = null;
        opSkipped = false;
        edSkipped = false;
        if (!release || !episode) return;
        if (episode.opening || episode.ending) {
            const toSeg = (seg) =>
                seg && typeof seg.start === "number" && typeof seg.stop === "number" && seg.stop > seg.start + 3
                    ? { start: seg.start, end: seg.stop }
                    : null;
            const op = toSeg(episode.opening);
            const ed = toSeg(episode.ending);
            skipTimes = op || ed ? { op, ed } : null;
            return;
        }
        try {
            const res = await window.playerTools?.getSkipTimes?.({
                releaseId: release.id,
                titleRu: release.title_ru || "",
                titleOriginal: release.title_original || "",
                year: release.year ?? null,
                sourceName: source?.name || "",
                episodeUrl: episode.url || "",
                episodePosition: episode.position,
            });
            if (reqId !== skipLookupId || destroyed) return;
            skipTimes = res || null;
        } catch {
            if (reqId === skipLookupId) skipTimes = null;
        }
    }

    async function changeUpscale(enabled) {
        upscaleEnabled = enabled;
        if (!enabled) {
            stopUpscale();
            return;
        }
        await tick();
        renderUpscale();
    }

    function updatePlayingSettings(patch) {
        playingSettings = {
            ...playingSettings,
            ...patch,
        };
        playingSettingsRaw.set(playingSettings);
    }

    function persistPlayerSettings(nextSettings) {
        playerSettings = nextSettings;
        playerSettingsStore.set(nextSettings);
        localStorage.setItem("playerSettings", JSON.stringify(nextSettings));
    }

    function rememberPlaybackSelection(source) {
        if (!playingSettings?.rememberSelection || !source) return;

        updatePlayingSettings({
            lastDubberId: source.type?.id ?? null,
            lastDubberName: source.type?.name ?? null,
            lastSourceId: source.id ?? null,
            lastSourceName: source.name ?? null,
        });
    }

    //aspect-16-9
    //aspect-4-3
    //aspect-fit
    let aspectRatio = `aspect-${playerSettings.defaultAspectRatio}`;
    let playbackRate = 1.0;

    let wtSuppressUntil = 0;
    let wtSuppressMediaBroadcast = Boolean(args.wtRemote);
    let wtInitialSyncPlayback = args.wtRemote ? (args.wtPlayback ?? null) : null;
    let wtMediaController = null;
    let wtDriftTimer = null;
    let wtHeartbeatTimer = null;
    let wtBufferingTimer = null;
    let wtIsBufferingSent = false;
    let wtSoftNudgeActive = false;

    let lastSavedPosAt = 0;
    let resumeToast = null; // { time: number, label: string }
    let resumeToastTimer = null;
    let resumedEpisodeKey = null;
    let syncedAnixartKey = null;

    let screenshotToast = null; // { text: string, path: string }
    let screenshotToastTimer = null;
    let floatingReactions = []; // [{ id, emoji, senderName, senderAvatar, x }]

    function spawnFloatingReaction(payload) {
        if (!payload?.emoji) return;
        const id = payload.id || `${Date.now()}-${Math.random()}`;
        const x = 12 + Math.floor(Math.random() * 72);
        const isSticker = Boolean(getAnimeSticker(payload.emoji));
        floatingReactions = [
            ...floatingReactions.slice(-14),
            {
                id,
                emoji: payload.emoji,
                senderName: payload.senderName || "",
                senderAvatar: payload.senderAvatar || "",
                x,
                isSticker,
            },
        ];
        setTimeout(() => {
            floatingReactions = floatingReactions.filter((r) => r.id !== id);
        }, isSticker ? 3600 : 2900);
    }

    let screenshotBusy = false;

    async function takeScreenshot() {
        if (!video || !window.playerTools || screenshotBusy) return;
        screenshotBusy = true;
        try {
            const safeTitle = (args.release?.title_ru || "anixartmet")
                .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
                .replace(/[. ]+$/, "")
                .slice(0, 50) || "anixartmet";
            const timeTag = utils.returnFormatedTime(video.currentTime || 0).replace(/:/g, "-");
            const epTag = currentEpisode?.position ?? 0;
            const filename = `${safeTitle}_ep${epTag}_${timeTag}.png`;

            let res = null;

            // 1. Try direct native-resolution video capture when Anime4K WebGPU canvas is not active
            if (!upscaleVisible && video.videoWidth > 0 && video.videoHeight > 0 && window.playerTools.saveScreenshot) {
                try {
                    const off = document.createElement("canvas");
                    off.width = video.videoWidth;
                    off.height = video.videoHeight;
                    const ctx = off.getContext("2d");
                    ctx.drawImage(video, 0, 0, off.width, off.height);
                    const dataUrl = off.toDataURL("image/png");
                    if (dataUrl && dataUrl.length > 500) {
                        res = await window.playerTools.saveScreenshot({ dataUrl, filename });
                    }
                } catch (canvasErr) {
                    console.warn("[Screenshot] Canvas capture failed, falling back to capturePage:", canvasErr?.message || canvasErr);
                }
            }

            // 2. Reliable compositor fallback (works with Anime4K WebGPU & CORS-restricted video hosts)
            if (!res && window.playerTools.captureFrame) {
                const targetEl = upscaleVisible && canvas?.width ? canvas : video;
                const r = targetEl.getBoundingClientRect();
                const rect = r.width > 10 && r.height > 10
                    ? { x: r.left, y: r.top, width: r.width, height: r.height }
                    : undefined;
                const prevHidden = isHidden;
                isHidden = true;
                screenshotToast = null;
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 45))));
                try {
                    res = await window.playerTools.captureFrame({ rect, filename });
                } finally {
                    isHidden = prevHidden;
                }
            }

            if (!res?.ok) {
                throw new Error("Не удалось захватить кадр");
            }
            screenshotToast = { text: "Скриншот скопирован и сохранён", path: res.path || "" };
        } catch (err) {
            console.error("[Screenshot] Failed:", err);
            screenshotToast = {
                text: `Не удалось сделать скриншот${err?.message ? `: ${err.message}` : ""}`,
                path: "",
            };
        } finally {
            screenshotBusy = false;
        }
        clearTimeout(screenshotToastTimer);
        screenshotToastTimer = setTimeout(() => {
            screenshotToast = null;
        }, 4500);
    }

    function getCurrentSourceId() {
        const source = getEpisodeSource(currentEpisode, args.episodes) ?? args.episodeSource;
        return source?.id ?? currentEpisode?.source_id ?? null;
    }

    function persistCurrentPosition(force = false) {
        if (!isSavePositionEnabled(playerSettings)) return;
        if (!video || !currentEpisode || !args.release || pendingEpisode) return;
        if (!force && Date.now() - lastSavedPosAt < 5000) return;
        const t = video.currentTime;
        const d = video.duration;
        if (!Number.isFinite(t)) return;
        lastSavedPosAt = Date.now();
        const source = getEpisodeSource(currentEpisode, args.episodes) ?? args.episodeSource;
        savePlaybackPosition({
            releaseId: args.release.id,
            releaseTitle: args.release.title_ru ?? "",
            sourceId: source?.id ?? currentEpisode.source_id ?? null,
            sourceName: source?.name ?? "",
            dubberId: source?.type?.id ?? null,
            dubberName: source?.type?.name ?? "",
            episodePosition: currentEpisode.position,
            episodeName: currentEpisode.name ?? "",
            currentTime: t,
            duration: d,
        });
    }

    function syncEpisodeToAnixart(release, sourceId, episodePosition) {
        if (!anixSession || playingSettings.disableHistory || sourceId == null || !release?.id || release.isLibriaDirect) return;
        const key = `${release.id}:${sourceId}:${episodePosition}`;
        if (syncedAnixartKey === key) return;
        syncedAnixartKey = key;
        Promise.all([
            anixApi.episode.watch(release.id, sourceId, episodePosition),
            anixApi.history.add(release.id, sourceId, episodePosition),
        ]).catch((err) => {
            syncedAnixartKey = null;
            console.error(err);
        });
    }

    function showResumeToast(seconds) {
        resumeToast = {
            time: seconds,
            label: utils.returnFormatedTime(seconds),
        };
        clearTimeout(resumeToastTimer);
        resumeToastTimer = setTimeout(() => {
            resumeToast = null;
        }, 7000);
    }

    function restartEpisodeFromBeginning() {
        if (!video || !currentEpisode) return;
        resumeToast = null;
        clearTimeout(resumeToastTimer);
        clearPlaybackPosition(args.release.id, getCurrentSourceId(), currentEpisode.position);
        video.currentTime = 0;
        currentTime = "00:00";
        progressPercent = 0;
        if (getWatchTogetherState().active) {
            notifyUserSeek(0, "seek", video.paused);
        }
    }

    function handleBeforeUnload() {
        persistCurrentPosition(true);
    }

    function clearSoftNudge() {
        if (wtSoftNudgeActive && video) {
            wtSoftNudgeActive = false;
            video.playbackRate = playbackRate;
        }
    }

    function setWtBuffering(flag) {
        clearTimeout(wtBufferingTimer);
        if (flag) {
            wtBufferingTimer = setTimeout(() => {
                const wtState = getWatchTogetherState();
                if (!wtState.active || wtIsBufferingSent || isPaused || destroyed) return;
                wtIsBufferingSent = true;
                sendWatchTogetherBuffering(true);
            }, 1200);
        } else if (wtIsBufferingSent) {
            wtIsBufferingSent = false;
            sendWatchTogetherBuffering(false);
        }
    }

    function applyRemotePlayback(playback, action = "sync") {
        if (!video || !playback) return;
        const wtState = getWatchTogetherState();
        wtSuppressUntil = Date.now() + 900;
        wtSoftNudgeActive = false;

        if (Number.isFinite(playback.playbackRate) && playback.playbackRate > 0) {
            playbackRate = playback.playbackRate;
            video.defaultPlaybackRate = playback.playbackRate;
            if (Math.abs(video.playbackRate - playback.playbackRate) > 0.01) {
                video.playbackRate = playback.playbackRate;
            }
        }

        const expected = getExpectedTime(playback, wtState.clockOffsetMs);
        const diff = Math.abs((video.currentTime || 0) - expected);
        const threshold = action === "force_sync"
            ? 0.12
            : (action === "seek" || action === "skip" || action === "sync" ? 0.35 : 1.1);
        if (Number.isFinite(expected) && video.readyState >= video.HAVE_METADATA && diff > threshold) {
            const clamped = Number.isFinite(video.duration) && video.duration > 0
                ? Math.min(expected, Math.max(0, video.duration - 0.1))
                : expected;
            video.currentTime = clamped;
            currentTime = utils.returnFormatedTime(video.currentTime);
            if (video.duration > 0) {
                progressPercent = (video.currentTime / video.duration) * 100;
            }
        }

        if (playback.paused) {
            if (!video.paused) video.pause();
        } else if (video.paused) {
            startPlayback();
        }
    }

    function notifyUserSeek(time, action = "seek", pausedOverride = undefined) {
        const wtState = getWatchTogetherState();
        if (!wtState.active || Date.now() <= wtSuppressUntil || !video) return;
        sendWatchTogetherControl({
            action,
            currentTime: time,
            paused: typeof pausedOverride === "boolean" ? pausedOverride : video.paused,
            playbackRate,
        });
    }

    function changeAspectRatio(aspect) {
        playerSettings.defaultAspectRatio = aspect;
        aspectRatio = `aspect-${aspect}`;
    }

    function changePlaybackRate(rate) {
        const numericRate = Number(rate);
        if (!Number.isFinite(numericRate) || numericRate <= 0) return;
        playbackRate = numericRate;
        if (video) {
            video.playbackRate = numericRate;
        }
        const wtState = getWatchTogetherState();
        if (wtState.active && Date.now() > wtSuppressUntil) {
            sendWatchTogetherControl({
                action: "rate",
                playbackRate: numericRate,
                currentTime: video?.currentTime ?? 0,
            });
        }
    }

    function buildRpcTimestamps(now) {
        if (!video || !Number.isFinite(video.duration) || !Number.isFinite(video.currentTime)) {
            return {};
        }
        return {
            startTimestamp: now - video.currentTime * 1000,
            endTimestamp: now + (video.duration - video.currentTime) * 1000,
        };
    }

    function clampVolume(value) {
        return Math.min(1, Math.max(0, Number(value) || 0));
    }

    function saveVolumePreference(volume) {
        if (!playerSettings?.saveUserVolume?.enabled) return;

        const normalizedVolume = clampVolume(volume);

        persistPlayerSettings({
            ...playerSettings,
            saveUserVolume: {
                ...playerSettings.saveUserVolume,
                lastValue: normalizedVolume,
            },
        });

        settings.set(PLAYER_LAST_VOLUME_KEY, normalizedVolume);
        settings.set(PLAYER_SAVE_VOLUME_ENABLED_KEY, true);
    }

    async function loadPersistedVolume() {
        const [savedVolume, savedSaveVolumeEnabled] =
            await Promise.all([
                settings.get(PLAYER_LAST_VOLUME_KEY),
                settings.get(PLAYER_SAVE_VOLUME_ENABLED_KEY),
            ]);

        persistedVolume =
            typeof savedVolume === "number" ? clampVolume(savedVolume) : null;
        persistedSaveVolumeEnabled =
            typeof savedSaveVolumeEnabled === "boolean"
                ? savedSaveVolumeEnabled
                : null;
    }

    function getPersistedPlayerSettings() {
        try {
            const rawSettings = localStorage.getItem("playerSettings");
            return rawSettings ? JSON.parse(rawSettings) : null;
        } catch (error) {
            return null;
        }
    }

    function getEffectivePlayerSettings() {
        const effectiveSettings = {
            ...utils.playerDefaultSettings,
            ...(getPersistedPlayerSettings() ?? playerSettings ?? {}),
        };

        if (persistedSaveVolumeEnabled !== null) {
            effectiveSettings.saveUserVolume = {
                ...effectiveSettings.saveUserVolume,
                enabled: persistedSaveVolumeEnabled,
            };
        }

        return effectiveSettings;
    }

    function getInitialVolume() {
        const effectivePlayerSettings = getEffectivePlayerSettings();

        if (
            effectivePlayerSettings?.saveUserVolume?.enabled &&
            persistedVolume !== null
        ) {
            return persistedVolume;
        }

        if (effectivePlayerSettings?.saveUserVolume?.enabled) {
            return clampVolume(
                effectivePlayerSettings.saveUserVolume.lastValue ??
                    effectivePlayerSettings.defaultVolume / 100,
            );
        }

        return clampVolume(effectivePlayerSettings?.defaultVolume / 100);
    }

    function syncPersistedVolume() {
        if (!video || video.muted) return;

        saveVolumePreference(video.volume);
        applyAudioBoostState();
    }

    function syncVolumeUI(volume = video?.volume ?? 0) {
        const normalizedVolume = clampVolume(volume);

        volPercent = normalizedVolume * 100;
        if (volControl) {
            volControl.value = normalizedVolume;
        }
    }

    function setVolume(volume, persist = true) {
        if (!video) return;

        const normalizedVolume = clampVolume(volume);
        video.volume = normalizedVolume;
        syncVolumeUI(normalizedVolume);

        if (persist) {
            saveVolumePreference(normalizedVolume);
        }
    }

    let loading = true;

    function hideOnIdle() {
        if (timeout) {
            clearTimeout(timeout);
        }

        timeout = setTimeout(() => {
            if (!isHidden) {
                isHidden = true;
            }
        }, Math.max(500, Number(playerSettings?.timeHideInterface) || 2000));

        if (isHidden) {
            isHidden = false;
        }
    }

    function toggleMobileHud() {
        if (isHidden) {
            hideOnIdle();
        } else {
            if (timeout) clearTimeout(timeout);
            isHidden = true;
        }
    }

    const unsubscribeFullscreen = elecWindow.onFullscreenChange((state) => {
        isFullscreen = state;
    });

    document.addEventListener("mousemove", hideOnIdle);
    document.addEventListener("touchstart", hideOnIdle, { passive: true });

    onMount(() => {
        init().catch(error => {
            if (destroyed) return;
            loading = false;
            playbackError = "Не удалось запустить плеер";
            console.error(error);
        });
    });

    let playbackError = null;

    function stopMedia() {
        mediaSession?.abort();
        skipLookupId++;
        clearTimeout(mediaStartupTimeout);
        clearTimeout(skipToastTimer);
        stopUpscale();
        const previousHls = hls;
        hls = null;
        previousHls?.destroy();
    }

    function failPlayback(session, message) {
        if (!session || session !== mediaSession || session.signal.aborted) return;
        const name = pendingEpisode?.episode.name;
        playbackError = name ? `${name} — ${message}` : message;
        pendingEpisode = null;
        loading = false;
        stopMedia();
        video.removeAttribute("src");
        video.load();
    }

    function loadMedia(stream, nextEpisode = null) {
        stopMedia();
        const session = new AbortController();
        mediaSession = session;
        pendingEpisode = nextEpisode;
        autoplayBlocked = false;
        playbackError = null;
        loading = true;
        loadedPercent = 0;
        nextCountdown = null;
        countdownDismissed = false;
        ambilightSeeded = false;
        // Bound startup only. Buffering after the first frame is handled by the player.
        mediaStartupTimeout = setTimeout(() => {
            failPlayback(session, "Источник видео не ответил вовремя");
        }, 30000);

        try {
            video.removeAttribute("src");
            video.load();
            video.defaultPlaybackRate = playbackRate;
            video.playbackRate = playbackRate;
            streamFormat = getStreamFormat(stream);
            if (streamFormat === "hls") {
                session.ready = ensureHlsLoaded()
                    .then((HlsClass) => {
                        if (session.signal.aborted) return;
                        if (HlsClass?.isSupported()) {
                            hls = new HlsClass({
                                enableWorker: true,
                                lowLatencyMode: false,
                                startFragPrefetch: true,
                                maxBufferLength: 30,
                                maxMaxBufferLength: 60,
                                backBufferLength: 20,
                                fragLoadingTimeOut: 12000,
                                manifestLoadingTimeOut: 10000,
                                levelLoadingTimeOut: 10000,
                            });
                            hls.on(HlsClass.Events.ERROR, (_, error) => {
                                if (!error.fatal) return;
                                const manifestError = error.details?.startsWith("manifest") ||
                                    error.details?.startsWith("levelLoad");
                                failPlayback(session, manifestError
                                    ? "Не удалось загрузить манифест HLS"
                                    : "Не удалось воспроизвести поток HLS");
                            });
                            hls.on(HlsClass.Events.BUFFER_APPENDED, (_, data) => {
                                if (session.signal.aborted) return;
                                const end = data.frag?._streams?.video?.endPTS;
                                if (Number.isFinite(end) && video.duration > 0) {
                                    loadedPercent = (end / video.duration) * 100;
                                }
                            });
                            hls.loadSource(stream.src);
                            hls.attachMedia(video);
                        } else {
                            video.src = stream.src;
                        }
                    })
                    .catch(() => {
                        failPlayback(session, "Не удалось загрузить модуль HLS");
                    });
            } else {
                video.src = stream.src;
                session.ready = Promise.resolve();
            }
        } catch (error) {
            failPlayback(session, "Не удалось открыть источник видео");
            console.warn("Media setup failed", error.name);
        }
        return session;
    }

    async function startPlayback(session = mediaSession) {
        if (!session || session.signal.aborted) return false;
        if (session.ready) {
            await session.ready;
            if (session.signal.aborted) return false;
        }
        try {
            await video.play();
            return !session.signal.aborted;
        } catch (error) {
            if (session.signal.aborted || error.name === "AbortError") return false;
            if (error.name === "NotAllowedError") {
                clearTimeout(mediaStartupTimeout);
                loading = false;
                isPaused = true;
                autoplayBlocked = true;
                playbackError = "Автовоспроизведение заблокировано. Нажмите кнопку воспроизведения";
            } else {
                failPlayback(session, error.name === "NotSupportedError" && streamFormat === "unknown"
                    ? "Не удалось распознать формат видео"
                    : "Не удалось начать воспроизведение");
            }
            return false;
        }
    }

    async function playVideo(episode, release = args.release, episodes = args.episodes, options = {}) {
        if (destroyed) return;
        persistCurrentPosition(true);
        episodeLookup?.abort();
        const lookup = new AbortController();
        episodeLookup = lookup;
        resolvingEpisode = true;
        playbackError = null;
        const source = getEpisodeSource(episode, episodes);

        const playback = await getEpisodePlayback(
            episode.url, source?.name, playingSettings.defaultQuality, lookup.signal, episode.directQualities,
        ).catch(() => null);
        if (lookup.signal.aborted) return;
        episodeLookup = null;
        resolvingEpisode = false;
        if (!playback) {
            playbackError = `${episode.name} — не удалось получить ссылку на серию`;
            return;
        }

        if (Number.isFinite(options?.preserveTime) && options.preserveTime > 0) {
            pendingPreserveTime = options.preserveTime;
            pendingPreserveAutoPlay = options.autoPlay !== false;
            pendingSwitchLabel = options.switchLabel || "";
        } else {
            pendingPreserveTime = null;
            pendingSwitchLabel = "";
        }

        await startPlayback(loadMedia(playback, { episode, source, release, episodes, playback }));
    }

    function getEpisodeSource(episode, episodes) {
        if (typeof episode.source !== "number") return episode.source;
        return episodes.find(({ source }) => source?.id === episode.source)?.source;
    }

    function changeEpisode(offset) {
        if (!currentEpisode) return;
        const index = args.episodes.findIndex(episode => episode.position === currentEpisode.position);
        const episode = args.episodes[index + offset];
        if (index >= 0 && episode) playVideo(episode);
    }

    function confirmEpisode() {
        if (!pendingEpisode) return;
        const { episode, source, release, episodes, playback } = pendingEpisode;
        pendingEpisode = null;
        currentEpisode = episode;
        args.currentEpisode = episode;
        args.release = release;
        args.episodes = episodes;
        args.src = playback.src;
        args.avaliableQuality = playback.qualities;
        args.currentQuality = playback.quality;
        rememberPlaybackSelection(source);

        const sourceId = source?.id ?? episode.source_id;
        syncEpisodeToAnixart(release, sourceId, episode.position);
        loadSkipTimesForEpisode(release, episode, source);

        clearTimeout(prefetchNextTimer);
        prefetchNextTimer = setTimeout(() => {
            if (destroyed || !Array.isArray(episodes)) return;
            const idx = episodes.findIndex((ep) => ep.position === episode.position);
            const nextEp = idx >= 0 ? episodes[idx + 1] : null;
            if (!nextEp || nextEp.directQualities) return;
            const nextSrc = getEpisodeSource(nextEp, episodes) ?? source;
            prefetchEpisodePlayback(nextEp.url, nextSrc?.name, nextEp.directQualities);
        }, 2500);

        analytics.trackEvent("play_anime", {
            source: source?.name,
            name: episode.name,
            releaseTitle: args.release.title_ru,
            dubber: source?.type?.name,
        });

        const wtState = getWatchTogetherState();
        const isRemoteSwitch = wtState.active && wtSuppressMediaBroadcast;
        if (wtState.active) {
            if (wtSuppressMediaBroadcast) {
                const syncTarget = wtInitialSyncPlayback ?? wtState.playback;
                wtSuppressMediaBroadcast = false;
                wtInitialSyncPlayback = null;
                if (syncTarget) {
                    applyRemotePlayback(syncTarget, "sync");
                }
            } else {
                sendWatchTogetherMedia({
                    media: {
                        releaseId: release.id,
                        releaseTitle: release.title_ru ?? "",
                        dubberId: source?.type?.id ?? null,
                        dubberName: source?.type?.name ?? "",
                        sourceId: sourceId ?? null,
                        sourceName: source?.name ?? "",
                        episodePosition: episode.position,
                        episodeName: episode.name ?? "",
                    },
                    paused: video.paused,
                    currentTime: video.currentTime,
                });
            }
        }

        const epKey = `${release.id}:${sourceId ?? "any"}:${episode.position}`;
        if (pendingPreserveTime !== null) {
            const target = pendingPreserveTime;
            const shouldPlay = pendingPreserveAutoPlay;
            const label = pendingSwitchLabel;
            pendingPreserveTime = null;
            pendingSwitchLabel = "";
            resumedEpisodeKey = epKey;
            const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
            const safeTarget = dur > 0 ? Math.min(target, Math.max(0, dur - 0.5)) : target;
            video.currentTime = safeTarget;
            currentTime = utils.returnFormatedTime(safeTarget);
            if (dur > 0) progressPercent = (safeTarget / dur) * 100;
            if (!shouldPlay) video.pause();
            if (label) {
                showSwitchToast(`Переключено: ${label} · ${utils.returnFormatedTime(safeTarget)}`);
            }
        } else if (!isRemoteSwitch && isSavePositionEnabled(playerSettings) && resumedEpisodeKey !== epKey) {
            resumedEpisodeKey = epKey;
            const saved = getPlaybackPosition(release.id, sourceId, episode.position);
            if (saved && saved.currentTime >= 10) {
                const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
                const safeTarget = dur > 0 ? Math.min(saved.currentTime, Math.max(0, dur - 5)) : saved.currentTime;
                if (safeTarget >= 10 && Math.abs((video.currentTime || 0) - safeTarget) > 3) {
                    video.currentTime = safeTarget;
                    currentTime = utils.returnFormatedTime(safeTarget);
                    if (dur > 0) progressPercent = (safeTarget / dur) * 100;
                    showResumeToast(safeTarget);
                }
            }
        }

        const startTimestampNow = Date.now();
        startTimestamp = startTimestampNow;

        discordRPC.setActivity({
            name: "AnixartMet",
            type: 3,
            statusDisplayType: 2,
            state: `${episode.name}`,
            details: args.release.title_ru.slice(0, 127),
            largeImageKey: "anidesk-transparent",
            largeImageText: "AnixartMet",
            ...buildRpcTimestamps(startTimestamp),
            instance: true,
            buttons: [
                {
                    label: "Ссылка на релиз",
                    url: `https://anixart.app/release/${args.release.id}`,
                },
            ],
        });
    }

    function changeCompareSplit(nextVal) {
        const clamped = Math.max(0, Math.min(0.95, Number(nextVal) || 0));
        compareSplit = clamped;
        upscaleSession?.updateAdjustments?.({ compareSplit: clamped });
    }

    function stopUpscale() {
        upscaleVisible = false;
        upscaleStats = null;
        const previous = upscaleSession;
        upscaleSession = undefined;
        previous?.controller.abort();
    }

    function handlePlayerEnterPip() {
        isPip = true;
        stopUpscale();
    }

    function handlePlayerLeavePip() {
        isPip = false;
        if (upscaleEnabled && !destroyed) {
            tick().then(() => renderUpscale());
        }
    }

    function exitPipFromOverlay() {
        if (document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => {});
        }
    }

    async function renderUpscale() {
        if (isPip || !upscaleEnabled || !avaliableGPU || !canvas || !video?.videoWidth ||
            video.readyState < video.HAVE_CURRENT_DATA || mediaSession?.signal.aborted) return;

        const targetRes = upscaleSettings.targetRes || "auto";
        const modeKey = `${upscaleSettings.mode}|${targetRes}|${JSON.stringify(upscaleSettings.customPipeline || {})}`;
        const size = `${video.videoWidth}x${video.videoHeight}|${modeKey}`;
        if (upscaleSession?.size === size) return;
        stopUpscale();
        const controller = new AbortController();
        upscaleSession = { controller, size, updateAdjustments: null };

        function onError(error) {
            if (controller.signal.aborted) return;
            console.warn("Anime4K disabled", error?.message || error);
            upscaleEnabled = false;
            stopUpscale();
        }

        try {
            const { resolveUpscaleStages } = await loadAnime4kModule();
            if (controller.signal.aborted) return;
            const stages = resolveUpscaleStages(upscaleSettings.mode, upscaleSettings.customPipeline);
            const handle = await renderAnime4K(video, canvas, stages, {
                signal: controller.signal,
                sharpness: (Number(upscaleSettings.sharpness ?? 50)) / 100,
                vibrance: (Number(upscaleSettings.vibrance ?? 10)) / 100,
                deband: (Number(upscaleSettings.deband ?? 35)) / 100,
                dehalo: (Number(upscaleSettings.dehalo ?? 65)) / 100,
                lineDarken: (Number(upscaleSettings.lineDarken ?? 30)) / 100,
                clarity: (Number(upscaleSettings.clarity ?? 25)) / 100,
                chromaDenoise: (Number(upscaleSettings.chromaDenoise ?? 35)) / 100,
                compareSplit,
                targetRes,
                onFrame: () => {
                    upscaleVisible = true;
                },
                onStats: (st) => {
                    if (!controller.signal.aborted && upscaleSession?.controller === controller) {
                        upscaleStats = st;
                    }
                },
                onError,
            });
            if (handle && !controller.signal.aborted && upscaleSession?.controller === controller) {
                upscaleSession.updateAdjustments = handle.updateAdjustments;
            }
        } catch (err) {
            onError(err);
        }
    }

    function changeQuality(quality) {
        const stream = args.avaliableQuality[String(quality)];
        if (!stream || pendingEpisode || !currentEpisode) return;

        const currentTime = video.currentTime;
        const wasPlaying = !video.paused;
        wtSuppressUntil = Date.now() + 1500;
        const session = loadMedia(stream);
        video.addEventListener("loadedmetadata", () => {
            video.currentTime = currentTime;
            if (wasPlaying) startPlayback(session);
        }, { once: true, signal: session.signal });

        args.src = stream.src;
        args.currentQuality = quality;
    }

    async function init() {
        const [initialFullscreen] = await Promise.all([
            elecWindow.isFullscreen().catch(() => false),
            loadPersistedVolume(),
        ]);
        if (destroyed) return;
        isFullscreen = initialFullscreen;

        video.volume = getInitialVolume();

        volControl = mainDiv.querySelector("#volume-position");

        syncVolumeUI(video.volume);

        volControl.oninput = () => {
            setVolume(volControl.value);
        };

        saveVolumePreference(video.volume);
        applyAudioBoostState();

        video.onloadedmetadata = () => {
            video.defaultPlaybackRate = playbackRate;
            video.playbackRate = playbackRate;
            if (Number.isFinite(video.duration) && video.duration > 0) {
                durationSeconds = video.duration;
                durationTime = utils.returnFormatedTime(video.duration);
            }
        };

        video.ondurationchange = () => {
            if (Number.isFinite(video.duration) && video.duration > 0) {
                durationSeconds = video.duration;
                durationTime = utils.returnFormatedTime(video.duration);
            }
        };

        video.onloadeddata = () => {
            if (!mediaSession?.signal.aborted) {
                clearTimeout(mediaStartupTimeout);
                if (video.paused) loading = false;
                renderUpscale();
            }
        };
        video.onresize = renderUpscale;
        video.onerror = () => {
            if (video.error && video.error.code !== MediaError.MEDIA_ERR_ABORTED) {
                failPlayback(mediaSession, streamFormat === "unknown" &&
                    video.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
                    ? "Не удалось открыть источник или распознать формат видео"
                    : "Не удалось загрузить видео");
            }
        };

        video.onwaiting = () => {
            if (!video.paused && !mediaSession?.signal.aborted) {
                loading = true;
                setWtBuffering(true);
            }
        };

        video.onplaying = () => {
            clearTimeout(mediaStartupTimeout);
            loading = false;
            setWtBuffering(false);
            if (!mediaSession?.signal.aborted) {
                if (autoplayBlocked) {
                    autoplayBlocked = false;
                    playbackError = null;
                }
                confirmEpisode();
            }
        };

        video.onvolumechange = () => {
            syncVolumeUI(video.volume);
            syncPersistedVolume();
        };

        const listenerOptions = { signal: windowListeners.signal };
        window.addEventListener("wheel", (e) => {
            if (e.target?.closest?.(".gui-dropdown-left, .gui-settings-dropdown, .wt-react-popover, .wt-player-chat")) return;
            if (e.deltaY > 0) {
                setVolume(video.volume - 0.05);
            } else if (e.deltaY < 0) {
                setVolume(video.volume + 0.05);
            }
        }, listenerOptions);

        window.addEventListener("keydown", (e) => {
            if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;

            if (e.code === "Escape") {
                if (getWatchTogetherState().chatOpen) {
                    setWatchTogetherChatOpen(false);
                    return;
                }
                if (isFullscreen) {
                    elecWindow.exitFullscreen();
                    return;
                }
                if (args.release?.isLibriaDirect) {
                    updateViewportComponent(5, { searchMode: "libria", query: "" });
                } else {
                    updateViewportComponent(8, { id: args.release.id });
                }
                return;
            }

            const hotkeys = normalizeHotkeys(playerSettings?.hotkeys);
            if (matchesKeyboardEvent(e, hotkeys.hotkeyScreenshot)) {
                e.preventDefault();
                takeScreenshot();
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyPlayPause)) {
                e.preventDefault();
                if (video.paused) startPlayback();
                else video.pause();
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyMute)) {
                video.muted = !video.muted;
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyFullscreen)) {
                isFullscreen ? elecWindow.exitFullscreen() : elecWindow.enterFullscreen();
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyForward)) {
                seekByStep(Number(playingSettings.seekStep ?? 10));
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyBackward)) {
                seekByStep(-Number(playingSettings.seekStep ?? 10));
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeySkipOpening)) {
                if (skipTimes?.op && video.currentTime >= skipTimes.op.start - 5 && video.currentTime < skipTimes.op.end - 2) {
                    skipSegment("op");
                } else {
                    seekByStep(Number(playingSettings.skipOpeningSeconds ?? 85));
                }
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyNextEpisode)) {
                changeEpisode(1);
            } else if (matchesKeyboardEvent(e, hotkeys.hotkeyPrevEpisode)) {
                changeEpisode(-1);
            }
        }, listenerOptions);

        window.addEventListener("keyup", (e) => {
            pressedKeys.delete(e.code);
        }, listenerOptions);

        // Очищаем массив нажатых клавиш при потере фокуса окна, чтобы небыло проблем
        // когда клавиша осталась в массиве из-за чего хоткеи перестают работать
        window.addEventListener("blur", () => {
            pressedKeys.clear();
            persistCurrentPosition(true);
        }, listenerOptions);

        window.addEventListener("beforeunload", handleBeforeUnload, listenerOptions);

        video.addEventListener("enterpictureinpicture", handlePlayerEnterPip);
        video.addEventListener("leavepictureinpicture", handlePlayerLeavePip);
        isPip = Boolean(document.pictureInPictureElement && document.pictureInPictureElement === video);

        startTimestamp = Date.now();

        video.onpause = () => {
            isPaused = true;
            if (pendingEpisode) return;
            loading = false;
            if (!currentEpisode) return;
            persistCurrentPosition(true);

            const wtState = getWatchTogetherState();
            if (wtState.active && Date.now() > wtSuppressUntil && !video.ended && !isScrubbing) {
                sendWatchTogetherControl({
                    action: "pause",
                    currentTime: video.currentTime,
                    playbackRate,
                });
            }

            discordRPC.setActivity({
                name: "AnixartMet",
                type: 3,
                statusDisplayType: 2,
                state: `${currentEpisode.name}`,
                details: args.release.title_ru.slice(0, 127),
                largeImageKey: "anidesk-transparent",
                largeImageText: "AnixartMet",
                instance: true,
                buttons: [
                    {
                        label: "Ссылка на релиз",
                        url: `https://anixart.app/release/${args.release.id}`,
                    },
                ],
            });
        };

        video.onplay = (e) => {
            isPaused = false;
            if (audioCtx?.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }
            if (pendingEpisode) return;
            loading = false;
            if (!currentEpisode) return;

            const wtState = getWatchTogetherState();
            if (wtState.active && Date.now() > wtSuppressUntil && !isScrubbing) {
                sendWatchTogetherControl({
                    action: "play",
                    currentTime: video.currentTime,
                    playbackRate,
                });
            }

            startTimestamp = Date.now();

            discordRPC.setActivity({
                name: "AnixartMet",
                type: 3,
                statusDisplayType: 2,
                state: `${currentEpisode.name}`,
                details: args.release.title_ru.slice(0, 127),
                largeImageKey: "anidesk-transparent",
                largeImageText: "AnixartMet",
                ...buildRpcTimestamps(startTimestamp),
                instance: true,
                buttons: [
                    {
                        label: "Ссылка на релиз",
                        url: `https://anixart.app/release/${args.release.id}`,
                    },
                ],
            });
        };

        video.onended = () => {
            if (currentEpisode && args.release) {
                clearPlaybackPosition(args.release.id, getCurrentSourceId(), currentEpisode.position);
            }
            if (playerSettings.autoplayEpisode && !resolvingEpisode && !pendingEpisode) {
                changeEpisode(1);
            }
        };

        video.ontimeupdate = () => {
            const nextFormatted = utils.returnFormatedTime(video.currentTime);
            if (nextFormatted !== currentTime) {
                currentTime = nextFormatted;
            }
            if (video.duration > 0) {
                const nextPct = (video.currentTime / video.duration) * 100;
                if (!Number.isFinite(progressPercent) || Math.abs(nextPct - progressPercent) >= 0.05) {
                    progressPercent = nextPct;
                }
            }
            if (skipTimes && !isScrubbing && !pendingEpisode) {
                const t = video.currentTime;
                const inOp = skipTimes.op && t >= skipTimes.op.start && t < skipTimes.op.end - 2;
                const inEd = skipTimes.ed && t >= skipTimes.ed.start && t < skipTimes.ed.end - 2;
                if (inOp) {
                    if (playingSettings.autoSkipIntro && !opSkipped) {
                        skipSegment("op");
                    } else {
                        activeSkipPrompt = "op";
                    }
                } else if (inEd) {
                    if (playingSettings.autoSkipOutro && !edSkipped) {
                        skipSegment("ed");
                    } else {
                        activeSkipPrompt = "ed";
                    }
                } else {
                    activeSkipPrompt = null;
                }
            }
            // Next episode countdown card (last 12s before episode end)
            const wtStateNow = getWatchTogetherState();
            const canAutoNext =
                (playerSettings?.autoNextCountdown ?? true) &&
                (playerSettings?.autoplayEpisode ?? true) &&
                !countdownDismissed &&
                !isScrubbing &&
                !pendingEpisode &&
                (!wtStateNow.active || wtStateNow.mode === "host");
            const nextEp = canAutoNext ? getNextEpisode() : null;
            if (canAutoNext && nextEp && Number.isFinite(video.duration) && video.duration > 30) {
                const remaining = video.duration - video.currentTime;
                if (remaining <= 12 && remaining > 0.2) {
                    nextCountdown = {
                        episode: nextEp,
                        secondsLeft: Math.max(1, Math.ceil(remaining)),
                        total: 12,
                        previewImage: args.release?.image || args.release?.screenshot_images?.[0] || "",
                    };
                } else if (nextCountdown) {
                    nextCountdown = null;
                }
            } else if (nextCountdown) {
                nextCountdown = null;
            }

            persistCurrentPosition(false);
        };

        ambilightTimer = setInterval(updateAmbilightFrame, 125);

        isPaused = true;
        wtDriftTimer = setInterval(() => {
            const wtState = getWatchTogetherState();
            if (!wtState.active || !video || isPaused || isScrubbing || pendingEpisode || loading) {
                clearSoftNudge();
                return;
            }
            if (wtState.mode === "host") return; // host is the authoritative clock
            if (Date.now() <= wtSuppressUntil || video.readyState < video.HAVE_CURRENT_DATA) return;
            if (wtState.playback?.paused) {
                clearSoftNudge();
                return;
            }
            const expected = getExpectedTime(wtState.playback, wtState.clockOffsetMs);
            const drift = expected - video.currentTime;
            if (Math.abs(drift) > 2.2) {
                clearSoftNudge();
                applyRemotePlayback(wtState.playback, "sync");
            } else if (Math.abs(drift) > 0.4) {
                wtSoftNudgeActive = true;
                const factor = drift > 0 ? 1.06 : 0.94;
                const targetRate = Math.max(0.25, Math.min(4, playbackRate * factor));
                if (Math.abs(video.playbackRate - targetRate) > 0.005) {
                    video.playbackRate = targetRate;
                }
            } else {
                clearSoftNudge();
            }
        }, 2000);

        wtHeartbeatTimer = setInterval(() => {
            const wtState = getWatchTogetherState();
            if (!wtState.active || wtState.mode !== "host" || !video || pendingEpisode || isScrubbing) return;
            if (!Number.isFinite(video.currentTime)) return;
            sendWatchTogetherHeartbeat({
                currentTime: video.currentTime,
                paused: video.paused,
                playbackRate,
            });
        }, 3000);

        const { src, currentEpisode: episode, release, episodes } = args;
        const playback = {
            src,
            type: args.avaliableQuality[args.currentQuality]?.type,
            qualities: args.avaliableQuality,
            quality: args.currentQuality,
        };
        const source = args.episodeSource ?? getEpisodeSource(episode, episodes);
        await startPlayback(loadMedia(playback, { episode, source, release, episodes, playback }));
    }

    const unsubscribeWtControl = onWatchTogetherControl((payload) => {
        const wtState = getWatchTogetherState();
        if (!wtState.active || payload.actorId === wtState.selfId) return;
        applyRemotePlayback(payload.playback, payload.action);
    });

    async function handleManualSyncRequest() {
        const wtState = getWatchTogetherState();
        if (!wtState.active) return { ok: false };
        if (wtState.mode === "host" && video && Number.isFinite(video.currentTime)) {
            const source = getEpisodeSource(currentEpisode, args.episodes) ?? args.episodeSource;
            const media = args.release && currentEpisode
                ? {
                    releaseId: args.release.id,
                    releaseTitle: args.release.title_ru || "",
                    dubberId: source?.type?.id ?? null,
                    dubberName: source?.type?.name ?? "",
                    sourceId: source?.id ?? null,
                    sourceName: source?.name ?? "",
                    episodePosition: currentEpisode.position,
                    episodeName: currentEpisode.name ?? "",
                }
                : null;
            return await requestWatchTogetherSync({
                currentTime: video.currentTime,
                paused: video.paused,
                playbackRate,
                media,
            });
        }
        return await requestWatchTogetherSync();
    }

    async function switchToRemoteMedia(m, playback) {
        wtMediaController?.abort();
        const controller = new AbortController();
        wtMediaController = controller;
        resolvingEpisode = true;
        playbackError = null;
        setWatchTogetherMediaStatus({ resolving: true, error: null });
        try {
            const resolved = await resolveRoomMedia(m, controller.signal);
            if (destroyed || controller.signal.aborted) return;
            resolvingEpisode = false;
            setWatchTogetherMediaStatus({ resolving: false, error: null });
            args = {
                ...args,
                src: resolved.playback.src,
                currentQuality: resolved.playback.quality,
                avaliableQuality: resolved.playback.qualities,
                release: resolved.release,
                episodes: resolved.episodes,
                currentEpisode: resolved.episode,
                episodeSource: resolved.source,
                wtRemote: true,
                wtPlayback: playback,
            };
            await startPlayback(loadMedia(resolved.playback, {
                episode: resolved.episode,
                source: resolved.source,
                release: resolved.release,
                episodes: resolved.episodes,
                playback: resolved.playback,
            }));
            if (playback) applyRemotePlayback(playback, "force_sync");
        } catch (err) {
            if (destroyed || controller.signal.aborted) return;
            resolvingEpisode = false;
            const msg = err?.message || "Не удалось переключить серию";
            playbackError = msg;
            setWatchTogetherMediaStatus({ resolving: false, error: msg });
        }
    }

    const unsubscribeWtSync = onWatchTogetherSync((payload) => {
        const wtState = getWatchTogetherState();
        if (!wtState.active) return;
        // Host triggered its own broadcast — don't yank host back
        if (wtState.mode === "host" && payload?.actorId === wtState.selfId) return;
        if (payload?.media) {
            const sameRelease = args.release?.id === payload.media.releaseId;
            const sameEp = currentEpisode?.position === payload.media.episodePosition;
            if (!sameRelease || !sameEp) {
                switchToRemoteMedia(payload.media, payload.playback);
                return;
            }
        }
        if (payload?.playback) {
            applyRemotePlayback(payload.playback, "force_sync");
        }
    });

    const unsubscribeWtMedia = onWatchTogetherMedia(async (payload) => {
        const wtState = getWatchTogetherState();
        if (!wtState.active || !payload?.media || payload.actorId === wtState.selfId) return;
        const m = payload.media;
        const sameRelease = args.release?.id === m.releaseId;
        const sameEp = currentEpisode?.position === m.episodePosition;
        if (sameRelease && sameEp) {
            if (payload.playback) applyRemotePlayback(payload.playback, "sync");
            return;
        }

        wtMediaController?.abort();
        const controller = new AbortController();
        wtMediaController = controller;
        resolvingEpisode = true;
        playbackError = null;
        setWatchTogetherMediaStatus({ resolving: true, error: null });
        try {
            const resolved = await resolveRoomMedia(m, controller.signal);
            if (destroyed || controller.signal.aborted) return;
            resolvingEpisode = false;
            setWatchTogetherMediaStatus({ resolving: false, error: null });
            wtSuppressMediaBroadcast = true;
            wtInitialSyncPlayback = payload.playback ?? wtState.playback;
            await startPlayback(
                loadMedia(resolved.playback, {
                    episode: resolved.episode,
                    source: resolved.source,
                    release: resolved.release,
                    episodes: resolved.episodes,
                    playback: resolved.playback,
                })
            );
        } catch (err) {
            if (destroyed || controller.signal.aborted) return;
            resolvingEpisode = false;
            const message = err?.message || "Не удалось загрузить серию комнаты";
            playbackError = message;
            setWatchTogetherMediaStatus({ resolving: false, error: message });
        }
    });

    const unsubscribeWtReaction = onWatchTogetherReaction((payload) => {
        spawnFloatingReaction(payload);
    });

    onDestroy(() => {
        persistCurrentPosition(true);
        if (currentEpisode && args.release) {
            syncEpisodeToAnixart(args.release, getCurrentSourceId(), currentEpisode.position);
        }
        destroyed = true;
        episodeLookup?.abort();
        wtMediaController?.abort();
        clearInterval(wtDriftTimer);
        clearInterval(wtHeartbeatTimer);
        clearInterval(ambilightTimer);
        clearTimeout(prefetchNextTimer);
        clearTimeout(wtBufferingTimer);
        clearTimeout(resumeToastTimer);
        clearTimeout(screenshotToastTimer);
        clearTimeout(switchToastTimer);
        if (audioCtx) {
            try { audioCtx.close(); } catch {}
            audioCtx = null;
            audioSource = null;
            audioGain = null;
            audioCompressor = null;
            audioChainActive = false;
        }
        if (wtIsBufferingSent) {
            wtIsBufferingSent = false;
            sendWatchTogetherBuffering(false);
        }
        windowListeners.abort();
        stopMedia();
        unsubscribePlayerSettings();
        unsubscribePlayingSettings();
        unsubscribeUpscaleSettings();
        unsubscribeVisualSettings();
        unsubscribeFullscreen?.();
        unsubscribeWtControl?.();
        unsubscribeWtSync?.();
        unsubscribeWtMedia?.();
        unsubscribeWtReaction?.();
        document.removeEventListener("mousemove", hideOnIdle);
        document.removeEventListener("touchstart", hideOnIdle);
        if (window.__ANIXARTMET_MOBILE__ && isFullscreen) {
            elecWindow.exitFullscreen().catch?.(() => {});
        }
        if (video) {
            video.removeEventListener("enterpictureinpicture", handlePlayerEnterPip);
            video.removeEventListener("leavepictureinpicture", handlePlayerLeavePip);
            if (document.pictureInPictureElement === video) {
                document.exitPictureInPicture().catch(() => {});
            }
            video.onpause = null;
            video.onplay = null;
            video.onended = null;
            video.ontimeupdate = null;
            video.onloadedmetadata = null;
            video.ondurationchange = null;
            video.onloadeddata = null;
            video.onresize = null;
            video.onerror = null;
            video.onwaiting = null;
            video.onplaying = null;
            video.onvolumechange = null;
            if (!video.muted) syncPersistedVolume();
            video.pause();
            video.removeAttribute("src");
            video.load();
        }
        video = null;

        if (volControl) {
            volControl.oninput = null;
        }
        clearTimeout(timeout);
    });
</script>

<div class="anidesk-player full" bind:this={mainDiv}>
    {#if playbackError}
        <p class="playback-error" role="status">{playbackError}</p>
    {/if}
    {#if resumeToast}
        <div class="resume-toast flex-row" role="status">
            <span>Продолжено с {resumeToast.label}</span>
            <button type="button" class="resume-restart-btn" onclick={restartEpisodeFromBeginning}>
                С начала
            </button>
        </div>
    {/if}
    {#if screenshotToast}
        <div class="screenshot-toast flex-row" role="status">
            <span>{screenshotToast.text}</span>
            {#if screenshotToast.path}
                <button
                    type="button"
                    class="resume-restart-btn"
                    onclick={() => window.winApi?.showScreenshotFolder(screenshotToast.path)}
                >
                    Открыть
                </button>
            {/if}
        </div>
    {/if}
    {#if floatingReactions.length > 0}
        <div class="wt-reactions-layer" aria-hidden="true">
            {#each floatingReactions as r (r.id)}
                {@const sticker = getAnimeSticker(r.emoji)}
                <div class="wt-floating-reaction" class:wt-fr-is-sticker={Boolean(sticker)} style="left: {r.x}%">
                    {#if sticker}
                        <img
                            src={sticker.src}
                            alt={sticker.label}
                            class="wt-fr-sticker wt-fr-anim-{sticker.anim}"
                            draggable="false"
                        />
                    {:else}
                        <span class="wt-fr-emoji">{r.emoji}</span>
                    {/if}
                    {#if r.senderName}
                        <span class="wt-fr-sender">
                            {#if r.senderAvatar}
                                <img src={r.senderAvatar} alt="" class="wt-fr-avatar" />
                            {/if}
                            {r.senderName}
                        </span>
                    {/if}
                </div>
            {/each}
        </div>
    {/if}
    <PlayerGui
        {playVideo}
        {changeEpisode}
        {startPlayback}
        {args}
        {isHidden}
        {isFullscreen}
        {isPaused}
        bind:isScrubbing
        {video}
        {isTimePosClick}
        {timePos}
        {progressPercent}
        {loadedPercent}
        {volControl}
        {canvas}
        {mainDiv}
        {currentTime}
        {durationTime}
        {durationSeconds}
        cEpisode={currentEpisode}
        transparentPercent={playerSettings.opacityInterface}
        {changeQuality}
        {changeUpscale}
        {upscaleEnabled}
        {changeAspectRatio}
        {changePlaybackRate}
        {playbackRate}
        {compareSplit}
        onChangeCompareSplit={changeCompareSplit}
        {upscaleStats}
        onUserSeek={notifyUserSeek}
        onTakeScreenshot={takeScreenshot}
        {skipTimes}
        {activeSkipPrompt}
        {skipToast}
        skipOpeningSeconds={Number(playingSettings.skipOpeningSeconds ?? 85)}
        onSkipSegment={skipSegment}
        ambilightEnabled={playerSettings?.ambilight ?? true}
        ambilightIntensity={Number(playerSettings?.ambilightIntensity ?? 45)}
        onChangeAmbilight={changeAmbilight}
        {visualSettings}
        onUpdateVisualSettings={updateVisualSettings}
        onResetVisualSettings={resetVisualSettings}
        {nextCountdown}
        onPlayNextNow={playNextEpisodeNow}
        onCancelNextCountdown={cancelNextCountdown}
        {switchToast}
        onToggleMobileHud={toggleMobileHud}
        onSendReaction={sendWatchTogetherReaction}
        aspectRatio={utils.aspectRatioValues.find(
            (x) => x.value == playerSettings.defaultAspectRatio,
        )?.label ?? "16:9"}
        bind:volumePercent={volPercent}
    />

    <WatchTogetherChat onRequestSync={handleManualSyncRequest} />

    <span class:hide={!loading && !resolvingEpisode} class="loader"></span>

    {#if isPip}
        <div class="pip-placeholder flex-column">
            <p class="pip-placeholder-title">Видео открыто в режиме «Картинка в картинке»</p>
            <button type="button" class="pip-return-btn" onclick={exitPipFromOverlay}>
                Вернуть в окно
            </button>
        </div>
    {/if}

    {#if (playerSettings?.ambilight ?? true) && !isPip}
        <canvas
            class="ambilight-canvas"
            width="16"
            height="9"
            style="opacity: {Math.max(0.12, Math.min(0.92, (Number(playerSettings?.ambilightIntensity ?? 45) / 100) * 1.25))};"
            bind:this={ambilightCanvas}
            aria-hidden="true"
        ></canvas>
        <div class="ambilight-vignette" aria-hidden="true"></div>
    {/if}

    {#if upscaleVisible && !isPip && compareSplit > 0.001}
        <div class="compare-badges" aria-hidden="true">
            <span class="compare-pill">ОРИГИНАЛ</span>
            <span class="compare-pill compare-pill-pro">WEBGPU PRO</span>
        </div>
    {/if}

    {#if upscaleEnabled && avaliableGPU}
        <canvas
            class="player-canvas {aspectRatio}"
            class:waiting-for-frame={!upscaleVisible || isPip}
            style={videoFilterStyle}
            bind:this={canvas}
        ></canvas>
    {/if}
    <video
        class="player-video {aspectRatio}"
        crossorigin="anonymous"
        class:waiting-for-frame={upscaleVisible || isPip}
        style={videoFilterStyle}
        bind:this={video}
    ></video>
</div>

<style>
    .waiting-for-frame {
        visibility: hidden;
    }

    .pip-placeholder {
        position: absolute;
        inset: 0 0 110px 0;
        z-index: 5;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        background: #0d0d11;
        color: #f2f0ec;
        text-align: center;
        padding: 24px;
    }

    .pip-placeholder-title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: rgba(242, 240, 236, 0.88);
    }

    .pip-return-btn {
        background: var(--accent-deep);
        color: #fff;
        border: none;
        border-radius: 10px;
        padding: 10px 20px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
    }

    .pip-return-btn:hover {
        background: var(--accent-hover);
    }

    .playback-error {
        position: absolute;
        top: 3rem;
        left: 50%;
        transform: translateX(-50%);
        z-index: 20;
        color: white;
        background: #222;
        padding: 0.5rem 1rem;
        border-radius: 6px;
    }

    .resume-toast {
        position: absolute;
        left: 24px;
        bottom: 138px;
        z-index: 22;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        border-radius: 10px;
        background: rgba(16, 16, 20, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #fff;
        font-size: 13px;
        font-weight: 600;
    }

    .resume-restart-btn {
        background: rgba(var(--accent-deep-rgb), 0.85);
        color: #fff;
        border-radius: 7px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 700;
    }

    .resume-restart-btn:hover {
        background: var(--accent-deep);
    }

    .screenshot-toast {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        top: 24px;
        z-index: 26;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        border-radius: 10px;
        background: rgba(16, 16, 20, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #fff;
        font-size: 13px;
        font-weight: 600;
    }

    .wt-reactions-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
        z-index: 18;
    }

    .wt-floating-reaction {
        position: absolute;
        bottom: 120px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        animation: wtFloatUp 2.8s cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
        will-change: transform, opacity;
    }

    .wt-fr-emoji {
        font-size: 40px;
        filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55));
    }

    .wt-fr-is-sticker {
        animation: wtFloatUpSticker 3.5s cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
    }

    .wt-fr-sticker {
        width: 124px;
        height: 124px;
        object-fit: contain;
        filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.6));
    }

    .wt-fr-anim-bounce { animation: stBounce 0.55s ease-in-out infinite; }
    .wt-fr-anim-shake { animation: stShake 0.35s ease-in-out infinite; }
    .wt-fr-anim-shiver { animation: stShiver 0.25s linear infinite; }
    .wt-fr-anim-pop { animation: stPop 0.5s ease-in-out infinite; }
    .wt-fr-anim-pulse { animation: stPulse 0.65s ease-in-out infinite; }
    .wt-fr-anim-wiggle { animation: stWiggle 0.5s ease-in-out infinite; }
    .wt-fr-anim-sway { animation: stSway 0.8s ease-in-out infinite; }
    .wt-fr-anim-rage { animation: stRage 0.22s linear infinite; }
    .wt-fr-anim-munch { animation: stMunch 0.45s ease-in-out infinite; }
    .wt-fr-anim-sleep { animation: stSleep 1.2s ease-in-out infinite; }
    .wt-fr-anim-clap { animation: stBounce 0.4s ease-in-out infinite; }

    @keyframes wtFloatUpSticker {
        0% { opacity: 0; transform: translateY(30px) scale(0.45); }
        10% { opacity: 1; transform: translateY(0) scale(1.08); }
        18% { transform: translateY(-18px) scale(1); }
        82% { opacity: 1; }
        100% { opacity: 0; transform: translateY(-280px) scale(0.92); }
    }

    @keyframes stBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-8px) scale(1.06, 0.94); } }
    @keyframes stShake { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-10deg); } 75% { transform: rotate(10deg); } }
    @keyframes stShiver { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
    @keyframes stPop { 0%, 100% { transform: scale(1); } 40% { transform: scale(1.18); } }
    @keyframes stPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14); } }
    @keyframes stWiggle { 0%, 100% { transform: rotate(0deg); } 30% { transform: rotate(-7deg); } 70% { transform: rotate(7deg); } }
    @keyframes stSway { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
    @keyframes stRage { 0%, 100% { transform: translate(0, 0) scale(1.02); } 25% { transform: translate(-4px, 2px) scale(1.07); } 50% { transform: translate(4px, -2px) scale(1.04); } 75% { transform: translate(-2px, -3px) scale(1.07); } }
    @keyframes stMunch { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(0.92) translateY(3px); } }
    @keyframes stSleep { 0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-5px) rotate(4deg); } }

    .wt-fr-sender {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 11px;
        font-weight: 700;
        color: #fff;
        background: rgba(0, 0, 0, 0.65);
        padding: 2px 7px;
        border-radius: 99px;
        white-space: nowrap;
    }

    .wt-fr-avatar {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        object-fit: cover;
    }

    @keyframes wtFloatUp {
        0% {
            opacity: 0;
            transform: translateY(20px) scale(0.7);
        }
        12% {
            opacity: 1;
            transform: translateY(0) scale(1.1);
        }
        25% {
            transform: translateY(-40px) scale(1);
        }
        85% {
            opacity: 0.9;
        }
        100% {
            opacity: 0;
            transform: translateY(-340px) scale(0.95);
        }
    }

    .full {
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    .loader {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 30px;
        height: 30px;
        border: 3px solid var(--player-timeline-progress-color);
        border-bottom-color: transparent;
        border-radius: 50%;
        display: inline-block;
        box-sizing: border-box;
        animation: rotation 1s linear infinite;
        z-index: 4;
    }

    @keyframes rotation {
        0% {
            transform: translate(-50%, -50%) rotate(0deg);
        }
        100% {
            transform: translate(-50%, -50%) rotate(360deg);
        }
    }

    canvas,
    video {
        cursor: none;
    }

    .player-canvas,
    .player-video {
        height: 100%;
        overflow: hidden;
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
    }

    .player-video.aspect-16-9,
    .player-video.aspect-4-3 {
        max-width: 100%;
        object-fit: fill;
    }

    .player-video.aspect-fit {
        width: 100%;
        height: 100%;
        object-fit: contain;
    }

    .aspect-16-9 {
        aspect-ratio: 16 / 9;
    }

    .aspect-4-3 {
        aspect-ratio: 4 / 3;
    }

    .aspect-fit {
        width: 100%;
    }

    .anidesk-player {
        background-color: black;
        position: relative;
        overflow: hidden;
    }

    .ambilight-canvas {
        position: absolute;
        inset: -8%;
        width: 116%;
        height: 116%;
        object-fit: cover;
        filter: blur(36px) saturate(1.36) brightness(0.95);
        -webkit-mask-image: radial-gradient(
            ellipse 76% 80% at 50% 50%,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.85) 48%,
            rgba(0, 0, 0, 0.42) 74%,
            rgba(0, 0, 0, 0.12) 90%,
            rgba(0, 0, 0, 0) 100%
        );
        mask-image: radial-gradient(
            ellipse 76% 80% at 50% 50%,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.85) 48%,
            rgba(0, 0, 0, 0.42) 74%,
            rgba(0, 0, 0, 0.12) 90%,
            rgba(0, 0, 0, 0) 100%
        );
        transition: opacity 0.45s ease;
        pointer-events: none;
        z-index: 0;
        transform: translateZ(0);
    }

    .ambilight-vignette {
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        background: radial-gradient(
            ellipse 86% 88% at 50% 50%,
            rgba(0, 0, 0, 0) 52%,
            rgba(0, 0, 0, 0.34) 78%,
            rgba(0, 0, 0, 0.88) 100%
        );
    }

    .player-canvas,
    .player-video {
        z-index: 1;
    }

    .compare-badges {
        position: absolute;
        top: 22px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        gap: 18px;
        z-index: 6;
        pointer-events: none;
    }

    .compare-pill {
        padding: 4px 12px;
        border-radius: 999px;
        background: rgba(16, 15, 23, 0.85);
        border: 1px solid rgba(255, 255, 255, 0.22);
        color: #f4f2f8;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.06em;
    }

    .compare-pill-pro {
        background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.9), rgba(var(--accent-deep-rgb), 0.9));
        border-color: transparent;
        color: #fff;
    }
</style>
